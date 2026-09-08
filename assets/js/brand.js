/* =========================================================
   Cadence — brand identity

   Name, tagline and logo in one place. Everything that shows
   the product name reads it from here, so rebranding is a
   one-line change rather than a search-and-replace.

   The mark is three ascending bars: a bar chart at a glance,
   and a rhythm — which is the idea behind the name. Money
   arrives on a cadence, and the app is built around that beat.
   ========================================================= */

var Brand = (function () {
  "use strict";

  var NAME = "Cadence";
  var TAGLINE = "Budgeting that moves with your pay.";

  // Fixed brand colour for the app icon and favicon. Deliberately not
  // themed: an icon that changed colour would stop being recognisable
  // in a bookmark bar or on a home screen.
  var COLOUR = "#4f46e5";

  // Bar geometry, shared by every rendering of the mark so the
  // proportions never drift between the header and the app icon.
  var BARS = [
    { x: 3.0,  y: 12.4, w: 4.6, h: 8.2 },
    { x: 9.7,  y: 5.8,  w: 4.6, h: 14.8 },
    { x: 16.4, y: 9.2,  w: 4.6, h: 11.4 }
  ];

  function barRects(radius) {
    return BARS.map(function (b) {
      return '<rect x="' + b.x + '" y="' + b.y + '" width="' + b.w +
        '" height="' + b.h + '" rx="' + (radius == null ? 1.3 : radius) + '"/>';
    }).join("");
  }

  // Inline mark for the top bar. Inherits currentColor like the icons.
  function mark() {
    return '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" ' +
      'aria-hidden="true" focusable="false">' + barRects() + "</svg>";
  }

  /**
   * Standalone app icon: rounded tile, brand fill, white bars.
   * Used for the favicon and the iOS/Android home-screen icon.
   */
  function appIconSVG(opts) {
    var o = opts || {};
    var bg = o.background || COLOUR;
    var fg = o.foreground || "#ffffff";
    // Scale the 24-unit mark to sit inside a 48-unit tile with padding.
    var inner = '<g transform="translate(12 12) scale(1)" fill="' + fg + '">' +
      barRects() + "</g>";
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">' +
      '<rect width="48" height="48" rx="11" fill="' + bg + '"/>' + inner + "</svg>";
  }

  function dataURI(svg) {
    return "data:image/svg+xml," + encodeURIComponent(svg)
      .replace(/'/g, "%27").replace(/"/g, "%22");
  }

  // Points <link rel="icon"> at the generated mark, so the browser-tab
  // favicon can never drift from the one drawn in the header.
  //
  // The Apple touch icon is deliberately left alone here: iOS does not
  // support SVG for that tag at all, so a home-screen install would
  // silently show no icon if this pointed it at the same data URI. It
  // stays wired to the real PNG declared in index.html
  // (assets/icons/apple-touch-icon.png), generated from this exact mark.
  function installIcons() {
    var link = document.querySelector('link[rel="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.type = "image/svg+xml";
    link.href = dataURI(appIconSVG());
  }

  // Applies the name everywhere the static shell mentions it.
  function apply() {
    installIcons();

    var wordmark = document.querySelector(".brand-name");
    if (wordmark) wordmark.textContent = NAME;

    var markHost = document.querySelector(".brand-mark");
    if (markHost) markHost.innerHTML = mark();

    var desc = document.querySelector('meta[name="description"]');
    if (desc) {
      desc.setAttribute("content",
        NAME + " — " + TAGLINE + " A private, offline budgeting and income " +
        "planner that keeps everything in your own browser.");
    }
  }

  return {
    NAME: NAME,
    TAGLINE: TAGLINE,
    COLOUR: COLOUR,
    mark: mark,
    appIconSVG: appIconSVG,
    dataURI: dataURI,
    apply: apply
  };
})();
