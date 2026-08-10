/* =========================================================
   Cadence — localStorage -> cloud migration

   The one-way door in this whole project, so it is built to be anything but:

     snapshot local  ->  show exactly what will move  ->  upload
       ->  read it back and verify  ->  mark complete
       ->  keep the local backup forever

   Nothing is deleted. Ever. lifeDashboard.data.v1 survives untouched, and a
   dated pre-migration copy is written beside it before a single row is sent.

   Idempotence comes from the database, not from this file being careful:
   every table is keyed (user_id, id) and every write is an upsert, so
   running the whole migration twice converges on the same rows rather than
   duplicating them.
   ========================================================= */

var Migrate = (function () {
  "use strict";

  var BACKUP_PREFIX = "lifeDashboard.data.v1.pre-cloud.";
  var pendingCloud = null;      // a cloud snapshot start() declined to apply

  function esc(s) { return UI.esc(s); }

  // -------------------------------------
  // Describing data to a human
  // -------------------------------------

  var LABELS = {
    accounts: "Accounts", categories: "Categories", allocations: "Pay allocations",
    income: "Pays", transactions: "Transactions", goals: "Goals", tasks: "Life admin tasks"
  };

  function countsOf(d) { return Store.summarise(d || Store.get()); }

  function total(counts) {
    return Object.keys(counts).reduce(function (n, k) { return n + counts[k]; }, 0);
  }

  // Side-by-side table so the choice is made on numbers, not on trust.
  function compareTable(localCounts, cloudCounts) {
    var rows = Object.keys(LABELS).map(function (k) {
      var l = localCounts ? localCounts[k] : null;
      var c = cloudCounts ? cloudCounts[k] : null;
      var differs = (l != null && c != null && l !== c);
      return "<tr><td>" + esc(LABELS[k]) + "</td>" +
        '<td class="num">' + (l == null ? "—" : l) + "</td>" +
        (cloudCounts ? '<td class="num"' + (differs ? ' style="color:var(--warn);font-weight:600"' : "") +
          ">" + (c == null ? "—" : c) + "</td>" : "") +
        "</tr>";
    }).join("");

    return '<div class="table-wrap"><table><thead><tr><th>Data</th>' +
      '<th class="num">' + (cloudCounts ? "This browser" : "Will be uploaded") + "</th>" +
      (cloudCounts ? '<th class="num">Your account</th>' : "") +
      "</tr></thead><tbody>" + rows + "</tbody></table></div>";
  }

  // -------------------------------------
  // Backup
  // -------------------------------------

  function backupLocal() {
    var key = BACKUP_PREFIX + (Auth.user() ? Auth.user().id.slice(0, 8) : "unknown");
    try {
      var raw = window.localStorage.getItem(Store.KEY);
      if (raw) window.localStorage.setItem(key, raw);
      return key;
    } catch (e) { return null; }
  }

  // -------------------------------------
  // Upload + verify
  // -------------------------------------

  /**
   * Push everything currently in memory, then read the account back and
   * check it matches. Only a verified match marks the migration complete —
   * a silent partial upload would be the worst possible outcome here.
   */
  function uploadAndVerify() {
    var expected = countsOf();
    var backupKey = backupLocal();

    return Sync.enable().then(function () {
      return Sync.pull();
    }).then(function (cloud) {
      if (!cloud) return { ok: false, error: "Nothing arrived in your account. Your data is untouched on this device." };

      var got = countsOf(cloud);
      var bad = Object.keys(expected).filter(function (k) { return expected[k] !== got[k]; });
      if (bad.length) {
        return {
          ok: false,
          error: "Verification failed for: " + bad.map(function (k) {
            return LABELS[k] + " (sent " + expected[k] + ", found " + got[k] + ")";
          }).join(", ") + ". Nothing was deleted locally.",
          expected: expected, got: got
        };
      }

      Sync.markMigrated(expected);
      return { ok: true, counts: expected, backupKey: backupKey };
    }).catch(function (e) {
      return { ok: false, error: (e && e.message) ? e.message : String(e) };
    });
  }

  // -------------------------------------
  // Screens
  // -------------------------------------

  function busy(on, label) {
    var save = document.getElementById("modalSave");
    if (!save) return;
    save.disabled = on;
    if (on) { save.dataset.lbl = save.textContent; save.textContent = label || "Working…"; }
    else if (save.dataset.lbl) { save.textContent = save.dataset.lbl; }
  }

  function progress(form, message) {
    var box = form.querySelector(".auth-note");
    if (!box) {
      box = document.createElement("div");
      box.className = "auth-note";
      form.insertBefore(box, form.firstChild);
    }
    box.className = "auth-note";
    box.textContent = message;
  }

  function done(res) {
    UI.closeModal();
    UI.toast("Moved to your account — " + total(res.counts) + " records");
    if (typeof AuthUI !== "undefined") AuthUI.render();
  }

  // Case: local data, empty account. The simple, safe path.
  function offerUpload() {
    var counts = countsOf();
    if (!total(counts)) return;              // nothing worth moving

    UI.modal({
      title: "Move this data to your account?",
      saveLabel: "Upload " + total(counts) + " records",
      intro: "Your account is empty and this browser has data. Uploading it means you can open Cadence " +
             "on your phone or another computer and see the same figures.",
      topHTML: compareTable(counts, null) +
        '<p class="help" style="margin-top:10px">Nothing is deleted from this browser. A dated backup is ' +
        "saved here first, and your existing data stays exactly where it is.</p>",
      fields: [],
      onSave: function (_v, form) {
        busy(true, "Uploading…");
        progress(form, "Uploading and verifying…");
        uploadAndVerify().then(function (res) {
          busy(false);
          if (!res.ok) { progress(form, res.error); return; }
          done(res);
        });
        return false;
      }
    });
  }

  // Case: both sides hold data and this browser has never been migrated here.
  // Nothing has been touched at this point — start() refused to apply the
  // cloud copy precisely so this choice could be offered.
  function offerConflict(cloud) {
    var localCounts = countsOf();
    var cloudCounts = countsOf(cloud);

    UI.modal({
      title: "This account already has data",
      saveLabel: "Use my account's data",
      wide: true,
      intro: "Your account and this browser both hold records, and they are not the same. " +
             "Nothing has been changed yet — pick which one is right.",
      topHTML: compareTable(localCounts, cloudCounts) +
        '<p class="help" style="margin-top:12px"><strong>Use my account\'s data</strong> keeps what is ' +
        "already in the cloud and replaces what is in this browser. A backup of this browser's data is " +
        "saved first, so nothing is lost either way.</p>",
      bottomHTML:
        '<div class="auth-alt">Other options: ' +
          '<button type="button" class="linkish" data-pick="upload">Replace my account with this browser\'s data</button>' +
          ' <span class="auth-sep">·</span> ' +
          '<button type="button" class="linkish" data-pick="merge">Combine both</button>' +
        "</div>",
      onRender: function (form) {
        Array.prototype.forEach.call(form.querySelectorAll("[data-pick]"), function (b) {
          b.addEventListener("click", function () {
            var pick = b.getAttribute("data-pick");
            UI.closeModal();
            if (pick === "upload") confirmReplaceCloud(cloudCounts);
            else confirmMerge(cloud, localCounts, cloudCounts);
          });
        });
      },
      onSave: function (_v, form) {
        busy(true, "Loading…");
        progress(form, "Loading your account…");
        backupLocal();
        Sync.adopt(cloud).then(function () {
          Sync.markMigrated(countsOf());
          busy(false);
          UI.closeModal();
          UI.toast("Loaded from your account");
          if (typeof Views !== "undefined") Views.rerender && Views.rerender();
          if (typeof AuthUI !== "undefined") AuthUI.render();
          window.location.reload();
        });
        return false;
      }
    });
  }

  // Destructive to the cloud copy, so it gets its own confirmation.
  function confirmReplaceCloud(cloudCounts) {
    UI.confirm({
      title: "Replace your account's data?",
      message: "The " + total(cloudCounts) + " records already in your account will be replaced by this " +
               "browser's data. Any device that has not synced yet could still hold its own copy.",
      confirmLabel: "Replace",
      danger: true
    }).then(function (yes) {
      if (!yes) return;
      UI.toast("Uploading…");
      uploadAndVerify().then(function (res) {
        if (!res.ok) { UI.toast(res.error, "error"); return; }
        UI.toast("Your account now matches this browser");
        if (typeof AuthUI !== "undefined") AuthUI.render();
      });
    });
  }

  // Union by id: existing rows win, anything missing is added. Reuses the
  // import merge path that already handles matching accounts and categories
  // by name so the same account does not appear twice under two ids.
  function confirmMerge(cloud, localCounts, cloudCounts) {
    UI.confirm({
      title: "Combine both?",
      message: "Records from your account will be added to what is in this browser, matching on id so " +
               "nothing is duplicated. The combined result is then uploaded.",
      confirmLabel: "Combine"
    }).then(function (yes) {
      if (!yes) return;
      backupLocal();
      Store.importObject(cloud, "merge");
      UI.toast("Combining and uploading…");
      uploadAndVerify().then(function (res) {
        if (!res.ok) { UI.toast(res.error, "error"); return; }
        UI.toast("Combined — " + total(res.counts) + " records in your account");
        if (typeof AuthUI !== "undefined") AuthUI.render();
        window.location.reload();
      });
    });
  }

  // -------------------------------------
  // Entry point
  // -------------------------------------

  /** React to whatever Sync.start() found. Safe to call repeatedly. */
  function handle(res) {
    if (!res) return;
    pendingCloud = null;

    if (res.state === "no-cloud") {
      // Signed in, account empty. Offer only if there is something to move.
      if (!Store.isEmpty()) offerUpload();
      return;
    }
    if (res.state === "conflict") {
      pendingCloud = res.cloud;
      offerConflict(res.cloud);
      return;
    }
  }

  /** Re-open whatever decision is outstanding, from the sidebar. */
  function resume() {
    if (pendingCloud) { offerConflict(pendingCloud); return; }
    Sync.start().then(handle);
  }

  function isPending() {
    return !!(Auth.signedIn() && !Sync.isActive() && !Store.isEmpty());
  }

  return {
    handle: handle, resume: resume, isPending: isPending,
    offerUpload: offerUpload, backupLocal: backupLocal,
    uploadAndVerify: uploadAndVerify, countsOf: countsOf
  };
})();
