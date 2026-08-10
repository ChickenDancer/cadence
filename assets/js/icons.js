/* =========================================================
   Cadence — icon set

   Inline SVG, drawn here rather than pulled from a font or a
   CDN. That keeps the app offline-capable and CSP-clean, and
   means icons inherit `currentColor` — so they recolour with
   the theme automatically, exactly like the charts do.

   House style: 24×24 box, 1.75 stroke, round caps and joins,
   no fills. Add a new icon by adding one entry to PATHS.
   ========================================================= */

var Icons = (function () {
  "use strict";

  var PATHS = {
    // ---- navigation ----
    dashboard:
      '<path d="M3.2 10.6 12 3.5l8.8 7.1"/>' +
      '<path d="M5.6 9.4V19a1.5 1.5 0 0 0 1.5 1.5h9.8a1.5 1.5 0 0 0 1.5-1.5V9.4"/>' +
      '<path d="M9.6 20.5v-5.7h4.8v5.7"/>',

    income:
      '<rect x="2.8" y="7.2" width="18.4" height="12.6" rx="2.2"/>' +
      '<path d="M8.4 7.2V5.8A1.8 1.8 0 0 1 10.2 4h3.6a1.8 1.8 0 0 1 1.8 1.8v1.4"/>' +
      '<path d="M2.8 12.4h18.4"/><path d="M11 12.4v2.2h2v-2.2"/>',

    transactions:
      '<path d="M5.5 3.5h13v17l-2.2-1.5-2.2 1.5-2.1-1.5-2.2 1.5-2.1-1.5-2.2 1.5z"/>' +
      '<path d="M9 8.2h6M9 12h6M9 15.6h3.5"/>',

    accounts:
      '<path d="M12 3.4 3.2 8h17.6z"/><path d="M3.2 20.6h17.6"/>' +
      '<path d="M5.8 8v9.6M10 8v9.6M14 8v9.6M18.2 8v9.6"/>',

    goals:
      '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.8"/>' +
      '<circle cx="12" cy="12" r="1.3"/>',

    admin:
      '<path d="M9.2 4.6H7.6A1.6 1.6 0 0 0 6 6.2v13.2a1.6 1.6 0 0 0 1.6 1.6h8.8a1.6 1.6 0 0 0 1.6-1.6V6.2a1.6 1.6 0 0 0-1.6-1.6h-1.6"/>' +
      '<rect x="9.2" y="2.9" width="5.6" height="3.4" rx="1.2"/>' +
      '<path d="m9.7 13.4 1.8 1.8 3.3-3.6"/>',

    setup:
      '<path d="M4.5 20.5v-6.2M4.5 10.6V3.5M12 20.5v-8.6M12 8.3V3.5M19.5 20.5v-4.6M19.5 12.2V3.5"/>' +
      '<path d="M2 14.3h5M9.5 8.3h5M17 15.9h5"/>',

    data:
      '<ellipse cx="12" cy="5.9" rx="7.6" ry="2.9"/>' +
      '<path d="M4.4 5.9v12.2c0 1.6 3.4 2.9 7.6 2.9s7.6-1.3 7.6-2.9V5.9"/>' +
      '<path d="M4.4 12c0 1.6 3.4 2.9 7.6 2.9s7.6-1.3 7.6-2.9"/>',

    // ---- controls ----
    menu:   '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
    close:  '<path d="M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6"/>',
    check:  '<path d="m5.2 12.6 4.4 4.4 9.2-10"/>',
    plus:   '<path d="M12 5.2v13.6M5.2 12h13.6"/>',
    trash:
      '<path d="M4.2 6.8h15.6"/><path d="M9.6 4h4.8"/>' +
      '<path d="M6.4 6.8 7.5 20a1.4 1.4 0 0 0 1.4 1.3h6.2a1.4 1.4 0 0 0 1.4-1.3l1.1-13.2"/>' +
      '<path d="M10.3 10.6v6.4M13.7 10.6v6.4"/>',

    pencil:
      '<path d="M4 20.1h4.1L19.3 8.9a2 2 0 0 0 0-2.9l-1.3-1.3a2 2 0 0 0-2.9 0L4 15.9z"/>' +
      '<path d="m14.6 6.5 2.9 2.9"/>',

    calendar:
      '<rect x="3.4" y="5.2" width="17.2" height="15.4" rx="2.2"/>' +
      '<path d="M3.4 10h17.2"/><path d="M8.2 3.4v3.6M15.8 3.4v3.6"/>',

    chevronLeft:  '<path d="M14.6 5.6 8.2 12l6.4 6.4"/>',
    chevronRight: '<path d="M9.4 5.6 15.8 12l-6.4 6.4"/>',

    droplet:
      '<path d="M12 3.2 6.8 9.4a7.1 7.1 0 1 0 10.4 0z"/>',

    palette:
      '<path d="M12 3.4a8.6 8.6 0 0 0 0 17.2 1.7 1.7 0 0 0 1.7-1.7c0-.44-.17-.84-.44-1.14a1.7 1.7 0 0 1 1.26-2.84h1.66a4.9 4.9 0 0 0 4.9-4.9c0-3.68-3.94-6.62-9.08-6.62z"/>' +
      '<circle cx="7.6" cy="11.8" r="1.05"/><circle cx="10.6" cy="7.8" r="1.05"/>' +
      '<circle cx="15" cy="8.7" r="1.05"/>',

    // ---- messaging ----
    alert:
      '<path d="M12 4.3 2.9 20.1h18.2z"/><path d="M12 10.2v4.4"/>' +
      '<path d="M12 17.5h.01"/>',
    zap:
      '<path d="M13.2 2.6 4.6 14.1h6.3l-.9 7.3 8.8-11.6h-6.4z"/>',
    upgrade:
      '<circle cx="12" cy="12" r="8.6"/><path d="M12 16.3V8.2"/>' +
      '<path d="M8.7 11.5 12 8.2l3.3 3.3"/>',
    info:
      '<circle cx="12" cy="12" r="8.6"/><path d="M12 11.2v5.4"/>' +
      '<path d="M12 7.8h.01"/>'
  };

  // The brand mark is the one filled icon — it reads as a logo
  // rather than as another piece of interface furniture.
  var BRAND =
    '<rect x="3" y="12.4" width="4.6" height="8.2" rx="1.3"/>' +
    '<rect x="9.7" y="5.8" width="4.6" height="14.8" rx="1.3"/>' +
    '<rect x="16.4" y="9.2" width="4.6" height="11.4" rx="1.3"/>';

  function has(name) {
    return Object.prototype.hasOwnProperty.call(PATHS, name) || name === "brand";
  }

  /**
   * Returns an <svg> string.
   * opts.title  — accessible name. Without it the icon is aria-hidden,
   *               which is right whenever adjacent text already says it.
   * opts.cls    — extra class names.
   */
  function get(name, opts) {
    var o = opts || {};
    var filled = name === "brand";
    var body = filled ? BRAND : PATHS[name];
    if (!body) return "";

    var paint = filled
      ? 'fill="currentColor" stroke="none"'
      : 'fill="none" stroke="currentColor" stroke-width="1.75" ' +
        'stroke-linecap="round" stroke-linejoin="round"';

    var label = o.title
      ? ' role="img" aria-label="' + UI.attr(o.title) + '"'
      : ' aria-hidden="true" focusable="false"';

    return '<svg class="icon' + (o.cls ? " " + o.cls : "") + '" viewBox="0 0 24 24" ' +
      paint + label + ">" + body + "</svg>";
  }

  // Replaces every <span data-icon="name"> in `root` with its SVG.
  // Lets static markup stay declarative instead of hard-coding paths.
  function hydrate(root) {
    var scope = root || document;
    Array.prototype.forEach.call(scope.querySelectorAll("[data-icon]"), function (el) {
      var name = el.getAttribute("data-icon");
      if (!has(name)) return;
      el.innerHTML = get(name, { title: el.getAttribute("data-icon-title") || "" });
      el.removeAttribute("data-icon");
    });
  }

  return { get: get, has: has, hydrate: hydrate, names: Object.keys(PATHS) };
})();
