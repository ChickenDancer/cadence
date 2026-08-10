/* =========================================================
   Cadence — auth

   Owns the Supabase client and the signed-in session. Nothing else.

   Stage 2 deliberately stops at the session: this file never reads or
   writes financial data, and Store is untouched. localStorage remains
   the only source of truth until Stage 4 puts a sync layer behind it.

   Everything degrades quietly. If supabase-config.js still holds the
   placeholders, or the SDK failed to load (offline, blocked CDN), then
   available() is false, no sign-in UI appears, and the app behaves
   exactly as it did before this file existed.
   ========================================================= */

var Auth = (function () {
  "use strict";

  var client = null;
  var session = null;
  var ready = false;          // init() has settled, one way or the other
  var lastError = null;
  var listeners = [];

  // -------------------------------------
  // Availability
  // -------------------------------------

  function cfg() { return window.SUPABASE_CONFIG || {}; }

  function configured() {
    var c = cfg();
    return !!(c.url && c.anonKey &&
              c.url.indexOf("YOUR_") < 0 &&
              c.anonKey.indexOf("YOUR_") < 0);
  }

  function sdkLoaded() {
    return !!(window.supabase && typeof window.supabase.createClient === "function");
  }

  // True only when we could actually talk to Supabase if asked to.
  function available() { return configured() && sdkLoaded(); }

  function why() {
    if (!configured()) return "not-configured";
    if (!sdkLoaded()) return "sdk-missing";
    return null;
  }

  // -------------------------------------
  // State
  // -------------------------------------

  function emit() {
    listeners.forEach(function (fn) {
      try { fn(session, ready); } catch (e) {}
    });
  }

  function onChange(fn) { listeners.push(fn); }

  function user() { return session && session.user ? session.user : null; }
  function email() { var u = user(); return u ? u.email : null; }
  function signedIn() { return !!user(); }
  function isReady() { return ready; }
  function error() { return lastError; }
  function raw() { return client; }   // Stage 4 sync layer will need this

  function settle() { ready = true; emit(); }

  // -------------------------------------
  // Init
  // -------------------------------------

  function init() {
    if (!available()) { settle(); return Promise.resolve(null); }

    try {
      client = window.supabase.createClient(cfg().url, cfg().anonKey, {
        auth: {
          persistSession: true,      // survives refresh and browser restart
          autoRefreshToken: true,    // keeps a long session alive
          detectSessionInUrl: true   // needed for the password-recovery link
        }
      });
    } catch (e) {
      lastError = e && e.message ? e.message : String(e);
      client = null;
      settle();
      return Promise.resolve(null);
    }

    // Fires on sign-in, sign-out, token refresh, and recovery links.
    client.auth.onAuthStateChange(function (_event, s) {
      session = s || null;
      if (ready) emit();
    });

    return client.auth.getSession().then(function (res) {
      session = (res && res.data && res.data.session) ? res.data.session : null;
      settle();
      return session;
    }).catch(function (e) {
      // A dead network must not stop the app booting — it just means no session.
      lastError = e && e.message ? e.message : String(e);
      session = null;
      settle();
      return null;
    });
  }

  // -------------------------------------
  // Actions
  //
  // Each resolves to { ok, error, ... } rather than rejecting, so callers
  // never need a try/catch and a failure can't take the app down.
  // -------------------------------------

  // Supabase and the browser both surface some blunt strings. Translate the
  // ones a user can actually act on; pass anything else through unchanged
  // rather than swallowing a message that might be the real clue.
  function humanise(msg) {
    var m = String(msg || "");
    if (/failed to fetch|networkerror|load failed/i.test(m)) {
      return "Can't reach the server. Check your internet connection and try again.";
    }
    if (/invalid login credentials/i.test(m)) return "That email or password isn't right.";
    if (/email not confirmed/i.test(m)) return "Confirm your email address first — check your inbox for the link.";
    if (/user already registered|already been registered/i.test(m)) {
      return "There's already an account with that email. Try signing in instead.";
    }
    // Two different limits, two very different waits. Supabase's built-in
    // email sender allows only a couple of messages per hour for the whole
    // project, so "try again in a minute" would be wrong and frustrating.
    if (/email rate limit|over_email_send_rate_limit|rate limit exceeded.*email/i.test(m)) {
      return "The project's built-in email sender is out of messages for now " +
             "(only a couple an hour). Wait an hour, or turn off email confirmation " +
             "in Supabase while testing.";
    }
    if (/rate limit|too many requests|over_request_rate_limit/i.test(m)) {
      return "Too many attempts. Wait a minute and try again.";
    }
    return m || "Something went wrong.";
  }

  function fail(e) {
    var msg = (e && e.message) ? e.message : String(e || "");
    lastError = msg;
    return { ok: false, error: humanise(msg) };
  }

  function guard() {
    if (!available()) {
      return { ok: false, error: why() === "not-configured"
        ? "Cloud sync is not set up yet."
        : "Could not reach the sign-in service. Check your connection." };
    }
    return null;
  }

  function signIn(mail, password) {
    var g = guard(); if (g) return Promise.resolve(g);
    return client.auth.signInWithPassword({ email: mail, password: password })
      .then(function (res) {
        if (res.error) return fail(res.error);
        session = res.data.session || null;
        emit();
        return { ok: true };
      }).catch(fail);
  }

  function signUp(mail, password) {
    var g = guard(); if (g) return Promise.resolve(g);
    return client.auth.signUp({ email: mail, password: password })
      .then(function (res) {
        if (res.error) return fail(res.error);
        // With "Confirm email" on (the Supabase default) there is a user but
        // no session until the emailed link is clicked.
        var hasSession = !!(res.data && res.data.session);
        if (hasSession) { session = res.data.session; emit(); }
        return { ok: true, needsConfirmation: !hasSession };
      }).catch(fail);
  }

  function signOut() {
    var g = guard(); if (g) return Promise.resolve(g);
    return client.auth.signOut().then(function (res) {
      if (res && res.error) return fail(res.error);
      session = null;
      emit();
      return { ok: true };
    }).catch(fail);
  }

  // Supabase appends its result to the URL when someone follows a confirmation
  // or reset link, then consumes and strips it during init(). Read it BEFORE
  // init() runs, so the app knows why it was opened and can route sensibly
  // instead of being left on a URL with no route.
  function callbackInfo() {
    var hash = (window.location.hash || "").replace(/^#/, "");
    var query = (window.location.search || "").replace(/^\?/, "");
    var blob = hash + "&" + query;

    var isCallback =
      /(^|&)(access_token|refresh_token)=/.test(blob) ||
      /(^|&)(code|token_hash)=/.test(blob) ||
      /(^|&)type=(signup|recovery|magiclink|invite|email_change)/.test(blob) ||
      /(^|&)error[_a-z]*=/.test(blob);

    function param(name) {
      var m = new RegExp("(^|&)" + name + "=([^&]*)").exec(blob);
      return m ? decodeURIComponent(m[2].replace(/\+/g, " ")) : null;
    }

    return {
      isCallback: isCallback,
      type: param("type"),
      error: param("error_description") || param("error")
    };
  }

  // Used after a recovery link: the link itself signs the user in just long
  // enough to set a new password.
  function updatePassword(newPassword) {
    var g = guard(); if (g) return Promise.resolve(g);
    return client.auth.updateUser({ password: newPassword }).then(function (res) {
      if (res.error) return fail(res.error);
      return { ok: true };
    }).catch(fail);
  }

  function resetPassword(mail) {
    var g = guard(); if (g) return Promise.resolve(g);
    // Send them back to this same page; detectSessionInUrl picks up the token.
    var redirect = window.location.origin + window.location.pathname;
    return client.auth.resetPasswordForEmail(mail, { redirectTo: redirect })
      .then(function (res) {
        if (res && res.error) return fail(res.error);
        return { ok: true };
      }).catch(fail);
  }

  return {
    init: init,
    available: available,
    configured: configured,
    why: why,
    isReady: isReady,
    signedIn: signedIn,
    user: user,
    email: email,
    session: function () { return session; },
    error: error,
    client: raw,
    onChange: onChange,
    signIn: signIn,
    signUp: signUp,
    signOut: signOut,
    resetPassword: resetPassword,
    updatePassword: updatePassword,
    callbackInfo: callbackInfo
  };
})();
