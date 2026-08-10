/* =========================================================
   Cadence — store
   Owns the data shape, localStorage persistence, and
   import / export of backups. No DOM in here.

   Schema 2 references accounts and categories by id rather than
   by name, so renaming anything is a one-field edit that cannot
   orphan a transaction. Schema 1 files still import: migrate()
   maps their names onto ids and creates anything it cannot find.
   ========================================================= */

var Store = (function () {
  "use strict";

  var KEY = "lifeDashboard.data.v1";
  var PREFS_KEY = "lifeDashboard.prefs.v1";
  var SCHEMA = 2;

  // -------------------------------------
  // Defaults
  // -------------------------------------

  // name, type, default account name
  var DEFAULT_CATEGORIES = [
    ["Pay", "Income", "Every day"],
    ["Bonus", "Income", "Every day"],
    ["Overtime", "Income", "Every day"],
    ["Investment", "Income", "Savings"],
    ["Interest", "Income", "Savings"],
    ["Tax Refund", "Income", "Every day"],
    ["Government Payment", "Income", "Every day"],
    ["Gift", "Income", "Every day"],
    ["Marketplace Sale", "Income", "Every day"],
    ["Refund", "Income", "Every day"],
    ["Other Income", "Income", "Every day"],
    ["Food", "Expense", "Every day"],
    ["Transport", "Expense", "Every day"],
    ["Bills", "Expense", "Every day"],
    ["Health", "Expense", "Every day"],
    ["Shopping", "Expense", "Every day"],
    ["Entertainment", "Expense", "Every day"],
    ["Giving", "Expense", "Every day"],
    ["Education", "Expense", "Every day"],
    ["Pets", "Expense", "Every day"],
    ["Other Expense", "Expense", "Every day"],
    ["Savings", "Transfer", "Savings"],
    ["Flex Fund", "Transfer", "Flex Fund"],
    ["Car Fund", "Transfer", "Car Fund"],
    ["Emergency Fund", "Transfer", "Emergency Fund"]
  ];

  var DEFAULT_ACCOUNTS = [
    "Every day", "Savings", "Flex Fund", "Car Fund", "Emergency Fund", "Cash"
  ];

  // name, percent, destination category name ("" = stays put), destination account name
  var DEFAULT_ALLOCATIONS = [
    ["Everyday spending", 0.6, "", "Every day"],
    ["Savings", 0.2, "Savings", "Savings"],
    ["Flex fund", 0.1, "Flex Fund", "Flex Fund"],
    ["Giving", 0.1, "Giving", "Every day"]
  ];

  function defaults() {
    var accounts = DEFAULT_ACCOUNTS.map(function (n, i) {
      return { id: uid("acc"), name: n, openingBalance: 0, order: i };
    });
    var accId = {};
    accounts.forEach(function (a) { accId[a.name] = a.id; });

    var categories = DEFAULT_CATEGORIES.map(function (c, i) {
      return {
        id: uid("cat"), name: c[0], type: c[1],
        defaultAccountId: accId[c[2]] || "", order: i
      };
    });
    var catId = {};
    categories.forEach(function (c) { catId[c.name] = c.id; });

    var allocations = DEFAULT_ALLOCATIONS.map(function (a, i) {
      return {
        id: uid("alloc"), name: a[0], percent: a[1],
        categoryId: a[2] ? (catId[a[2]] || "") : "",
        accountId: accId[a[3]] || "",
        order: i
      };
    });

    return {
      schema: SCHEMA,
      createdAt: new Date().toISOString(),
      settings: {
        currency: "AUD",
        locale: "en-AU",
        // Fortnight shape: pay lands N days after the period ends,
        // and the period runs `periodLength` days end-to-end.
        daysAfterPeriodEnds: 5,
        periodLength: 11,
        payDay: "Wednesday",
        overtime15: 1.5,
        overtime20: 2,
        superRate: 0.12,
        // Month the financial year starts in (7 = July, as in Australia).
        financialYearStartMonth: 7,
        // Where a processed pay first lands, before allocations move it on.
        pay: {
          accountId: accId["Every day"] || "",
          categoryId: catId["Pay"] || ""
        },
        // Hourly rate history: rate applies from `date` onwards.
        hourlyRates: []
      },
      accounts: accounts,
      categories: categories,
      allocations: allocations,
      income: [],
      transactions: [],
      goals: [],
      tasks: []
    };
  }

  // -------------------------------------
  // Helpers
  // -------------------------------------

  var counter = 0;
  function uid(prefix) {
    counter += 1;
    return (prefix || "id") + "_" +
      Date.now().toString(36) + "_" +
      counter.toString(36) +
      Math.random().toString(36).slice(2, 6);
  }

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function num(v, fallback) {
    var n = typeof v === "string" ? parseFloat(v.replace(/[^0-9.\-]/g, "")) : v;
    return (typeof n === "number" && isFinite(n)) ? n : (fallback || 0);
  }

  function lower(v) { return String(v == null ? "" : v).trim().toLowerCase(); }

  // -------------------------------------
  // State
  // -------------------------------------

  var data = null;
  var listeners = [];
  var storageWorks = true;
  var lastMigration = null;   // set when an import or load upgraded a file

  function probeStorage() {
    try {
      window.localStorage.setItem("__ld_probe", "1");
      window.localStorage.removeItem("__ld_probe");
      return true;
    } catch (e) {
      return false;
    }
  }

  function load() {
    storageWorks = probeStorage();
    if (!storageWorks) { data = defaults(); return data; }

    var raw = null;
    try { raw = window.localStorage.getItem(KEY); } catch (e) { raw = null; }

    if (!raw) { data = defaults(); return data; }

    try {
      var parsed = JSON.parse(raw);
      var wasOld = num(parsed.schema, 1) < SCHEMA;
      data = migrate(parsed);
      if (wasOld) {
        // Keep the pre-upgrade copy for one release in case anything
        // looks wrong; it costs a few KB and it cannot be regenerated.
        try { window.localStorage.setItem(KEY + ".pre-v" + SCHEMA, raw); } catch (e2) {}
        save();
      }
    } catch (e) {
      try { window.localStorage.setItem(KEY + ".corrupt." + Date.now(), raw); } catch (e2) {}
      data = defaults();
    }
    return data;
  }

  function save() {
    if (!storageWorks) return false;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      return false;
    }
  }

  function commit(label) {
    var ok = save();
    listeners.forEach(function (fn) { fn(data, label, ok); });
    return ok;
  }

  function subscribe(fn) { listeners.push(fn); }

  function get() { return data; }

  // -------------------------------------
  // Migration / normalisation
  // -------------------------------------

  /**
   * Accepts any historical shape and returns a complete schema-2 object.
   * Nothing is ever dropped: a name that matches no record causes that
   * account or category to be created, so no transaction is orphaned.
   */
  function migrate(input) {
    var d = (input && typeof input === "object") ? input : {};
    var base = defaults();
    var notes = { createdAccounts: [], createdCategories: [], upgraded: num(d.schema, 1) < SCHEMA };

    // ---- accounts ----
    var accounts = [];
    var accByName = {}, accById = {};

    function addAccount(rec, i) {
      var name = String(rec.name == null ? "" : rec.name).trim();
      if (!name) return null;
      if (accByName[lower(name)]) return accByName[lower(name)];
      var a = {
        id: rec.id || uid("acc"),
        name: name,
        openingBalance: num(rec.openingBalance, 0),
        order: num(rec.order, i)
      };
      accounts.push(a);
      accByName[lower(name)] = a;
      accById[a.id] = a;
      return a;
    }

    var srcAccounts = Array.isArray(d.accounts) && d.accounts.length ? d.accounts : base.accounts;
    srcAccounts.forEach(addAccount);
    if (!accounts.length) base.accounts.forEach(addAccount);

    // Resolve an account reference that may be an id, a name, or missing.
    function accountRef(idValue, nameValue, createIfMissing) {
      if (idValue && accById[idValue]) return idValue;
      var name = nameValue == null ? "" : String(nameValue).trim();
      if (name && accByName[lower(name)]) return accByName[lower(name)].id;
      if (name && createIfMissing) {
        var made = addAccount({ name: name }, accounts.length);
        if (made) { notes.createdAccounts.push(name); return made.id; }
      }
      return "";
    }

    // ---- categories ----
    var categories = [];
    var catByName = {}, catById = {};

    function addCategory(rec, i) {
      var name = String(rec.name == null ? "" : rec.name).trim();
      if (!name) return null;
      if (catByName[lower(name)]) return catByName[lower(name)];
      var type = ["Income", "Expense", "Transfer"].indexOf(rec.type) >= 0 ? rec.type : "Expense";
      var c = {
        id: rec.id || uid("cat"),
        name: name,
        type: type,
        defaultAccountId: "",
        order: num(rec.order, i),
        _rawDefault: rec.defaultAccountId || rec.defaultAccount || ""
      };
      categories.push(c);
      catByName[lower(name)] = c;
      catById[c.id] = c;
      return c;
    }

    var srcCategories = Array.isArray(d.categories) && d.categories.length ? d.categories : base.categories;
    srcCategories.forEach(addCategory);
    if (!categories.length) base.categories.forEach(addCategory);

    // Second pass: category default accounts, now that all accounts exist.
    categories.forEach(function (c) {
      c.defaultAccountId = accountRef(c._rawDefault, c._rawDefault, false);
      delete c._rawDefault;
    });

    function categoryRef(idValue, nameValue, createType) {
      if (idValue && catById[idValue]) return idValue;
      var name = nameValue == null ? "" : String(nameValue).trim();
      if (name && catByName[lower(name)]) return catByName[lower(name)].id;
      if (name && createType) {
        var made = addCategory({ name: name, type: createType }, categories.length);
        if (made) { notes.createdCategories.push(name); return made.id; }
      }
      return "";
    }

    // ---- settings ----
    var settings = mergeSettings(base.settings, d.settings);
    var legacyRouting = (d.settings && d.settings.payRouting) || {};

    settings.pay = {
      accountId: accountRef(
        d.settings && d.settings.pay && d.settings.pay.accountId,
        legacyRouting.incomeAccount, true
      ) || (accounts[0] ? accounts[0].id : ""),
      categoryId: categoryRef(
        d.settings && d.settings.pay && d.settings.pay.categoryId,
        legacyRouting.incomeCategory, "Income"
      )
    };
    delete settings.payRouting;
    delete settings.allocation;

    // ---- allocations ----
    var allocations = [];

    if (Array.isArray(d.allocations) && d.allocations.length) {
      d.allocations.forEach(function (a, i) {
        if (!a) return;
        allocations.push({
          id: a.id || uid("alloc"),
          name: String(a.name || "Allocation").trim() || "Allocation",
          percent: num(a.percent, 0),
          categoryId: categoryRef(a.categoryId, a.category, null),
          accountId: accountRef(a.accountId, a.account, false) || settings.pay.accountId,
          order: num(a.order, i)
        });
      });
    } else if (d.settings && d.settings.allocation) {
      // Schema 1: four fixed slices described by `allocation` + `payRouting`.
      allocations = legacyAllocations(d.settings.allocation, legacyRouting,
                                      settings, accountRef, categoryRef);
    } else {
      allocations = base.allocations.map(function (a) {
        return {
          id: uid("alloc"),
          name: a.name,
          percent: a.percent,
          categoryId: categoryRef(null, nameOfDefaultCategory(base, a.categoryId), null),
          accountId: accountRef(null, nameOfDefaultAccount(base, a.accountId), false) || settings.pay.accountId,
          order: a.order
        };
      });
    }

    // ---- records ----
    var transactions = [];
    (Array.isArray(d.transactions) ? d.transactions : []).forEach(function (t) {
      if (!t) return;
      var catId = categoryRef(t.categoryId, t.category, "Expense");
      var type = catById[catId] ? catById[catId].type : "Expense";
      transactions.push({
        id: t.id || uid("txn"),
        date: t.date || "",
        description: t.description || "",
        categoryId: catId,
        amount: num(t.amount, 0),
        accountId: accountRef(t.accountId, t.account, true),
        fromAccountId: type === "Transfer"
          ? accountRef(t.fromAccountId, t.fromAccount, true)
          : "",
        source: t.source || "manual",
        incomeId: t.incomeId || ""
      });
    });

    var income = [];
    (Array.isArray(d.income) ? d.income : []).forEach(function (r) {
      if (!r) return;
      income.push({
        id: r.id || uid("inc"),
        payDate: r.payDate || "",
        hours: num(r.hours, 0),
        overtimeHours: num(r.overtimeHours, 0),
        rateOverride: (r.rateOverride === "" || r.rateOverride == null) ? null : num(r.rateOverride, 0),
        tax: num(r.tax, 0),
        note: r.note || "",
        processed: !!r.processed
      });
    });

    var goals = [];
    (Array.isArray(d.goals) ? d.goals : []).forEach(function (g) {
      if (!g) return;
      goals.push({
        id: g.id || uid("goal"),
        name: g.name || "Goal",
        linkedAccountId: accountRef(g.linkedAccountId, g.linkedAccount, false),
        targetAmount: num(g.targetAmount, 0),
        targetDate: g.targetDate || ""
      });
    });

    var tasks = [];
    (Array.isArray(d.tasks) ? d.tasks : []).forEach(function (t) {
      if (!t) return;
      var status = ["Not started", "In progress", "Done"].indexOf(t.status) >= 0 ? t.status : "Not started";
      tasks.push({
        id: t.id || uid("task"),
        title: t.title || "Task",
        dueDate: t.dueDate || "",
        status: status,
        notes: t.notes || ""
      });
    });

    lastMigration = notes;

    return {
      schema: SCHEMA,
      createdAt: d.createdAt || base.createdAt,
      settings: settings,
      accounts: accounts,
      categories: categories,
      allocations: allocations,
      income: income,
      transactions: transactions,
      goals: goals,
      tasks: tasks
    };
  }

  // Names are needed to re-resolve the seeded defaults through the same path.
  function nameOfDefaultAccount(base, id) {
    for (var i = 0; i < base.accounts.length; i++) {
      if (base.accounts[i].id === id) return base.accounts[i].name;
    }
    return "";
  }
  function nameOfDefaultCategory(base, id) {
    for (var i = 0; i < base.categories.length; i++) {
      if (base.categories[i].id === id) return base.categories[i].name;
    }
    return "";
  }

  // Turn the old four-slice model into ordinary allocation rows.
  // "everyday" had no transaction of its own — it was simply what was
  // left behind — which is now expressed as "lands in the pay account".
  function legacyAllocations(alloc, routing, settings, accountRef, categoryRef) {
    var rows = [
      {
        name: "Everyday spending",
        percent: num(alloc.everyday, 0),
        categoryId: "",
        accountId: settings.pay.accountId
      },
      {
        name: "Savings",
        percent: num(alloc.savings, 0),
        categoryId: categoryRef(null, routing.savingsCategory, "Transfer"),
        accountId: accountRef(null, routing.savingsAccount, true) || settings.pay.accountId
      },
      {
        name: "Flex fund",
        percent: num(alloc.flex, 0),
        categoryId: categoryRef(null, routing.flexCategory, "Transfer"),
        accountId: accountRef(null, routing.flexAccount, true) || settings.pay.accountId
      },
      {
        name: "Tithe",
        percent: num(alloc.tithe, 0),
        categoryId: categoryRef(null, routing.titheCategory, "Expense"),
        accountId: settings.pay.accountId
      }
    ];

    return rows.map(function (r, i) {
      return {
        id: uid("alloc"), name: r.name, percent: r.percent,
        categoryId: r.categoryId, accountId: r.accountId, order: i
      };
    });
  }

  function mergeSettings(base, incoming) {
    var s = clone(base);
    if (!incoming || typeof incoming !== "object") return s;

    ["currency", "locale", "payDay"].forEach(function (k) {
      if (incoming[k]) s[k] = String(incoming[k]);
    });
    ["daysAfterPeriodEnds", "periodLength", "overtime15", "overtime20",
     "superRate", "financialYearStartMonth"].forEach(function (k) {
      if (incoming[k] != null) s[k] = num(incoming[k], s[k]);
    });

    if (Array.isArray(incoming.hourlyRates)) {
      s.hourlyRates = incoming.hourlyRates
        .filter(function (r) { return r && r.date; })
        .map(function (r) { return { id: r.id || uid("rate"), date: r.date, rate: num(r.rate, 0) }; });
    }
    return s;
  }

  // -------------------------------------
  // Import / export
  // -------------------------------------

  function exportObject() {
    var out = clone(data);
    out.exportedAt = new Date().toISOString();
    out.app = Brand.NAME;
    return out;
  }

  function exportJSON() {
    return JSON.stringify(exportObject(), null, 2);
  }

  // mode: "replace" wipes what is here; "merge" keeps existing rows and
  // adds anything from the file that isn't already present.
  function importObject(incoming, mode) {
    var next = migrate(incoming);

    if (mode === "merge" && data) {
      // Merge on the schema-2 shape so ids line up on both sides.
      var merged = clone(data);
      merged.settings = next.settings;

      var accountIdMap = mergeNamed(merged.accounts, next.accounts);
      var categoryIdMap = mergeNamed(merged.categories, next.categories);

      // Point incoming records at whichever record survived the merge.
      var remapAcc = function (id) { return accountIdMap[id] || id; };
      var remapCat = function (id) { return categoryIdMap[id] || id; };

      next.transactions.forEach(function (t) {
        t.accountId = remapAcc(t.accountId);
        t.fromAccountId = t.fromAccountId ? remapAcc(t.fromAccountId) : "";
        t.categoryId = remapCat(t.categoryId);
      });
      next.goals.forEach(function (g) { g.linkedAccountId = remapAcc(g.linkedAccountId); });

      mergeById(merged.income, next.income);
      mergeById(merged.transactions, next.transactions);
      mergeById(merged.tasks, next.tasks);
      mergeNamed(merged.goals, next.goals);

      next = migrate(merged);
    }

    data = next;
    commit("import");
    return summarise(data);
  }

  function mergeById(target, incoming) {
    var seen = {};
    target.forEach(function (r) { seen[r.id] = true; });
    incoming.forEach(function (r) { if (!seen[r.id]) target.push(r); });
  }

  /**
   * Merge by name, returning a map of incoming id -> surviving id so
   * references in the incoming records can be repointed.
   */
  function mergeNamed(target, incoming) {
    var byName = {}, idMap = {};
    target.forEach(function (r) { byName[lower(r.name)] = r; });
    incoming.forEach(function (r) {
      var existing = byName[lower(r.name)];
      if (existing) {
        idMap[r.id] = existing.id;
      } else {
        target.push(r);
        byName[lower(r.name)] = r;
        idMap[r.id] = r.id;
      }
    });
    return idMap;
  }

  function summarise(d) {
    return {
      accounts: (d.accounts || []).length,
      categories: (d.categories || []).length,
      allocations: (d.allocations || []).length,
      income: (d.income || []).length,
      transactions: (d.transactions || []).length,
      goals: (d.goals || []).length,
      tasks: (d.tasks || []).length
    };
  }

  function resetAll() {
    data = defaults();
    commit("reset");
  }

  function clearRecordsKeepSetup() {
    data.income = [];
    data.transactions = [];
    commit("clear-records");
  }

  /**
   * Replace everything with state that came from the cloud.
   *
   * Committed under the label "remote" so the sync layer can tell this
   * apart from a local edit. Without that distinction, applying an
   * incoming change would look like an outgoing one and be pushed
   * straight back — a loop.
   *
   * It still writes to localStorage, which keeps the offline cache warm
   * and means a later sign-out leaves the last known good data in place.
   */
  function applyRemote(incoming) {
    data = migrate(incoming);
    commit("remote");
    return data;
  }

  // -------------------------------------
  // CRUD (generic over the list collections)
  // -------------------------------------

  var PREFIX = {
    accounts: "acc", categories: "cat", allocations: "alloc", income: "inc",
    transactions: "txn", goals: "goal", tasks: "task"
  };

  var ORDERED = { accounts: true, categories: true, allocations: true };

  function upsert(collection, record) {
    var list = data[collection];
    if (!list) throw new Error("Unknown collection: " + collection);

    if (record.id) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === record.id) {
          list[i] = Object.assign({}, list[i], record);
          commit(collection);
          return list[i];
        }
      }
    }
    record.id = record.id || uid(PREFIX[collection]);
    // Only the collections that are displayed in a fixed order carry one;
    // transactions and pays sort by date, so an order field would just be
    // dead weight on every row.
    if (ORDERED[collection] && record.order == null) record.order = list.length;
    list.push(record);
    commit(collection);
    return record;
  }

  function remove(collection, id) {
    data[collection] = data[collection].filter(function (r) { return r.id !== id; });
    commit(collection);
  }

  function find(collection, id) {
    var list = data[collection] || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  // Is this name already taken in the collection (ignoring `exceptId`)?
  function nameTaken(collection, name, exceptId) {
    return (data[collection] || []).some(function (r) {
      return r.id !== exceptId && lower(r.name) === lower(name);
    });
  }

  // -------------------------------------
  // Preferences (theme etc — kept apart from user data)
  // -------------------------------------

  function getPref(key, fallback) {
    try {
      var p = JSON.parse(window.localStorage.getItem(PREFS_KEY) || "{}");
      return p[key] == null ? fallback : p[key];
    } catch (e) { return fallback; }
  }

  function setPref(key, value) {
    try {
      var p = JSON.parse(window.localStorage.getItem(PREFS_KEY) || "{}");
      p[key] = value;
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(p));
    } catch (e) {}
  }

  function isEmpty() {
    return data.income.length === 0 &&
           data.transactions.length === 0 &&
           data.goals.length === 0 &&
           data.tasks.length === 0;
  }

  return {
    KEY: KEY,
    SCHEMA: SCHEMA,
    load: load,
    get: get,
    commit: commit,
    subscribe: subscribe,
    upsert: upsert,
    remove: remove,
    find: find,
    nameTaken: nameTaken,
    uid: uid,
    num: num,
    clone: clone,
    defaults: defaults,
    migrate: migrate,
    exportJSON: exportJSON,
    exportObject: exportObject,
    importObject: importObject,
    applyRemote: applyRemote,
    summarise: summarise,
    resetAll: resetAll,
    clearRecordsKeepSetup: clearRecordsKeepSetup,
    getPref: getPref,
    setPref: setPref,
    isEmpty: isEmpty,
    lastMigration: function () { return lastMigration; },
    storageAvailable: function () { return storageWorks; }
  };
})();
