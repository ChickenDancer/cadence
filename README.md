# Cadence

**Budgeting that moves with your pay.**

A private income planner that runs entirely in your browser. It is the Google Sheets
"Life Dashboard" — Income Tracker, Transactions, Accounts, Goals, Life Admin and Setup —
rebuilt as a web app you can host on GitHub Pages for free.

The name is the idea: money arrives on a rhythm, and the whole app is built around that
beat — each pay split the same way, each fortnight measured against the last. The logo is
three ascending bars, a chart and a metronome at the same time.

No server, no account, no sign-in. Your data is saved in your own browser's local
storage and never leaves your device.

---

## Contents

- [What it does](#what-it-does)
- [Getting started](#getting-started)
- [Themes](#themes)
- [Icons](#icons)
- [Pay allocations](#pay-allocations)
- [Publishing to GitHub Pages](#publishing-to-github-pages)
- [Loading your data](#loading-your-data)
- [Backups — please read](#backups--please-read)
- [How the numbers work](#how-the-numbers-work)
- [Setting it up for your pay](#setting-it-up-for-your-pay)
- [File layout](#file-layout)
- [Data format](#data-format)
- [Privacy](#privacy)
- [Differences from the spreadsheet](#differences-from-the-spreadsheet)
- [Troubleshooting](#troubleshooting)

---

## What it does

| Screen | What it is for |
| --- | --- |
| **Dashboard** | A getting-started checklist until setup is done, then account balances, net worth, income vs. spending, savings rate, spending by category, goal progress and what is due soon — all over a **week, month, financial year or all time**, with arrows to step through periods. |
| **Income Tracker** | One row per pay. Type your hours, overtime and tax; it works out gross, net, super and how the pay splits across your accounts. One click turns a pay into transactions. |
| **Transactions** | Every movement of money, with search and filters by month, category and account. A donut chart breaks down spending by category and follows whatever filters are active. Export to CSV. |
| **Accounts** | Balances built from an opening balance plus everything that has touched the account since. |
| **Goals** | Point a goal at an account, set a target and a date, and see progress plus what you need to put away each month. |
| **Life Admin** | A **month calendar** (weeks start Sunday) plus a list. Renewals, appointments and paperwork with due dates; the nearest ones surface on the dashboard. Select a day to add a reminder already dated. |
| **Setup** | Colour theme (including a **custom palette designer**), pay allocations, pay cycle, hourly rate history, categories, currency — every rule the rest of the app follows. |
| **Backup & Data** | Export, import, load the starter file, and erase things on purpose. |

---

## Getting started

### Try it locally

The app is plain HTML, CSS and JavaScript — there is nothing to install and nothing to
build. Because it loads its JSON starter files with `fetch`, it needs to be served over
`http://` rather than opened from disk. From this folder:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

> Opening `index.html` directly with a double-click mostly works, but the two
> **Load starter setup** / **Load demo data** buttons will fail. Use the file picker in
> Backup & Data to import `starter-data.json` by hand if you go that route.

### Have a look around first

Go to **Backup & Data → Load demo data**. That fills the app with invented figures so
you can see every screen working. When you have finished poking at it, use
**Load starter setup** to wipe it back to a clean, empty app with the accounts and
categories already in place.

---

## Themes

Eight palettes ship with the app, in three groups:

| Group | Themes |
| --- | --- |
| Classic | Classic Light, Classic Dark |
| Pastel | Soft Pink & Green, Blue & Yellow, Lavender & Cream |
| Natural | Sage & Beige, Ocean Blue, Warm Neutral |
| Custom | My palette — whatever you make it |

Pick one in **Setup → Appearance**, or from the palette button in the top bar. The choice
applies immediately and is remembered per device (it lives in a separate preferences key,
so it is *not* part of your data backup — a restored backup will not change your theme).

On a first visit the app follows your operating system's light/dark setting.

### How the theme system works

Every colour in the app comes from a CSS custom property — `--bg`, `--surface`, `--text`,
`--accent`, `--pos`, `--neg`, `--chart-1` … `--chart-10` and so on. Those tokens are
defined in one place, `assets/js/themes.js`, and injected into `:root` at boot.

Nothing else in the codebase names a colour. That is what makes the charts, progress bars,
pills and buttons all restyle together when you switch.

### Designing your own palette

**Setup → Appearance → Edit colours** opens a picker with no fixed set of options. You
choose seven colours — page background, cards, text, accent, money in, money out,
attention — and an unlimited row of chart colours; everything else (borders, hover fills,
secondary text, button label colour, tinted pill backgrounds) is derived from them, so a
hand-picked palette still hangs together.

Two things make it hard to end up with something unusable:

- **It previews live.** The whole app recolours as you drag a picker, and Cancel puts
  your previous theme back.
- **It checks itself.** A contrast panel scores five combinations that matter and warns
  when any drops below WCAG AA. It never blocks you — it just tells you.

Your palette is stored per device alongside the theme choice, and a malformed or
hand-edited value falls back to a safe default rather than breaking the page.

### Adding a built-in theme

Add one object to the `PALETTES` array in `assets/js/themes.js`:

```js
{
  id: "my-theme",              // stable, used as the saved preference
  name: "My Theme",
  group: "Custom",             // groups appear as headings in the picker
  mode: "light",               // "light" or "dark" — drives shadows and form controls
  description: "One short line shown under the name.",
  bg: "#…", surface: "#…", surface2: "#…",
  border: "#…", borderStrong: "#…",
  text: "#…", textDim: "#…",
  accent: "#…", accentSoft: "#…", accentText: "#…",
  pos: "#…", posSoft: "#…",
  neg: "#…", negSoft: "#…",
  warn: "#…", warnSoft: "#…",
  chart: ["#…", "#…", …]       // categorical series, 10 recommended
}
```

That is the whole job — no CSS to edit and no list to register it in. It appears in the
picker under its group automatically.

**Two rules worth keeping.** Never add a `:root[data-theme="…"]` block to `styles.css`:
it out-specifies the injected tokens and would pin the app to one palette. And check your
contrast — body text should clear 4.5:1 against both `bg` and `surface`, and each `pos`,
`neg` and `warn` should clear 4.5:1 against its own `*Soft` background, since those pairs
are used together in pills. All eight shipped themes meet that bar.

### Icons

The interface uses a small inline-SVG icon set rather than emoji, so it renders
identically on every platform, stays crisp at any size, and — because each icon is
painted with `currentColor` — recolours with the theme exactly like the charts do.

All of them live in `assets/js/icons.js`. Adding one is a single entry:

```js
myIcon: '<path d="M4 12h16"/><circle cx="12" cy="12" r="8"/>'
```

House style is a 24×24 box, 1.75 stroke, round caps and joins, no fills. Use it from a
view with `Icons.get("myIcon")`, or from static markup with
`<span data-icon="myIcon"></span>` — `Icons.hydrate()` swaps those in at boot.

Icons are decorative by default (`aria-hidden`), because in almost every case the text
beside them already says what they mean. Pass a title for the exceptions:
`Icons.get("trash", { title: "Delete" })`.

---

## Pay allocations

A pay is split by a list of allocations, and the list is yours to shape — add, rename and
remove as many as you like. There is no fixed set and no maximum. New rows are appended to
the end of the list.

Each allocation has three things:

| Field | Meaning |
| --- | --- |
| **Name** | The label you see. Call it "House Deposit" or "Fun Money" — anything. |
| **Percentage** | Its share of each **net** pay. |
| **Where it goes** | Stays put, moves to another account, or is spent. |

"Where it goes" is a single dropdown:

- **Stays in \<your pay account\>** — no transaction is written. This is your day-to-day
  spending money: it is simply what is left after everything else has moved out.
- **Move to → \<transfer category\>** — a transfer out of the pay account into the
  account you choose.
- **Spend as → \<expense category\>** — an expense leaving your accounts entirely, which
  is how something like tithing or a fixed donation is modelled.

The Setup table shows a running **Total** with a Balanced / Should be 100% badge. If it
does not add up, a **Scale to 100%** button rescales every row proportionally, keeping
their relative sizes. Percentages can also be edited inline in that table without opening
anything.

Processing a pay pays the full net into your pay account first, then writes one
transaction per allocation that moves. Undo removes exactly those again.

---

## Publishing to GitHub Pages

1. Create a new repository on GitHub. **Public is fine** — none of your financial data
   is in these files, and the `.gitignore` keeps it that way (see
   [Privacy](#privacy)).
2. Push this folder to it:

```bash
git init && git add . && git commit -m "Cadence budgeting app" && git branch -M main
```

Then add your remote and push:

```bash
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPO.git && git push -u origin main
```

3. In the repository, go to **Settings → Pages**, set **Source** to
   *Deploy from a branch*, pick `main` and `/ (root)`, and save.
4. A minute later the app is live at `https://YOUR-USERNAME.github.io/YOUR-REPO/`.

Bookmark that URL on your phone and laptop. Note that each device keeps its **own**
copy of the data — see below.

---

## Loading your data

The app starts with sensible defaults, so you can just start typing. If you would rather
start from a known-good baseline, or move data between devices, use the importer.

### `starter-data.json` — a clean start

Accounts, categories and settings, with no records. This is the file to import when you
want the structure without any figures.

**Backup & Data → Load starter setup → Replace → Import.**

Then go to **Setup** and set:

- your **hourly rate history** (the rate and the date it started applying),
- your **allocation percentages** (they must add to 100%),
- your **pay cycle** — how long the period is and how many days later you get paid.

### `sample-data.json` — the demo

Six fortnightly pays, about sixty transactions, three goals and a few reminders. Every
number in it is made up. Import it to see the app populated, then replace it with the
starter file when you are ready for real data.

### Moving to another browser, device or profile

1. On the device that has your data: **Backup & Data → Download backup (JSON)**.
2. Get the file to the other device (AirDrop, email to yourself, a USB stick — whatever
   you would trust with a bank statement).
3. There: **Backup & Data**, drop the file on the import box, choose **Replace**.

There is no sync. Two devices used independently will drift apart, so pick one as your
main device and treat the others as read-only, or re-import after each session.

### Bringing transactions in from a CSV

The importer also accepts CSV with these headers — the same shape as
**Export CSV** produces:

```text
Date,Description,Category,Type,Amount,Account,From Account
```

`Date` and `Amount` are the only ones it insists on. Dates may be `YYYY-MM-DD` or
day-first (`14/08/2026`). Any category names it does not recognise can be created as
expense categories on the spot. CSV rows are **added** to what is already there — they
never replace it.

---

## Backups — please read

Local storage is real storage, but it is not a safe place for the only copy of anything.
It disappears if you:

- clear cookies, site data or browsing history for the site,
- use a private/incognito window (gone when the window closes),
- reinstall the browser or wipe the device,
- or let a well-meaning cleanup tool loose on it.

**Export a backup whenever you have entered something you would hate to retype.** The
file is small — a year of fortnightly pays and daily spending is well under a megabyte —
so keeping one per month costs nothing.

---

## How the numbers work

### Categories drive everything

Each category has a **type**, and the type decides the arithmetic:

| Type | Effect |
| --- | --- |
| **Income** | Adds to the account. |
| **Expense** | Subtracts from the account. |
| **Transfer** | Subtracts from the *from* account and adds to the *to* account. |

Because of that, income and expense totals on the dashboard deliberately exclude
transfers — moving your own money between your own accounts is neither earning nor
spending.

### A pay period

From the pay date, the app works backwards using two Setup values:

```text
period end   = pay date  −  "paid this many days after period ends"
period start = period end −  "pay period length"
```

The hourly rate is looked up from your rate history: the most recent rate whose start
date is on or before the pay date. You can override it on any individual pay.

```text
gross = (ordinary hours × rate) + (overtime hours × rate × overtime multiplier)
net   = gross − tax withheld
super = gross × super rate
```

Then the net is split by your allocation percentages into everyday spending, flex fund,
tithe and savings.

### Processing a pay

**Process** on a pay row writes one income transaction plus one per allocation that
moves money. With the default split that is:

| Description | Type | Effect |
| --- | --- | --- |
| Pay | Income | Full net into your pay account |
| Savings | Transfer | Pay account → Savings |
| Flex fund | Transfer | Pay account → Flex Fund |
| Giving | Expense | Out of the pay account |

"Everyday spending" writes nothing, because it never moves — what is left sitting in the
pay account is exactly its percentage of the net pay. **Undo** removes precisely the
transactions that pay created and nothing else; anything you added by hand is untouched.

---

## Setting it up for your pay

Everything below lives in **Setup** and changes every calculation the moment you save it.

- **Appearance** — the colour theme. See [Themes](#themes).
- **Pay allocation** — the list of splits. See [Pay allocations](#pay-allocations).
- **Where your pay lands** — the account and category the full net pay arrives in before
  the allocations move it on.
- **Pay cycle & rates** — period length, days until payday, overtime multiplier, super
  rate, and which month your financial year starts in (July for Australia).
- **Currency & formats** — these change presentation only; no conversion happens.
- **Hourly rate history** — add a new entry each time you get a raise. Old pays keep
  using the rate that applied at the time.
- **Categories** — add, rename or remove. A category still in use cannot be deleted, so
  nothing is orphaned.

Rename anything, at any time. Accounts, categories and allocations are referenced
internally by an id that never changes, so a rename updates every screen, chart and
calculation at once and cannot break a figure.

---

## File layout

```text
index.html            the whole app shell
starter-data.json     clean setup: accounts, categories, settings, no records
sample-data.json      demo data — every figure invented
serve.py              small local dev server (not needed to deploy)
assets/
  css/styles.css      component styling; reads theme tokens only
  js/brand.js         name, tagline, logo and app icon
  js/icons.js         inline SVG icon set — the only place icons are drawn
  js/store.js         data shape, local storage, import/export, migrations
  js/themes.js        theme registry — the only place colours are written
  js/calc.js          all derived numbers — no DOM, no writes
  js/ui.js            escaping, toasts, modal/form builder, validation
  js/charts.js        hand-rolled SVG donut + legend
  js/views.js         one function per screen
  js/app.js           routing, theme boot, render loop
.nojekyll             tells GitHub Pages to serve the files as-is
```

No frameworks, no build step, no dependencies. Edit a file, reload the page.

---

## Data format

One JSON object, versioned by `schema`. A backup is exactly this plus an `exportedAt`
stamp:

```jsonc
{
  "schema": 2,
  "settings": {
    "currency": "AUD",
    "locale": "en-AU",
    "daysAfterPeriodEnds": 5,
    "periodLength": 11,
    "overtime15": 1.5,
    "superRate": 0.12,
    "financialYearStartMonth": 7,
    "pay": { "accountId": "acc_1", "categoryId": "cat_9" },
    "hourlyRates": [{ "id": "rate_1", "date": "2026-03-04", "rate": 33.5 }]
  },
  "accounts":     [{ "id": "acc_1", "name": "Every day", "openingBalance": 0 }],
  "categories":   [{ "id": "cat_1", "name": "Food", "type": "Expense", "defaultAccountId": "acc_1" }],
  // Unlimited. categoryId "" means the money stays in the pay account.
  "allocations":  [{ "id": "alloc_1", "name": "House deposit", "percent": 0.22,
                     "categoryId": "cat_22", "accountId": "acc_2", "order": 0 }],
  "income":       [{ "id": "inc_1", "payDate": "2026-07-22", "hours": 76, "overtimeHours": 2,
                     "rateOverride": null, "tax": 555, "processed": true }],
  "transactions": [{ "id": "txn_1", "date": "2026-07-22", "description": "Groceries",
                     "categoryId": "cat_1", "amount": 88.9, "accountId": "acc_1",
                     "fromAccountId": "", "source": "manual", "incomeId": "" }],
  "goals":        [{ "id": "goal_1", "name": "House deposit", "linkedAccountId": "acc_2",
                     "targetAmount": 50000, "targetDate": "2029-01-31" }],
  "tasks":        [{ "id": "task_1", "title": "Car registration renewal",
                     "dueDate": "2026-08-14", "status": "Not started", "notes": "" }]
}
```

Dates are plain `YYYY-MM-DD` strings handled in local time, so nothing shifts by a day
across time zones. Missing fields are filled in with defaults on import, which means a
hand-edited or partial file will still load.

### Schema history

| Version | Change |
| --- | --- |
| 1 | Original. Transactions named their account and category as strings. Four fixed allocation slices in `settings.allocation` plus a `settings.payRouting` map. |
| 2 | Accounts and categories are referenced by id (`accountId`, `categoryId`, `fromAccountId`, `defaultAccountId`, `linkedAccountId`). Allocations became an unlimited top-level `allocations` array. `settings.payRouting` collapsed into `settings.pay`. |

**Old backups still import.** A v1 file is upgraded on the way in: names are matched to
ids, the four fixed slices become four ordinary allocation rows, and any account or
category named by a transaction but missing from the file is **created** rather than
dropped, so no transaction is ever orphaned. Nothing is lost and no figure changes.

The same upgrade runs once against whatever is already in your browser, and the
pre-upgrade copy is kept under `lifeDashboard.data.v1.pre-v2` in case you ever want it.

---

## Privacy

- Everything is stored under the local-storage key `lifeDashboard.data.v1`, in your
  browser, on your device.
- There is no server, no analytics, no external requests, and no fonts or scripts loaded
  from anywhere else. The app works with the network switched off.
- The only data that ever leaves the browser is a backup file you download yourself.

**Keep it that way when you publish.** The `.gitignore` in this repo already excludes
`*.xlsx`, `*.csv` and any file named like a backup, because a GitHub Pages repo is
readable by anyone with the URL. Before your first push, check what you are about to
commit:

```bash
git status --short
```

If your original spreadsheet or a downloaded backup shows up in that list, stop and add
it to `.gitignore` first.

---

## Differences from the spreadsheet

Mostly it behaves the same. Four things were changed deliberately:

1. **Transfers are double-entry.** In the sheet, a savings allocation was added to
   Savings but never taken out of the everyday account, so the everyday balance ran high
   by the amount transferred. Here a transfer names both accounts and moves the money
   properly.
2. **Processing a pay is reversible.** The Apps Script wrote transactions and flipped a
   flag. Here each generated transaction remembers which pay it came from, so **Undo**
   can remove exactly those and put the pay back to unprocessed.
3. **Dashboard totals respect the month you pick.** The sheet's `SUMIF` totals summed
   whole columns; here every figure is scoped to the month in the selector at the top
   right, and the work snapshot is scoped to the financial year.
4. **Goals and allocations are unlimited.** The sheet had four fixed goal blocks and a
   four-row allocation table; add as many of each as you like.
5. **Nothing is keyed by name.** The sheet's formulas matched on text, so renaming
   "Savings" broke every `SUMIF` that mentioned it. Here everything is linked by id, and
   renaming is just a label change.

The original Apps Script is kept in this folder as
`Life Dashboard Prototype v2.1 - Stable.gs` for reference. It is not used by the app.

---

## Troubleshooting

**"Load starter setup" says it could not load the file.**
You are opening `index.html` from disk. Serve the folder over http (see
[Getting started](#getting-started)) or import the JSON with the file picker instead.

**A banner says browser storage is blocked.**
Private/incognito mode, or a site-data block for this origin. Nothing will save until
that is changed. Export a backup before you close the tab.

**My data vanished.**
Check you are on the same browser, same profile and exactly the same URL — trailing
slashes and `github.io` vs. a custom domain are different origins with separate storage.
If it is genuinely gone, import your most recent backup.

**The allocation badge says "Should be 100%".**
Your percentages do not add to 100. Pays will still process; you will just be allocating
more or less than you actually earn, and the Income Tracker flags those rows with a
**Check** pill. Use **Scale to 100%** to rescale every row proportionally.

**A pay row shows a "Check" pill.**
Same cause as above — that pay's allocations do not add up to its net pay.

**I renamed something and a figure looks wrong.**
It should not be possible for a rename to change a number — everything is linked by id,
not by name. If a figure looks off after renaming, it is a coincidence rather than a
consequence: check **Setup → Where your pay lands** and your allocation destinations
still point where you expect.

**My theme reset after restoring a backup.**
Expected. The theme is a per-device preference, kept out of your data file so that
restoring a backup on a different machine does not override how that machine looks.
Pick it again in **Setup → Appearance**.

---

© 2026 Laura Skerman. All rights reserved.
Provided as-is, without warranty of any kind.
