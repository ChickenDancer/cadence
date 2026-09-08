/* =========================================================
   Cadence — app shell
   Routing, theme, and the render loop.
   ========================================================= */

(function () {
  "use strict";

  var ROUTES = {
    dashboard: { view: "dashboard", title: "Dashboard" },
    income: { view: "income", title: "Income Tracker" },
    transactions: { view: "transactions", title: "Transactions" },
    accounts: { view: "accounts", title: "Accounts" },
    goals: { view: "goals", title: "Goals" },
    admin: { view: "admin", title: "Life Admin" },
    setup: { view: "setup", title: "Setup" },
    data: { view: "data", title: "Backup & Data" }
  };

  var main, sidenav, backdrop, saveFlag;

  // -------------------------------------
  // Routing
  // -------------------------------------

  function currentRoute() {
    var hash = (window.location.hash || "").replace(/^#\/?/, "").split("?")[0];
    return ROUTES[hash] ? hash : "dashboard";
  }

  function render() {
    var route = currentRoute();

    // A fresh container per render means every listener a view attaches
    // is discarded with the old markup — no accumulation across renders.
    var pane = document.createElement("div");
    main.innerHTML = "";
    main.appendChild(pane);

    try {
      Views[ROUTES[route].view](pane);
    } catch (err) {
      pane.innerHTML = '<div class="card"><h2>Something went wrong</h2>' +
        "<p>This screen could not be drawn. Your data is untouched — " +
        'export a backup from <a href="#/data">Backup &amp; Data</a> if you are worried.</p>' +
        '<pre class="mono" style="white-space:pre-wrap;margin-top:12px;color:var(--neg)">' +
        UI.esc(err && err.message ? err.message : String(err)) + "</pre></div>";
      if (window.console) console.error(err);
    }

    // Covers the sidenav AND the bottom tab bar in one pass — both share
    // the same data-route convention, so neither needs its own logic.
    Array.prototype.forEach.call(document.querySelectorAll("[data-route]"), function (a) {
      var on = a.getAttribute("data-route") === route;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });

    document.title = ROUTES[route].title + " · " + Brand.NAME;
    closeNav();
    // Chrome's scroll anchoring nudges the page after the DOM is swapped,
    // so take the top on the next frame as well as right now.
    window.scrollTo(0, 0);
    window.requestAnimationFrame(function () { window.scrollTo(0, 0); });
  }

  // -------------------------------------
  // Mobile nav
  // -------------------------------------

  // Both toggles (header hamburger, bottom-bar "More") drive one
  // drawer, so both need their aria-expanded kept in sync with it.
  function setNavButtonsExpanded(expanded) {
    Array.prototype.forEach.call(document.querySelectorAll("#navToggle, #navToggleBottom"), function (btn) {
      btn.setAttribute("aria-expanded", expanded ? "true" : "false");
    });
  }

  function openNav() {
    sidenav.classList.add("open");
    backdrop.hidden = false;
    setNavButtonsExpanded(true);
  }

  function closeNav() {
    sidenav.classList.remove("open");
    backdrop.hidden = true;
    setNavButtonsExpanded(false);
  }

  // -------------------------------------
  // Theme
  // -------------------------------------

  // First visit follows the operating system; after that the saved
  // choice wins. Themes.resolve() also maps the old "light"/"dark"
  // preference values onto the classic palettes.
  function initTheme() {
    var saved = Store.getPref("theme", null);
    if (!saved) {
      var prefersDark = window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches;
      saved = prefersDark ? "classic-dark" : "classic-light";
    }
    Themes.apply(saved);
  }

  // -------------------------------------
  // Save indicator
  // -------------------------------------

  var flagTimer = null;
  function flashSaved(ok) {
    if (!saveFlag) return;
    if (!ok) {
      saveFlag.textContent = "Not saved — storage blocked";
      saveFlag.className = "save-flag";
      return;
    }
    saveFlag.textContent = "Saved";
    saveFlag.className = "save-flag on";
    clearTimeout(flagTimer);
    flagTimer = setTimeout(function () { saveFlag.textContent = ""; }, 1600);
  }

  // The same indicator reports the cloud, because to the person using it
  // "saved" is one idea, not two. A pending count is only worth showing
  // when something is actually waiting.
  function showSyncStatus(state, pending) {
    if (!saveFlag) return;
    clearTimeout(flagTimer);
    if (state === "off") { saveFlag.textContent = ""; saveFlag.className = "save-flag"; return; }
    if (state === "syncing") {
      saveFlag.textContent = pending ? "Saving to cloud… (" + pending + ")" : "Saving to cloud…";
      saveFlag.className = "save-flag";
      return;
    }
    if (state === "offline") {
      saveFlag.textContent = pending ? "Offline — " + pending + " change" + (pending > 1 ? "s" : "") + " waiting"
                                     : "Offline";
      saveFlag.className = "save-flag warn";
      return;
    }
    if (state === "error") {
      saveFlag.textContent = "Sync failed — saved on this device";
      saveFlag.className = "save-flag warn";
      return;
    }
    saveFlag.textContent = "Synced";
    saveFlag.className = "save-flag on";
    flagTimer = setTimeout(function () { saveFlag.textContent = ""; }, 1600);
  }

  // -------------------------------------
  // Boot
  // -------------------------------------

  // Put a routable URL back without adding a history entry. replaceState fires
  // no hashchange, so the caller renders explicitly.
  function goHome() {
    try {
      window.history.replaceState(null, "", window.location.pathname + "#/dashboard");
    } catch (e) {
      window.location.hash = "#/dashboard";
    }
    render();
  }

  // Someone arrived from a confirmation, magic-link or password-reset email.
  // Supabase has already taken what it needed out of the URL by this point.
  function finishCallback(cb) {
    goHome();

    if (cb.error) { UI.toast(cb.error, "error"); return; }

    if (cb.type === "recovery") {
      if (Auth.signedIn()) AuthUI.openNewPassword();
      else UI.toast("That reset link has expired. Request a new one.", "error");
      return;
    }

    if (Auth.signedIn()) UI.toast("Email confirmed — you're signed in");
    else UI.toast("Email confirmed. Sign in to continue.");
  }

  function boot() {
    main = document.getElementById("main");
    sidenav = document.getElementById("sidenav");
    backdrop = document.getElementById("backdrop");
    saveFlag = document.getElementById("saveFlag");

    Brand.apply();
    initTheme();
    // Swap the [data-icon] placeholders in the static shell for real SVG.
    // Views render their own icons inline, so this only runs once.
    Icons.hydrate(document);
    Store.load();
    UI.initModal();
    Views.setRerender(render);

    Store.subscribe(function (_data, _label, ok) { flashSaved(ok); });

    document.getElementById("themeToggle").addEventListener("click", function () {
      Views.themeModal();
    });

    document.getElementById("navToggle").addEventListener("click", function () {
      if (sidenav.classList.contains("open")) closeNav(); else openNav();
    });
    // Bottom tab bar's "More" — the exact same drawer, not a second one.
    var navToggleBottom = document.getElementById("navToggleBottom");
    if (navToggleBottom) {
      navToggleBottom.addEventListener("click", function () {
        if (sidenav.classList.contains("open")) closeNav(); else openNav();
      });
    }
    backdrop.addEventListener("click", closeNav);

    window.addEventListener("hashchange", render);

    // Another tab of the same app changed the data — pick it up.
    window.addEventListener("storage", function (e) {
      if (e.key !== Store.KEY) return;
      Store.load();
      render();
      UI.toast("Updated from another tab");
    });

    // Read this before Auth.init(), which consumes and strips the parameters.
    var callback = Auth.callbackInfo();

    // A confirmation link arrives as "#access_token=…", which is not a route.
    // Leave it alone for Supabase to read; finishCallback() puts a real route
    // back once it has been consumed.
    if (!window.location.hash && !callback.isCallback) window.location.hash = "#/dashboard";
    render();

    if (!Store.storageAvailable()) {
      UI.toast("This browser is blocking local storage — nothing will be saved", "error");
    }

    // Auth is additive and deliberately non-blocking: the app has already
    // rendered from localStorage by now. Restoring a session only changes
    // the sidebar indicator — no data is read from or written to the cloud
    // yet. If Supabase is unconfigured or unreachable this is a no-op.
    AuthUI.mount();

    // Sync listens for commits and session changes from here on. It stays
    // dormant until an account is actually cloud-backed, so a signed-out
    // browser behaves exactly as it always has.
    // Migrate.handle decides what to do when signing in finds data on both
    // sides. Sync deliberately refuses to guess.
    Sync.attach(Migrate.handle);
    Sync.onStatus(function (state, pending) {
      showSyncStatus(state, pending);
      AuthUI.render();
    });

    Auth.init().then(function () {
      AuthUI.render();
      if (callback.isCallback) finishCallback(callback);
      else if (!window.location.hash) goHome();   // something else cleared it

      return Sync.start().then(function (res) {
        if (res && res.state === "adopted") { render(); UI.toast("Loaded from your account"); }
        AuthUI.render();
        Migrate.handle(res);
      });
    });

    registerServiceWorker();
  }

  // Installable + offline-capable shell. Deliberately fire-and-forget:
  // nothing else in the app waits on this, and a browser with no
  // support (or one that fails to register for any reason) just runs
  // exactly as it always has — this is progressive enhancement, never
  // a dependency. Relative path so scope resolves correctly whether
  // this is served from a domain root or a GitHub Pages subpath.
  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("./sw.js").catch(function () {});
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
