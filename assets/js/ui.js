/* =========================================================
   Cadence — UI toolkit
   Escaping, toasts, the modal/form builder and a few
   small render helpers shared by every view.
   ========================================================= */

var UI = (function () {
  "use strict";

  // -------------------------------------
  // Text helpers
  // -------------------------------------

  function esc(value) {
    if (value == null) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function attr(value) { return esc(value); }

  // -------------------------------------
  // Toasts
  // -------------------------------------

  function toast(message, kind) {
    var host = document.getElementById("toastHost");
    var el = document.createElement("div");
    el.className = "toast" + (kind === "error" ? " err" : "");
    el.textContent = message;
    host.appendChild(el);
    setTimeout(function () {
      el.style.transition = "opacity .25s ease";
      el.style.opacity = "0";
      setTimeout(function () { el.remove(); }, 260);
    }, kind === "error" ? 4200 : 2400);
  }

  // -------------------------------------
  // Modal
  // -------------------------------------

  var host = null, form = null, titleEl = null, saveBtn = null;
  var activeSubmit = null;
  var activeClose = null;
  var lastFocused = null;

  function initModal() {
    host = document.getElementById("modalHost");
    form = document.getElementById("modalForm");
    titleEl = document.getElementById("modalTitle");
    saveBtn = document.getElementById("modalSave");

    document.getElementById("modalClose").addEventListener("click", closeModal);
    document.getElementById("modalCancel").addEventListener("click", closeModal);
    host.addEventListener("mousedown", function (e) { if (e.target === host) closeModal(); });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !host.hidden) closeModal();
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!activeSubmit) return;
      clearErrors(form);
      var values = readForm(form);
      var result = activeSubmit(values, form);
      if (result !== false) { activeClose = null; closeModal(); }
    });
  }

  // `activeClose` fires only when the modal is dismissed without saving,
  // which is how confirm() learns the answer was "no".
  function closeModal() {
    if (!host) return;
    var dismissed = activeClose;
    host.hidden = true;
    form.innerHTML = "";
    activeSubmit = null;
    activeClose = null;
    saveBtn.classList.remove("danger");
    if (lastFocused && lastFocused.focus) { try { lastFocused.focus(); } catch (e) {} }
    if (dismissed) dismissed();
  }

  /**
   * fields: array of
   *   { name, label, type, value, options, required, step, min, max,
   *     placeholder, help, half, disabled, rows }
   * type: text | number | date | select | textarea | checkbox | static
   */
  function modal(opts) {
    if (!host) initModal();
    lastFocused = document.activeElement;

    titleEl.textContent = opts.title || "";
    saveBtn.textContent = opts.saveLabel || "Save";
    saveBtn.hidden = opts.hideSave === true;
    host.querySelector(".modal-card").classList.toggle("wide", opts.wide === true);

    var html = "";
    if (opts.intro) html += '<p class="help" style="margin-bottom:14px">' + esc(opts.intro) + "</p>";
    if (opts.topHTML) html += opts.topHTML;

    var pending = [];
    (opts.fields || []).forEach(function (f) {
      if (f.half) {
        pending.push(f);
        if (pending.length === 2) { html += rowPair(pending[0], pending[1]); pending = []; }
      } else {
        if (pending.length) { html += field(pending[0]); pending = []; }
        html += field(f);
      }
    });
    if (pending.length) html += field(pending[0]);

    if (opts.bottomHTML) html += opts.bottomHTML;

    form.innerHTML = html;
    activeSubmit = opts.onSave || null;
    activeClose = opts.onDismiss || null;
    host.hidden = false;

    if (opts.onRender) opts.onRender(form);

    var first = form.querySelector("input:not([type=hidden]):not([disabled]), select, textarea");
    if (first) setTimeout(function () { first.focus(); if (first.select) first.select(); }, 30);
  }

  function rowPair(a, b) {
    return '<div class="field-row">' + field(a) + field(b) + "</div>";
  }

  function field(f) {
    var id = "f_" + f.name;
    var req = f.required ? " required" : "";
    var dis = f.disabled ? " disabled" : "";
    var ph = f.placeholder ? ' placeholder="' + attr(f.placeholder) + '"' : "";
    var body;

    if (f.type === "static") {
      body = '<div class="mono">' + esc(f.value) + "</div>";
    } else if (f.type === "select") {
      var opts = (f.options || []).map(function (o) {
        var value = (typeof o === "object") ? o.value : o;
        var label = (typeof o === "object") ? o.label : o;
        var sel = String(value) === String(f.value == null ? "" : f.value) ? " selected" : "";
        return '<option value="' + attr(value) + '"' + sel + ">" + esc(label) + "</option>";
      }).join("");
      body = '<select id="' + id + '" name="' + attr(f.name) + '"' + req + dis + ">" + opts + "</select>";
    } else if (f.type === "textarea") {
      body = '<textarea id="' + id + '" name="' + attr(f.name) + '" rows="' + (f.rows || 3) + '"' + ph + dis + ">" +
        esc(f.value == null ? "" : f.value) + "</textarea>";
    } else if (f.type === "checkbox") {
      return '<div class="field"><label class="check"><input type="checkbox" id="' + id +
        '" name="' + attr(f.name) + '"' + (f.value ? " checked" : "") + dis + "> <span>" + esc(f.label) + "</span></label>" +
        (f.help ? '<span class="help">' + esc(f.help) + "</span>" : "") + "</div>";
    } else {
      var extra = "";
      if (f.type === "number") {
        var step = f.step || "0.01";
        // A field whose own step is a whole number (hours are not —
        // Cadence's own hours/rate/tax fields all take fractions) gets
        // the plain numeric keypad; anything fractional gets the one
        // with a decimal key.
        var mode = /\./.test(String(step)) ? "decimal" : "numeric";
        extra = ' step="' + attr(step) + '"' +
          (f.min != null ? ' min="' + attr(f.min) + '"' : "") +
          (f.max != null ? ' max="' + attr(f.max) + '"' : "") +
          ' inputmode="' + mode + '"';
      }
      body = '<input type="' + attr(f.type || "text") + '" id="' + id + '" name="' + attr(f.name) +
        '" value="' + attr(f.value == null ? "" : f.value) + '"' + extra + ph + req + dis + ">";
    }

    return '<div class="field" data-field="' + attr(f.name) + '"><label for="' + id + '">' +
      esc(f.label) + "</label>" + body +
      (f.help ? '<span class="help">' + esc(f.help) + "</span>" : "") + "</div>";
  }

  // -------------------------------------
  // Inline validation
  //
  // Errors are shown against the field they belong to rather than as a
  // toast, so it is obvious which input needs attention.
  // -------------------------------------

  function setFieldError(formEl, name, message) {
    var wrap = formEl.querySelector('[data-field="' + name + '"]');
    if (!wrap) { toast(message, "error"); return false; }

    wrap.classList.add("invalid");
    var msg = wrap.querySelector(".field-err");
    if (!msg) {
      msg = document.createElement("span");
      msg.className = "field-err";
      wrap.appendChild(msg);
    }
    msg.textContent = message;

    var input = wrap.querySelector("input, select, textarea");
    if (input) {
      input.setAttribute("aria-invalid", "true");
      input.focus();
    }
    return false;
  }

  function clearErrors(formEl) {
    Array.prototype.forEach.call(formEl.querySelectorAll(".field.invalid"), function (w) {
      w.classList.remove("invalid");
      var m = w.querySelector(".field-err");
      if (m) m.remove();
      var i = w.querySelector("input, select, textarea");
      if (i) i.removeAttribute("aria-invalid");
    });
  }

  function readForm(formEl) {
    var values = {};
    Array.prototype.forEach.call(formEl.elements, function (el) {
      if (!el.name) return;
      if (el.type === "checkbox") values[el.name] = el.checked;
      else values[el.name] = el.value;
    });
    return values;
  }

  // -------------------------------------
  // Confirm dialog
  // -------------------------------------

  function confirm(opts) {
    return new Promise(function (resolve) {
      modal({
        title: opts.title || "Are you sure?",
        saveLabel: opts.confirmLabel || "Confirm",
        topHTML: opts.message ? '<p style="margin-bottom:4px">' + esc(opts.message) + "</p>" : "",
        fields: [],
        onSave: function () { resolve(true); },
        onDismiss: function () { resolve(false); }
      });
      if (opts.danger) saveBtn.classList.add("danger");
    });
  }

  // -------------------------------------
  // Small render helpers
  // -------------------------------------

  function bar(fraction, positive) {
    var pct = Math.max(0, Math.min(1, fraction || 0)) * 100;
    return '<div class="bar' + (positive ? " pos" : "") + '"><span style="width:' + pct.toFixed(1) + '%"></span></div>';
  }

  function stat(label, value, opts) {
    var o = opts || {};
    return '<div class="stat' + (o.tile === false ? "" : " tile") + '">' +
      '<span class="label">' + esc(label) + "</span>" +
      '<span class="value' + (o.tone ? " " + o.tone : "") + '">' + esc(value) + "</span>" +
      (o.hint ? '<span class="hint">' + esc(o.hint) + "</span>" : "") +
      "</div>";
  }

  function empty(title, message, actionHTML) {
    return '<div class="empty"><h3>' + esc(title) + "</h3><p>" + esc(message) + "</p>" +
      (actionHTML || "") + "</div>";
  }

  function typePill(type) {
    var cls = type === "Income" ? "income" : type === "Transfer" ? "transfer" : "expense";
    return '<span class="pill ' + cls + '">' + esc(type) + "</span>";
  }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: (mime || "application/json") + ";charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  return {
    esc: esc, attr: attr, toast: toast,
    modal: modal, closeModal: closeModal, confirm: confirm, initModal: initModal,
    bar: bar, stat: stat, empty: empty, typePill: typePill, download: download,
    readForm: readForm, setFieldError: setFieldError, clearErrors: clearErrors
  };
})();
