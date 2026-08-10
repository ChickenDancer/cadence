-- =========================================================
-- Cadence — cloud schema (Stage 3)
--
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> Run.
-- It is idempotent: running it again is harmless and changes nothing.
--
-- Shape follows the app's existing data model exactly (see store.js
-- migrate()). Seven record collections plus one settings blob.
--
-- Two deliberate decisions, explained where they occur below:
--   1. Primary key is (user_id, id), never id alone.
--   2. Dates are text, not date.
-- =========================================================


-- ---------------------------------------------------------
-- updated_at maintenance
--
-- The Stage 4 sync layer pulls "everything changed since X", so every
-- row needs a trustworthy timestamp that a client cannot forget to set.
-- ---------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;


-- ---------------------------------------------------------
-- Settings — one row per user
--
-- settings stays JSONB rather than being normalised into columns. It is a
-- nested bag (pay {accountId, categoryId}, hourlyRates[]) that the app
-- reads and writes whole, and splitting it into columns would mean a
-- migration every time a preference is added.
-- ---------------------------------------------------------
create table if not exists public.app_settings (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  schema      integer     not null default 2,
  created_at  text        not null default '',   -- the app's own createdAt ISO string
  settings    jsonb       not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);


-- ---------------------------------------------------------
-- Record collections
--
-- PRIMARY KEY (user_id, id) is the important part. The app's ids
-- (acc_1, txn_1, …) are only unique within one device — hand-built
-- import files reuse them freely. Keying on id alone would collide
-- across users. Keying on the pair also makes the Stage 5 migration
-- idempotent: re-running it is an upsert onto the same key, never a
-- duplicate.
--
-- deleted_at is a tombstone. Without it, a delete on your phone could
-- never propagate to your laptop — the row would simply reappear.
--
-- Dates are text, not date, on purpose. The app stores plain
-- 'YYYY-MM-DD' strings and treats them as local time specifically so
-- nothing shifts by a day across time zones, and it uses '' for "not
-- set". text round-trips both exactly; date would coerce and reject ''.
--
-- Money is numeric, not float, so decimal values survive exactly.
-- ---------------------------------------------------------

create table if not exists public.accounts (
  user_id         uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id              text        not null,
  name            text        not null default '',
  opening_balance numeric     not null default 0,
  sort_order      integer     not null default 0,
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  primary key (user_id, id)
);

create table if not exists public.categories (
  user_id            uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id                 text        not null,
  name               text        not null default '',
  type               text        not null default 'Expense'
                       check (type in ('Income', 'Expense', 'Transfer')),
  default_account_id text        not null default '',
  sort_order         integer     not null default 0,
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  primary key (user_id, id)
);

-- Allocations are ordinary user rows: any number of them, any names.
-- Nothing about Spending / Savings / Flex Fund / Tithe is encoded here.
create table if not exists public.allocations (
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id          text        not null,
  name        text        not null default '',
  percent     numeric     not null default 0,
  category_id text        not null default '',   -- '' means the money stays put
  account_id  text        not null default '',
  sort_order  integer     not null default 0,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  primary key (user_id, id)
);

create table if not exists public.income (
  user_id        uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id             text        not null,
  pay_date       text        not null default '',
  hours          numeric     not null default 0,
  overtime_hours numeric     not null default 0,
  rate_override  numeric,                          -- null means "use the rate history"
  tax            numeric     not null default 0,
  note           text        not null default '',
  processed      boolean     not null default false,
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  primary key (user_id, id)
);

create table if not exists public.transactions (
  user_id         uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id              text        not null,
  txn_date        text        not null default '',
  description     text        not null default '',
  category_id     text        not null default '',
  amount          numeric     not null default 0,
  account_id      text        not null default '',
  from_account_id text        not null default '',  -- '' unless the category is a Transfer
  source          text        not null default 'manual',
  income_id       text        not null default '',  -- links a row to the pay that created it
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  primary key (user_id, id)
);

create table if not exists public.goals (
  user_id           uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id                text        not null,
  name              text        not null default '',
  linked_account_id text        not null default '',
  target_amount     numeric     not null default 0,
  target_date       text        not null default '',
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  primary key (user_id, id)
);

create table if not exists public.tasks (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         text        not null,
  title      text        not null default '',
  due_date   text        not null default '',
  status     text        not null default 'Not started'
               check (status in ('Not started', 'In progress', 'Done')),
  notes      text        not null default '',
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

-- Deliberately NO foreign keys between these tables (transactions ->
-- categories and so on). The app already guarantees referential
-- integrity in migrate(), it uses '' as a legitimate "no reference"
-- value which a foreign key would reject, and hard FKs would force the
-- sync queue to upload in a strict order — turning a retryable network
-- blip into a constraint violation.


-- ---------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['app_settings','accounts','categories','allocations',
                           'income','transactions','goals','tasks']
  loop
    execute format('drop trigger if exists touch_%1$s on public.%1$I', t);
    execute format(
      'create trigger touch_%1$s before update on public.%1$I
       for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;


-- ---------------------------------------------------------
-- Indexes — delta sync reads "my rows changed since X"
-- ---------------------------------------------------------
create index if not exists accounts_sync_idx     on public.accounts     (user_id, updated_at);
create index if not exists categories_sync_idx   on public.categories   (user_id, updated_at);
create index if not exists allocations_sync_idx  on public.allocations  (user_id, updated_at);
create index if not exists income_sync_idx       on public.income       (user_id, updated_at);
create index if not exists transactions_sync_idx on public.transactions (user_id, updated_at);
create index if not exists goals_sync_idx        on public.goals        (user_id, updated_at);
create index if not exists tasks_sync_idx        on public.tasks        (user_id, updated_at);
create index if not exists transactions_date_idx on public.transactions (user_id, txn_date);


-- ---------------------------------------------------------
-- Security
--
-- Two independent layers, so a mistake in either one alone is not a breach:
--
--   1. GRANTs — the anonymous role is given nothing at all. A visitor who
--      is not signed in cannot touch these tables even in principle.
--   2. RLS — a signed-in user sees only rows where user_id = auth.uid().
--      USING controls which rows are visible to read/update/delete;
--      WITH CHECK controls what may be written, which is what stops
--      someone writing a row stamped with another user's id.
--
-- auth.uid() is read from the verified JWT by Postgres itself. It cannot
-- be spoofed from the browser: the anon key carries no user identity, and
-- the access token is signed by the auth server.
-- ---------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['app_settings','accounts','categories','allocations',
                           'income','transactions','goals','tasks']
  loop
    execute format('alter table public.%I enable row level security', t);
    -- Defence in depth: not even a misconfigured policy can expose these
    -- to a signed-out visitor.
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    execute format('drop policy if exists own_select on public.%I', t);
    execute format('drop policy if exists own_insert on public.%I', t);
    execute format('drop policy if exists own_update on public.%I', t);
    execute format('drop policy if exists own_delete on public.%I', t);

    execute format(
      'create policy own_select on public.%I for select to authenticated
       using (auth.uid() = user_id)', t);
    execute format(
      'create policy own_insert on public.%I for insert to authenticated
       with check (auth.uid() = user_id)', t);
    execute format(
      'create policy own_update on public.%I for update to authenticated
       using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format(
      'create policy own_delete on public.%I for delete to authenticated
       using (auth.uid() = user_id)', t);
  end loop;
end $$;
