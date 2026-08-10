/* =========================================================
   Cadence — sync

   The cloud half of persistence. store.js stays the data-access layer the
   rest of the app talks to; this file is what it talks to underneath.

   The shape of the thing:

     read   Store.get()            synchronous, straight from memory
     write  Store.commit()         memory + localStorage now, cloud after
     boot   auth -> pull -> hydrate -> render

   Reads never touch the network. That is deliberate and it is the reason
   calc.js, views.js and charts.js needed no changes at all: making
   Store.get() async would have rewritten all 95 of its call sites.

   Writes are "write-behind": localStorage is updated synchronously so a
   dropped connection can never lose a keystroke, then the change is queued
   and pushed. The queue itself lives in localStorage, so closing the tab
   mid-push does not lose the change either.

   Sync only becomes active once an account has been initialised for the
   cloud (its app_settings row exists). Until then this file pulls nothing
   and pushes nothing — uploading local data is Stage 5's job, with consent,
   and must not happen by accident here.
   ========================================================= */

var Sync = (function () {
  "use strict";

  var QUEUE_KEY = "lifeDashboard.sync.queue.v1";

  // Written once a browser's data has been migrated into an account. Scoped
  // by user id so signing in as someone else is correctly treated as a fresh
  // situation rather than an already-done one.
  var MARKER_KEY = "lifeDashboard.migrated.v1";

  // JS field name -> SQL column. The only place the two vocabularies meet.
  // `order` and `date` are renamed because both collide with PostgREST's
  // own query parameters.
  var MAP = {
    accounts: { table: "accounts", fields: {
      id: "id", name: "name", openingBalance: "opening_balance", order: "sort_order" } },
    categories: { table: "categories", fields: {
      id: "id", name: "name", type: "type",
      defaultAccountId: "default_account_id", order: "sort_order" } },
    allocations: { table: "allocations", fields: {
      id: "id", name: "name", percent: "percent",
      categoryId: "category_id", accountId: "account_id", order: "sort_order" } },
    income: { table: "income", fields: {
      id: "id", payDate: "pay_date", hours: "hours", overtimeHours: "overtime_hours",
      rateOverride: "rate_override", tax: "tax", note: "note", processed: "processed" } },
    transactions: { table: "transactions", fields: {
      id: "id", date: "txn_date", description: "description", categoryId: "category_id",
      amount: "amount", accountId: "account_id", fromAccountId: "from_account_id",
      source: "source", incomeId: "income_id" } },
    goals: { table: "goals", fields: {
      id: "id", name: "name", linkedAccountId: "linked_account_id",
      targetAmount: "target_amount", targetDate: "target_date" } },
    tasks: { table: "tasks", fields: {
      id: "id", title: "title", dueDate: "due_date", status: "status", notes: "notes" } }
  };

  var COLLECTIONS = Object.keys(MAP);

  var active = false;        // account is cloud-backed
  var shadow = null;         // last state known to match the cloud
  var queue = loadQueue();
  var status = "off";        // off | idle | syncing | offline | error
  var lastError = null;
  var flushing = false;
  var listeners = [];

  // -------------------------------------
  // Row translation
  // -------------------------------------

  function toRow(collection, rec) {
    var f = MAP[collection].fields, row = {};
    Object.keys(f).forEach(function (jsKey) {
      var v = rec[jsKey];
      // rateOverride is legitimately null; everything else has a default.
      if (v === undefined) v = null;
      row[f[jsKey]] = v;
    });
    row.deleted_at = null;
    return row;
  }

  function fromRow(collection, row) {
    var f = MAP[collection].fields, rec = {};
    Object.keys(f).forEach(function (jsKey) {
      var v = row[f[jsKey]];
      rec[jsKey] = (v === null && jsKey !== "rateOverride") ? "" : v;
    });
    // Numbers arrive from PostgREST as strings when the column is numeric.
    ["openingBalance", "order", "percent", "hours", "overtimeHours",
     "tax", "amount", "targetAmount", "rateOverride"].forEach(function (k) {
      if (rec[k] !== undefined && rec[k] !== null && rec[k] !== "") rec[k] = Number(rec[k]);
    });
    if (rec.rateOverride === "" ) rec.rateOverride = null;
    if (collection === "income") rec.processed = !!rec.processed;
    return rec;
  }

  // -------------------------------------
  // Queue — survives a refresh
  // -------------------------------------

  function blankQueue() {
    var q = { settings: null };
    COLLECTIONS.forEach(function (c) { q[c] = { upsert: {}, remove: {} }; });
    return q;
  }

  function loadQueue() {
    try {
      var raw = window.localStorage.getItem(QUEUE_KEY);
      if (!raw) return blankQueue();
      var q = JSON.parse(raw);
      COLLECTIONS.forEach(function (c) {
        if (!q[c]) q[c] = { upsert: {}, remove: {} };
      });
      return q;
    } catch (e) { return blankQueue(); }
  }

  function saveQueue() {
    try { window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue)); } catch (e) {}
  }

  function queueSize() {
    var n = queue.settings ? 1 : 0;
    COLLECTIONS.forEach(function (c) {
      n += Object.keys(queue[c].upsert).length + Object.keys(queue[c].remove).length;
    });
    return n;
  }

  // -------------------------------------
  // Diff — what changed since the cloud last agreed with us
  //
  // Diffing rather than trusting callers to report changes: views.js
  // mutates data directly in a few places (removing the transactions a pay
  // created, for instance) and then commits. A reporting scheme would miss
  // exactly those.
  // -------------------------------------

  function index(list) {
    var m = {};
    (list || []).forEach(function (r) { if (r && r.id) m[r.id] = r; });
    return m;
  }

  function diffInto(prev, next) {
    var changed = false;

    COLLECTIONS.forEach(function (c) {
      var before = index(prev ? prev[c] : []), after = index(next[c]);
      Object.keys(after).forEach(function (id) {
        if (JSON.stringify(before[id]) !== JSON.stringify(after[id])) {
          queue[c].upsert[id] = Store.clone(after[id]);
          delete queue[c].remove[id];
          changed = true;
        }
      });
      Object.keys(before).forEach(function (id) {
        if (!after[id]) {
          queue[c].remove[id] = true;
          delete queue[c].upsert[id];
          changed = true;
        }
      });
    });

    if (JSON.stringify(prev && prev.settings) !== JSON.stringify(next.settings)) {
      queue.settings = Store.clone(next.settings);
      changed = true;
    }
    if (changed) saveQueue();
    return changed;
  }

  // -------------------------------------
  // Push
  // -------------------------------------

  function flush() {
    if (!active || flushing || !queueSize()) return Promise.resolve(true);
    if (!Auth.signedIn()) { setStatus("off"); return Promise.resolve(false); }

    flushing = true;
    setStatus("syncing");
    var sb = Auth.client();
    var work = Promise.resolve();
    var failed = false;

    COLLECTIONS.forEach(function (c) {
      work = work.then(function () {
        var ups = Object.keys(queue[c].upsert).map(function (id) {
          return toRow(c, queue[c].upsert[id]);
        });
        if (!ups.length) return null;
        return sb.from(MAP[c].table).upsert(ups).then(function (res) {
          if (res.error) { failed = true; lastError = res.error.message; return; }
          Object.keys(queue[c].upsert).forEach(function (id) { delete queue[c].upsert[id]; });
        });
      }).then(function () {
        var dels = Object.keys(queue[c].remove);
        if (!dels.length) return null;
        // Tombstone rather than hard delete, so the removal reaches other devices.
        return sb.from(MAP[c].table)
          .update({ deleted_at: new Date().toISOString() })
          .in("id", dels)
          .then(function (res) {
            if (res.error) { failed = true; lastError = res.error.message; return; }
            dels.forEach(function (id) { delete queue[c].remove[id]; });
          });
      });
    });

    work = work.then(function () {
      if (!queue.settings) return null;
      return sb.from("app_settings").upsert({
        user_id: Auth.user().id,
        schema: Store.SCHEMA,
        created_at: (Store.get() || {}).createdAt || "",
        settings: queue.settings
      }).then(function (res) {
        if (res.error) { failed = true; lastError = res.error.message; return; }
        queue.settings = null;
      });
    });

    return work.then(function () {
      saveQueue();
      flushing = false;
      if (failed) { setStatus(navigator.onLine ? "error" : "offline"); return false; }
      shadow = Store.clone(Store.get());
      setStatus("idle");
      return true;
    }).catch(function (e) {
      flushing = false;
      lastError = (e && e.message) ? e.message : String(e);
      saveQueue();
      setStatus(navigator.onLine ? "error" : "offline");
      return false;
    });
  }

  // -------------------------------------
  // Pull
  // -------------------------------------

  // Returns a whole data object built from the cloud, or null if this
  // account has never been initialised.
  function pull() {
    if (!Auth.signedIn()) return Promise.resolve(null);
    var sb = Auth.client();

    return sb.from("app_settings").select("*").maybeSingle().then(function (res) {
      if (res.error) throw new Error(res.error.message);
      if (!res.data) return null;               // account not initialised yet

      var out = {
        schema: res.data.schema || Store.SCHEMA,
        createdAt: res.data.created_at || "",
        settings: res.data.settings || {}
      };

      var jobs = COLLECTIONS.map(function (c) {
        return sb.from(MAP[c].table).select("*").is("deleted_at", null)
          .then(function (r) {
            if (r.error) throw new Error(r.error.message);
            out[c] = (r.data || []).map(function (row) { return fromRow(c, row); });
          });
      });

      return Promise.all(jobs).then(function () { return out; });
    });
  }

  // -------------------------------------
  // Lifecycle
  // -------------------------------------

  function setStatus(s) {
    if (status === s) return;
    status = s;
    listeners.forEach(function (fn) { try { fn(status, queueSize()); } catch (e) {} });
  }

  // Has this browser already been migrated into this account?
  function migrationMarker() {
    try { return JSON.parse(window.localStorage.getItem(MARKER_KEY) || "null"); }
    catch (e) { return null; }
  }

  function alreadyMigrated() {
    var m = migrationMarker();
    return !!(m && Auth.user() && m.userId === Auth.user().id);
  }

  /**
   * Called after boot and whenever the session changes.
   *
   * Resolves to one of:
   *   { state: "off" }        not signed in
   *   { state: "no-cloud" }   signed in, account holds nothing yet
   *   { state: "adopted" }    cloud data pulled and now in use
   *   { state: "conflict" }   BOTH sides hold data and this browser has not
   *                           been migrated into this account — nothing is
   *                           touched, the caller must ask what to do
   *   { state: "error" }
   *
   * The conflict case is the important one. Applying the cloud copy would
   * overwrite local data that has never been uploaded, and it would do so
   * in localStorage too, destroying the only copy. So this refuses to act
   * and hands the decision up.
   */
  function start() {
    if (!Auth.signedIn()) { active = false; shadow = null; setStatus("off"); return Promise.resolve({ state: "off" }); }

    return pull().then(function (cloud) {
      if (!cloud) {
        // Uploading what is in this browser is Stage 5's decision to offer,
        // never something to do silently on sign-in.
        active = false;
        setStatus("off");
        return { state: "no-cloud" };
      }

      if (!Store.isEmpty() && !alreadyMigrated()) {
        active = false;
        setStatus("off");
        return { state: "conflict", cloud: cloud, local: Store.clone(Store.get()) };
      }

      active = true;
      Store.applyRemote(cloud);
      shadow = Store.clone(Store.get());
      setStatus(queueSize() ? "syncing" : "idle");
      return flush().then(function () { return { state: "adopted" }; });
    }).catch(function (e) {
      lastError = (e && e.message) ? e.message : String(e);
      active = false;
      setStatus(navigator.onLine ? "error" : "offline");
      return { state: "error", error: lastError };
    });
  }

  // Adopt a cloud snapshot that start() declined to apply.
  function adopt(cloud) {
    Store.applyRemote(cloud);
    active = true;
    shadow = Store.clone(Store.get());
    setStatus("idle");
    return flush();
  }

  // Turn an account into a cloud-backed one. Stage 5 calls this after a
  // migration; nothing else should.
  function enable() {
    active = true;
    shadow = null;                       // force a full diff on the next commit
    diffInto(null, Store.get());
    return flush();
  }

  function refresh() {
    if (!active) return Promise.resolve(false);
    // Push first so local edits are never overwritten by a stale pull.
    return flush().then(function () {
      return pull().then(function (cloud) {
        if (!cloud) return false;
        Store.applyRemote(cloud);
        shadow = Store.clone(Store.get());
        return true;
      });
    }).catch(function () { return false; });
  }

  function onCommit(data, label) {
    if (!active) return;
    if (label === "remote") { shadow = Store.clone(data); return; }
    if (diffInto(shadow, data)) flush();
  }

  // `onStart` receives the result of every start(), including the "conflict"
  // case, so the migration layer can ask the user rather than this file
  // guessing on their behalf.
  function attach(onStart) {
    Store.subscribe(onCommit);
    Auth.onChange(function () {
      start().then(function (res) { if (onStart) onStart(res); });
    });

    window.addEventListener("online", function () { setStatus("idle"); flush(); });
    window.addEventListener("offline", function () { setStatus("offline"); });

    // Coming back to the tab is the cheapest reliable moment to notice that
    // another device changed something.
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) refresh();
    });
  }

  // Record that this browser's data now lives in this account. Written only
  // after an upload has been read back and verified, never before.
  function markMigrated(counts) {
    try {
      window.localStorage.setItem(MARKER_KEY, JSON.stringify({
        userId: Auth.user() ? Auth.user().id : "",
        at: new Date().toISOString(),
        counts: counts || null
      }));
    } catch (e) {}
  }

  return {
    attach: attach, start: start, enable: enable, refresh: refresh,
    adopt: adopt, flush: flush, pull: pull,
    markMigrated: markMigrated, migrationMarker: migrationMarker,
    alreadyMigrated: alreadyMigrated, MARKER_KEY: MARKER_KEY,
    isActive: function () { return active; },
    status: function () { return status; },
    pending: queueSize,
    error: function () { return lastError; },
    onStatus: function (fn) { listeners.push(fn); },
    MAP: MAP
  };
})();
