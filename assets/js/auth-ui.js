/* =========================================================
   Cadence — auth UI

   The sign-in / sign-up modal and the session indicator in the sidebar.
   Kept apart from auth.js so that file stays DOM-free, the same way
   store.js does.

   Built entirely from the existing UI.modal builder and the existing
   CSS tokens, so it inherits every theme automatically.
   ========================================================= */

var AuthUI = (function () {
  "use strict";

  var footEl = null;
  var lastEmail = "";

  function esc(s) { return UI.esc(s); }

  // -------------------------------------
  // Sidebar session indicator
  // -------------------------------------

  // The original wording, kept for the logged-out and unconfigured cases
  // because in both of them it is still exactly true.
  var LOCAL_ONLY = "Everything is stored in this browser only. Export a backup regularly.";

  function render() {
    if (!footEl) footEl = document.querySelector(".sidenav-foot");
    if (!footEl) return;

    // Not set up, or the SDK never loaded: leave the sidebar exactly as it was.
    if (!Auth.available()) {
      footEl.innerHTML = "<p>" + esc(LOCAL_ONLY) + "</p>";
      return;
    }

    if (Auth.signedIn()) {
      // Say plainly where the data actually lives right now, which depends
      // on whether this account has been set up for the cloud yet.
      var note, dot = "", pending = false;
      if (typeof Sync !== "undefined" && Sync.isActive()) {
        var st = Sync.status(), n = Sync.pending();
        if (st === "offline") {
          note = "Offline. " + (n ? n + " change" + (n > 1 ? "s" : "") + " saved here, waiting to sync." : "Changes are saved on this device.");
          dot = " warn";
        } else if (st === "error") {
          note = "Saved on this device, but the last sync failed. It will retry.";
          dot = " warn";
        } else if (st === "syncing") {
          note = "Syncing your data…";
        } else {
          note = "Synced to your account. Open Cadence anywhere to see the same data.";
        }
      } else if (typeof Migrate !== "undefined" && Migrate.isPending()) {
        // Signed in, data in this browser, but it is not in the account yet.
        // Say so plainly and give them the way to fix it.
        note = "This browser's data is not in your account yet.";
        dot = " warn";
        pending = true;
      } else {
        note = "Signed in. Your data is saved in this browser only.";
        dot = " muted";
      }

      footEl.innerHTML =
        '<div class="session" data-state="in">' +
          '<span class="session-dot' + dot + '" aria-hidden="true"></span>' +
          '<span class="session-who" title="' + UI.attr(Auth.email() || "") + '">' +
            esc(Auth.email() || "Signed in") +
          "</span>" +
        "</div>" +
        "<p>" + esc(note) + "</p>" +
        (pending ? '<button class="btn primary btn-sm" data-auth="migrate">Set up cloud sync</button> ' : "") +
        '<button class="btn ghost btn-sm" data-auth="out">Sign out</button>';
    } else {
      footEl.innerHTML =
        "<p>" + esc(LOCAL_ONLY) + "</p>" +
        '<button class="btn ghost btn-sm" data-auth="in">Sign in</button>';
    }

    Array.prototype.forEach.call(footEl.querySelectorAll("[data-auth]"), function (btn) {
      btn.addEventListener("click", function () {
        var act = btn.getAttribute("data-auth");
        if (act === "out") doSignOut();
        else if (act === "migrate") Migrate.resume();
        else open("in");
      });
    });
  }

  function doSignOut() {
    UI.confirm({
      title: "Sign out?",
      message: "Your data stays in this browser. You can sign back in at any time.",
      confirmLabel: "Sign out"
    }).then(function (yes) {
      if (!yes) return;
      Auth.signOut().then(function (res) {
        if (!res.ok) { UI.toast(res.error, "error"); return; }
        UI.toast("Signed out");
      });
    });
  }

  // -------------------------------------
  // Sign in / sign up
  // -------------------------------------

  function busy(on, label) {
    var save = document.getElementById("modalSave");
    if (!save) return;
    save.disabled = on;
    if (on) { save.dataset.label = save.textContent; save.textContent = label || "Working…"; }
    else if (save.dataset.label) { save.textContent = save.dataset.label; }
  }

  function notice(form, message, tone) {
    var box = form.querySelector(".auth-note");
    if (!box) {
      box = document.createElement("div");
      box.className = "auth-note";
      form.insertBefore(box, form.firstChild);
    }
    box.className = "auth-note" + (tone ? " " + tone : "");
    box.textContent = message;
  }

  function open(mode) {
    mode = mode === "up" ? "up" : "in";
    var isUp = mode === "up";

    if (!Auth.available()) {
      UI.toast(Auth.why() === "not-configured"
        ? "Cloud sync is not set up yet."
        : "Could not reach the sign-in service. Check your connection.", "error");
      return;
    }

    UI.modal({
      title: isUp ? "Create an account" : "Sign in",
      saveLabel: isUp ? "Create account" : "Sign in",
      intro: isUp
        ? "An account lets you reach the same data from your phone, tablet and computer. Nothing is uploaded yet — that comes in a later step."
        : "Sign in to this Cadence account. Your data stays in this browser for now.",
      fields: [
        { name: "email", label: "Email", type: "email", required: true, value: lastEmail,
          placeholder: "you@example.com" },
        { name: "password", label: "Password", type: "password", required: true,
          help: isUp ? "At least 6 characters." : "" }
      ],
      bottomHTML:
        '<div class="auth-alt">' +
          (isUp
            ? 'Already have an account? <button type="button" class="linkish" data-go="in">Sign in</button>'
            : 'No account yet? <button type="button" class="linkish" data-go="up">Create one</button>' +
              ' <span class="auth-sep">·</span> ' +
              '<button type="button" class="linkish" data-go="reset">Forgot password?</button>') +
        "</div>",
      onRender: function (form) {
        Array.prototype.forEach.call(form.querySelectorAll("[data-go]"), function (b) {
          b.addEventListener("click", function () {
            var go = b.getAttribute("data-go");
            lastEmail = (form.querySelector("[name=email]") || {}).value || lastEmail;
            UI.closeModal();
            if (go === "reset") openReset(); else open(go);
          });
        });
      },
      onSave: function (v, form) {
        var mail = String(v.email || "").trim();
        var pass = String(v.password || "");
        if (!mail || mail.indexOf("@") < 0) return UI.setFieldError(form, "email", "Enter a valid email address.");
        if (!pass) return UI.setFieldError(form, "password", "Enter your password.");
        if (isUp && pass.length < 6) return UI.setFieldError(form, "password", "Use at least 6 characters.");

        lastEmail = mail;
        busy(true, isUp ? "Creating…" : "Signing in…");

        var run = isUp ? Auth.signUp(mail, pass) : Auth.signIn(mail, pass);
        run.then(function (res) {
          busy(false);
          if (!res.ok) { notice(form, res.error, "bad"); return; }

          if (isUp && res.needsConfirmation) {
            notice(form, "Account created. Check " + mail + " for a confirmation link, then sign in.", "good");
            return;
          }
          UI.closeModal();
          UI.toast(isUp ? "Account created" : "Signed in");
          render();
        });

        return false;   // async: keep the modal open, close it ourselves on success
      }
    });
  }

  function openReset() {
    UI.modal({
      title: "Reset your password",
      saveLabel: "Send reset link",
      intro: "We'll email you a link to set a new password.",
      fields: [{ name: "email", label: "Email", type: "email", required: true, value: lastEmail }],
      onSave: function (v, form) {
        var mail = String(v.email || "").trim();
        if (!mail || mail.indexOf("@") < 0) return UI.setFieldError(form, "email", "Enter a valid email address.");
        busy(true, "Sending…");
        Auth.resetPassword(mail).then(function (res) {
          busy(false);
          if (!res.ok) { notice(form, res.error, "bad"); return; }
          // Worded so it doesn't reveal whether an account exists.
          notice(form, "If an account exists for " + mail + ", a reset link is on its way.", "good");
        });
        return false;
      }
    });
  }

  // Shown after someone follows a password-reset link. That link signs them in
  // just long enough to set a new one.
  function openNewPassword() {
    UI.modal({
      title: "Set a new password",
      saveLabel: "Save password",
      intro: "You followed a reset link, so you're signed in. Choose a new password to finish.",
      fields: [
        { name: "password", label: "New password", type: "password", required: true,
          help: "At least 6 characters." },
        { name: "confirm", label: "Confirm new password", type: "password", required: true }
      ],
      onSave: function (v, form) {
        var pass = String(v.password || "");
        var conf = String(v.confirm || "");
        if (pass.length < 6) return UI.setFieldError(form, "password", "Use at least 6 characters.");
        if (pass !== conf) return UI.setFieldError(form, "confirm", "Those two don't match.");

        busy(true, "Saving…");
        Auth.updatePassword(pass).then(function (res) {
          busy(false);
          if (!res.ok) { notice(form, res.error, "bad"); return; }
          UI.closeModal();
          UI.toast("Password updated");
          render();
        });
        return false;
      }
    });
  }

  // -------------------------------------
  // Boot
  // -------------------------------------

  function mount() {
    render();
    Auth.onChange(function () { render(); });
  }

  return {
    mount: mount, render: render, open: open,
    openReset: openReset, openNewPassword: openNewPassword
  };
})();
