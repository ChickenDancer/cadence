/* =========================================================
   Cadence — bank statement import

   Turns a raw bank CSV export into Cadence transactions. No DOM in here,
   same rule as calc.js: this file only parses and proposes, it never
   writes to Store and never touches the page. views.js owns the review
   screen and is the only thing allowed to call Store.upsert with what
   this file builds.

   The three things a bank export gets wrong for Cadence, and how this
   file fixes each one before anything is shown to the user:

     1. Amounts are Debit/Credit columns, or occasionally a single signed
        Amount column — never Cadence's own shape.
     2. The bank's own category ("Food & Drink", "Personal") rarely
        matches one of the user's categories by name, so every row needs
        a guess, not a lookup.
     3. Moving money between the user's own accounts appears as two
        ordinary-looking rows — a debit in one export, a credit in
        another, or both in the same export if it covers several
        accounts. Import either side as a plain transaction and the
        transfer is double-counted.

   Nothing here is final. Every guess is a suggestion the review screen
   shows and lets the user change before a single row is written.
   ========================================================= */

var BankImport = (function () {
  "use strict";

  // -------------------------------------
  // CSV parsing — a small, self-contained copy of the one in views.js.
  // Bank exports are not Cadence's own file format, so this stays
  // separate rather than reaching into another view module for it.
  // -------------------------------------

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

  // -------------------------------------
  // Column detection — matched by header name, not position, so a
  // reasonably-shaped export from a different bank still has a chance.
  // -------------------------------------

  var HEADER_ALIASES = {
    date: ["transaction date", "date", "posted date"],
    details: ["details", "description", "merchant", "narrative", "payee"],
    account: ["account", "account name"],
    category: ["category"],
    subcategory: ["subcategory", "sub category", "sub-category"],
    debit: ["debit", "amount out", "withdrawal", "withdrawal amount", "money out"],
    credit: ["credit", "amount in", "deposit", "deposit amount", "money in"],
    amount: ["amount"],
    original: ["original description", "reference", "particulars"]
  };

  function findCol(headerRow, aliases) {
    var lower = headerRow.map(function (h) { return String(h == null ? "" : h).trim().toLowerCase(); });
    for (var i = 0; i < aliases.length; i++) {
      var idx = lower.indexOf(aliases[i]);
      if (idx >= 0) return idx;
    }
    return -1;
  }

  function detectColumns(headerRow) {
    var cols = {};
    Object.keys(HEADER_ALIASES).forEach(function (key) {
      cols[key] = findCol(headerRow, HEADER_ALIASES[key]);
    });
    return cols;
  }

  function normaliseDate(v) {
    var s = String(v == null ? "" : v).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

    // "31 Jul 2026" — the exact shape this bank's export uses.
    var months = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
                   jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
    var m2 = /^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})$/.exec(s);
    if (m2) {
      var mon = months[m2[2].slice(0, 3).toLowerCase()];
      if (mon) return m2[3] + "-" + mon + "-" + m2[1].padStart(2, "0");
    }

    // d/m/y or d-m-y, day first (Australian format, matches the bank export).
    var m = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/.exec(s);
    if (m) {
      var day = m[1].padStart(2, "0"), mth = m[2].padStart(2, "0");
      var yr = m[3].length === 2 ? "20" + m[3] : m[3];
      return yr + "-" + mth + "-" + day;
    }

    var d = new Date(s);
    return isNaN(d.getTime()) ? "" : Calc.toISO(d);
  }

  /**
   * Read the raw file. Returns:
   *   { ok:true, rows:[...], accountNames:[...] }   on a file we can read
   *   { ok:false, error:"…" }                        on one we can't
   *
   * accountNames lists every distinct value seen in an Account column —
   * empty if the file has no such column (a single-account export, the
   * common case) or holds just one value throughout.
   */
  function parseFile(text) {
    var rows = parseCSV(text);
    if (rows.length < 2) return { ok: false, error: "That file has no rows." };

    var cols = detectColumns(rows[0]);
    var hasAmount = cols.debit >= 0 || cols.credit >= 0 || cols.amount >= 0;
    if (cols.date < 0 || !hasAmount) {
      return { ok: false, error: "Could not find a date column and an amount column " +
        "(Debit/Credit, or Amount). This may not be a transaction export." };
    }

    var num = function (v) {
      if (v == null) return 0;
      var n = parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
      return isFinite(n) ? n : 0;
    };

    var out = [], accSeen = {};
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      if (!r.length) continue;
      var dateRaw = cols.date >= 0 ? r[cols.date] : "";
      var date = normaliseDate(dateRaw);
      if (!date) continue;

      var debit = cols.debit >= 0 ? num(r[cols.debit]) : 0;
      var credit = cols.credit >= 0 ? num(r[cols.credit]) : 0;
      var signed = cols.amount >= 0 ? num(r[cols.amount]) : (credit - debit);
      var amount = Math.round(Math.abs(signed) * 100) / 100;
      if (!amount) continue;                       // a $0 adjustment row carries nothing to import

      var acctName = cols.account >= 0 ? String(r[cols.account] || "").trim() : "";
      if (acctName) accSeen[acctName] = true;

      out.push({
        rowIndex: i,
        date: date,
        details: cols.details >= 0 ? String(r[cols.details] || "").trim() : "",
        original: cols.original >= 0 ? String(r[cols.original] || "").trim() : "",
        bankCategory: cols.category >= 0 ? String(r[cols.category] || "").trim() : "",
        bankSubcategory: cols.subcategory >= 0 ? String(r[cols.subcategory] || "").trim() : "",
        sourceAccountName: acctName,
        direction: signed >= 0 ? "credit" : "debit",     // credit = money in, debit = money out
        amount: amount
      });
    }

    if (!out.length) return { ok: false, error: "No usable rows found — check the date and amount columns." };
    return { ok: true, rows: out, accountNames: Object.keys(accSeen) };
  }

  // -------------------------------------
  // Description cleanup — strips the receipt-number noise banks append,
  // the same trim used when this was done by hand.
  // -------------------------------------

  function cleanDescription(s) {
    s = String(s == null ? "" : s);
    s = s.replace(/\s*Receipt number:.*$/i, "");
    s = s.replace(/\s*-?\s*Internal Transfer\s*$/i, "");
    s = s.replace(/\s*Payment date:.*$/i, "");
    s = s.replace(/\s*-\s*Crn \d+.*$/i, "");
    return s.replace(/\s{2,}/g, " ").trim().replace(/^-+|-+$/g, "").trim();
  }

  // -------------------------------------
  // Category guessing
  //
  // Two layers: the bank's own Category/Subcategory gives a first guess,
  // then a small keyword table looks at the merchant text for anything
  // the bank's own category misses or gets generic (its "Personal" and
  // "Financial" buckets, mainly). Every guess is checked against the
  // row's own direction (debit/credit) before being offered, so a
  // keyword can never suggest an Expense category for money coming in.
  // -------------------------------------

  var CATEGORY_BY_BANK_CATEGORY = {
    "food & drink": "Food", "transportation": "Transport", "services": "Transport",
    "gifts & donations": "Giving", "education": "Education", "pets": "Pets",
    "leisure": "Entertainment", "travel": "Entertainment", "home": "Home",
    "insurance": "Insurance", "health & medical": "Health", "sports & fitness": "Entertainment",
    "personal": "Shopping"
  };

  var KEYWORD_RULES = [
    [/hillsong|compassion|tithe|world vision|salvation army|st vincent/i, "Giving"],
    [/spintel|telco|optus|telstra|vodafone|internet|broadband|amaysim/i, "Bills"],
    [/insur/i, "Insurance"],
    [/vet\b|petbarn|pet food|cat food|dog food|petstock/i, "Pets"],
    [/woolworths|coles|iga\b|aldi|foodworks/i, "Food"],
    [/atm|withdrawal fee|account fee|monthly fee|dishonour/i, "Other Expense"],
    [/bunnings|officeworks/i, "Home"]
  ];

  var INCOME_BY_BANK_CATEGORY = {
    "income": "Other Income", "salary": "Pay", "interest": "Interest",
    "tax": "Tax Refund", "government": "Government Payment"
  };

  /**
   * confidence is "high" when something concrete backed the guess — a
   * merchant keyword, the bank's own category, or an explicit salary/
   * interest match — and "low" when nothing matched and the row fell
   * back to a bare Other Expense / Other Income. The review screen uses
   * this to decide what is worth a human glance and what isn't.
   */
  function guessCategoryName(row) {
    var text = (row.details + " " + row.original).toLowerCase();

    for (var i = 0; i < KEYWORD_RULES.length; i++) {
      if (KEYWORD_RULES[i][0].test(text)) return { name: KEYWORD_RULES[i][1], type: "Expense", confidence: "high" };
    }

    if (row.direction === "credit") {
      if (/salary|payroll|wages/i.test(text)) return { name: "Pay", type: "Income", confidence: "high" };
      if (/interest/i.test(text)) return { name: "Interest", type: "Income", confidence: "high" };
      var bySub = INCOME_BY_BANK_CATEGORY[(row.bankSubcategory || "").toLowerCase()];
      var byCat = INCOME_BY_BANK_CATEGORY[(row.bankCategory || "").toLowerCase()];
      var incomeName = bySub || byCat;
      return { name: incomeName || "Other Income", type: "Income", confidence: incomeName ? "high" : "low" };
    }

    if ((row.bankCategory || "").toLowerCase() === "personal" &&
        (row.bankSubcategory || "").toLowerCase() === "religion") {
      return { name: "Giving", type: "Expense", confidence: "high" };
    }
    var mapped = CATEGORY_BY_BANK_CATEGORY[(row.bankCategory || "").toLowerCase()];
    return { name: mapped || "Other Expense", type: "Expense", confidence: mapped ? "high" : "low" };
  }

  // -------------------------------------
  // Transfer detection
  //
  // A bank writes a transfer as "To Savings - Internal Transfer" or
  // "From Everyday - ...". If the named account is one of the user's own
  // Cadence accounts, the row is a transfer end, not an expense or income
  // — the review screen shows it as one immediately rather than making
  // the user notice and fix it by hand.
  // -------------------------------------

  /**
   * Resolves "To/From <Name> -" to a Cadence account id, checked two ways:
   *
   *   1. Against accountMap — the mapping the user just gave for THIS
   *      file's own account names. A bank export always names its own
   *      accounts exactly as its Account column does, so this catches a
   *      transfer even when the user has since renamed or merged the
   *      account on the Cadence side (the common case: several bank
   *      accounts collapsed into one "Everyday").
   *   2. Against existing Cadence account names directly, for a target
   *      that is not one of this file's own accounts at all — a
   *      single-account export mentioning "To Savings", say.
   *
   * Checking accountMap first matters: without it, a rename breaks the
   * match entirely and the row falls back to being guessed as an
   * ordinary expense or income instead of recognised as a transfer.
   */
  function resolveTransferAccountId(row, data, accountMap) {
    var m = /^(?:to|from)\s+(.+?)\s*-\s/i.exec(row.details);
    if (!m) return null;
    var wanted = m[1].trim().toLowerCase();

    var mapKeys = Object.keys(accountMap);
    for (var i = 0; i < mapKeys.length; i++) {
      if (mapKeys[i].toLowerCase() === wanted) return accountMap[mapKeys[i]];
    }
    for (var j = 0; j < data.accounts.length; j++) {
      if (data.accounts[j].name.toLowerCase() === wanted) return data.accounts[j].id;
    }
    return null;
  }

  // -------------------------------------
  // Building proposals
  //
  // accountMap: { sourceAccountNameInFile: cadenceAccountId }. For a
  // single-account file this has exactly one entry and every row uses it.
  //
  // Several bank account names commonly map to ONE Cadence account — this
  // is normal, not an edge case, whenever the user has streamlined their
  // accounts since the statement's accounts were set up. A transfer
  // between two bank accounts that both land on the same Cadence account
  // has no real effect any more: the money never left "the account" from
  // Cadence's point of view. Recording it anyway would add a full expense
  // on one side and a full income on the other for a movement worth zero
  // — inflating both totals for nothing. These rows are pulled out into
  // `skippedInternal` and never become a transaction.
  //
  // Returns { proposals, skippedInternal }.
  // -------------------------------------

  function buildProposals(parsed, data, accountMap) {
    var accountsById = {};
    data.accounts.forEach(function (a) { accountsById[a.id] = a; });
    var nameToId = {};
    Object.keys(accountMap).forEach(function (k) { nameToId[k.toLowerCase()] = accountMap[k]; });

    var singleAccountId = Object.keys(accountMap).length === 1
      ? accountMap[Object.keys(accountMap)[0]] : null;

    var proposals = [], skippedInternal = [];

    parsed.rows.forEach(function (row, i) {
      var ownAccountId = row.sourceAccountName
        ? (nameToId[row.sourceAccountName.toLowerCase()] || singleAccountId)
        : singleAccountId;

      var targetId = resolveTransferAccountId(row, data, accountMap);
      var targetName = (targetId && accountsById[targetId]) ? accountsById[targetId].name : null;

      if (targetId && ownAccountId && targetId === ownAccountId) {
        skippedInternal.push({
          date: row.date, amount: row.amount,
          description: cleanDescription(row.details) || row.original || "Transaction"
        });
        return;
      }

      var isTransfer = !!(targetId && ownAccountId);
      var guess = isTransfer ? null : guessCategoryName(row);

      // A salary credit belongs on the Income Tracker, not in the
      // transaction list — that is where hours, tax and super get
      // recorded, and Process is what actually moves the money. Writing
      // it as a plain transaction here would skip all of that, and later
      // processing the same pay by hand would then double it up.
      var isPayCandidate = !isTransfer && guess.name === "Pay" && guess.type === "Income";

      proposals.push({
        proposalId: "p" + i,
        rowIndex: row.rowIndex,
        date: row.date,
        description: cleanDescription(row.details) || row.original || "Transaction",
        amount: row.amount,
        direction: row.direction,
        sourceAccountName: row.sourceAccountName,
        ownAccountId: ownAccountId || "",
        isTransfer: isTransfer,
        transferAccountId: isTransfer ? targetId : "",
        transferAccountName: isTransfer ? targetName : "",
        suggestedCategoryName: guess ? guess.name : "",
        suggestedType: isTransfer ? "Transfer" : guess.type,
        confidence: isTransfer ? "high" : guess.confidence,
        isPayCandidate: isPayCandidate,
        sendToIncomeTracker: isPayCandidate,
        included: true,
        duplicate: false
      });
    });

    return { proposals: dedupeTransfers(proposals), skippedInternal: skippedInternal };
  }

  /**
   * A file covering several of the user's own accounts describes the
   * same movement twice — once from each side. Collapse same-day,
   * same-amount transfer pairs between the same two accounts into one,
   * keeping the first and dropping the rest, so the movement is written
   * once rather than twice.
   */
  function dedupeTransfers(proposals) {
    var seen = [];
    return proposals.filter(function (p) {
      if (!p.isTransfer) return true;
      var pairKey = [p.ownAccountId, p.transferAccountId].sort().join("|");
      var hit = seen.filter(function (s) {
        return s.pairKey === pairKey && s.amount === p.amount &&
               Math.abs(daysBetween(s.date, p.date)) <= 2;
      })[0];
      if (hit) return false;
      seen.push({ pairKey: pairKey, amount: p.amount, date: p.date });
      return true;
    });
  }

  function daysBetween(a, b) {
    var da = new Date(a + "T00:00:00"), db = new Date(b + "T00:00:00");
    return Math.round((db - da) / 86400000);
  }

  /**
   * Flags a proposal that looks like it is already in Cadence — same
   * date, same account, same amount to the cent. Marked, not dropped:
   * the review screen unticks it by default but the user can still
   * include it if the match is a coincidence.
   */
  function markDuplicates(proposals, existingTransactions, existingIncome) {
    proposals.forEach(function (p) {
      // A pay candidate isn't written as a transaction, so there is
      // nothing there to match against — check it against existing
      // Income Tracker pays by date instead. Amount can't be compared
      // directly: a pay's recorded value is hours/tax, not a flat total.
      if (p.isPayCandidate && p.sendToIncomeTracker) {
        p.duplicate = (existingIncome || []).some(function (r) { return r.payDate === p.date; });
      } else {
        p.duplicate = existingTransactions.some(function (t) {
          return t.date === p.date && t.accountId === p.ownAccountId &&
                 Math.abs(t.amount - p.amount) < 0.005;
        });
      }
      if (p.duplicate) p.included = false;
    });
    return proposals;
  }

  return {
    parseFile: parseFile,
    buildProposals: buildProposals,
    markDuplicates: markDuplicates,
    guessCategoryName: guessCategoryName,
    cleanDescription: cleanDescription
  };
})();
