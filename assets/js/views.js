/* =========================================================
   Cadence — views
   One function per screen. Each renders into the main
   container and wires up its own events.

   Records carry ids; names are resolved here at render time.
   ========================================================= */

var Views = (function () {
  "use strict";

  // View-local UI state (filters, selected month). Not persisted.
  var ui = {
    dashRange: { preset: "month", anchor: null },
    adminMonth: null,
    txnMonth: "all",
    txnType: "all",
    txnCategory: "all",
    txnAccount: "all",
    txnSearch: "",
    incomeShow: "all",
    bankImportSession: null   // { step, fileName, parsed, mapping, proposals } while a bank import is in progress
  };

  var D = function () { return Store.get(); };
  var money = function (v, opts) { return Calc.money(v, D().settings, opts); };
  var esc = UI.esc;

  var rerender = function () {};
  function setRerender(fn) { rerender = fn; }

  // render() deliberately scrolls to top on every call — correct when
  // switching pages, wrong when the "page" hasn't changed and the user
  // just ticked a box partway down a long list. Used by anything that
  // rerenders in place rather than navigating.
  //
  // Restoring on a timeout rather than requestAnimationFrame: render()
  // resets scroll both synchronously and again on its own next frame,
  // and a browser is free to defer rAF indefinitely for a tab that is
  // not the visible, focused one (spec-compliant background throttling,
  // not just a quirk of any one browser) — a timeout still fires there.
  function rerenderKeepingScroll() {
    var y = window.scrollY;
    rerender();
    setTimeout(function () { window.scrollTo(0, y); }, 0);
    setTimeout(function () { window.scrollTo(0, y); }, 60);
  }

  // -------------------------------------
  // Shared bits
  // -------------------------------------

  function accountOptions(includeBlank) {
    var list = D().accounts.map(function (a) { return { value: a.id, label: a.name }; });
    return includeBlank ? [{ value: "", label: "—" }].concat(list) : list;
  }

  function categoryOptions(type) {
    return D().categories
      .filter(function (c) { return !type || c.type === type; })
      .map(function (c) { return { value: c.id, label: c.name + " · " + c.type }; });
  }

  function pageHead(title, sub, actions) {
    return '<div class="page-head"><div><h1>' + esc(title) + "</h1>" +
      (sub ? '<div class="sub">' + esc(sub) + "</div>" : "") + "</div>" +
      (actions ? '<div class="actions">' + actions + "</div>" : "") + "</div>";
  }

  function monthOptions() {
    return Calc.monthsWithData(D()).map(function (m) {
      var d = Calc.parseDate(m + "-01");
      return { value: m, label: d.toLocaleDateString(undefined, { month: "long", year: "numeric" }) };
    });
  }

  function on(root, selector, event, handler) {
    Array.prototype.forEach.call(root.querySelectorAll(selector), function (el) {
      el.addEventListener(event, handler);
    });
  }

  // Delegated click handling for [data-act] buttons.
  function actions(root, map) {
    root.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-act]");
      if (!btn || !root.contains(btn)) return;
      var fn = map[btn.getAttribute("data-act")];
      if (fn) { e.preventDefault(); fn(btn.getAttribute("data-id"), btn); }
    });
  }

  function selectHTML(id, options, value, extra) {
    return "<select id=\"" + id + "\"" + (extra || "") + ">" +
      options.map(function (o) {
        var v = (typeof o === "object") ? o.value : o;
        var l = (typeof o === "object") ? o.label : o;
        return '<option value="' + UI.attr(v) + '"' +
          (String(v) === String(value) ? " selected" : "") + ">" + esc(l) + "</option>";
      }).join("") + "</select>";
  }

  // A compact stacked bar summarising however many allocations exist.
  function stackBar(segments, title) {
    if (!segments.length) return '<span class="muted">—</span>';
    var inner = segments.map(function (s, i) {
      return '<span style="width:' + (s.fraction * 100).toFixed(2) + "%;background:" +
        Charts.seriesColour(i) + '"></span>';
    }).join("");
    return '<span class="stack-bar" title="' + UI.attr(title || "") + '">' + inner + "</span>";
  }

  // =====================================================
  // Dashboard
  // =====================================================

  function dashboard(root) {
    var data = D();
    var months = Calc.monthsWithData(data);
    if (!ui.dashRange.anchor) {
      // Open on the newest period that actually has transactions, so the
      // dashboard is not blank just because the current one is quiet.
      var withData = months.filter(function (m) {
        return data.transactions.some(function (t) { return Calc.monthKey(t.date) === m; });
      });
      ui.dashRange.anchor = (withData[0] || months[0] || Calc.monthKey(Calc.today())) + "-01";
    }

    var bounds = Calc.rangeFor(data, ui.dashRange.preset, ui.dashRange.anchor);
    var flows = Calc.flowTotals(data, bounds.from, bounds.to);
    var balances = Calc.accountBalances(data);
    var worth = balances.reduce(function (s, a) { return s + a.balance; }, 0);
    var fy = Calc.financialYear(Calc.today(), data.settings.financialYearStartMonth);
    var work = Calc.workTotals(data, fy.from, fy.to);
    var spend = Calc.spendingByCategory(data, bounds.from, bounds.to);
    var goals = Calc.allGoals(data);
    var tasks = Calc.upcomingTasks(data, 45);
    var pays = Calc.allPayRows(data);
    var lastPay = pays.filter(function (p) { return p.processed; })[0] || pays[0] || null;
    var unprocessed = data.income.filter(function (r) { return !r.processed && r.payDate; }).length;

    var html = "";

    html += pageHead("Dashboard", "A read-only snapshot. Everything here is calculated from your entries.",
      rangeControlHTML(data, bounds));

    // First run: a checklist beats an empty screen.
    var steps = Calc.setupSteps(data);
    var doneCount = steps.filter(function (s) { return s.done; }).length;
    if (doneCount < steps.length) {
      html += '<div class="card onboarding"><h2>Getting started</h2>' +
        '<p class="onboard-lede">' + doneCount + " of " + steps.length +
        " done. Work through these and the dashboard fills itself in.</p>" +
        UI.bar(doneCount / steps.length, doneCount === steps.length) +
        '<ol class="checklist">';
      steps.forEach(function (s) {
        html += '<li class="' + (s.done ? "done" : "") + '">' +
          '<span class="tick" aria-hidden="true">' + (s.done ? Icons.get("check") : "") + "</span>" +
          '<span class="ck-body"><a href="' + s.route + '">' + esc(s.label) + "</a>" +
          '<span class="ck-hint">' + esc(s.hint) + "</span></span></li>";
      });
      html += "</ol>";
      if (Store.isEmpty()) {
        html += '<p class="card-note">In a hurry? <a href="#/data">Load the demo data</a> to see ' +
          "a filled-in dashboard first.</p>";
      }
      html += "</div>";
    }

    if (unprocessed > 0) {
      html += '<div class="banner">' + Icons.get("zap") + '<div><strong>' + unprocessed + " pay" + (unprocessed > 1 ? "s" : "") +
        " ready to process.</strong> Processing splits the net pay across your accounts.</div>" +
        '<a class="btn primary" href="#/income">Go to Income</a></div>';
    }

    // Financial snapshot
    html += '<div class="grid quad" style="margin-bottom:16px">';
    balances.slice(0, 3).forEach(function (a) {
      html += UI.stat(a.name, money(a.balance), { tone: a.balance < 0 ? "neg" : "" });
    });
    html += UI.stat("Net worth", money(worth), {
      tone: worth < 0 ? "neg" : "pos", hint: balances.length + " accounts"
    });
    html += "</div>";

    html += '<div class="grid cols-2">';

    // Money this month
    html += '<div class="card"><h2>' + esc(bounds.label) + "</h2>" +
      '<div class="grid stats">' +
      UI.stat("Income", money(flows.income), { tone: "pos", tile: false }) +
      UI.stat("Expenses", money(flows.expense), { tone: "neg", tile: false }) +
      UI.stat("Net saved", money(flows.net), { tone: flows.net < 0 ? "neg" : "pos", tile: false }) +
      "</div>" +
      '<div style="margin-top:16px">' +
      '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px">' +
      "<span>Savings rate</span><strong>" + Calc.percent(flows.savingsRate, 0) + "</strong></div>" +
      UI.bar(flows.savingsRate, true) + "</div>" +
      '<p class="card-note">Transfers between your own accounts are excluded from these totals.</p>' +
      "</div>";

    // Spending breakdown
    html += '<div class="card"><h2>Spending by category</h2>';
    if (!spend.length) {
      html += '<p class="muted" style="font-size:13.5px">No expenses recorded this month.</p>';
    } else {
      var top = spend[0].total || 1;
      var totalSpend = spend.reduce(function (s, r) { return s + r.total; }, 0);
      html += '<div class="cat-list">';
      spend.slice(0, 9).forEach(function (r) {
        html += '<div class="cat-row"><span class="n">' + esc(r.category) + "</span>" +
          '<span class="v">' + money(r.total) + "</span>" + UI.bar(r.total / top) + "</div>";
      });
      html += "</div>";
      html += '<p class="card-note">Total: <strong>' + money(totalSpend) + "</strong> across " +
        spend.length + " categories in " + esc(bounds.label.toLowerCase()) + ".</p>";
    }
    html += "</div>";

    // Goals
    html += '<div class="card"><h2>Goals</h2>';
    if (!goals.length) {
      html += '<p class="muted" style="font-size:13.5px">No goals yet — <a href="#/goals">add one</a>.</p>';
    } else {
      goals.slice(0, 4).forEach(function (g) {
        html += '<div class="goal-row"><div class="goal-top"><span class="name">' + esc(g.name) + "</span>" +
          (g.complete ? '<span class="pill done">Reached</span>'
            : g.overdue ? '<span class="pill over">Past due</span>' : "") +
          '<span class="pct">' + money(g.current, { whole: true }) + " / " +
          money(g.target, { whole: true }) + "</span></div>" +
          UI.bar(g.progress, g.complete) +
          '<div class="goal-meta"><span>' + Calc.percent(g.progress, 0) + " there</span>" +
          (g.remaining > 0 ? "<span>" + money(g.remaining, { whole: true }) + " to go</span>" : "") +
          (g.monthsRemaining != null && g.monthsRemaining > 0 && g.remaining > 0
            ? "<span>" + money(g.monthlyNeeded, { whole: true }) + "/month needed</span>" : "") +
          "</div></div>";
      });
    }
    html += "</div>";

    // Work snapshot
    html += '<div class="card"><h2>Work snapshot · financial year to date</h2>' +
      '<div class="grid stats">' +
      UI.stat("Gross", money(work.gross, { whole: true }), { tile: false }) +
      UI.stat("Net", money(work.net, { whole: true }), { tile: false }) +
      UI.stat("Tax paid", money(work.tax, { whole: true }), { tile: false }) +
      UI.stat("Super", money(work.superAmt, { whole: true }), { tile: false }) +
      UI.stat("Hours", work.hours.toFixed(1), { tile: false }) +
      UI.stat("Pays", String(work.pays), { tile: false }) +
      "</div>" +
      '<p class="card-note">' + Calc.dateLabel(fy.from) + " – " + Calc.dateLabel(fy.to) + "</p></div>";

    // Latest pay
    html += '<div class="card"><h2>Latest pay</h2>';
    if (!lastPay) {
      html += '<p class="muted" style="font-size:13.5px">No pays recorded — ' +
        '<a href="#/income">add your first</a>.</p>';
    } else {
      html += '<div class="grid stats">' +
        UI.stat("Net pay", money(lastPay.net), { tone: "pos", tile: false }) +
        UI.stat("Gross", money(lastPay.gross), { tile: false }) +
        UI.stat("Super", money(lastPay.superAmt), { tile: false }) +
        "</div>";
      if (lastPay.allocations.length) {
        html += '<div class="alloc-mini">';
        lastPay.allocations.forEach(function (a, i) {
          if (!a.amount) return;
          html += '<div class="alloc-mini-row">' +
            '<span class="legend-dot" style="background:' + Charts.seriesColour(i) + '"></span>' +
            '<span class="n">' + esc(a.name) + "</span>" +
            '<span class="v">' + money(a.amount) + "</span></div>";
        });
        html += "</div>";
      }
      html += '<p class="card-note">Paid ' + Calc.dateLabel(lastPay.payDate) + " · " +
        (lastPay.processed ? "processed into transactions" : "not processed yet") + "</p>";
    }
    html += "</div>";

    // Upcoming
    html += '<div class="card"><h2>Upcoming responsibilities</h2>';
    if (!tasks.length) {
      html += '<p class="muted" style="font-size:13.5px">Nothing due — ' +
        '<a href="#/admin">add a reminder</a>.</p>';
    } else {
      html += '<div class="table-wrap"><table><tbody>';
      tasks.slice(0, 6).forEach(function (t) {
        html += '<tr><td class="wrap">' + esc(t.title) + "</td>" +
          '<td class="num">' + (t.dueDate ? Calc.shortDate(t.dueDate) : "—") + "</td>" +
          '<td class="num">' + (t.overdue
            ? '<span class="pill over">Overdue</span>'
            : t.daysAway == null ? '<span class="pill muted">No date</span>'
            : '<span class="pill ' + (t.daysAway <= 7 ? "ready" : "muted") + '">' +
              (t.daysAway === 0 ? "Today" : "in " + t.daysAway + "d") + "</span>") + "</td></tr>";
      });
      html += "</tbody></table></div>";
    }
    html += "</div>";

    html += "</div>"; // grid

    root.innerHTML = html;

    wireRangeControl(root, data, bounds);
  }

  // ---------- dashboard range control ----------

  function rangeControlHTML(data, range) {
    var tabs = Calc.RANGE_PRESETS.map(function (p) {
      var on = p.id === range.preset;
      return '<button type="button" class="seg' + (on ? " on" : "") +
        '" data-range-preset="' + p.id + '" aria-pressed="' + on + '">' +
        esc(p.label) + "</button>";
    }).join("");

    var back = Calc.hasDataBeyond(data, range, -1);
    var fwd = Calc.hasDataBeyond(data, range, 1);

    var stepper = range.navigable
      ? '<div class="range-step">' +
          '<button type="button" class="icon-btn" data-range-shift="-1" aria-label="Previous ' +
            esc(range.sub.toLowerCase()) + '"' + (back ? "" : " disabled") + ">" +
            Icons.get("chevronLeft") + "</button>" +
          '<span class="range-label"><strong>' + esc(range.label) + "</strong>" +
            '<span class="range-sub">' + esc(range.sub) + "</span></span>" +
          '<button type="button" class="icon-btn" data-range-shift="1" aria-label="Next ' +
            esc(range.sub.toLowerCase()) + '"' + (fwd ? "" : " disabled") + ">" +
            Icons.get("chevronRight") + "</button>" +
        "</div>"
      : '<div class="range-step"><span class="range-label"><strong>' + esc(range.label) +
        "</strong><span class=\"range-sub\">" + esc(range.sub) + "</span></span></div>";

    return '<div class="range-control">' +
      '<div class="seg-group" role="group" aria-label="Time range">' + tabs + "</div>" +
      stepper + "</div>";
  }

  function wireRangeControl(root, data, range) {
    on(root, "[data-range-preset]", "click", function () {
      var next = this.getAttribute("data-range-preset");
      if (next === ui.dashRange.preset) return;
      // Keep looking at roughly the same point in time when switching.
      ui.dashRange = { preset: next, anchor: range.from || Calc.today() };
      rerender();
    });

    on(root, "[data-range-shift]", "click", function () {
      if (this.disabled) return;
      var delta = Store.num(this.getAttribute("data-range-shift"), 0);
      ui.dashRange.anchor = Calc.shiftRange(data, ui.dashRange.preset, range.anchor, delta);
      rerender();
    });
  }

  // =====================================================
  // Income Tracker
  // =====================================================

  function incomeView(root) {
    var data = D();
    var rows = Calc.allPayRows(data);
    var filtered = rows.filter(function (r) {
      if (ui.incomeShow === "pending") return !r.processed;
      if (ui.incomeShow === "processed") return r.processed;
      return true;
    });

    var html = pageHead("Income Tracker",
      "One row per pay. Gross, tax, super and your allocations are worked out for you.",
      '<button class="btn primary" data-act="add-pay">' + Icons.get("plus") + ' Add pay</button>');

    if (!data.settings.hourlyRates.length) {
      html += '<div class="banner">' + Icons.get("setup") + '<div><strong>No hourly rate set yet.</strong> Add your rate in Setup ' +
        "and every pay prices itself automatically. You can also type a rate on any single pay.</div>" +
        '<a class="btn" href="#/setup">Open Setup</a></div>';
    }

    html += '<div class="toolbar">' +
      selectHTML("incFilter", [
        { value: "all", label: "All pays" },
        { value: "pending", label: "Not processed" },
        { value: "processed", label: "Processed" }
      ], ui.incomeShow, ' aria-label="Filter pays"') +
      '<span class="muted">' + filtered.length + " of " + rows.length + " shown</span></div>";

    if (!rows.length) {
      html += UI.empty("No pays yet",
        "Add a pay period and the app fills in gross, net, super and where each dollar goes.",
        '<button class="btn primary" data-act="add-pay">Add your first pay</button>');
    } else {
      html += '<div class="card" style="padding:6px"><div class="table-wrap">' +
        '<table class="sticky-actions stack-mobile"><thead><tr>' +
        "<th>Pay date</th><th>Period</th><th class=\"num\">Rate</th><th class=\"num\">Hours</th>" +
        "<th class=\"num\">OT</th><th class=\"num\">Gross</th><th class=\"num\">Tax</th>" +
        "<th class=\"num\">Net</th><th class=\"num\">Super</th><th>Split</th><th>Status</th><th></th>" +
        "</tr></thead><tbody>";

      filtered.forEach(function (p) {
        var segments = p.allocations
          .filter(function (a) { return a.percent > 0; })
          .map(function (a) { return { fraction: a.percent, label: a.name }; });
        var tip = p.allocations.map(function (a) {
          return a.name + ": " + money(a.amount) + " (" + Calc.percent(a.percent, 0) + ")";
        }).join("\n");

        html += "<tr>" +
          '<td class="nowrap" data-label="Pay date">' + Calc.dateLabel(p.payDate) + "</td>" +
          '<td class="nowrap muted" data-label="Period">' + Calc.shortDate(p.periodStart) + " – " +
            Calc.shortDate(p.periodEnd) + "</td>" +
          '<td class="num" data-label="Rate">' + money(p.rate) + (p.rateIsOverride ? " *" : "") + "</td>" +
          '<td class="num" data-label="Hours">' + p.hours.toFixed(2) + "</td>" +
          '<td class="num" data-label="OT">' + (p.overtimeHours ? p.overtimeHours.toFixed(2) : "—") + "</td>" +
          '<td class="num" data-label="Gross">' + money(p.gross) + "</td>" +
          '<td class="num" data-label="Tax">' + money(p.tax) + "</td>" +
          '<td class="num" data-label="Net"><strong>' + money(p.net) + "</strong></td>" +
          '<td class="num muted" data-label="Super">' + money(p.superAmt) + "</td>" +
          '<td data-label="Split">' + stackBar(segments, tip) + "</td>" +
          '<td data-label="Status">' + (p.processed
            ? '<span class="pill done">Processed</span>'
            : '<span class="pill ready">Ready</span>') +
            (!p.balanced ? ' <span class="pill over" title="Your allocations do not add up to 100%">Check</span>' : "") +
          "</td>" +
          '<td class="actions-cell">' +
            (p.processed
              ? '<button class="btn sm" data-act="unprocess" data-id="' + p.id + '">Undo</button>'
              : '<button class="btn sm primary" data-act="process" data-id="' + p.id + '">Process</button>') +
            ' <button class="btn sm" data-act="edit-pay" data-id="' + p.id + '">Edit</button>' +
            ' <button class="btn sm danger icon-only" data-act="del-pay" data-id="' + p.id + '" aria-label="Delete pay">' +
            Icons.get("trash") + '</button>' +
          "</td></tr>";
      });

      html += "</tbody></table></div></div>";
      html += '<p class="card-note">Hover the split bar to see the breakdown. ' +
        "* rate typed in by hand rather than taken from your rate history. " +
        '"Process" writes the pay into Transactions; "Undo" removes exactly those transactions again.</p>';
    }

    root.innerHTML = html;

    var f = root.querySelector("#incFilter");
    if (f) f.addEventListener("change", function () { ui.incomeShow = this.value; rerender(); });

    actions(root, {
      "add-pay": function () { payModal(null); },
      "edit-pay": function (id) { payModal(Store.find("income", id)); },
      "del-pay": function (id) { deletePay(id); },
      "process": function (id) { processPay(id); },
      "unprocess": function (id) { unprocessPay(id); }
    });
  }

  function payModal(row) {
    var data = D();
    var editing = !!row;
    var r = row || {
      payDate: nextPayDateGuess(), hours: "", overtimeHours: "",
      rateOverride: "", tax: "", note: "", processed: false
    };

    UI.modal({
      title: editing ? "Edit pay" : "Add pay",
      saveLabel: editing ? "Save changes" : "Add pay",
      fields: [
        { name: "payDate", label: "Pay date", type: "date", value: r.payDate, required: true,
          help: "The day the money lands. The pay period is worked back from this." },
        { name: "hours", label: "Ordinary hours", type: "number", step: "0.01", min: 0,
          value: r.hours, half: true },
        { name: "overtimeHours", label: "Overtime hours (×" + data.settings.overtime15 + ")",
          type: "number", step: "0.01", min: 0, value: r.overtimeHours, half: true },
        { name: "rateOverride", label: "Hourly rate override", type: "number", step: "0.01", min: 0,
          value: r.rateOverride == null ? "" : r.rateOverride,
          placeholder: "Auto: " + money(Calc.rateFor(data, r.payDate || Calc.today())),
          help: "Leave blank to use your rate history from Setup." },
        { name: "tax", label: "Tax withheld", type: "number", step: "0.01", min: 0, value: r.tax },
        { name: "note", label: "Note", type: "text", value: r.note, placeholder: "Optional" }
      ],
      topHTML: '<div class="modal-readout" id="payPreview"></div>',
      onRender: function (form) {
        function cell(k, v) {
          return '<div><span class="k">' + esc(k) + '</span><span class="v">' + esc(v) + "</span></div>";
        }
        function refresh() {
          var v = UI.readForm(form);
          var preview = Calc.payRow(data, {
            id: r.id, payDate: v.payDate, hours: v.hours, overtimeHours: v.overtimeHours,
            rateOverride: v.rateOverride === "" ? null : v.rateOverride, tax: v.tax
          });
          var out =
            cell("Rate", money(preview.rate)) +
            cell("Gross", money(preview.gross)) +
            cell("Net", money(preview.net)) +
            cell("Super", money(preview.superAmt));
          preview.allocations.forEach(function (a) {
            out += cell(a.name + " · " + Calc.percent(a.percent, 0), money(a.amount));
          });
          out += cell("Period", preview.periodStart
            ? Calc.shortDate(preview.periodStart) + " – " + Calc.shortDate(preview.periodEnd) : "—");
          form.querySelector("#payPreview").innerHTML = out;
        }
        form.addEventListener("input", refresh);
        form.addEventListener("change", refresh);
        refresh();
      },
      onSave: function (v, form) {
        if (!v.payDate) return UI.setFieldError(form, "payDate", "Pick the date this pay landed.");
        if (Store.num(v.hours, 0) < 0) return UI.setFieldError(form, "hours", "Hours cannot be negative.");
        if (Store.num(v.tax, 0) < 0) return UI.setFieldError(form, "tax", "Tax cannot be negative.");

        Store.upsert("income", {
          id: r.id,
          payDate: v.payDate,
          hours: Store.num(v.hours, 0),
          overtimeHours: Store.num(v.overtimeHours, 0),
          rateOverride: v.rateOverride === "" ? null : Store.num(v.rateOverride, 0),
          tax: Store.num(v.tax, 0),
          note: v.note || "",
          processed: !!r.processed
        });
        UI.toast(editing ? "Pay updated" : "Pay added");
        rerender();
      }
    });
  }

  // Suggest the next pay date: a fortnight after the most recent one.
  function nextPayDateGuess() {
    var dates = D().income.map(function (r) { return r.payDate; }).filter(Boolean).sort();
    if (!dates.length) return Calc.today();
    return Calc.addDays(dates[dates.length - 1], 14);
  }

  function processPay(id) {
    var row = Store.find("income", id);
    if (!row) return;
    var data = D();
    var txns = Calc.payTransactions(data, row);
    var p = Calc.payRow(data, row);

    if (!txns.length) {
      UI.toast("Nothing to process — this pay has no net amount", "error");
      return;
    }

    var listHTML = '<div class="table-wrap"><table><thead><tr><th>Description</th><th>Category</th>' +
      '<th class="num">Amount</th><th>Account</th></tr></thead><tbody>' +
      txns.map(function (t) {
        var where = t.fromAccountId
          ? Calc.accountName(data, t.fromAccountId) + " → " + Calc.accountName(data, t.accountId)
          : Calc.accountName(data, t.accountId);
        return "<tr><td>" + esc(t.description) + "</td><td>" +
          esc(Calc.categoryName(data, t.categoryId)) + "</td>" +
          '<td class="num">' + money(t.amount) + "</td><td>" + esc(where) + "</td></tr>";
      }).join("") + "</tbody></table></div>";

    var stays = p.allocations.filter(function (a) {
      return a.amount && (!a.categoryId ||
        (Calc.categoryType(data, a.categoryId) === "Transfer" && a.accountId === data.settings.pay.accountId));
    });

    UI.modal({
      title: "Process pay · " + Calc.dateLabel(row.payDate),
      saveLabel: "Create " + txns.length + " transactions",
      wide: true,
      topHTML: '<p style="margin-bottom:12px">Net pay of <strong>' + money(p.net) +
        "</strong> will be split like this:</p>" + listHTML +
        (stays.length
          ? '<p class="help" style="margin-top:10px">' +
            stays.map(function (a) { return esc(a.name) + " (" + money(a.amount) + ")"; }).join(", ") +
            " stay" + (stays.length === 1 ? "s" : "") + " in " +
            esc(Calc.accountName(data, data.settings.pay.accountId)) +
            ", so no transaction is needed.</p>"
          : "") +
        (!p.balanced
          ? '<div class="banner" style="margin:12px 0 0">' + Icons.get("alert") + '<div>Your allocations add up to <strong>' +
            Calc.percent(p.percentTotal, 1) + "</strong>, not 100%. Processing still works, but the split " +
            "will not match your net pay. <a href=\"#/setup\">Fix in Setup</a></div></div>"
          : "") +
        '<p class="help" style="margin-top:12px">You can undo this later, which removes exactly ' +
        "these transactions.</p>",
      fields: [],
      onSave: function () {
        txns.forEach(function (t) { Store.upsert("transactions", t); });
        Store.upsert("income", { id: row.id, processed: true });
        UI.toast(txns.length + " transactions created");
        rerender();
      }
    });
  }

  function unprocessPay(id) {
    var linked = D().transactions.filter(function (t) { return t.incomeId === id; });
    UI.confirm({
      title: "Undo processing?",
      message: "This removes the " + linked.length + " transaction" + (linked.length === 1 ? "" : "s") +
        " created from this pay. Anything you added by hand is left alone.",
      confirmLabel: "Remove " + linked.length,
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      var data = D();
      data.transactions = data.transactions.filter(function (t) { return t.incomeId !== id; });
      Store.commit("transactions");
      Store.upsert("income", { id: id, processed: false });
      UI.toast("Processing undone");
      rerender();
    });
  }

  function deletePay(id) {
    var linked = D().transactions.filter(function (t) { return t.incomeId === id; }).length;
    UI.confirm({
      title: "Delete this pay?",
      message: linked
        ? "The " + linked + " transactions created from it will be deleted too."
        : "This pay row will be removed.",
      confirmLabel: "Delete",
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      var data = D();
      data.transactions = data.transactions.filter(function (t) { return t.incomeId !== id; });
      data.income = data.income.filter(function (r) { return r.id !== id; });
      Store.commit("income");
      UI.toast("Pay deleted");
      rerender();
    });
  }

  // =====================================================
  // Transactions
  // =====================================================

  function transactionsView(root) {
    var data = D();

    var rows = data.transactions.slice().sort(function (a, b) {
      if (a.date === b.date) return (a.id < b.id) ? 1 : -1;
      return a.date < b.date ? 1 : -1;
    });

    var search = ui.txnSearch.trim().toLowerCase();
    var filtered = rows.filter(function (t) {
      if (ui.txnMonth !== "all" && Calc.monthKey(t.date) !== ui.txnMonth) return false;
      if (ui.txnType !== "all" && Calc.categoryType(data, t.categoryId) !== ui.txnType) return false;
      if (ui.txnCategory !== "all" && t.categoryId !== ui.txnCategory) return false;
      if (ui.txnAccount !== "all" && t.accountId !== ui.txnAccount &&
          t.fromAccountId !== ui.txnAccount) return false;
      if (search) {
        var hay = (t.description + " " + Calc.categoryName(data, t.categoryId) + " " +
                   Calc.accountName(data, t.accountId)).toLowerCase();
        if (hay.indexOf(search) < 0) return false;
      }
      return true;
    });

    var sums = filtered.reduce(function (acc, t) {
      var type = Calc.categoryType(data, t.categoryId);
      if (type === "Income") acc.income += Store.num(t.amount, 0);
      else if (type === "Expense") acc.expense += Store.num(t.amount, 0);
      else acc.transfer += Store.num(t.amount, 0);
      return acc;
    }, { income: 0, expense: 0, transfer: 0 });

    var breakdown = Calc.spendingByCategory(data, null, null, filtered);

    var html = pageHead("Transactions",
      "Every movement of money. Type and account are suggested from the category.",
      '<button class="btn primary" data-act="add-txn">' + Icons.get("plus") + ' Add transaction</button>' +
      '<button class="btn" data-act="export-csv">Export CSV</button>');

    html += '<div class="toolbar">' +
      '<input type="search" id="txnSearch" class="grow" placeholder="Search description, category, account…" value="' +
      UI.attr(ui.txnSearch) + '">' +
      selectHTML("txnMonth", [{ value: "all", label: "All months" }].concat(monthOptions()),
                 ui.txnMonth, ' aria-label="Month"') +
      selectHTML("txnType", [
        { value: "all", label: "All transactions" },
        { value: "Income", label: "Income" },
        { value: "Expense", label: "Expenses" },
        { value: "Transfer", label: "Transfers" }
      ], ui.txnType, ' aria-label="Type"') +
      selectHTML("txnCategory", [{ value: "all", label: "All categories" }].concat(
        data.categories.map(function (c) { return { value: c.id, label: c.name }; })),
        ui.txnCategory, ' aria-label="Category"') +
      selectHTML("txnAccount", [{ value: "all", label: "All accounts" }].concat(
        data.accounts.map(function (a) { return { value: a.id, label: a.name }; })),
        ui.txnAccount, ' aria-label="Account"') +
      (hasFilters() ? '<button class="btn ghost" data-act="clear-filters">Clear</button>' : "") +
      "</div>";

    html += '<div class="grid quad" style="margin-bottom:16px">' +
      UI.stat("Shown", String(filtered.length), { hint: "of " + rows.length + " transactions" }) +
      UI.stat("Income", money(sums.income), { tone: "pos" }) +
      UI.stat("Expenses", money(sums.expense), { tone: "neg" }) +
      UI.stat("Transfers", money(sums.transfer)) +
      "</div>";

    // Spending breakdown for whatever is currently filtered.
    if (breakdown.length) {
      html += '<div class="card"><h2>Where the money went' +
        (hasFilters() ? " · filtered" : "") + "</h2>" +
        Charts.donut({
          slices: breakdown.map(function (r) { return { label: r.category, value: r.total }; }),
          format: function (v) { return money(v); },
          title: "Spending by category",
          centre: { value: money(sums.expense, { whole: true }), label: "spent" },
          maxSlices: 8
        }) +
        '<p class="card-note">Expenses only — income and transfers between your own accounts ' +
        "are left out, because neither is spending.</p></div>";
    }

    if (!rows.length) {
      html += UI.empty("No transactions yet",
        "Add one by hand, or process a pay from the Income Tracker to generate them automatically.",
        '<button class="btn primary" data-act="add-txn">Add a transaction</button>');
    } else if (!filtered.length) {
      html += UI.empty("Nothing matches those filters",
        "Try clearing the search or picking a different month.",
        '<button class="btn" data-act="clear-filters">Clear filters</button>');
    } else {
      html += '<div class="card" style="padding:6px"><div class="table-wrap">' +
        '<table class="sticky-actions stack-mobile"><thead><tr>' +
        "<th>Date</th><th>Description</th><th>Category</th><th>Type</th>" +
        '<th class="num">Amount</th><th>Account</th><th>Month</th><th></th></tr></thead><tbody>';

      filtered.forEach(function (t) {
        var type = Calc.categoryType(data, t.categoryId);
        var where = t.fromAccountId
          ? Calc.accountName(data, t.fromAccountId) + " → " + Calc.accountName(data, t.accountId)
          : Calc.accountName(data, t.accountId);
        html += "<tr>" +
          '<td class="nowrap" data-label="Date">' + Calc.dateLabel(t.date) + "</td>" +
          '<td class="wrap" data-label="Description">' + esc(t.description || "—") +
            (t.source === "pay" ? ' <span class="pill muted">auto</span>' : "") + "</td>" +
          '<td data-label="Category">' + esc(Calc.categoryName(data, t.categoryId) || "—") + "</td>" +
          '<td data-label="Type">' + UI.typePill(type) + "</td>" +
          '<td class="num" data-label="Amount"><strong>' + money(t.amount) + "</strong></td>" +
          '<td class="nowrap" data-label="Account">' + esc(where || "—") + "</td>" +
          '<td class="nowrap muted" data-label="Month">' + esc(Calc.monthName(t.date)) + "</td>" +
          '<td class="actions-cell">' +
            '<button class="btn sm" data-act="edit-txn" data-id="' + t.id + '">Edit</button> ' +
            '<button class="btn sm danger icon-only" data-act="del-txn" data-id="' + t.id + '" aria-label="Delete transaction">' +
            Icons.get("trash") + '</button></td>' +
          "</tr>";
      });
      html += "</tbody></table></div></div>";
    }

    root.innerHTML = html;

    var s = root.querySelector("#txnSearch");
    if (s) {
      s.addEventListener("input", debounce(function () {
        ui.txnSearch = s.value;
        rerender();
        var el = document.querySelector("#txnSearch");
        if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      }, 220));
    }
    on(root, "#txnMonth", "change", function () { ui.txnMonth = this.value; rerender(); });
    on(root, "#txnType", "change", function () { ui.txnType = this.value; rerender(); });
    on(root, "#txnCategory", "change", function () { ui.txnCategory = this.value; rerender(); });
    on(root, "#txnAccount", "change", function () { ui.txnAccount = this.value; rerender(); });

    actions(root, {
      "add-txn": function () { txnModal(null); },
      "edit-txn": function (id) { txnModal(Store.find("transactions", id)); },
      "del-txn": function (id) { deleteTxn(id); },
      "clear-filters": function () {
        ui.txnSearch = ""; ui.txnMonth = "all"; ui.txnType = "all";
        ui.txnCategory = "all"; ui.txnAccount = "all";
        rerender();
      },
      "export-csv": exportTransactionsCSV
    });
  }

  function hasFilters() {
    return ui.txnSearch || ui.txnMonth !== "all" || ui.txnType !== "all" ||
           ui.txnCategory !== "all" || ui.txnAccount !== "all";
  }

  function txnModal(txn) {
    var data = D();
    var editing = !!txn;
    var t = txn || {
      date: Calc.today(), description: "", categoryId: "",
      amount: "", accountId: "", fromAccountId: ""
    };

    UI.modal({
      title: editing ? "Edit transaction" : "Add transaction",
      saveLabel: editing ? "Save changes" : "Add transaction",
      fields: [
        { name: "date", label: "Date", type: "date", value: t.date, required: true, half: true },
        { name: "amount", label: "Amount", type: "number", step: "0.01", min: 0, value: t.amount,
          required: true, half: true },
        { name: "description", label: "Description", type: "text", value: t.description,
          placeholder: "e.g. Groceries" },
        { name: "categoryId", label: "Category", type: "select", value: t.categoryId, required: true,
          options: [{ value: "", label: "Choose a category…" }].concat(categoryOptions()),
          help: "The category decides whether this adds, subtracts, or moves money." },
        { name: "accountId", label: "Account", type: "select", value: t.accountId, required: true,
          options: accountOptions() },
        { name: "fromAccountId", label: "Transfer from", type: "select", value: t.fromAccountId,
          options: accountOptions(true),
          help: "Money leaves this account and lands in the one above." }
      ],
      onRender: function (form) {
        var catSel = form.querySelector("[name=categoryId]");
        var accSel = form.querySelector("[name=accountId]");
        var fromField = form.querySelector('[data-field="fromAccountId"]');

        function sync(applyDefault) {
          var isTransfer = catSel.value && Calc.categoryType(data, catSel.value) === "Transfer";
          fromField.style.display = isTransfer ? "" : "none";
          if (applyDefault) {
            var def = Calc.defaultAccountFor(data, catSel.value);
            if (def) accSel.value = def;
          }
        }
        catSel.addEventListener("change", function () { sync(true); });
        sync(false);
      },
      onSave: function (v, form) {
        if (!v.date) return UI.setFieldError(form, "date", "Pick a date.");
        if (!v.categoryId) return UI.setFieldError(form, "categoryId", "Pick a category.");
        var amount = Store.num(v.amount, 0);
        if (!amount) return UI.setFieldError(form, "amount", "Enter an amount greater than zero.");
        if (!v.accountId) return UI.setFieldError(form, "accountId", "Pick an account.");

        var type = Calc.categoryType(data, v.categoryId);
        var fromId = type === "Transfer" ? (v.fromAccountId || "") : "";

        if (type === "Transfer" && !fromId) {
          return UI.setFieldError(form, "fromAccountId", "A transfer needs an account to come from.");
        }
        if (type === "Transfer" && fromId === v.accountId) {
          return UI.setFieldError(form, "fromAccountId", "Pick a different account to transfer from.");
        }

        Store.upsert("transactions", {
          id: t.id,
          date: v.date,
          description: v.description || "",
          categoryId: v.categoryId,
          amount: Math.abs(amount),
          accountId: v.accountId,
          fromAccountId: fromId,
          source: t.source || "manual",
          incomeId: t.incomeId || ""
        });
        UI.toast(editing ? "Transaction updated" : "Transaction added");
        rerender();
      }
    });
  }

  function deleteTxn(id) {
    var data = D();
    var t = Store.find("transactions", id);
    UI.confirm({
      title: "Delete transaction?",
      message: (t ? (t.description || Calc.categoryName(data, t.categoryId)) + " · " + money(t.amount) : "") +
        (t && t.source === "pay" ? " — this one came from a processed pay." : ""),
      confirmLabel: "Delete",
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      Store.remove("transactions", id);
      UI.toast("Transaction deleted");
      rerender();
    });
  }

  function exportTransactionsCSV() {
    var data = D();
    var head = ["Date", "Description", "Category", "Type", "Amount", "Account", "From Account", "Month"];
    var lines = [head.join(",")];
    data.transactions.slice().sort(function (a, b) {
      return a.date < b.date ? -1 : 1;
    }).forEach(function (t) {
      lines.push([
        t.date, t.description, Calc.categoryName(data, t.categoryId),
        Calc.categoryType(data, t.categoryId), Store.num(t.amount, 0).toFixed(2),
        Calc.accountName(data, t.accountId), Calc.accountName(data, t.fromAccountId),
        Calc.monthName(t.date)
      ].map(csvCell).join(","));
    });
    UI.download(Brand.NAME.toLowerCase() + "-transactions-" + Calc.today() + ".csv", lines.join("\r\n"), "text/csv");
    UI.toast("CSV exported");
  }

  function csvCell(v) {
    var s = v == null ? "" : String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  // =====================================================
  // Accounts
  // =====================================================

  function accountsView(root) {
    var data = D();
    var balances = Calc.accountBalances(data);
    var worth = balances.reduce(function (s, a) { return s + a.balance; }, 0);

    var html = pageHead("Accounts",
      "Balances are the opening balance plus every transaction that touches the account.",
      '<button class="btn primary" data-act="add-acc">' + Icons.get("plus") + ' Add account</button>');

    html += '<div class="grid trio" style="margin-bottom:16px">' +
      UI.stat("Net worth", money(worth), { tone: worth < 0 ? "neg" : "pos" }) +
      UI.stat("Accounts", String(balances.length)) +
      UI.stat("Transactions", String(data.transactions.length)) +
      "</div>";

    html += '<div class="card" style="padding:6px"><div class="table-wrap">' +
      '<table class="sticky-actions"><thead><tr>' +
      '<th>Account</th><th class="num">Opening</th><th class="num">Money in</th>' +
      '<th class="num">Money out</th><th class="num">Balance</th><th></th></tr></thead><tbody>';

    balances.forEach(function (a) {
      var inSum = 0, outSum = 0;
      data.transactions.forEach(function (t) {
        var e = Calc.effectOn(data, t, a.id);
        if (e > 0) inSum += e; else outSum += -e;
      });
      html += "<tr><td><strong>" + esc(a.name) + "</strong></td>" +
        '<td class="num muted">' + money(a.opening) + "</td>" +
        '<td class="num" style="color:var(--pos)">' + money(inSum) + "</td>" +
        '<td class="num" style="color:var(--neg)">' + money(outSum) + "</td>" +
        '<td class="num"><strong>' + money(a.balance) + "</strong></td>" +
        '<td class="actions-cell"><button class="btn sm" data-act="edit-acc" data-id="' + a.id +
        '">Edit</button> <button class="btn sm danger icon-only" data-act="del-acc" data-id="' + a.id +
        '" aria-label="Delete">' + Icons.get("trash") + '</button></td></tr>';
    });
    html += "</tbody></table></div></div>";
    html += '<p class="card-note">Renaming an account is safe — everything that points at it ' +
      "follows the change automatically.</p>";

    root.innerHTML = html;

    actions(root, {
      "add-acc": function () { accountModal(null); },
      "edit-acc": function (id) { accountModal(Store.find("accounts", id)); },
      "del-acc": function (id) { deleteAccount(id); }
    });
  }

  function accountModal(acc) {
    var editing = !!acc;
    var a = acc || { name: "", openingBalance: 0 };

    UI.modal({
      title: editing ? "Edit account" : "Add account",
      fields: [
        { name: "name", label: "Account name", type: "text", value: a.name, required: true,
          placeholder: "e.g. House Deposit",
          help: "Call it whatever you call it in real life." },
        { name: "openingBalance", label: "Opening balance", type: "number", step: "0.01",
          value: a.openingBalance,
          help: "What was in the account before you started tracking here." }
      ],
      onSave: function (v, form) {
        var name = (v.name || "").trim();
        if (!name) return UI.setFieldError(form, "name", "Give the account a name.");
        if (Store.nameTaken("accounts", name, a.id)) {
          return UI.setFieldError(form, "name", "You already have an account called that.");
        }
        Store.upsert("accounts", {
          id: a.id, name: name, openingBalance: Store.num(v.openingBalance, 0)
        });
        UI.toast(editing ? "Account updated" : "Account added");
        rerender();
      }
    });
  }

  function deleteAccount(id) {
    var data = D();
    var acc = Store.find("accounts", id);
    if (!acc) return;

    var used = data.transactions.filter(function (t) {
      return t.accountId === id || t.fromAccountId === id;
    }).length;
    var goalsUsing = data.goals.filter(function (g) { return g.linkedAccountId === id; }).length;
    var allocUsing = data.allocations.filter(function (a) { return a.accountId === id; }).length;
    var isPayAccount = data.settings.pay.accountId === id;

    var blockers = [];
    if (used) blockers.push(used + " transaction" + (used === 1 ? "" : "s"));
    if (goalsUsing) blockers.push(goalsUsing + " goal" + (goalsUsing === 1 ? "" : "s"));
    if (allocUsing) blockers.push(allocUsing + " pay allocation" + (allocUsing === 1 ? "" : "s"));
    if (isPayAccount) blockers.push("your pay account setting");

    if (blockers.length) {
      UI.modal({
        title: "Account in use",
        hideSave: true,
        topHTML: "<p><strong>" + esc(acc.name) + "</strong> is still referenced by " +
          esc(blockers.join(", ")) + ".</p>" +
          "<p style=\"margin-top:10px\">Move those elsewhere first — or just rename this account, " +
          "which is safe and keeps all its history.</p>",
        fields: []
      });
      return;
    }

    UI.confirm({
      title: "Delete account?",
      message: acc.name + " will be removed.",
      confirmLabel: "Delete", danger: true
    }).then(function (ok) {
      if (!ok) return;
      Store.remove("accounts", id);
      UI.toast("Account deleted");
      rerender();
    });
  }

  // =====================================================
  // Goals
  // =====================================================

  function goalsView(root) {
    var goals = Calc.allGoals(D());

    var html = pageHead("Goals", "Each goal tracks the balance of one account against a target.",
      '<button class="btn primary" data-act="add-goal">' + Icons.get("plus") + ' Add goal</button>');

    if (!goals.length) {
      html += UI.empty("No goals yet",
        "Point a goal at an account — a house deposit at Savings, a buffer at your Flex Fund — " +
        "and watch it fill up.",
        '<button class="btn primary" data-act="add-goal">Add your first goal</button>');
    } else {
      html += '<div class="grid cols-2">';
      goals.forEach(function (g) {
        html += '<div class="card"><div class="goal-top">' +
          '<h2 style="text-transform:none;letter-spacing:0;font-size:16px;color:var(--text);margin:0">' +
          esc(g.name) + "</h2>" +
          (g.complete ? '<span class="pill done">Reached</span>'
            : g.overdue ? '<span class="pill over">Past due</span>' : "") +
          '<span class="pct">' + Calc.percent(g.progress, 0) + "</span></div>" +
          UI.bar(g.progress, g.complete) +
          '<div class="grid stats" style="margin-top:16px">' +
          UI.stat("Current", money(g.current), { tile: false }) +
          UI.stat("Target", money(g.target), { tile: false }) +
          UI.stat("Remaining", money(g.remaining), { tile: false, tone: g.complete ? "pos" : "" }) +
          "</div>" +
          '<div class="goal-meta">' +
          "<span>Account: <strong>" + esc(g.linkedAccount || "not linked") + "</strong></span>" +
          (g.targetDate ? "<span>By " + Calc.dateLabel(g.targetDate) + "</span>" : "") +
          (g.monthsRemaining != null
            ? "<span>" + (g.monthsRemaining > 0 ? g.monthsRemaining + " months left" : "date passed") + "</span>"
            : "") +
          (!g.complete && g.monthsRemaining != null && g.monthsRemaining > 0
            ? "<span><strong>" + money(g.monthlyNeeded) + "</strong> per month needed</span>" : "") +
          "</div>" +
          '<div class="card-actions">' +
          '<button class="btn sm" data-act="edit-goal" data-id="' + g.id + '">' +
            Icons.get("pencil") + ' Edit</button>' +
          '<button class="btn sm danger" data-act="del-goal" data-id="' + g.id + '">' +
            Icons.get("trash") + ' Delete</button></div>' +
          "</div>";
      });
      html += "</div>";
    }

    root.innerHTML = html;

    actions(root, {
      "add-goal": function () { goalModal(null); },
      "edit-goal": function (id) { goalModal(Store.find("goals", id)); },
      "del-goal": function (id) {
        UI.confirm({
          title: "Delete goal?",
          message: "The account and its balance are not affected.",
          confirmLabel: "Delete", danger: true
        }).then(function (ok) {
          if (ok) { Store.remove("goals", id); UI.toast("Goal deleted"); rerender(); }
        });
      }
    });
  }

  function goalModal(goal) {
    var editing = !!goal;
    var accounts = D().accounts;
    var g = goal || {
      name: "", linkedAccountId: accounts[0] ? accounts[0].id : "",
      targetAmount: "", targetDate: ""
    };

    UI.modal({
      title: editing ? "Edit goal" : "Add goal",
      fields: [
        { name: "name", label: "Goal name", type: "text", value: g.name, required: true,
          placeholder: "e.g. House deposit" },
        { name: "linkedAccountId", label: "Linked account", type: "select", value: g.linkedAccountId,
          options: accountOptions(),
          help: "Progress is measured by this account's balance." },
        { name: "targetAmount", label: "Target amount", type: "number", step: "0.01", min: 0,
          value: g.targetAmount, required: true, half: true },
        { name: "targetDate", label: "Target date", type: "date", value: g.targetDate, half: true,
          help: "Optional — it powers the monthly figure." }
      ],
      onSave: function (v, form) {
        if (!(v.name || "").trim()) return UI.setFieldError(form, "name", "Give the goal a name.");
        if (Store.num(v.targetAmount, 0) <= 0) {
          return UI.setFieldError(form, "targetAmount", "Set a target greater than zero.");
        }
        Store.upsert("goals", {
          id: g.id, name: v.name.trim(), linkedAccountId: v.linkedAccountId,
          targetAmount: Store.num(v.targetAmount, 0), targetDate: v.targetDate || ""
        });
        UI.toast(editing ? "Goal updated" : "Goal added");
        rerender();
      }
    });
  }

  // =====================================================
  // Life Admin (tasks)
  // =====================================================

  function adminView(root) {
    var data = D();
    var tasks = data.tasks.slice().sort(function (a, b) {
      var done = (a.status === "Done") - (b.status === "Done");
      if (done) return done;
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate < b.dueDate ? -1 : 1;
    });

    var open = tasks.filter(function (t) { return t.status !== "Done"; });
    var overdue = open.filter(function (t) { return t.dueDate && t.dueDate < Calc.today(); });
    var soon = open.filter(function (t) {
      var d = t.dueDate ? Calc.daysBetween(Calc.today(), t.dueDate) : null;
      return d != null && d >= 0 && d <= 7;
    });

    var html = pageHead("Life Admin",
      "Renewals, appointments, paperwork — the things that are easy to forget.",
      '<button class="btn primary" data-act="add-task">' + Icons.get("plus") + ' Add reminder</button>');

    html += '<div class="grid quad" style="margin-bottom:16px">' +
      UI.stat("Open", String(open.length)) +
      UI.stat("Due this week", String(soon.length)) +
      UI.stat("Overdue", String(overdue.length), { tone: overdue.length ? "neg" : "" }) +
      UI.stat("Done", String(tasks.length - open.length), { tone: "pos" }) +
      "</div>";

    html += calendarHTML(data);

    if (!tasks.length) {
      html += UI.empty("Nothing on the list",
        "Add car rego, insurance renewals, medical appointments — anything with a date attached.",
        '<button class="btn primary" data-act="add-task">Add your first reminder</button>');
    } else {
      html += '<div class="card" style="padding:6px"><div class="table-wrap">' +
        '<table class="sticky-actions"><thead><tr>' +
        "<th></th><th>Task</th><th>Due</th><th>When</th><th>Status</th><th>Notes</th><th></th>" +
        "</tr></thead><tbody>";

      tasks.forEach(function (t) {
        var days = t.dueDate ? Calc.daysBetween(Calc.today(), t.dueDate) : null;
        var isDone = t.status === "Done";
        html += "<tr" + (isDone ? ' style="opacity:.55"' : "") + ">" +
          '<td><input type="checkbox" data-act="toggle-task" data-id="' + t.id + '"' +
            (isDone ? " checked" : "") + ' aria-label="Mark done"></td>' +
          '<td class="wrap"' + (isDone ? ' style="text-decoration:line-through"' : "") + ">" +
            esc(t.title) + "</td>" +
          '<td class="nowrap">' + (t.dueDate ? Calc.dateLabel(t.dueDate) : "—") + "</td>" +
          "<td>" + (isDone ? '<span class="pill done">Done</span>'
            : days == null ? '<span class="pill muted">No date</span>'
            : days < 0 ? '<span class="pill over">' + (-days) + "d overdue</span>"
            : days === 0 ? '<span class="pill ready">Today</span>'
            : '<span class="pill ' + (days <= 7 ? "ready" : "muted") + '">in ' + days + "d</span>") + "</td>" +
          "<td>" + esc(t.status) + "</td>" +
          '<td class="wrap muted">' + esc(t.notes || "") + "</td>" +
          '<td class="actions-cell"><button class="btn sm" data-act="edit-task" data-id="' + t.id +
          '">Edit</button> <button class="btn sm danger icon-only" data-act="del-task" data-id="' + t.id +
          '" aria-label="Delete">' + Icons.get("trash") + '</button></td></tr>';
      });
      html += "</tbody></table></div></div>";
    }

    root.innerHTML = html;

    on(root, "[data-act=toggle-task]", "change", function () {
      var id = this.getAttribute("data-id");
      var t = Store.find("tasks", id);
      Store.upsert("tasks", { id: id, status: t.status === "Done" ? "Not started" : "Done" });
      rerenderKeepingScroll();
    });

    on(root, "[data-cal-shift]", "click", function () {
      var delta = Store.num(this.getAttribute("data-cal-shift"), 0);
      var d = Calc.parseDate(ui.adminMonth + "-01") || new Date();
      ui.adminMonth = Calc.monthKey(Calc.toISO(
        new Date(d.getFullYear(), d.getMonth() + delta, 1)));
      rerender();
    });

    on(root, "[data-cal-today]", "click", function () {
      ui.adminMonth = Calc.monthKey(Calc.today());
      rerender();
    });

    // Clicking an empty part of a day starts a reminder already dated.
    on(root, "[data-cal-day]", "click", function (e) {
      if (e.target.closest("[data-act]")) return;
      taskModal(null, this.getAttribute("data-cal-day"));
    });

    actions(root, {
      "add-task": function () { taskModal(null); },
      "edit-task": function (id) { taskModal(Store.find("tasks", id)); },
      "del-task": function (id) {
        UI.confirm({ title: "Delete reminder?", message: "", confirmLabel: "Delete", danger: true })
          .then(function (ok) {
            if (ok) { Store.remove("tasks", id); UI.toast("Reminder deleted"); rerender(); }
          });
      }
    });
  }

  // ---------- month calendar ----------

  function calendarHTML(data) {
    if (!ui.adminMonth) ui.adminMonth = Calc.monthKey(Calc.today());

    var grid = Calc.monthGrid(ui.adminMonth + "-01");
    var byDate = Calc.tasksByDate(data);
    var todayISO = Calc.today();

    var head =
      '<div class="cal-head">' +
        '<div class="cal-title">' + Icons.get("calendar") +
          "<strong>" + esc(grid.label) + "</strong></div>" +
        '<div class="cal-nav">' +
          '<button type="button" class="icon-btn" data-cal-shift="-1" aria-label="Previous month">' +
            Icons.get("chevronLeft") + "</button>" +
          '<button type="button" class="btn sm" data-cal-today>Today</button>' +
          '<button type="button" class="icon-btn" data-cal-shift="1" aria-label="Next month">' +
            Icons.get("chevronRight") + "</button>" +
        "</div>" +
      "</div>";

    var dow = '<div class="cal-dow">' + grid.weekdays.map(function (d) {
      return '<span title="' + UI.attr(d.full) + '">' + esc(d.label) + "</span>";
    }).join("") + "</div>";

    var body = "";
    grid.weeks.forEach(function (week) {
      body += '<div class="cal-week">';
      week.forEach(function (cell) {
        var items = byDate[cell.iso] || [];
        var cls = "cal-day" +
          (cell.inMonth ? "" : " outside") +
          (cell.isToday ? " today" : "") +
          (cell.isWeekend ? " weekend" : "");

        body += '<div class="' + cls + '" data-cal-day="' + cell.iso + '"' +
          ' role="button" tabindex="0"' +
          ' aria-label="' + UI.attr(Calc.dateLabel(cell.iso) + ", " + items.length +
            " reminder" + (items.length === 1 ? "" : "s")) + '">' +
          '<span class="cal-date">' + cell.day + "</span>";

        items.slice(0, 3).forEach(function (t) {
          var state = t.status === "Done" ? "done"
            : (t.dueDate < todayISO ? "over" : "open");
          body += '<button type="button" class="cal-chip ' + state +
            '" data-act="edit-task" data-id="' + t.id + '" title="' +
            UI.attr(t.title + " · " + t.status) + '">' + esc(t.title) + "</button>";
        });
        if (items.length > 3) {
          body += '<span class="cal-more">+' + (items.length - 3) + " more</span>";
        }
        body += "</div>";
      });
      body += "</div>";
    });

    return '<div class="card cal-card">' + head + dow +
      '<div class="cal-grid">' + body + "</div>" +
      '<p class="card-note">Weeks start on Sunday. Select a day to add a reminder, ' +
      "or a reminder to edit it.</p></div>";
  }

  function taskModal(task, presetDate) {
    var editing = !!task;
    var t = task || {
      title: "", dueDate: presetDate || "", status: "Not started", notes: ""
    };

    UI.modal({
      title: editing ? "Edit reminder" : "Add reminder",
      fields: [
        { name: "title", label: "What needs doing", type: "text", value: t.title, required: true,
          placeholder: "e.g. Car registration renewal" },
        { name: "dueDate", label: "Due date", type: "date", value: t.dueDate, half: true },
        { name: "status", label: "Status", type: "select", value: t.status, half: true,
          options: ["Not started", "In progress", "Done"] },
        { name: "notes", label: "Notes", type: "textarea", value: t.notes, rows: 3 }
      ],
      onSave: function (v, form) {
        if (!(v.title || "").trim()) return UI.setFieldError(form, "title", "Give the reminder a title.");
        Store.upsert("tasks", {
          id: t.id, title: v.title.trim(), dueDate: v.dueDate || "",
          status: v.status, notes: v.notes || ""
        });
        UI.toast(editing ? "Reminder updated" : "Reminder added");
        rerender();
      }
    });
  }

  // =====================================================
  // Setup
  // =====================================================

  function setupView(root) {
    var data = D();
    var s = data.settings;
    var allocations = Calc.sortedAllocations(data);
    var pctTotal = Calc.allocationPercentTotal(data);
    var balanced = Math.abs(pctTotal - 1) < 0.0001;
    var payAccountName = Calc.accountName(data, s.pay.accountId) || "your pay account";

    var html = pageHead("Setup",
      "The rules the rest of the app follows. Change these and every calculation updates.");

    // ---------- Appearance ----------
    html += '<div class="card"><h2>Appearance</h2>' +
      '<p class="help" style="margin-bottom:14px">Pick a palette. It applies straight away and is ' +
      "remembered on this device.</p>" + themePickerHTML() + "</div>";

    // ---------- Pay allocation ----------
    html += '<div class="card"><h2>Pay allocation</h2>' +
      '<p class="help" style="margin-bottom:4px">Split each net pay however you like — add as many ' +
      "rows as you need. Anything pointed at <strong>" + esc(payAccountName) +
      "</strong> simply stays there as spending money.</p>";

    if (!allocations.length) {
      html += UI.empty("No allocations yet",
        "Add rows describing where each part of your pay should go.",
        '<button class="btn primary" data-act="add-alloc">Add an allocation</button>');
    } else {
      html += '<div class="table-wrap" style="margin-top:14px"><table class="alloc-table"><thead><tr>' +
        "<th>Allocation</th><th class=\"num\">Percentage</th><th>Goes to</th><th></th>" +
        "</tr></thead><tbody>";

      allocations.forEach(function (a, i) {
        html += '<tr><td class="wrap"><span class="legend-dot" style="background:' +
          Charts.seriesColour(i) + '"></span> <strong>' + esc(a.name) + "</strong></td>" +
          '<td class="num"><div class="pct-input"><input type="number" step="0.1" min="0" max="100" ' +
          'value="' + (Store.num(a.percent, 0) * 100).toFixed(1) + '" data-alloc-pct="' + a.id +
          '" aria-label="Percentage for ' + UI.attr(a.name) + '"><span>%</span></div></td>' +
          "<td>" + allocationDestinationLabel(data, a) + "</td>" +
          '<td class="actions-cell"><button class="btn sm" data-act="edit-alloc" data-id="' + a.id +
          '">Edit</button> <button class="btn sm danger icon-only" data-act="del-alloc" data-id="' + a.id +
          '" aria-label="Delete">' + Icons.get("trash") + '</button></td></tr>';
      });

      html += '</tbody><tfoot><tr><th>Total</th>' +
        '<th class="num" id="allocTotal">' + (pctTotal * 100).toFixed(1) + "%</th>" +
        '<th colspan="2"><span class="pill ' + (balanced ? "done" : "over") + '" id="allocPill">' +
        (balanced ? "Balanced" : "Should be 100%") + "</span></th></tr></tfoot></table></div>";

      html += '<div class="alloc-actions">' +
        '<button class="btn primary" data-act="add-alloc">' + Icons.get("plus") + ' Add allocation</button>' +
        (balanced ? "" : '<button class="btn" data-act="balance-alloc">Scale to 100%</button>') +
        (balanced ? "" : '<span class="help">' +
          (pctTotal > 1 ? "You are allocating more than you earn." : "Some of your pay is unallocated.") +
          "</span>") +
        "</div>";
    }
    html += "</div>";

    html += '<div class="grid cols-2">';

    // ---------- Pay basics ----------
    html += '<div class="card"><h2>Where your pay lands</h2>' +
      '<p class="help" style="margin-bottom:14px">The whole net pay arrives here first, then your ' +
      "allocations move it on.</p><div class=\"field-row\">" +
      selField("pay.accountId", "Pay account", accountOptions(), s.pay.accountId) +
      selField("pay.categoryId", "Pay category", categoryOptions("Income"), s.pay.categoryId) +
      "</div></div>";

    // ---------- Pay cycle ----------
    html += '<div class="card"><h2>Pay cycle &amp; rates</h2><div class="field-row">' +
      numField("periodLength", "Pay period length (days)", s.periodLength, "1") +
      numField("daysAfterPeriodEnds", "Paid this many days after it ends", s.daysAfterPeriodEnds, "1") +
      numField("overtime15", "Overtime multiplier", s.overtime15, "0.1") +
      numField("superRate", "Super rate (%)", (s.superRate * 100).toFixed(2), "0.01") +
      selField("payDay", "Pay day", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday",
                                     "Saturday", "Sunday"], s.payDay) +
      selField("financialYearStartMonth", "Financial year starts",
        [{ value: 1, label: "January" }, { value: 4, label: "April" },
         { value: 7, label: "July" }, { value: 10, label: "October" }],
        s.financialYearStartMonth) +
      "</div></div>";

    // ---------- Display ----------
    html += '<div class="card"><h2>Currency &amp; formats</h2><div class="field-row">' +
      selField("currency", "Currency", ["AUD", "NZD", "USD", "GBP", "EUR", "CAD", "SGD", "ZAR"], s.currency) +
      selField("locale", "Number &amp; date format",
        [{ value: "en-AU", label: "Australia" }, { value: "en-NZ", label: "New Zealand" },
         { value: "en-GB", label: "United Kingdom" }, { value: "en-US", label: "United States" },
         { value: "en-CA", label: "Canada" }, { value: "de-DE", label: "Germany" }],
        s.locale) +
      "</div>" +
      '<p class="card-note">These change how numbers look — no conversion happens.</p></div>';

    // ---------- Hourly rates ----------
    html += '<div class="card"><h2>Hourly rate history</h2>' +
      '<p class="help" style="margin-bottom:14px">Add a new entry each time you get a raise. ' +
      "Older pays keep using the rate that applied at the time.</p>";
    if (!s.hourlyRates.length) {
      html += '<p class="muted" style="font-size:13.5px;margin-bottom:12px">No rates yet.</p>';
    } else {
      html += '<div class="chip-list" style="margin-bottom:12px">';
      s.hourlyRates.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (r) {
        html += '<div class="chip-row"><span class="name">' + money(r.rate) + "/hr</span>" +
          '<span class="meta">from ' + Calc.dateLabel(r.date) + "</span>" +
          '<span class="sp"><button class="btn sm" data-act="edit-rate" data-id="' + r.id + '">Edit</button>' +
          '<button class="btn sm danger icon-only" data-act="del-rate" data-id="' + r.id + '" aria-label="Delete rate">' +
          Icons.get("trash") + '</button></span></div>';
      });
      html += "</div>";
    }
    html += '<button class="btn primary" data-act="add-rate">' + Icons.get("plus") + ' Add rate</button></div>';

    html += "</div>"; // grid cols-2

    // ---------- Categories ----------
    html += '<div class="card"><h2>Categories</h2>' +
      '<p class="help" style="margin-bottom:14px">The type decides the maths: income adds, expenses ' +
      "subtract, transfers move money between two of your accounts. Rename freely — nothing breaks.</p>" +
      '<div class="grid cols-3">';
    ["Income", "Expense", "Transfer"].forEach(function (type) {
      var list = data.categories.filter(function (c) { return c.type === type; });
      html += '<div><h3 style="font-size:13px;margin-bottom:9px">' + UI.typePill(type) +
        ' <span class="muted" style="font-weight:400">' + list.length + "</span></h3>" +
        '<div class="chip-list">';
      list.forEach(function (c) {
        var def = Calc.accountName(data, c.defaultAccountId);
        html += '<div class="chip-row"><span class="name">' + esc(c.name) + "</span>" +
          (def ? '<span class="meta">→ ' + esc(def) + "</span>" : "") +
          '<span class="sp"><button class="btn sm" data-act="edit-cat" data-id="' + c.id + '">Edit</button>' +
          '<button class="btn sm danger icon-only" data-act="del-cat" data-id="' + c.id + '" aria-label="Delete category">' +
          Icons.get("trash") + '</button></span></div>';
      });
      html += "</div></div>";
    });
    html += '</div><div style="margin-top:14px">' +
      '<button class="btn primary" data-act="add-cat">' + Icons.get("plus") + ' Add category</button></div></div>';

    root.innerHTML = html;
    wireSetupInputs(root);

    actions(root, {
      "pick-theme": function (id) { chooseTheme(id); },
      "edit-custom-theme": customThemeModal,
      "add-alloc": function () { allocationModal(null); },
      "edit-alloc": function (id) { allocationModal(Store.find("allocations", id)); },
      "del-alloc": function (id) { deleteAllocation(id); },
      "balance-alloc": balanceAllocations,
      "add-rate": function () { rateModal(null); },
      "edit-rate": function (id) { rateModal(findRate(id)); },
      "del-rate": function (id) {
        D().settings.hourlyRates = D().settings.hourlyRates.filter(function (r) { return r.id !== id; });
        Store.commit("rates"); UI.toast("Rate removed"); rerender();
      },
      "add-cat": function () { categoryModal(null); },
      "edit-cat": function (id) { categoryModal(Store.find("categories", id)); },
      "del-cat": function (id) { deleteCategory(id); }
    });
  }

  // ---------- theme picker ----------

  function themePickerHTML() {
    var current = Store.getPref("theme", Themes.DEFAULT_ID);
    var active = Themes.resolve(current).id;
    var html = '<div class="theme-grid">';

    Themes.grouped().forEach(function (g) {
      html += '<div class="theme-group"><h3>' + esc(g.group) + "</h3><div class=\"theme-row\">";
      g.themes.forEach(function (t) {
        var sw = Themes.swatch(t);
        if (t.custom) html += '<div class="theme-slot">';
        html += '<button type="button" class="theme-card' + (t.id === active ? " active" : "") +
          '" data-act="pick-theme" data-id="' + UI.attr(t.id) + '"' +
          ' aria-pressed="' + (t.id === active ? "true" : "false") + '">' +
          '<span class="theme-swatch" aria-hidden="true">' +
            sw.map(function (c) { return '<span style="background:' + c + '"></span>'; }).join("") +
          "</span>" +
          '<span class="theme-name">' + esc(t.name) + "</span>" +
          '<span class="theme-desc">' + esc(t.description) + "</span>" +
          (t.id === active ? '<span class="theme-check">' + Icons.get("check") + "</span>" : "") +
          "</button>";
        if (t.custom) {
          html += '<button type="button" class="btn sm theme-edit" data-act="edit-custom-theme">' +
            Icons.get("droplet") + " Edit colours</button></div>";
        }
      });
      html += "</div></div>";
    });

    return html + "</div>";
  }

  function chooseTheme(id) {
    var theme = Themes.apply(id);
    Store.setPref("theme", theme.id);
    UI.toast(theme.name + " applied");
    rerender();
  }

  // Opens the picker from anywhere (the top bar uses this).
  function themeModal() {
    UI.modal({
      title: "Choose a theme",
      hideSave: true,
      wide: true,
      topHTML: '<div id="themeModalBody">' + themePickerHTML() + "</div>",
      fields: [],
      onRender: function (form) {
        form.addEventListener("click", function (e) {
          var edit = e.target.closest('[data-act="edit-custom-theme"]');
          if (edit) {
            e.preventDefault();
            // Close this modal first so the editor is not overwritten by it.
            UI.closeModal();
            setTimeout(customThemeModal, 0);
            return;
          }
          var btn = e.target.closest('[data-act="pick-theme"]');
          if (!btn) return;
          e.preventDefault();
          var theme = Themes.apply(btn.getAttribute("data-id"));
          Store.setPref("theme", theme.id);
          form.querySelector("#themeModalBody").innerHTML = themePickerHTML();
          rerender();
        });
      }
    });
  }

  // ---------- custom theme editor ----------

  // The six decisions a palette actually needs; everything else in the
  // theme is derived from these, so the editor stays short.
  var CUSTOM_FIELDS = [
    { key: "bg",      label: "Page background", hint: "Behind everything." },
    { key: "surface", label: "Cards & panels",  hint: "Sits on top of the page." },
    { key: "text",    label: "Text",            hint: "Body copy and headings." },
    { key: "accent",  label: "Accent",          hint: "Buttons, links, active items." },
    { key: "pos",     label: "Money in",        hint: "Income and gains." },
    { key: "neg",     label: "Money out",       hint: "Expenses and warnings." },
    { key: "warn",    label: "Attention",       hint: "Things that need a look." }
  ];

  function swatchField(key, label, hint, value) {
    return '<div class="swatch-field" data-swatch="' + key + '">' +
      '<input type="color" value="' + UI.attr(value) + '" aria-label="' + UI.attr(label) + '">' +
      '<div class="swatch-meta"><span class="swatch-label">' + esc(label) + "</span>" +
      '<span class="swatch-hint">' + esc(hint) + "</span></div>" +
      '<input type="text" class="swatch-hex mono" value="' + UI.attr(value) +
      '" spellcheck="false" aria-label="' + UI.attr(label + " hex value") + '"></div>';
  }

  function customEditorBody(spec) {
    var derived = Themes.deriveCustom(spec);
    var audit = Themes.auditPalette(derived);
    var failing = audit.filter(function (a) { return !a.pass; });

    var html = '<div class="custom-editor">';

    html += '<div class="field" data-field="mode"><label for="ctMode">Base</label>' +
      '<select id="ctMode" data-custom-mode>' +
      ['light', 'dark'].map(function (m) {
        return '<option value="' + m + '"' + (spec.mode === m ? " selected" : "") + ">" +
          (m === "light" ? "Light" : "Dark") + "</option>";
      }).join("") + "</select>" +
      '<span class="help">Sets shadow depth and how form controls are drawn.</span></div>';

    html += '<div class="swatch-grid">';
    CUSTOM_FIELDS.forEach(function (f) {
      html += swatchField(f.key, f.label, f.hint, spec[f.key]);
    });
    html += "</div>";

    html += '<div class="chart-colours"><div class="cc-head"><strong>Chart colours</strong>' +
      '<span class="help">Used for pie slices and allocation dots, in order. ' +
      "Add as many as you like.</span></div><div class=\"cc-row\">";
    spec.chart.forEach(function (c, i) {
      html += '<span class="cc-swatch"><input type="color" value="' + UI.attr(c) +
        '" data-chart-index="' + i + '" aria-label="Chart colour ' + (i + 1) + '">' +
        '<button type="button" class="cc-remove" data-chart-remove="' + i +
        '" aria-label="Remove chart colour ' + (i + 1) + '">' + Icons.get("close") + "</button></span>";
    });
    html += '<button type="button" class="btn sm cc-add" data-chart-add>' +
      Icons.get("plus") + " Add</button></div></div>";

    html += '<div class="contrast-report' + (failing.length ? " has-fail" : "") + '">' +
      '<div class="cr-head">' + (failing.length
        ? Icons.get("alert") + "<strong>" + failing.length + " combination" +
          (failing.length === 1 ? "" : "s") + " may be hard to read</strong>"
        : Icons.get("check") + "<strong>Everything passes WCAG AA</strong>") + "</div>" +
      '<ul class="cr-list">' + audit.map(function (a) {
        return '<li class="' + (a.pass ? "pass" : "fail") + '"><span>' + esc(a.label) + "</span>" +
          "<span>" + a.ratio.toFixed(2) + ":1</span></li>";
      }).join("") + "</ul>" +
      (failing.length
        ? '<p class="help">Nothing stops you saving — but darker text or a stronger ' +
          "accent will be easier on the eyes.</p>"
        : "") +
      "</div>";

    return html + "</div>";
  }

  /**
   * Colour picker for the custom palette. Edits apply live to the whole
   * app behind the dialog, which is the quickest way to judge a colour —
   * and Cancel puts the previous palette back.
   */
  function customThemeModal() {
    var working = Store.clone(Themes.readCustomSpec());
    var previousTheme = Store.getPref("theme", Themes.DEFAULT_ID);

    function preview() {
      Themes.saveCustomSpec(working);
      Themes.apply(Themes.CUSTOM_ID);
    }

    function refresh(form) {
      preview();
      form.querySelector("#customEditor").innerHTML = customEditorBody(working);
    }

    UI.modal({
      title: "Design your palette",
      saveLabel: "Use this palette",
      wide: true,
      topHTML: '<p class="help" style="margin-bottom:14px">Changes preview instantly. ' +
        "Cancel puts your previous theme back.</p>" +
        '<div id="customEditor">' + customEditorBody(working) + "</div>",
      fields: [],
      onRender: function (form) {
        preview();

        form.addEventListener("input", function (e) {
          var colour = e.target.closest("[data-swatch] input[type=color]");
          if (colour) {
            var key = colour.closest("[data-swatch]").getAttribute("data-swatch");
            working[key] = colour.value;
            var hex = colour.closest("[data-swatch]").querySelector(".swatch-hex");
            if (hex) hex.value = colour.value;
            preview();
            return;
          }
          var chart = e.target.closest("[data-chart-index]");
          if (chart) {
            working.chart[Store.num(chart.getAttribute("data-chart-index"), 0)] = chart.value;
            preview();
          }
        });

        // Typed hex values only apply once they are actually valid.
        form.addEventListener("change", function (e) {
          var hex = e.target.closest(".swatch-hex");
          if (hex) {
            var key = hex.closest("[data-swatch]").getAttribute("data-swatch");
            var v = hex.value.trim();
            if (v && v[0] !== "#") v = "#" + v;
            if (Themes.isHex(v)) { working[key] = v; refresh(form); }
            else { hex.value = working[key]; UI.toast("That is not a valid colour", "error"); }
            return;
          }
          var mode = e.target.closest("[data-custom-mode]");
          if (mode) { working.mode = mode.value; refresh(form); }
        });

        form.addEventListener("click", function (e) {
          var add = e.target.closest("[data-chart-add]");
          if (add) {
            e.preventDefault();
            // Seed a new slot from the accent so it is never a jarring default.
            working.chart.push(Themes.mix(working.accent, working.surface,
                                          0.12 * (working.chart.length % 5)));
            refresh(form);
            return;
          }
          var rm = e.target.closest("[data-chart-remove]");
          if (rm) {
            e.preventDefault();
            if (working.chart.length <= 2) {
              UI.toast("Keep at least two chart colours", "error");
              return;
            }
            working.chart.splice(Store.num(rm.getAttribute("data-chart-remove"), 0), 1);
            refresh(form);
          }
        });
      },
      onSave: function () {
        Themes.saveCustomSpec(working);
        Store.setPref("theme", Themes.CUSTOM_ID);
        Themes.apply(Themes.CUSTOM_ID);
        UI.toast("Your palette is now in use");
        rerender();
      },
      onDismiss: function () {
        // Restore whatever was in use before the editor opened.
        Themes.apply(previousTheme);
        rerender();
      }
    });
  }

  // ---------- allocations ----------

  function allocationDestinationLabel(data, a) {
    var payAccountId = data.settings.pay.accountId;
    if (!a.categoryId) {
      return '<span class="dest stays">Stays in ' +
        esc(Calc.accountName(data, a.accountId || payAccountId)) + "</span>";
    }
    var type = Calc.categoryType(data, a.categoryId);
    var catName = Calc.categoryName(data, a.categoryId);
    if (type === "Transfer") {
      if (a.accountId === payAccountId) {
        return '<span class="dest stays">Stays in ' + esc(Calc.accountName(data, payAccountId)) + "</span>";
      }
      return '<span class="dest move">→ ' + esc(Calc.accountName(data, a.accountId)) + "</span>";
    }
    return '<span class="dest spend">Spent as ' + esc(catName) + "</span>";
  }

  function allocationModal(alloc) {
    var data = D();
    var editing = !!alloc;
    var payAccountId = data.settings.pay.accountId;
    var payAccountName = Calc.accountName(data, payAccountId) || "your pay account";
    var a = alloc || { name: "", percent: "", categoryId: "", accountId: payAccountId };

    // One dropdown covering all three outcomes, so there is a single
    // decision to make: does this stay put, move, or get spent?
    var destOptions = [{ value: "", label: "Stays in " + payAccountName + " (spending money)" }];
    var transfers = data.categories.filter(function (c) { return c.type === "Transfer"; });
    var expenses = data.categories.filter(function (c) { return c.type === "Expense"; });
    transfers.forEach(function (c) {
      destOptions.push({ value: c.id, label: "Move to → " + c.name });
    });
    expenses.forEach(function (c) {
      destOptions.push({ value: c.id, label: "Spend as → " + c.name });
    });

    UI.modal({
      title: editing ? "Edit allocation" : "Add allocation",
      saveLabel: editing ? "Save changes" : "Add allocation",
      fields: [
        { name: "name", label: "Allocation name", type: "text", value: a.name, required: true,
          placeholder: "e.g. House Deposit",
          help: "Whatever makes sense to you — this is the label you will see." },
        { name: "percent", label: "Percentage of net pay", type: "number", step: "0.1", min: 0, max: 100,
          value: a.percent === "" ? "" : (Store.num(a.percent, 0) * 100).toFixed(1),
          required: true },
        { name: "categoryId", label: "Where does it go?", type: "select", value: a.categoryId,
          options: destOptions,
          help: "Transfers move money to another account. Expenses leave your accounts entirely." },
        { name: "accountId", label: "Into which account?", type: "select",
          value: a.accountId || payAccountId, options: accountOptions() }
      ],
      onRender: function (form) {
        var catSel = form.querySelector("[name=categoryId]");
        var accSel = form.querySelector("[name=accountId]");
        var accField = form.querySelector('[data-field="accountId"]');

        function sync(applyDefault) {
          var isTransfer = catSel.value && Calc.categoryType(data, catSel.value) === "Transfer";
          accField.style.display = isTransfer ? "" : "none";
          if (isTransfer && applyDefault) {
            var def = Calc.defaultAccountFor(data, catSel.value);
            if (def) accSel.value = def;
          }
        }
        catSel.addEventListener("change", function () { sync(true); });
        sync(false);
      },
      onSave: function (v, form) {
        var name = (v.name || "").trim();
        if (!name) return UI.setFieldError(form, "name", "Give this allocation a name.");
        if (Store.nameTaken("allocations", name, a.id)) {
          return UI.setFieldError(form, "name", "You already have an allocation called that.");
        }
        if (String(v.percent).trim() === "") {
          return UI.setFieldError(form, "percent", "Enter a percentage — 0 is fine for now.");
        }
        var pct = Store.num(v.percent, 0);
        if (pct < 0) return UI.setFieldError(form, "percent", "Percentage cannot be negative.");
        if (pct > 100) return UI.setFieldError(form, "percent", "Percentage cannot be over 100.");

        var isTransfer = v.categoryId && Calc.categoryType(data, v.categoryId) === "Transfer";

        Store.upsert("allocations", {
          id: a.id,
          name: name,
          percent: pct / 100,
          categoryId: v.categoryId || "",
          accountId: isTransfer ? v.accountId : payAccountId,
          order: a.order
        });
        UI.toast(editing ? "Allocation updated" : "Allocation added");
        rerender();
      }
    });
  }

  function deleteAllocation(id) {
    var a = Store.find("allocations", id);
    if (!a) return;
    UI.confirm({
      title: "Remove this allocation?",
      message: a.name + " will no longer be part of your pay split. " +
        "Transactions already created from past pays are not affected.",
      confirmLabel: "Remove", danger: true
    }).then(function (ok) {
      if (!ok) return;
      Store.remove("allocations", id);
      UI.toast("Allocation removed");
      rerender();
    });
  }

  // Scale every allocation proportionally so the column adds to 100%.
  function balanceAllocations() {
    var data = D();
    var total = Calc.allocationPercentTotal(data);
    if (!total) {
      UI.toast("Set at least one percentage above zero first", "error");
      return;
    }
    data.allocations.forEach(function (a) {
      a.percent = Store.num(a.percent, 0) / total;
    });
    Store.commit("allocations");
    UI.toast("Scaled to 100%");
    rerender();
  }

  // ---------- setup field helpers ----------

  function findRate(id) {
    var list = D().settings.hourlyRates;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function numField(name, label, value, step) {
    var s = step || "0.01";
    // periodLength and daysAfterPeriodEnds are whole days (step "1") and
    // get the plain numeric keypad; overtime15/superRate are fractional
    // and keep the decimal one.
    var mode = /\./.test(s) ? "decimal" : "numeric";
    return '<div class="field"><label for="set_' + name + '">' + esc(label) + "</label>" +
      '<input type="number" step="' + s + '" id="set_' + name + '" data-setting="' +
      name + '" value="' + UI.attr(value) + '" inputmode="' + mode + '"></div>';
  }

  function selField(name, label, options, value) {
    var opts = options.map(function (o) {
      var v = (typeof o === "object") ? o.value : o;
      var l = (typeof o === "object") ? o.label : o;
      return '<option value="' + UI.attr(v) + '"' +
        (String(v) === String(value) ? " selected" : "") + ">" + esc(l) + "</option>";
    }).join("");
    return '<div class="field"><label for="set_' + name + '">' + label + "</label>" +
      '<select id="set_' + name + '" data-setting="' + name + '">' + opts + "</select></div>";
  }

  function wireSetupInputs(root) {
    var s = D().settings;

    // Inline percentage edits in the allocation table.
    on(root, "[data-alloc-pct]", "change", function () {
      var id = this.getAttribute("data-alloc-pct");
      var pct = Math.max(0, Math.min(100, Store.num(this.value, 0)));
      this.value = pct.toFixed(1);
      Store.upsert("allocations", { id: id, percent: pct / 100 });
      refreshAllocTotal(root);
    });

    on(root, "[data-setting]", "change", function () {
      var name = this.getAttribute("data-setting");
      var raw = this.value;

      if (name.indexOf("pay.") === 0) {
        s.pay[name.slice(4)] = raw;
      } else if (name === "superRate") {
        s.superRate = Store.num(raw, 0) / 100;
      } else if (name === "currency" || name === "locale" || name === "payDay") {
        s[name] = raw;
      } else {
        s[name] = Store.num(raw, 0);
      }
      Store.commit("settings");
      UI.toast("Setup saved");
      if (name === "currency" || name === "locale" ||
          name === "financialYearStartMonth" || name.indexOf("pay.") === 0) rerenderKeepingScroll();
    });
  }

  function refreshAllocTotal(root) {
    var total = Calc.allocationPercentTotal(D());
    var ok = Math.abs(total - 1) < 0.0001;
    var el = root.querySelector("#allocTotal");
    var pill = root.querySelector("#allocPill");
    if (el) el.textContent = (total * 100).toFixed(1) + "%";
    if (pill) {
      pill.textContent = ok ? "Balanced" : "Should be 100%";
      pill.className = "pill " + (ok ? "done" : "over");
    }
  }

  function rateModal(rate) {
    var editing = !!rate;
    var r = rate || { date: Calc.today(), rate: "" };

    UI.modal({
      title: editing ? "Edit rate" : "Add hourly rate",
      fields: [
        { name: "date", label: "Applies from", type: "date", value: r.date, required: true, half: true },
        { name: "rate", label: "Hourly rate", type: "number", step: "0.01", min: 0, value: r.rate,
          required: true, half: true }
      ],
      onSave: function (v, form) {
        if (!v.date) return UI.setFieldError(form, "date", "Pick the date this rate started.");
        if (Store.num(v.rate, 0) <= 0) {
          return UI.setFieldError(form, "rate", "Enter a rate greater than zero.");
        }
        var list = D().settings.hourlyRates;
        if (editing) {
          for (var i = 0; i < list.length; i++) {
            if (list[i].id === r.id) { list[i].date = v.date; list[i].rate = Store.num(v.rate, 0); }
          }
        } else {
          list.push({ id: Store.uid("rate"), date: v.date, rate: Store.num(v.rate, 0) });
        }
        Store.commit("rates");
        UI.toast("Rate saved");
        rerender();
      }
    });
  }

  function categoryModal(cat) {
    var editing = !!cat;
    var accounts = D().accounts;
    var c = cat || {
      name: "", type: "Expense",
      defaultAccountId: accounts[0] ? accounts[0].id : ""
    };

    UI.modal({
      title: editing ? "Edit category" : "Add category",
      fields: [
        { name: "name", label: "Category name", type: "text", value: c.name, required: true },
        { name: "type", label: "Type", type: "select", value: c.type,
          options: ["Income", "Expense", "Transfer"], half: true,
          help: "Income adds, Expense subtracts, Transfer moves between accounts." },
        { name: "defaultAccountId", label: "Default account", type: "select", value: c.defaultAccountId,
          options: accountOptions(true), half: true,
          help: "Pre-selected when you pick this category." }
      ],
      onSave: function (v, form) {
        var name = (v.name || "").trim();
        if (!name) return UI.setFieldError(form, "name", "Give the category a name.");
        if (Store.nameTaken("categories", name, c.id)) {
          return UI.setFieldError(form, "name", "That category already exists.");
        }
        if (editing && c.type !== v.type) {
          var used = D().transactions.filter(function (t) { return t.categoryId === c.id; }).length;
          if (used) {
            return UI.setFieldError(form, "type",
              "Changing the type would rewrite " + used + " existing transaction" +
              (used === 1 ? "" : "s") + ". Make a new category instead.");
          }
        }
        Store.upsert("categories", {
          id: c.id, name: name, type: v.type, defaultAccountId: v.defaultAccountId || ""
        });
        UI.toast(editing ? "Category updated" : "Category added");
        rerender();
      }
    });
  }

  function deleteCategory(id) {
    var data = D();
    var cat = Store.find("categories", id);
    if (!cat) return;

    var used = data.transactions.filter(function (t) { return t.categoryId === id; }).length;
    var allocUsing = data.allocations.filter(function (a) { return a.categoryId === id; }).length;
    var isPayCategory = data.settings.pay.categoryId === id;

    var blockers = [];
    if (used) blockers.push(used + " transaction" + (used === 1 ? "" : "s"));
    if (allocUsing) blockers.push(allocUsing + " pay allocation" + (allocUsing === 1 ? "" : "s"));
    if (isPayCategory) blockers.push("your pay category setting");

    if (blockers.length) {
      UI.modal({
        title: "Category in use",
        hideSave: true,
        topHTML: "<p><strong>" + esc(cat.name) + "</strong> is still referenced by " +
          esc(blockers.join(", ")) + ".</p><p style=\"margin-top:10px\">Recategorise those first, " +
          "or rename this category instead — renaming is safe.</p>",
        fields: []
      });
      return;
    }
    UI.confirm({
      title: "Delete category?", message: cat.name + " will be removed.",
      confirmLabel: "Delete", danger: true
    }).then(function (ok) {
      if (ok) { Store.remove("categories", id); UI.toast("Category deleted"); rerender(); }
    });
  }

  // =====================================================
  // Backup & Data
  // =====================================================

  function dataView(root) {
    var data = D();

    if (ui.bankImportSession) {
      root.innerHTML = bankImportSessionHTML(data);
      wireBankImportSession(root, data);
      return;
    }

    var summary = Store.summarise(data);
    var bytes = 0;
    try { bytes = new Blob([JSON.stringify(data)]).size; } catch (e) {}

    var html = pageHead("Backup & Data",
      "Your data lives in this browser only. Nothing is uploaded anywhere.");

    if (!Store.storageAvailable()) {
      html += '<div class="banner">' + Icons.get("alert") + '<div><strong>Browser storage is blocked.</strong> Your changes ' +
        "will be lost when you close this tab. Check that cookies/site data are allowed for this " +
        "site, and avoid private browsing.</div></div>";
    }

    html += '<div class="grid quad" style="margin-bottom:16px">' +
      UI.stat("Pays", String(summary.income)) +
      UI.stat("Transactions", String(summary.transactions)) +
      UI.stat("Goals", String(summary.goals)) +
      UI.stat("Reminders", String(summary.tasks)) +
      "</div>";

    html += '<div class="grid cols-2">';

    html += '<div class="card"><h2>Export a backup</h2>' +
      '<p style="font-size:13.5px;margin-bottom:14px">Downloads one JSON file with everything — ' +
      "settings, accounts, categories, allocations, pays, transactions, goals and reminders. Keep it " +
      "somewhere safe; it is the only copy outside this browser.</p>" +
      '<div style="display:flex;gap:9px;flex-wrap:wrap">' +
      '<button class="btn primary" data-act="export-json">Download backup (JSON)</button>' +
      '<button class="btn" data-act="export-csv">Transactions (CSV)</button>' +
      '<button class="btn" data-act="copy-json">Copy to clipboard</button></div>' +
      '<p class="card-note">Current size: ' + (bytes / 1024).toFixed(1) + " KB · schema v" +
      Store.SCHEMA + "</p></div>";

    html += '<div class="card"><h2>Import</h2>' +
      '<p style="font-size:13.5px;margin-bottom:14px">Restore a backup, load a starter file, or bring ' +
      "transactions in from a CSV that matches the export format. Backups from older versions are " +
      "upgraded automatically.</p>" +
      '<div class="dropzone" id="dropzone" tabindex="0" role="button">' +
      "<strong>Drop a .json or .csv file here</strong><br><span>or click to choose one</span></div>" +
      '<input type="file" id="fileInput" accept=".json,.csv,application/json,text/csv" hidden>' +
      '<div style="display:flex;gap:9px;flex-wrap:wrap;margin-top:14px">' +
      '<button class="btn" data-act="load-starter">Load starter setup</button>' +
      '<button class="btn" data-act="load-demo">Load demo data</button>' +
      '<button class="btn" data-act="paste-json">Paste JSON instead</button></div>' +
      '<p class="card-note">Importing a backup asks whether to replace everything or merge it in.</p></div>';

    html += "</div>";

    html += '<div class="card"><h2>Import a bank statement</h2>' +
      '<p style="font-size:13.5px;margin-bottom:14px">Turns a CSV export from your bank into transactions. ' +
      "Cadence guesses the category and finds transfers between your own accounts automatically — you check " +
      "everything before anything is added.</p>" +
      '<div class="dropzone" id="bankDropzone" tabindex="0" role="button">' +
      "<strong>Drop a bank statement (.csv) here</strong><br><span>or click to choose one</span></div>" +
      '<input type="file" id="bankFileInput" accept=".csv,text/csv" hidden>' +
      '<p class="card-note">Works with an export listing Date, Description and either Debit/Credit or a single ' +
      "signed Amount column. If your bank offers a choice of export, a plain transaction CSV works best.</p></div>";

    html += '<div class="card"><h2>Danger zone</h2>' +
      '<div style="display:flex;gap:9px;flex-wrap:wrap;align-items:center">' +
      '<button class="btn danger" data-act="clear-records">Clear pays &amp; transactions</button>' +
      '<button class="btn danger" data-act="reset-all">Erase everything</button>' +
      '<span class="muted" style="font-size:13px">Export a backup first — neither of these can be ' +
      "undone.</span></div></div>";

    html += '<div class="card"><h2>How your data is stored</h2>' +
      '<p style="font-size:13.5px">Everything sits in this browser\'s local storage under the key ' +
      '<span class="mono">' + esc(Store.KEY) + "</span>. That means:</p>" +
      '<ul style="font-size:13.5px;color:var(--text-dim);margin:10px 0 0;padding-left:20px;line-height:1.7">' +
      "<li>It never leaves your device — there is no server and no account.</li>" +
      "<li>It is per-browser and per-device. A different browser, or another computer, starts empty.</li>" +
      "<li>Clearing site data or browsing history for this site erases it.</li>" +
      "<li>Private/incognito windows forget everything when closed.</li></ul>" +
      '<p class="card-note">So: export a backup whenever you have entered something you would hate ' +
      "to retype.</p></div>";

    html += '<div class="card"><h2>App updates</h2>' +
      '<p style="font-size:13.5px">Cadence can install to your home screen and keep working offline. ' +
      "If it ever looks stuck after an update, this clears the installed offline copy and reloads — " +
      "your data lives separately and is never touched by it.</p>" +
      '<div style="display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin-top:10px">' +
      '<button class="btn" data-act="pwa-reset">Clear offline copy &amp; reload</button>' +
      '<span class="muted" style="font-size:12.5px" id="swVersion">Checking installed version…</span>' +
      "</div></div>";

    root.innerHTML = html;

    serviceWorkerVersion().then(function (v) {
      var el = root.querySelector("#swVersion");
      if (!el) return;
      el.textContent = v ? ("Installed build: " + v) : "Not installed as an offline app yet";
    });

    var fileInput = root.querySelector("#fileInput");
    var dz = root.querySelector("#dropzone");

    dz.addEventListener("click", function () { fileInput.click(); });
    dz.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); }
    });
    ["dragenter", "dragover"].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add("over"); });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove("over"); });
    });
    dz.addEventListener("drop", function (e) {
      if (e.dataTransfer.files && e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener("change", function () {
      if (this.files && this.files[0]) readFile(this.files[0]);
      this.value = "";
    });

    var bankFileInput = root.querySelector("#bankFileInput");
    var bankDz = root.querySelector("#bankDropzone");
    bankDz.addEventListener("click", function () { bankFileInput.click(); });
    bankDz.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); bankFileInput.click(); }
    });
    ["dragenter", "dragover"].forEach(function (ev) {
      bankDz.addEventListener(ev, function (e) { e.preventDefault(); bankDz.classList.add("over"); });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      bankDz.addEventListener(ev, function (e) { e.preventDefault(); bankDz.classList.remove("over"); });
    });
    bankDz.addEventListener("drop", function (e) {
      if (e.dataTransfer.files && e.dataTransfer.files[0]) readBankFile(e.dataTransfer.files[0]);
    });
    bankFileInput.addEventListener("change", function () {
      if (this.files && this.files[0]) readBankFile(this.files[0]);
      this.value = "";
    });

    actions(root, {
      "export-json": function () {
        UI.download(Brand.NAME.toLowerCase() + "-backup-" + Calc.today() + ".json", Store.exportJSON());
        UI.toast("Backup downloaded");
      },
      "export-csv": exportTransactionsCSV,
      "copy-json": function () {
        var text = Store.exportJSON();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(
            function () { UI.toast("Backup copied to clipboard"); },
            function () { showJSONFallback(text); }
          );
        } else showJSONFallback(text);
      },
      "paste-json": pasteImportModal,
      "load-starter": function () { loadBundled("starter-data.json", "the starter setup"); },
      "load-demo": function () { loadBundled("sample-data.json", "the demo data"); },
      "clear-records": function () {
        UI.confirm({
          title: "Clear pays and transactions?",
          message: "Accounts, categories, allocations, goals, reminders and setup are kept. " +
            "This cannot be undone.",
          confirmLabel: "Clear records", danger: true
        }).then(function (ok) {
          if (!ok) return;
          Store.clearRecordsKeepSetup();
          UI.toast("Records cleared");
          rerender();
        });
      },
      "reset-all": function () {
        UI.confirm({
          title: "Erase everything?",
          message: "All data in this browser is deleted and the app returns to its default setup. " +
            "This cannot be undone.",
          confirmLabel: "Erase everything", danger: true
        }).then(function (ok) {
          if (!ok) return;
          Store.resetAll();
          UI.toast("Everything erased");
          rerender();
        });
      },
      "pwa-reset": function () {
        UI.confirm({
          title: "Clear the offline copy?",
          message: "Removes the installed app shell and offline cache, then reloads. Your data lives " +
            "separately from this and is never touched — this is purely for when the app itself seems stuck."
        }).then(function (ok) {
          if (!ok) return;
          var unregisterAll = ("serviceWorker" in navigator)
            ? navigator.serviceWorker.getRegistrations().then(function (regs) {
                return Promise.all(regs.map(function (r) { return r.unregister(); }));
              })
            : Promise.resolve();
          var clearCaches = ("caches" in window)
            ? caches.keys().then(function (names) {
                return Promise.all(names.map(function (n) { return caches.delete(n); }));
              })
            : Promise.resolve();
          Promise.all([unregisterAll, clearCaches]).then(function () {
            window.location.reload();
          });
        });
      }
    });
  }

  // -------------------------------------
  // Bank statement import — a two-step wizard hosted inside the
  // Backup & Data screen (see the branch at the top of dataView).
  // Parsing and guessing live in bank-import.js; this file only builds
  // the screen and turns a confirmed choice into Store.upsert calls.
  // -------------------------------------

  function readBankFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var parsed = BankImport.parseFile(String(reader.result || ""));
      if (!parsed.ok) { UI.toast(parsed.error, "error"); return; }

      var data = D();
      var names = parsed.accountNames.length ? parsed.accountNames : [""];
      var mapping = {};
      names.forEach(function (n) {
        var match = data.accounts.filter(function (a) {
          return a.name.toLowerCase() === n.toLowerCase();
        })[0];
        mapping[n] = match ? match.id : "";
      });

      ui.bankImportSession = { step: "map", fileName: file.name, parsed: parsed, mapping: mapping, proposals: null };
      rerender();
    };
    reader.onerror = function () { UI.toast("Could not read that file", "error"); };
    reader.readAsText(file);
  }

  function bankImportSessionHTML(data) {
    var s = ui.bankImportSession;
    var html = pageHead("Import a bank statement",
      s.step === "map"
        ? "Step 1 of 2 — say which Cadence account this statement belongs to."
        : "Step 2 of 2 — check what will be added, then confirm.",
      '<button class="btn ghost" data-act="bank-cancel">Cancel import</button>');
    html += (s.step === "map") ? bankMapStepHTML(data) : bankReviewStepHTML(data);
    return html;
  }

  function bankMapStepHTML(data) {
    var s = ui.bankImportSession;
    var names = s.parsed.accountNames.length ? s.parsed.accountNames : [""];
    var accOptions = [{ value: "", label: "Choose an account…" }].concat(
      data.accounts.map(function (a) { return { value: a.id, label: a.name }; })
    );

    var rows = names.map(function (n, i) {
      var label = n ? ('"' + n + '" in the statement') : ("This statement (" + s.fileName + ")");
      return '<div class="field" style="max-width:420px">' +
        "<label>" + esc(label) + "</label>" +
        selectHTML("bankMap_" + i, accOptions, s.mapping[n], ' data-map-key="' + UI.attr(n) + '"') +
        "</div>";
    }).join("");

    return '<div class="card"><h2>Match accounts</h2>' +
      '<p style="font-size:13.5px;margin-bottom:14px">' +
      (names.length > 1
        ? "This file covers " + names.length + " different accounts. Say which account in Cadence each one is."
        : "Which of your Cadence accounts is this statement for?") +
      "</p>" + rows +
      '<div style="margin-top:16px;display:flex;gap:9px;flex-wrap:wrap">' +
      '<button class="btn primary" data-act="bank-continue">Continue</button>' +
      '<button class="btn ghost" data-act="bank-cancel">Cancel</button></div></div>';
  }

  // Existing categories of the right type first, plus one "create this"
  // option when the guess does not already exist — never both a real
  // and a phantom "Food" in the same list.
  function categoryOptionsForType(data, type, suggestedName) {
    var opts = data.categories.filter(function (c) { return c.type === type; })
      .slice().sort(function (a, b) { return a.order - b.order; })
      .map(function (c) { return { value: "id:" + c.id, label: c.name }; });
    var already = suggestedName && data.categories.some(function (c) {
      return c.type === type && c.name.toLowerCase() === suggestedName.toLowerCase();
    });
    if (suggestedName && !already) opts.unshift({ value: "new", label: "+ New category: " + suggestedName });
    return opts;
  }

  function bankReviewStepHTML(data) {
    var s = ui.bankImportSession;
    var proposals = s.proposals;
    var includedCount = proposals.filter(function (p) { return p.included; }).length;
    var dupCount = proposals.filter(function (p) { return p.duplicate; }).length;
    var mergedCount = s.parsed.rows.length - proposals.length - s.skippedInternal.length;

    // Only a duplicate or a low-confidence guess is worth a human look.
    // Everything else was matched by a merchant keyword, the bank's own
    // category, or an unambiguous transfer, and is included by default —
    // reviewing 500 confident rows by hand is not reviewing, it is retyping.
    var needsReview = proposals.filter(function (p) {
      return p.duplicate || p.confidence === "low" || p.isPayCandidate;
    });
    var autoMatched = proposals.filter(function (p) {
      return !p.duplicate && p.confidence === "high" && !p.isPayCandidate;
    });

    var html = '<div class="grid quad" style="margin-bottom:16px">' +
      UI.stat("Found in file", String(proposals.length)) +
      UI.stat("Needs a look", String(needsReview.length), needsReview.length ? { tone: "neg" } : {}) +
      UI.stat("Matched automatically", String(autoMatched.length), { tone: "pos" }) +
      UI.stat("Will be added", String(includedCount)) +
      "</div>";

    if (s.skippedInternal.length) {
      var total = s.skippedInternal.reduce(function (sum, r) { return sum + r.amount; }, 0);
      html += '<div class="banner" style="margin-bottom:16px">' + Icons.get("info") +
        "<div>" + s.skippedInternal.length + " transfer" + (s.skippedInternal.length === 1 ? "" : "s") +
        " (" + money(total) + ") moved money between accounts that are now the same account in Cadence — " +
        "there is nothing left to record, so nothing was added for " +
        (s.skippedInternal.length === 1 ? "it" : "them") + ".</div></div>";
    }
    if (dupCount) {
      html += '<div class="banner" style="margin-bottom:16px">' + Icons.get("alert") +
        "<div>" + dupCount + " row" + (dupCount === 1 ? "" : "s") + " match a transaction already in Cadence " +
        "by date, account and amount, so " + (dupCount === 1 ? "it starts" : "they start") + " unticked. " +
        "Tick one back on if the match is a coincidence.</div></div>";
    }

    if (needsReview.length) {
      html += '<div class="card" style="padding:6px"><div class="table-wrap">' +
        bankProposalTableHTML(needsReview, data) + "</div></div>";
    } else {
      html += UI.empty("Nothing needs your attention",
        "Every row was matched with something concrete to go on. Open the list below if you would like to check it anyway.");
    }

    if (autoMatched.length) {
      html += "<details style=\"margin-top:16px\"><summary style=\"cursor:pointer;font-weight:650;padding:4px 0\">" +
        autoMatched.length + " more matched automatically — click to check them too</summary>" +
        '<div class="card" style="padding:6px;margin-top:10px"><div class="table-wrap">' +
        bankProposalTableHTML(autoMatched, data) + "</div></div></details>";
    }

    var payCount = proposals.filter(function (p) {
      return p.included && p.isPayCandidate && p.sendToIncomeTracker;
    }).length;
    var txnCount = includedCount - payCount;
    var label = "Add " +
      (txnCount ? txnCount + " transaction" + (txnCount === 1 ? "" : "s") : "") +
      (txnCount && payCount ? " and " : "") +
      (payCount ? payCount + " pay" + (payCount === 1 ? "" : "s") : "") +
      (includedCount ? "" : "0 transactions");

    html += '<div style="margin-top:16px;display:flex;gap:9px;flex-wrap:wrap">' +
      '<button class="btn primary" data-act="bank-confirm">' + label + "</button>" +
      '<button class="btn ghost" data-act="bank-back">Back</button>' +
      '<button class="btn ghost" data-act="bank-cancel">Cancel</button></div>';
    return html;
  }

  function bankProposalTableHTML(list, data) {
    var html = '<table><thead><tr><th></th><th>Date</th><th>Description</th><th class="num">Amount</th>' +
      "<th>Type</th><th>Category / transfer to</th></tr></thead><tbody>";
    list.forEach(function (p) { html += bankProposalRowHTML(p, data); });
    return html + "</tbody></table>";
  }

  function bankProposalRowHTML(p, data) {
    var type = p.userType || p.suggestedType;
    var rightCell;

    if (type === "Transfer") {
      var acctOptions = [{ value: "", label: "Choose account…" }].concat(
        data.accounts.filter(function (a) { return a.id !== p.ownAccountId; })
          .map(function (a) { return { value: a.id, label: a.name }; })
      );
      rightCell = selectHTML("bankTarget_" + p.proposalId, acctOptions, p.transferAccountId || "",
        ' class="bank-target-select" data-prop="' + p.proposalId + '"');
    } else if (type === "Income" && p.isPayCandidate && p.sendToIncomeTracker) {
      rightCell = '<label class="check" style="font-weight:400">' +
        '<input type="checkbox" class="bank-pay-toggle" data-prop="' + p.proposalId + '" checked> ' +
        "<span>Add to Income Tracker instead — fill in hours &amp; tax there</span></label>";
    } else {
      rightCell = selectHTML("bankCat_" + p.proposalId,
        categoryOptionsForType(data, type, p.suggestedCategoryName), p.categorySelection,
        ' class="bank-cat-select" data-prop="' + p.proposalId + '"') +
        (p.isPayCandidate
          ? '<label class="check" style="font-weight:400;margin-top:6px">' +
            '<input type="checkbox" class="bank-pay-toggle" data-prop="' + p.proposalId + '"> ' +
            "<span>Add to Income Tracker instead</span></label>"
          : "");
    }

    var typeCell = selectHTML("bankType_" + p.proposalId,
      [{ value: "Expense", label: "Expense" }, { value: "Income", label: "Income" },
       { value: "Transfer", label: "Transfer" }],
      type, ' class="bank-type-select" data-prop="' + p.proposalId + '"');

    return "<tr" + (p.duplicate ? ' style="opacity:.6"' : "") + ">" +
      '<td><input type="checkbox" class="bank-include" data-prop="' + p.proposalId + '"' +
      (p.included ? " checked" : "") + "></td>" +
      '<td class="nowrap">' + Calc.dateLabel(p.date) + "</td>" +
      '<td class="wrap">' + esc(p.description) +
      (p.duplicate ? ' <span class="pill over">possible duplicate</span>' : "") + "</td>" +
      '<td class="num">' + money(p.amount) + "</td>" +
      "<td>" + typeCell + "</td>" +
      "<td>" + rightCell + "</td></tr>";
  }

  function findProposal(id) {
    return ui.bankImportSession.proposals.filter(function (p) { return p.proposalId === id; })[0];
  }

  function wireBankImportSession(root, data) {
    var s = ui.bankImportSession;

    actions(root, {
      "bank-cancel": function () { ui.bankImportSession = null; rerender(); },
      "bank-back": function () { s.step = "map"; rerender(); },
      "bank-continue": function () {
        var missing = [];
        Object.keys(s.mapping).forEach(function (n) {
          var el = root.querySelector('[data-map-key="' + n.replace(/"/g, '\\"') + '"]');
          if (el) s.mapping[n] = el.value;
          if (!s.mapping[n]) missing.push(n || "this statement");
        });
        if (missing.length) {
          UI.toast("Choose an account for: " + missing.join(", "), "error");
          return;
        }
        var built = BankImport.buildProposals(s.parsed, data, s.mapping);
        var proposals = built.proposals;
        s.skippedInternal = built.skippedInternal;
        BankImport.markDuplicates(proposals, data.transactions, data.income);
        proposals.forEach(function (p) {
          if (!p.isTransfer) {
            var existing = data.categories.filter(function (c) {
              return c.type === p.suggestedType && c.name.toLowerCase() === p.suggestedCategoryName.toLowerCase();
            })[0];
            p.categorySelection = existing ? ("id:" + existing.id) : "new";
          }
        });
        s.proposals = proposals;
        s.step = "review";
        rerender();
      },
      "bank-confirm": function () {
        var incomplete = s.proposals.filter(function (p) {
          return p.included && (p.userType || p.suggestedType) === "Transfer" && !p.transferAccountId;
        });
        if (incomplete.length) {
          UI.toast(incomplete.length + " transfer row" + (incomplete.length === 1 ? "" : "s") +
            " still need an account to transfer to.", "error");
          return;
        }

        var createdCats = {};   // "name|type" -> id, so the same new category is made once
        var added = 0, paysAdded = 0;

        s.proposals.forEach(function (p) {
          if (!p.included) return;
          var type = p.userType || p.suggestedType;

          // A pay goes to the Income Tracker as a blank pay ready for
          // hours and tax, not into the transaction list — Process is
          // what turns it into real money movements, same as any other
          // pay. Writing a transaction here as well would double it up
          // the moment it gets processed.
          if (type === "Income" && p.isPayCandidate && p.sendToIncomeTracker) {
            Store.upsert("income", {
              payDate: p.date, hours: 0, overtimeHours: 0, rateOverride: null,
              tax: 0, note: p.description, processed: false
            });
            paysAdded += 1;
            return;
          }

          var accountId, fromAccountId = "", categoryId;

          if (type === "Transfer") {
            var cat = data.categories.filter(function (c) { return c.type === "Transfer"; })[0];
            categoryId = cat ? cat.id : "";
            if (p.direction === "debit") { fromAccountId = p.ownAccountId; accountId = p.transferAccountId; }
            else { fromAccountId = p.transferAccountId; accountId = p.ownAccountId; }
          } else {
            accountId = p.ownAccountId;
            if (p.categorySelection === "new") {
              var key = p.suggestedCategoryName.toLowerCase() + "|" + type;
              if (!createdCats[key]) {
                var made = Store.upsert("categories", { name: p.suggestedCategoryName, type: type, defaultAccountId: "" });
                createdCats[key] = made.id;
                data = D();   // pick up the category just created for the rows after this one
              }
              categoryId = createdCats[key];
            } else {
              categoryId = p.categorySelection.replace(/^id:/, "");
            }
          }

          if (!accountId || !categoryId) return;   // can't happen via the UI, but never write a broken row

          Store.upsert("transactions", {
            date: p.date, description: p.description, categoryId: categoryId,
            amount: p.amount, accountId: accountId, fromAccountId: fromAccountId,
            source: "bank-import", incomeId: ""
          });
          added += 1;
        });

        var leftOut = s.proposals.length - added - paysAdded;
        ui.bankImportSession = null;
        var parts = [];
        if (added) parts.push(added + " transaction" + (added === 1 ? "" : "s"));
        if (paysAdded) parts.push(paysAdded + " pay" + (paysAdded === 1 ? "" : "s") + " added to Income Tracker");
        UI.toast((parts.length ? parts.join(" · ") : "Nothing added") +
          (leftOut ? " · " + leftOut + " left out" : ""));
        rerender();
      }
    });

    on(root, ".bank-include", "change", function () {
      var p = findProposal(this.getAttribute("data-prop"));
      if (p) { p.included = this.checked; rerenderKeepingScroll(); }
    });
    on(root, ".bank-pay-toggle", "change", function () {
      var p = findProposal(this.getAttribute("data-prop"));
      if (p) { p.sendToIncomeTracker = this.checked; rerenderKeepingScroll(); }
    });
    on(root, ".bank-type-select", "change", function () {
      var p = findProposal(this.getAttribute("data-prop"));
      if (!p) return;
      p.userType = this.value;
      if (this.value === "Transfer") {
        p.transferAccountId = p.isTransfer ? p.transferAccountId : "";
      } else {
        var opts = categoryOptionsForType(data, this.value, p.suggestedCategoryName);
        p.categorySelection = opts.length ? opts[0].value : "new";
      }
      rerenderKeepingScroll();
    });
    on(root, ".bank-cat-select", "change", function () {
      var p = findProposal(this.getAttribute("data-prop"));
      if (p) p.categorySelection = this.value;
    });
    on(root, ".bank-target-select", "change", function () {
      var p = findProposal(this.getAttribute("data-prop"));
      if (p) p.transferAccountId = this.value;
    });
  }

  function showJSONFallback(text) {
    UI.modal({
      title: "Copy your backup",
      hideSave: true,
      wide: true,
      topHTML: '<p class="help" style="margin-bottom:10px">Select all and copy.</p>' +
        '<textarea rows="12" readonly class="mono">' + esc(text) + "</textarea>",
      fields: []
    });
  }

  function pasteImportModal() {
    UI.modal({
      title: "Paste a backup",
      saveLabel: "Import",
      fields: [{ name: "json", label: "Backup JSON", type: "textarea", rows: 10,
                 placeholder: '{ "schema": 2, … }' }],
      onSave: function (v, form) {
        var parsed;
        try { parsed = JSON.parse(v.json); }
        catch (e) { return UI.setFieldError(form, "json", "That is not valid JSON."); }
        // Let this modal finish closing before the confirm step opens,
        // otherwise the close would wipe the modal we just put up.
        setTimeout(function () { confirmImport(parsed, "pasted data"); }, 0);
      }
    });
  }

  function readFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || "");
      if (/\.csv$/i.test(file.name)) { importCSV(text, file.name); return; }
      var parsed;
      try { parsed = JSON.parse(text); }
      catch (e) { UI.toast("That file is not valid JSON", "error"); return; }
      confirmImport(parsed, file.name);
    };
    reader.onerror = function () { UI.toast("Could not read that file", "error"); };
    reader.readAsText(file);
  }

  function confirmImport(parsed, label) {
    // Run it through migrate so the preview reflects what will actually
    // land — including anything an older file needs upgrading into.
    var preview, incomingSchema = Store.num(parsed && parsed.schema, 1);
    try { preview = Store.summarise(Store.migrate(parsed)); }
    catch (e) { UI.toast("That file could not be read as a backup", "error"); return; }

    var names = {
      accounts: "Accounts", categories: "Categories", allocations: "Allocations",
      income: "Pays", transactions: "Transactions", goals: "Goals", tasks: "Reminders"
    };

    UI.modal({
      title: "Import " + label,
      saveLabel: "Import",
      wide: true,
      topHTML: '<div class="modal-readout">' +
        Object.keys(names).map(function (k) {
          return '<div><span class="k">' + names[k] + '</span><span class="v">' +
            preview[k] + "</span></div>";
        }).join("") + "</div>" +
        (incomingSchema < Store.SCHEMA
          ? '<div class="banner" style="margin-bottom:14px">' + Icons.get("upgrade") + '<div>This backup uses the older ' +
            "format (v" + incomingSchema + "). It will be upgraded to v" + Store.SCHEMA +
            " as it is imported — nothing is lost.</div></div>"
          : ""),
      fields: [
        { name: "mode", label: "How should this be applied?", type: "select", value: "replace",
          options: [
            { value: "replace", label: "Replace everything in this browser" },
            { value: "merge", label: "Merge — keep what is here and add what is new" }
          ],
          help: "Replace is the right choice when restoring a backup." }
      ],
      onSave: function (v) {
        var summary = Store.importObject(parsed, v.mode);
        UI.toast("Imported " + summary.transactions + " transactions and " + summary.income + " pays");
        rerender();
      }
    });
  }

  // CSV import for transactions only. Expects the header row produced by
  // "Export CSV": Date, Description, Category, Type, Amount, Account, From Account.
  function importCSV(text, name) {
    var data = D();
    var rows = parseCSV(text);
    if (rows.length < 2) { UI.toast("That CSV has no rows", "error"); return; }

    var head = rows[0].map(function (h) { return h.trim().toLowerCase(); });
    var idx = function (n) { return head.indexOf(n); };
    var iDate = idx("date"), iDesc = idx("description"), iCat = idx("category"),
        iAmt = idx("amount"), iAcc = idx("account"), iFrom = idx("from account");

    if (iDate < 0 || iAmt < 0) {
      UI.toast("CSV needs at least Date and Amount columns", "error");
      return;
    }

    var parsedRows = [];
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      if (!r.length || !r[iDate]) continue;
      parsedRows.push({
        date: normaliseDate(r[iDate]),
        description: iDesc >= 0 ? r[iDesc] : "",
        categoryName: iCat >= 0 ? String(r[iCat] || "").trim() : "",
        amount: Math.abs(Store.num(iAmt >= 0 ? r[iAmt] : 0, 0)),
        accountName: iAcc >= 0 ? String(r[iAcc] || "").trim() : "",
        fromAccountName: iFrom >= 0 ? String(r[iFrom] || "").trim() : ""
      });
    }

    var unknownCats = {}, unknownAccs = {};
    parsedRows.forEach(function (r) {
      if (r.categoryName && !Calc.categoryByName(data, r.categoryName)) unknownCats[r.categoryName] = true;
      if (r.accountName && !Calc.accountByName(data, r.accountName)) unknownAccs[r.accountName] = true;
    });
    var newCats = Object.keys(unknownCats), newAccs = Object.keys(unknownAccs);

    var warnHTML = "";
    if (newCats.length || newAccs.length) {
      warnHTML = '<div class="banner" style="margin-bottom:0">' + Icons.get("alert") + '<div>' +
        (newCats.length
          ? newCats.length + " new categor" + (newCats.length === 1 ? "y" : "ies") + ": <strong>" +
            esc(newCats.slice(0, 6).join(", ")) + (newCats.length > 6 ? "…" : "") + "</strong>. "
          : "") +
        (newAccs.length
          ? newAccs.length + " new account" + (newAccs.length === 1 ? "" : "s") + ": <strong>" +
            esc(newAccs.slice(0, 6).join(", ")) + (newAccs.length > 6 ? "…" : "") + "</strong>. "
          : "") +
        "Tick below to create them.</div></div>";
    }

    UI.modal({
      title: "Import " + name,
      saveLabel: "Add " + parsedRows.length + " transactions",
      topHTML: '<p style="margin-bottom:12px"><strong>' + parsedRows.length +
        " transactions</strong> found. They will be added to what is already here.</p>" + warnHTML,
      fields: (newCats.length || newAccs.length)
        ? [{ name: "createMissing", label: "Create the missing categories and accounts",
             type: "checkbox", value: true }]
        : [],
      onSave: function (v) {
        var create = (newCats.length || newAccs.length) ? v.createMissing : false;
        var d = D();

        if (create) {
          newAccs.forEach(function (n) {
            Store.upsert("accounts", { name: n, openingBalance: 0 });
          });
          newCats.forEach(function (n) {
            Store.upsert("categories", { name: n, type: "Expense", defaultAccountId: "" });
          });
        }

        var fallbackAccount = d.settings.pay.accountId || (d.accounts[0] ? d.accounts[0].id : "");
        var added = 0, skipped = 0;

        parsedRows.forEach(function (r) {
          var cat = r.categoryName ? Calc.categoryByName(d, r.categoryName) : null;
          var acc = r.accountName ? Calc.accountByName(d, r.accountName) : null;
          var from = r.fromAccountName ? Calc.accountByName(d, r.fromAccountName) : null;
          if (!cat) { skipped += 1; return; }
          Store.upsert("transactions", {
            date: r.date,
            description: r.description,
            categoryId: cat.id,
            amount: r.amount,
            accountId: acc ? acc.id : (cat.defaultAccountId || fallbackAccount),
            fromAccountId: (cat.type === "Transfer" && from) ? from.id : "",
            source: "import",
            incomeId: ""
          });
          added += 1;
        });

        UI.toast(added + " transactions imported" +
          (skipped ? " · " + skipped + " skipped (unknown category)" : ""));
        rerender();
      }
    });
  }

  function normaliseDate(v) {
    var s = String(v || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var m = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/.exec(s);
    if (m) {
      // Day-first, matching the spreadsheet this came from.
      var day = m[1].padStart(2, "0"), mon = m[2].padStart(2, "0");
      var yr = m[3].length === 2 ? "20" + m[3] : m[3];
      return yr + "-" + mon + "-" + day;
    }
    var d = new Date(s);
    return isNaN(d.getTime()) ? "" : Calc.toISO(d);
  }

  function parseCSV(text) {
    var rows = [], row = [], cur = "", inQuotes = false;
    var src = String(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    for (var i = 0; i < src.length; i++) {
      var ch = src[i];
      if (inQuotes) {
        if (ch === '"') {
          if (src[i + 1] === '"') { cur += '"'; i++; }
          else inQuotes = false;
        } else cur += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === ",") { row.push(cur); cur = ""; }
      else if (ch === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
      else cur += ch;
    }
    if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return c !== ""; }); });
  }

  // Bundled JSON files sit next to index.html. fetch() needs the page to be
  // served over http(s) — opening index.html straight off disk will fail here.
  function loadBundled(path, label) {
    fetch(path, { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("not found");
        return res.json();
      })
      .then(function (json) { confirmImport(json, label); })
      .catch(function () {
        UI.toast("Could not load " + path + " — open the app over http, or pick the file manually",
                 "error");
      });
  }

  // -------------------------------------

  function debounce(fn, wait) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  }

  // Asks the controlling service worker for its own CACHE_VERSION
  // rather than duplicating that string here — sw.js stays the one
  // place it is written down. Resolves null with no service worker,
  // no controller yet, or no reply within a second and a half (a
  // stuck or absent worker must never hang this indefinitely).
  function serviceWorkerVersion() {
    return new Promise(function (resolve) {
      if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller) {
        resolve(null);
        return;
      }
      var settled = false;
      var channel = new MessageChannel();
      channel.port1.onmessage = function (e) {
        settled = true;
        resolve(e.data || null);
      };
      navigator.serviceWorker.controller.postMessage({ type: "GET_VERSION" }, [channel.port2]);
      setTimeout(function () { if (!settled) resolve(null); }, 1500);
    });
  }

  return {
    setRerender: setRerender,
    themeModal: themeModal,
    dashboard: dashboard,
    income: incomeView,
    transactions: transactionsView,
    accounts: accountsView,
    goals: goalsView,
    admin: adminView,
    setup: setupView,
    data: dataView
  };
})();
