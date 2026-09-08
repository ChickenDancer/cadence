/* =========================================================
   Cadence — theme registry

   One object per theme, and that object is the only place a
   colour is written down. Adding a theme means adding an entry
   here; no CSS changes are needed, because every component
   already styles itself from these tokens.

   Each theme supplies a palette; buildTokens() derives the full
   set of CSS custom properties from it, so a new theme only has
   to describe what makes it distinctive.
   ========================================================= */

var Themes = (function () {
  "use strict";

  // -------------------------------------
  // Palettes
  // -------------------------------------
  //
  //  mode     "light" | "dark" — drives shadow strength and the
  //           browser's own form-control rendering.
  //  bg       page background
  //  surface  cards, navigation, inputs
  //  surface2 subtle fills: hover, table stripes, progress troughs
  //  border   hairlines
  //  text     body text (must clear 4.5:1 on bg and surface)
  //  textDim  secondary text (must clear 4.5:1 on surface)
  //  accent   primary actions, links, active nav
  //  accentText  text printed on top of accent
  //  pos/neg/warn  money in, money out, needs attention
  //  chart    categorical series colours, in drawing order

  var PALETTES = [
    {
      id: "classic-light",
      name: "Classic Light",
      group: "Classic",
      mode: "light",
      description: "Crisp neutral greys with an indigo accent.",
      bg: "#f4f6fa", surface: "#ffffff", surface2: "#f1f5f9",
      border: "#e2e8f0", borderStrong: "#cbd5e1",
      text: "#0f172a", textDim: "#5a6678",
      accent: "#4f46e5", accentSoft: "#eef2ff", accentText: "#ffffff",
      pos: "#047857", posSoft: "#ecfdf5",
      neg: "#d52525", negSoft: "#fef2f2",
      warn: "#b45309", warnSoft: "#fffbeb",
      chart: ["#4f46e5", "#0891b2", "#059669", "#d97706", "#db2777",
              "#7c3aed", "#0369a1", "#65a30d", "#c2410c", "#9333ea"]
    },
    {
      id: "classic-dark",
      name: "Classic Dark",
      group: "Classic",
      mode: "dark",
      description: "The original dark slate palette.",
      bg: "#0b1120", surface: "#131c2e", surface2: "#1b2540",
      border: "#26324b", borderStrong: "#3b4a66",
      text: "#e6ecf7", textDim: "#9fb0c9",
      accent: "#818cf8", accentSoft: "#1e2544", accentText: "#0b1120",
      pos: "#34d399", posSoft: "#0d2a22",
      neg: "#f87171", negSoft: "#2c1417",
      warn: "#fbbf24", warnSoft: "#2a2110",
      chart: ["#818cf8", "#22d3ee", "#34d399", "#fbbf24", "#f472b6",
              "#a78bfa", "#38bdf8", "#a3e635", "#fb923c", "#c084fc"]
    },
    {
      id: "pink-green",
      name: "Soft Pink & Green",
      group: "Pastel",
      mode: "light",
      description: "Blush pinks warmed by a fresh green accent.",
      bg: "#fdf4f6", surface: "#ffffff", surface2: "#fbeef1",
      border: "#f4dae1", borderStrong: "#e6bcc7",
      text: "#3d2830", textDim: "#7a5c66",
      accent: "#3c7757", accentSoft: "#e6f2ea", accentText: "#ffffff",
      pos: "#3c7757", posSoft: "#e6f2ea",
      neg: "#c2185b", negSoft: "#fce4ec",
      warn: "#9e5e13", warnSoft: "#fdf1e0",
      chart: ["#d16d8e", "#3f7d5c", "#c9915f", "#7b6ba8", "#4a8fa3",
              "#b5566f", "#5f9e7d", "#a8813f", "#8d6fb0", "#3f7f96"]
    },
    {
      id: "blue-yellow",
      name: "Blue & Yellow",
      group: "Pastel",
      mode: "light",
      description: "Powder blue with soft butter-yellow highlights.",
      bg: "#f2f7fd", surface: "#ffffff", surface2: "#eaf2fb",
      border: "#d8e6f5", borderStrong: "#b6cfe8",
      text: "#1c2f45", textDim: "#556c85",
      accent: "#2563a5", accentSoft: "#e4eefb", accentText: "#ffffff",
      pos: "#1c7a5e", posSoft: "#e3f4ee",
      neg: "#c0392b", negSoft: "#fdeae7",
      warn: "#946706", warnSoft: "#fdf5db",
      chart: ["#2563a5", "#d4a017", "#4a8fa3", "#7b6ba8", "#1c7a5e",
              "#c2703f", "#3f7fb8", "#a88a1f", "#5f8f8f", "#8d6fb0"]
    },
    {
      id: "lavender-cream",
      name: "Lavender & Cream",
      group: "Pastel",
      mode: "light",
      description: "Muted violets over a warm cream page.",
      bg: "#faf7f2", surface: "#ffffff", surface2: "#f4eff7",
      border: "#e7dfee", borderStrong: "#cbbedd",
      text: "#2f2838", textDim: "#665c73",
      accent: "#6d51a3", accentSoft: "#efe9f7", accentText: "#ffffff",
      pos: "#477750", posSoft: "#eaf3ea",
      neg: "#b5364a", negSoft: "#fbe9ec",
      warn: "#96650d", warnSoft: "#fbf2de",
      chart: ["#6d51a3", "#4a8fa3", "#b5738f", "#4b7d54", "#c08a3e",
              "#8a6bb5", "#3f7f96", "#a3577a", "#5f9468", "#a8763f"]
    },
    {
      id: "sage-beige",
      name: "Sage & Beige",
      group: "Natural",
      mode: "light",
      description: "Earthy greens on a soft linen background.",
      bg: "#f7f5ef", surface: "#ffffff", surface2: "#eef1e8",
      border: "#e0e2d6", borderStrong: "#c2c7b3",
      text: "#2c3128", textDim: "#5f6655",
      accent: "#55704a", accentSoft: "#e9efe4", accentText: "#ffffff",
      pos: "#47754c", posSoft: "#e7f1e6",
      neg: "#a94436", negSoft: "#fae9e6",
      warn: "#8a6414", warnSoft: "#f8f0dc",
      chart: ["#55704a", "#a8763f", "#4a7f8a", "#8a6b9e", "#a94436",
              "#6d8f5c", "#c08a3e", "#3f7784", "#7d6b9e", "#94614f"]
    },
    {
      id: "ocean-blue",
      name: "Ocean Blue",
      group: "Natural",
      mode: "dark",
      description: "Deep sea navy lit by teal and aqua.",
      bg: "#081e2c", surface: "#0e2c3f", surface2: "#14384f",
      border: "#1e4a66", borderStrong: "#2d6485",
      text: "#e2f1f8", textDim: "#9dc0d3",
      accent: "#38bdf8", accentSoft: "#12384e", accentText: "#062230",
      pos: "#2dd4a7", posSoft: "#0a3330",
      neg: "#fb7185", negSoft: "#3a1620",
      warn: "#fbbf24", warnSoft: "#33280d",
      chart: ["#38bdf8", "#2dd4a7", "#fbbf24", "#f472b6", "#a78bfa",
              "#5eead4", "#60a5fa", "#fdba74", "#f0abfc", "#93c5fd"]
    },
    {
      id: "warm-neutral",
      name: "Warm Neutral",
      group: "Natural",
      mode: "light",
      description: "Toasted sand and clay, easy on the eyes.",
      bg: "#f8f5f1", surface: "#ffffff", surface2: "#f2ece5",
      border: "#e6ded4", borderStrong: "#cbbdac",
      text: "#31291f", textDim: "#6b5d4c",
      accent: "#9a5b32", accentSoft: "#f6ece3", accentText: "#ffffff",
      pos: "#4d7643", posSoft: "#ecf2e8",
      neg: "#b03d33", negSoft: "#fbeae7",
      warn: "#8f6510", warnSoft: "#faf1dc",
      chart: ["#9a5b32", "#4f7a45", "#3f7484", "#8a6b9e", "#b8892f",
              "#b2724a", "#63915a", "#4f8695", "#a3567a", "#8a6a3f"]
    }
  ];

  var DEFAULT_ID = "classic-light";
  var CUSTOM_ID = "custom";

  // Older builds stored the bare mode in prefs.
  var LEGACY = { light: "classic-light", dark: "classic-dark" };

  // -------------------------------------
  // Colour maths
  //
  // A custom theme only asks for a handful of decisions; everything
  // else is derived here so a hand-picked palette still hangs together.
  // -------------------------------------

  function hexToRgb(hex) {
    var h = String(hex || "").trim().replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function rgbToHex(rgb) {
    return "#" + rgb.map(function (c) {
      var v = Math.max(0, Math.min(255, Math.round(c)));
      return (v < 16 ? "0" : "") + v.toString(16);
    }).join("");
  }

  function isHex(v) { return hexToRgb(v) !== null; }

  // t = 0 returns a, t = 1 returns b.
  function mix(a, b, t) {
    var ra = hexToRgb(a), rb = hexToRgb(b);
    if (!ra || !rb) return a;
    return rgbToHex([0, 1, 2].map(function (i) { return ra[i] + (rb[i] - ra[i]) * t; }));
  }

  function luminance(hex) {
    var rgb = hexToRgb(hex);
    if (!rgb) return 0;
    var lin = rgb.map(function (c) {
      c = c / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }

  function contrast(a, b) {
    var la = luminance(a), lb = luminance(b);
    var hi = Math.max(la, lb), lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  }

  // Black or white, whichever is legible on `bg`.
  function readableOn(bg) {
    return contrast("#ffffff", bg) >= contrast("#111111", bg) ? "#ffffff" : "#111111";
  }

  // Darkens or lightens `colour` until it clears `target` against `bg`.
  // Used so a user's chosen accent stays readable on its own tint.
  function ensureContrast(colour, bg, target) {
    if (!isHex(colour) || !isHex(bg)) return colour;
    var towards = luminance(bg) > 0.5 ? "#000000" : "#ffffff";
    var out = colour;
    for (var i = 0; i < 24 && contrast(out, bg) < target; i++) {
      out = mix(out, towards, 0.06);
    }
    return out;
  }

  // -------------------------------------
  // Custom theme
  // -------------------------------------

  // The short spec a user actually edits.
  function defaultCustomSpec() {
    var base = PALETTES[0];
    return {
      mode: "light",
      bg: base.bg,
      surface: base.surface,
      text: base.text,
      accent: base.accent,
      pos: base.pos,
      neg: base.neg,
      warn: base.warn,
      chart: base.chart.slice()
    };
  }

  function readCustomSpec() {
    var saved = Store.getPref("customTheme", null);
    var spec = defaultCustomSpec();
    if (!saved || typeof saved !== "object") return spec;

    if (saved.mode === "dark" || saved.mode === "light") spec.mode = saved.mode;
    ["bg", "surface", "text", "accent", "pos", "neg", "warn"].forEach(function (k) {
      if (isHex(saved[k])) spec[k] = saved[k];
    });
    if (Array.isArray(saved.chart)) {
      var chart = saved.chart.filter(isHex);
      if (chart.length) spec.chart = chart;
    }
    return spec;
  }

  function saveCustomSpec(spec) {
    Store.setPref("customTheme", spec);
  }

  /**
   * Expands the short spec into a full palette. Supporting colours are
   * mixed from the ones the user chose, and anything that has to stay
   * legible is nudged until it clears WCAG AA.
   */
  function deriveCustom(spec) {
    var s = spec || readCustomSpec();
    var dark = s.mode === "dark";
    var text = s.text;
    var surface = s.surface;
    var bg = s.bg;

    var accent = ensureContrast(s.accent, surface, 3);
    var accentSoft = mix(surface, s.accent, dark ? 0.22 : 0.12);

    function softFor(colour) { return mix(surface, colour, dark ? 0.2 : 0.1); }

    var pos = ensureContrast(s.pos, softFor(s.pos), 4.5);
    var neg = ensureContrast(s.neg, softFor(s.neg), 4.5);
    var warn = ensureContrast(s.warn, softFor(s.warn), 4.5);

    return {
      id: CUSTOM_ID,
      name: "My palette",
      group: "Custom",
      mode: s.mode,
      description: "Your own colours — edit them any time.",
      custom: true,
      bg: bg,
      surface: surface,
      surface2: mix(surface, text, dark ? 0.07 : 0.05),
      border: mix(surface, text, dark ? 0.15 : 0.11),
      borderStrong: mix(surface, text, dark ? 0.3 : 0.24),
      text: text,
      textDim: ensureContrast(mix(text, surface, 0.38), surface, 4.5),
      accent: accent,
      accentSoft: accentSoft,
      accentText: readableOn(accent),
      pos: pos, posSoft: softFor(s.pos),
      neg: neg, negSoft: softFor(s.neg),
      warn: warn, warnSoft: softFor(s.warn),
      chart: (s.chart && s.chart.length ? s.chart : defaultCustomSpec().chart).slice()
    };
  }

  // Contrast report for the editor, so a user can see what they are doing.
  function auditPalette(p) {
    return [
      { label: "Body text on page", ratio: contrast(p.text, p.bg), need: 4.5 },
      { label: "Body text on cards", ratio: contrast(p.text, p.surface), need: 4.5 },
      { label: "Secondary text", ratio: contrast(p.textDim, p.surface), need: 4.5 },
      { label: "Accent on cards", ratio: contrast(p.accent, p.surface), need: 3 },
      { label: "Button label", ratio: contrast(p.accentText, p.accent), need: 4.5 }
    ].map(function (r) {
      r.ratio = Math.round(r.ratio * 100) / 100;
      r.pass = r.ratio >= r.need;
      return r;
    });
  }

  // -------------------------------------
  // Token derivation
  // -------------------------------------

  // Everything the stylesheet reads. Anything not spelled out in a
  // palette is derived here, so palettes stay short and consistent.
  function buildTokens(p) {
    var dark = p.mode === "dark";
    return {
      "--bg": p.bg,
      "--surface": p.surface,
      "--surface-2": p.surface2,
      "--border": p.border,
      "--border-strong": p.borderStrong,
      "--text": p.text,
      "--text-dim": p.textDim,
      "--accent": p.accent,
      "--accent-soft": p.accentSoft,
      "--accent-text": p.accentText,
      "--pos": p.pos,
      "--pos-soft": p.posSoft,
      "--neg": p.neg,
      "--neg-soft": p.negSoft,
      "--warn": p.warn,
      "--warn-soft": p.warnSoft,
      "--transfer": p.chart[1] || p.accent,
      "--shadow": dark
        ? "0 1px 2px rgba(0,0,0,.4), 0 8px 24px rgba(0,0,0,.35)"
        : "0 1px 2px rgba(15,23,42,.05), 0 8px 24px rgba(15,23,42,.06)",
      "--scrim": dark ? "rgba(0,0,0,.62)" : "rgba(15,23,42,.45)"
    };
  }

  function chartTokens(p) {
    var out = {};
    p.chart.forEach(function (colour, i) {
      out["--chart-" + (i + 1)] = colour;
    });
    return out;
  }

  // -------------------------------------
  // Registry access
  // -------------------------------------

  // The custom palette is generated rather than stored, so it always
  // reflects the latest edit without needing to be kept in sync.
  function all() { return PALETTES.concat([deriveCustom()]); }

  function get(id) {
    var wanted = LEGACY[id] || id;
    if (wanted === CUSTOM_ID) return deriveCustom();
    for (var i = 0; i < PALETTES.length; i++) {
      if (PALETTES[i].id === wanted) return PALETTES[i];
    }
    return null;
  }

  function resolve(id) { return get(id) || get(DEFAULT_ID); }

  // Grouped for the picker, preserving registry order within a group.
  function grouped() {
    var order = [], byGroup = {};
    all().forEach(function (p) {
      var g = p.group || "Other";
      if (!byGroup[g]) { byGroup[g] = []; order.push(g); }
      byGroup[g].push(p);
    });
    return order.map(function (g) { return { group: g, themes: byGroup[g] }; });
  }

  // Colours for a picker swatch. The first three chart series say more
  // about a palette's character than the accent does — in several themes
  // the accent and the first series are deliberately the same hue — and
  // the background stripe shows at a glance whether it is light or dark.
  function swatch(theme) {
    return [theme.chart[0], theme.chart[1], theme.chart[2], theme.bg];
  }

  // -------------------------------------
  // Applying
  // -------------------------------------

  var styleEl = null;

  function apply(id) {
    var theme = resolve(id);
    var root = document.documentElement;
    var tokens = buildTokens(theme);
    var charts = chartTokens(theme);

    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "themeTokens";
      document.head.appendChild(styleEl);
    }

    var lines = [];
    Object.keys(tokens).forEach(function (k) { lines.push("  " + k + ": " + tokens[k] + ";"); });
    Object.keys(charts).forEach(function (k) { lines.push("  " + k + ": " + charts[k] + ";"); });
    lines.push("  --chart-count: " + theme.chart.length + ";");

    styleEl.textContent = ":root {\n" + lines.join("\n") + "\n}";

    // Kept as an attribute so CSS can still branch on light vs dark
    // (form controls, scrollbars) without knowing the theme id.
    root.setAttribute("data-theme", theme.mode);
    root.setAttribute("data-theme-id", theme.id);
    root.style.colorScheme = theme.mode;

    // Keeps the phone status bar / task-switcher chrome matching the
    // topbar, which itself is painted from --surface. The only new
    // responsibility this file takes on for the PWA shell — every
    // other colour still comes from the token set above.
    var themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) themeColorMeta.setAttribute("content", theme.surface);

    return theme;
  }

  // How many series colours this theme offers, for chart wrap-around.
  function chartColours(id) { return resolve(id).chart.slice(); }

  return {
    DEFAULT_ID: DEFAULT_ID,
    CUSTOM_ID: CUSTOM_ID,
    all: all,
    isHex: isHex,
    contrast: contrast,
    mix: mix,
    readableOn: readableOn,
    defaultCustomSpec: defaultCustomSpec,
    readCustomSpec: readCustomSpec,
    saveCustomSpec: saveCustomSpec,
    deriveCustom: deriveCustom,
    auditPalette: auditPalette,
    get: get,
    resolve: resolve,
    grouped: grouped,
    swatch: swatch,
    apply: apply,
    buildTokens: buildTokens,
    chartColours: chartColours
  };
})();
