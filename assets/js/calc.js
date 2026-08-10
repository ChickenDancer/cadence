/* =========================================================
   Cadence — calculations
   Every derived number lives here: pay maths, account
   balances, dashboard totals, goal projections.
   Nothing in this file writes to the store.

   Records reference accounts and categories by id. Names are
   resolved only at the point of display, which is what makes
   renaming safe.
   ========================================================= */

var Calc = (function () {
  "use strict";

  // -------------------------------------
  // Dates (ISO "YYYY-MM-DD" strings, handled in local time)
  // -------------------------------------

  function parseDate(iso) {
    if (!iso) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    if (!m) {
      var d = new Date(iso);
      return isNaN(d.getTime()) ? null : d;
    }
    return new Date(+m[1], +m[2] - 1, +m[3]);
  }

  function toISO(date) {
    if (!date) return "";
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, "0");
    var d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function addDays(iso, days) {
    var d = parseDate(iso);
    if (!d) return "";
    d.setDate(d.getDate() + days);
    return toISO(d);
  }

  function today() { return toISO(new Date()); }

  function monthKey(iso) { return iso ? String(iso).slice(0, 7) : ""; }

  function monthName(iso) {
    var d = parseDate(iso);
    return d ? d.toLocaleDateString(undefined, { month: "long" }) : "";
  }

  function daysBetween(fromISO, toISOStr) {
    var a = parseDate(fromISO), b = parseDate(toISOStr);
    if (!a || !b) return null;
    return Math.round((b - a) / 86400000);
  }

  function monthsBetween(fromISO, toISOStr) {
    var a = parseDate(fromISO), b = parseDate(toISOStr);
    if (!a || !b) return null;
    var months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() < a.getDate()) months -= 1;
    return months;
  }

  // Financial year window containing `iso`, starting in `startMonth` (1-12).
  function financialYear(iso, startMonth) {
    var d = parseDate(iso) || new Date();
    var start = new Date(d.getFullYear(), (startMonth || 1) - 1, 1);
    if (d < start) start = new Date(d.getFullYear() - 1, (startMonth || 1) - 1, 1);
    var end = new Date(start.getFullYear() + 1, start.getMonth(), 0);
    return { from: toISO(start), to: toISO(end) };
  }

  function inRange(iso, from, to) {
    if (!iso) return false;
    if (from && iso < from) return false;
    if (to && iso > to) return false;
    return true;
  }

  // -------------------------------------
  // Formatting
  // -------------------------------------

  function money(value, settings, opts) {
    var s = settings || {};
    var n = (typeof value === "number" && isFinite(value)) ? value : 0;
    try {
      return new Intl.NumberFormat(s.locale || undefined, {
        style: "currency",
        currency: s.currency || "AUD",
        minimumFractionDigits: (opts && opts.whole) ? 0 : 2,
        maximumFractionDigits: (opts && opts.whole) ? 0 : 2
      }).format(n);
    } catch (e) {
      return "$" + n.toFixed(2);
    }
  }

  function percent(value, digits) {
    var n = (typeof value === "number" && isFinite(value)) ? value : 0;
    return (n * 100).toFixed(digits == null ? 1 : digits) + "%";
  }

  function dateLabel(iso) {
    var d = parseDate(iso);
    if (!d) return "—";
    return d.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
  }

  function shortDate(iso) {
    var d = parseDate(iso);
    if (!d) return "—";
    return d.toLocaleDateString(undefined, { day: "2-digit", month: "short" });
  }

  // -------------------------------------
  // Lookups
  // -------------------------------------

  function byId(list, id) {
    if (!id) return null;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function accountById(data, id) { return byId(data.accounts, id); }
  function categoryById(data, id) { return byId(data.categories, id); }

  function accountName(data, id) {
    var a = accountById(data, id);
    return a ? a.name : "";
  }

  function categoryName(data, id) {
    var c = categoryById(data, id);
    return c ? c.name : "";
  }

  function categoryType(data, id) {
    var c = categoryById(data, id);
    return c ? c.type : "Expense";
  }

  function defaultAccountFor(data, categoryId) {
    var c = categoryById(data, categoryId);
    return c && c.defaultAccountId ? c.defaultAccountId : "";
  }

  // Case-insensitive name lookup, for CSV import and similar.
  function accountByName(data, name) {
    var key = String(name == null ? "" : name).trim().toLowerCase();
    if (!key) return null;
    for (var i = 0; i < data.accounts.length; i++) {
      if (data.accounts[i].name.toLowerCase() === key) return data.accounts[i];
    }
    return null;
  }

  function categoryByName(data, name) {
    var key = String(name == null ? "" : name).trim().toLowerCase();
    if (!key) return null;
    for (var i = 0; i < data.categories.length; i++) {
      if (data.categories[i].name.toLowerCase() === key) return data.categories[i];
    }
    return null;
  }

  // Rate that applies on `payDate`: the most recent rate dated on or before it.
  function rateFor(data, payDate) {
    var rates = (data.settings.hourlyRates || [])
      .filter(function (r) { return r.date; })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var found = 0;
    for (var i = 0; i < rates.length; i++) {
      if (!payDate || rates[i].date <= payDate) found = Store.num(rates[i].rate, 0);
      else break;
    }
    return found;
  }

  function sortedAllocations(data) {
    return (data.allocations || []).slice().sort(function (a, b) {
      return Store.num(a.order, 0) - Store.num(b.order, 0);
    });
  }

  function allocationPercentTotal(data) {
    return sortedAllocations(data).reduce(function (s, a) {
      return s + Store.num(a.percent, 0);
    }, 0);
  }

  // -------------------------------------
  // Income row maths
  // -------------------------------------

  // Returns the full derived picture for one pay period.
  function payRow(data, row) {
    var s = data.settings;
    var rate = (row.rateOverride != null && row.rateOverride !== "")
      ? Store.num(row.rateOverride, 0)
      : rateFor(data, row.payDate);

    var hours = Store.num(row.hours, 0);
    var otHours = Store.num(row.overtimeHours, 0);

    var ordinary = hours * rate;
    var overtime = otHours * rate * Store.num(s.overtime15, 1.5);
    var gross = ordinary + overtime;
    var tax = Store.num(row.tax, 0);
    var net = gross - tax;
    var superAmt = gross * Store.num(s.superRate, 0);

    var allocations = sortedAllocations(data).map(function (a) {
      var pct = Store.num(a.percent, 0);
      return {
        id: a.id,
        name: a.name,
        percent: pct,
        amount: net * pct,
        categoryId: a.categoryId || "",
        accountId: a.accountId || s.pay.accountId
      };
    });

    var allocTotal = allocations.reduce(function (sum, a) { return sum + a.amount; }, 0);
    var pctTotal = allocations.reduce(function (sum, a) { return sum + a.percent; }, 0);

    var periodEnd = row.payDate ? addDays(row.payDate, -Store.num(s.daysAfterPeriodEnds, 0)) : "";
    var periodStart = periodEnd ? addDays(periodEnd, -Store.num(s.periodLength, 0)) : "";

    return {
      id: row.id,
      payDate: row.payDate,
      periodStart: periodStart,
      periodEnd: periodEnd,
      rate: rate,
      rateIsOverride: row.rateOverride != null && row.rateOverride !== "",
      hours: hours,
      overtimeHours: otHours,
      ordinary: ordinary,
      overtime: overtime,
      gross: gross,
      tax: tax,
      net: net,
      superAmt: superAmt,
      allocations: allocations,
      allocTotal: allocTotal,
      allocCheck: allocTotal - net,
      percentTotal: pctTotal,
      balanced: Math.abs(pctTotal - 1) < 0.0001,
      processed: !!row.processed,
      note: row.note || ""
    };
  }

  function allPayRows(data) {
    return data.income
      .map(function (r) { return payRow(data, r); })
      .sort(function (a, b) { return (a.payDate || "") < (b.payDate || "") ? 1 : -1; });
  }

  /**
   * The transactions a pay produces.
   *
   * The full net lands in the pay account, then each allocation moves
   * its share onward. An allocation with no category, or one pointing
   * back at the pay account, simply stays put and writes nothing —
   * that is how "everyday spending" works without being special-cased.
   */
  function payTransactions(data, row) {
    var p = payRow(data, row);
    var payAccountId = data.settings.pay.accountId;
    var out = [];

    function push(desc, categoryId, amount, accountId, fromAccountId) {
      var rounded = Math.round(amount * 100) / 100;
      if (!rounded || !categoryId || !accountId) return;
      out.push({
        date: p.payDate,
        description: desc,
        categoryId: categoryId,
        amount: rounded,
        accountId: accountId,
        fromAccountId: fromAccountId || "",
        source: "pay",
        incomeId: row.id
      });
    }

    push("Pay", data.settings.pay.categoryId, p.net, payAccountId, "");

    p.allocations.forEach(function (a) {
      if (!a.categoryId) return;                       // stays in the pay account
      var type = categoryType(data, a.categoryId);

      if (type === "Transfer") {
        if (!a.accountId || a.accountId === payAccountId) return;
        push(a.name, a.categoryId, a.amount, a.accountId, payAccountId);
      } else if (type === "Expense") {
        push(a.name, a.categoryId, a.amount, a.accountId || payAccountId, "");
      } else {
        push(a.name, a.categoryId, a.amount, a.accountId || payAccountId, "");
      }
    });

    return out;
  }

  // -------------------------------------
  // Transactions & balances
  // -------------------------------------

  // Signed effect of a transaction on one account.
  function effectOn(data, txn, accountId) {
    var type = categoryType(data, txn.categoryId);
    var amt = Store.num(txn.amount, 0);
    var total = 0;
    if (type === "Income" && txn.accountId === accountId) total += amt;
    if (type === "Expense" && txn.accountId === accountId) total -= amt;
    if (type === "Transfer") {
      if (txn.accountId === accountId) total += amt;
      if (txn.fromAccountId === accountId) total -= amt;
    }
    return total;
  }

  function accountBalances(data, upToISO) {
    return data.accounts.map(function (acc) {
      var bal = Store.num(acc.openingBalance, 0);
      data.transactions.forEach(function (t) {
        if (upToISO && t.date > upToISO) return;
        bal += effectOn(data, t, acc.id);
      });
      return {
        id: acc.id, name: acc.name, balance: bal,
        opening: Store.num(acc.openingBalance, 0)
      };
    });
  }

  function balanceOf(data, accountId) {
    var acc = accountById(data, accountId);
    if (!acc) return 0;
    var bal = Store.num(acc.openingBalance, 0);
    data.transactions.forEach(function (t) { bal += effectOn(data, t, accountId); });
    return bal;
  }

  function netWorth(data) {
    return accountBalances(data).reduce(function (sum, a) { return sum + a.balance; }, 0);
  }

  // Income / expense totals over a window. Transfers are excluded —
  // moving your own money is not income and not spending.
  function flowTotals(data, from, to) {
    var income = 0, expense = 0;
    data.transactions.forEach(function (t) {
      if (!inRange(t.date, from, to)) return;
      var type = categoryType(data, t.categoryId);
      var amt = Store.num(t.amount, 0);
      if (type === "Income") income += amt;
      else if (type === "Expense") expense += amt;
    });
    return {
      income: income,
      expense: expense,
      net: income - expense,
      savingsRate: income > 0 ? (income - expense) / income : 0
    };
  }

  /**
   * Expense totals per category, largest first.
   * `rows` may be supplied to respect the caller's current filters;
   * otherwise the whole transaction list is used.
   */
  function spendingByCategory(data, from, to, rows) {
    var source = rows || data.transactions;
    var map = {};
    source.forEach(function (t) {
      if (!rows && !inRange(t.date, from, to)) return;
      if (categoryType(data, t.categoryId) !== "Expense") return;
      map[t.categoryId] = (map[t.categoryId] || 0) + Store.num(t.amount, 0);
    });
    return Object.keys(map)
      .map(function (id) {
        return { categoryId: id, category: categoryName(data, id) || "Uncategorised", total: map[id] };
      })
      .sort(function (a, b) { return b.total - a.total; });
  }

  // -------------------------------------
  // Reporting ranges
  //
  // The dashboard can look at a week, a month, a financial year or
  // everything. Each preset resolves an anchor date to a window plus
  // the labels needed to describe it.
  // -------------------------------------

  var WEEK_START = 0;   // Sunday, matching the Life Admin calendar

  function startOfWeek(iso) {
    var d = parseDate(iso) || new Date();
    var diff = (d.getDay() - WEEK_START + 7) % 7;
    d.setDate(d.getDate() - diff);
    return toISO(d);
  }

  var RANGE_PRESETS = [
    { id: "week", label: "Week" },
    { id: "month", label: "Month" },
    { id: "year", label: "Year" },
    { id: "all", label: "All time" }
  ];

  // Oldest and newest dates anywhere in the data, for the "all" preset.
  function dataExtent(data) {
    var dates = [];
    data.transactions.forEach(function (t) { if (t.date) dates.push(t.date); });
    data.income.forEach(function (r) { if (r.payDate) dates.push(r.payDate); });
    if (!dates.length) return { from: "", to: "" };
    dates.sort();
    return { from: dates[0], to: dates[dates.length - 1] };
  }

  /**
   * Resolve a preset + anchor into a reporting window.
   * Returns { preset, anchor, from, to, label, sub, navigable }.
   */
  function rangeFor(data, preset, anchor, settings) {
    var s = settings || data.settings;
    var a = anchor || today();

    if (preset === "week") {
      var wFrom = startOfWeek(a);
      var wTo = addDays(wFrom, 6);
      var sameMonth = wFrom.slice(0, 7) === wTo.slice(0, 7);
      return {
        preset: preset, anchor: wFrom, from: wFrom, to: wTo, navigable: true,
        label: sameMonth
          ? shortDate(wFrom) + " – " + parseDate(wTo).getDate() +
            " " + parseDate(wTo).toLocaleDateString(undefined, { month: "short", year: "numeric" })
          : shortDate(wFrom) + " – " + dateLabel(wTo),
        sub: "Week"
      };
    }

    if (preset === "year") {
      var startMonth = Store.num(s.financialYearStartMonth, 1);
      var fy = financialYear(a, startMonth);
      var y1 = parseDate(fy.from).getFullYear();
      var y2 = parseDate(fy.to).getFullYear();
      return {
        preset: preset, anchor: fy.from, from: fy.from, to: fy.to, navigable: true,
        label: startMonth === 1 ? String(y1) : "FY " + y1 + "–" + String(y2).slice(2),
        sub: startMonth === 1 ? "Calendar year" : "Financial year"
      };
    }

    if (preset === "all") {
      var ext = dataExtent(data);
      return {
        preset: preset, anchor: a,
        from: ext.from || "", to: ext.to || today(), navigable: false,
        label: ext.from ? dateLabel(ext.from) + " – " + dateLabel(ext.to) : "Everything",
        sub: "All time"
      };
    }

    var m = monthBounds(a);
    return {
      preset: "month", anchor: m.from, from: m.from, to: m.to, navigable: true,
      label: m.label, sub: "Month"
    };
  }

  // Move an anchor forward or back by whole periods.
  function shiftRange(data, preset, anchor, delta, settings) {
    var s = settings || data.settings;
    var a = anchor || today();

    if (preset === "week") return startOfWeek(addDays(a, delta * 7));

    if (preset === "year") {
      var d = parseDate(a) || new Date();
      return toISO(new Date(d.getFullYear() + delta, d.getMonth(), 1));
    }

    if (preset === "all") return a;

    var md = parseDate(a) || new Date();
    return toISO(new Date(md.getFullYear(), md.getMonth() + delta, 1));
  }

  // Is there any data beyond this window in the given direction?
  // Used to grey out the arrows rather than let people scroll into the void.
  function hasDataBeyond(data, range, direction) {
    var ext = dataExtent(data);
    if (!ext.from) return false;
    return direction < 0 ? ext.from < range.from : ext.to > range.to;
  }

  function monthBounds(iso) {
    var d = parseDate(iso) || new Date();
    var first = new Date(d.getFullYear(), d.getMonth(), 1);
    var last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return {
      from: toISO(first), to: toISO(last),
      label: first.toLocaleDateString(undefined, { month: "long", year: "numeric" })
    };
  }

  // Every month that has at least one transaction, newest first.
  function monthsWithData(data) {
    var seen = {};
    data.transactions.forEach(function (t) { if (t.date) seen[monthKey(t.date)] = true; });
    seen[monthKey(today())] = true;
    return Object.keys(seen).sort().reverse();
  }

  // -------------------------------------
  // Calendar
  // -------------------------------------

  var WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  function weekdayNames(style) {
    // Derived from a known Sunday so the labels follow the user's locale
    // while the grid itself always starts on Sunday.
    var base = new Date(2024, 8, 1); // 1 Sep 2024 was a Sunday
    var out = [];
    for (var i = 0; i < 7; i++) {
      var d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      out.push({
        full: WEEKDAYS[i],
        label: d.toLocaleDateString(undefined, { weekday: style || "short" })
      });
    }
    return out;
  }

  /**
   * A month laid out as whole weeks starting Sunday, so the grid is
   * always a clean 7 columns with leading and trailing days filled in
   * from the neighbouring months.
   */
  function monthGrid(iso) {
    var d = parseDate(iso) || new Date();
    var first = new Date(d.getFullYear(), d.getMonth(), 1);
    var monthIndex = first.getMonth();
    var cursor = parseDate(startOfWeek(toISO(first)));
    var todayISO = today();
    var weeks = [];

    // Six rows covers every possible month layout; trim any that are
    // entirely outside the month so short months do not leave a blank row.
    for (var w = 0; w < 6; w++) {
      var week = [];
      for (var i = 0; i < 7; i++) {
        var cellISO = toISO(cursor);
        week.push({
          iso: cellISO,
          day: cursor.getDate(),
          inMonth: cursor.getMonth() === monthIndex,
          isToday: cellISO === todayISO,
          isWeekend: cursor.getDay() === 0 || cursor.getDay() === 6
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      if (week.some(function (c) { return c.inMonth; })) weeks.push(week);
    }

    return {
      monthKey: monthKey(toISO(first)),
      from: toISO(first),
      to: toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
      label: first.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
      weekdays: weekdayNames("short"),
      weeks: weeks
    };
  }

  // Tasks bucketed by due date, for dropping onto a calendar grid.
  function tasksByDate(data) {
    var map = {};
    data.tasks.forEach(function (t) {
      if (!t.dueDate) return;
      (map[t.dueDate] = map[t.dueDate] || []).push(t);
    });
    Object.keys(map).forEach(function (k) {
      map[k].sort(function (a, b) {
        var done = (a.status === "Done") - (b.status === "Done");
        return done || (a.title < b.title ? -1 : 1);
      });
    });
    return map;
  }

  // -------------------------------------
  // Work totals
  // -------------------------------------

  function workTotals(data, from, to) {
    var t = { gross: 0, net: 0, tax: 0, superAmt: 0, hours: 0, pays: 0 };
    data.income.forEach(function (row) {
      if (!inRange(row.payDate, from, to)) return;
      var p = payRow(data, row);
      t.gross += p.gross;
      t.net += p.net;
      t.tax += p.tax;
      t.superAmt += p.superAmt;
      t.hours += p.hours + p.overtimeHours;
      t.pays += 1;
    });
    return t;
  }

  // -------------------------------------
  // Goals
  // -------------------------------------

  function goalRow(data, goal) {
    var current = goal.linkedAccountId ? balanceOf(data, goal.linkedAccountId) : 0;
    var target = Store.num(goal.targetAmount, 0);
    var remaining = Math.max(target - current, 0);
    var progress = target > 0 ? current / target : 0;
    var months = goal.targetDate ? monthsBetween(today(), goal.targetDate) : null;
    var monthlyNeeded = (months && months > 0) ? remaining / months : (remaining > 0 ? remaining : 0);

    return {
      id: goal.id,
      name: goal.name,
      linkedAccountId: goal.linkedAccountId,
      linkedAccount: accountName(data, goal.linkedAccountId),
      target: target,
      current: current,
      remaining: remaining,
      progress: progress,
      targetDate: goal.targetDate,
      monthsRemaining: months,
      monthlyNeeded: monthlyNeeded,
      complete: target > 0 && current >= target,
      overdue: goal.targetDate && goal.targetDate < today() && !(target > 0 && current >= target)
    };
  }

  function allGoals(data) {
    return data.goals.map(function (g) { return goalRow(data, g); });
  }

  // -------------------------------------
  // Tasks
  // -------------------------------------

  function upcomingTasks(data, withinDays) {
    var limit = withinDays == null ? 30 : withinDays;
    return data.tasks
      .filter(function (t) { return t.status !== "Done"; })
      .map(function (t) {
        var days = t.dueDate ? daysBetween(today(), t.dueDate) : null;
        return {
          id: t.id, title: t.title, dueDate: t.dueDate, status: t.status,
          notes: t.notes, daysAway: days,
          overdue: days != null && days < 0
        };
      })
      .filter(function (t) { return t.daysAway == null || t.daysAway <= limit; })
      .sort(function (a, b) {
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate < b.dueDate ? -1 : 1;
      });
  }

  // -------------------------------------
  // Setup completeness — drives the first-run checklist
  // -------------------------------------

  function setupSteps(data) {
    var rateSet = (data.settings.hourlyRates || []).length > 0;
    var balanced = Math.abs(allocationPercentTotal(data) - 1) < 0.0001;
    return [
      {
        id: "rate", label: "Add your hourly rate",
        hint: "So each pay can price itself.",
        done: rateSet, route: "#/setup"
      },
      {
        id: "allocations", label: "Check your pay split",
        hint: "Decide where each part of your pay goes.",
        done: balanced && (data.allocations || []).length > 0, route: "#/setup"
      },
      {
        id: "pay", label: "Record your first pay",
        hint: "Hours, tax, and the date it landed.",
        done: data.income.length > 0, route: "#/income"
      },
      {
        id: "spend", label: "Add a transaction",
        hint: "Or process a pay to generate some.",
        done: data.transactions.length > 0, route: "#/transactions"
      },
      {
        id: "goal", label: "Set a savings goal",
        hint: "Optional, but it makes the dashboard sing.",
        done: data.goals.length > 0, route: "#/goals"
      }
    ];
  }

  return {
    parseDate: parseDate, toISO: toISO, addDays: addDays, today: today,
    monthKey: monthKey, monthName: monthName, monthBounds: monthBounds,
    monthsWithData: monthsWithData, daysBetween: daysBetween,
    monthsBetween: monthsBetween, financialYear: financialYear, inRange: inRange,
    startOfWeek: startOfWeek, RANGE_PRESETS: RANGE_PRESETS, rangeFor: rangeFor,
    shiftRange: shiftRange, hasDataBeyond: hasDataBeyond, dataExtent: dataExtent,
    monthGrid: monthGrid, tasksByDate: tasksByDate, weekdayNames: weekdayNames,
    money: money, percent: percent, dateLabel: dateLabel, shortDate: shortDate,
    accountById: accountById, categoryById: categoryById,
    accountName: accountName, categoryName: categoryName,
    accountByName: accountByName, categoryByName: categoryByName,
    categoryType: categoryType, defaultAccountFor: defaultAccountFor,
    rateFor: rateFor,
    sortedAllocations: sortedAllocations, allocationPercentTotal: allocationPercentTotal,
    payRow: payRow, allPayRows: allPayRows, payTransactions: payTransactions,
    accountBalances: accountBalances, balanceOf: balanceOf, netWorth: netWorth,
    flowTotals: flowTotals, spendingByCategory: spendingByCategory,
    workTotals: workTotals, goalRow: goalRow, allGoals: allGoals,
    upcomingTasks: upcomingTasks, effectOn: effectOn, setupSteps: setupSteps
  };
})();
