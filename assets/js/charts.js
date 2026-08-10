/* =========================================================
   Cadence — charts

   Hand-rolled SVG. No library, no CDN, no canvas — which keeps
   the app working offline and inside a strict CSP, and lets the
   slices reference theme tokens (var(--chart-N)) so they restyle
   themselves the instant the theme changes, with no redraw.
   ========================================================= */

var Charts = (function () {
  "use strict";

  var PALETTE_SIZE = 10;   // matches the chart array length in themes.js

  function esc(s) { return UI.esc(s); }

  // Slice colour for position i, wrapping around the theme palette.
  function seriesColour(i) {
    return "var(--chart-" + ((i % PALETTE_SIZE) + 1) + ")";
  }

  /**
   * Donut chart with legend.
   *
   * opts:
   *   slices    [{ label, value, hint }]  already sorted, values >= 0
   *   total     number (defaults to the sum of slices)
   *   format    fn(value) -> display string
   *   title     accessible name for the graphic
   *   centre    { value, label } printed in the hole
   *   maxSlices anything past this is grouped into "Other"
   */
  function donut(opts) {
    var o = opts || {};
    var format = o.format || function (v) { return String(v); };
    var maxSlices = o.maxSlices || 8;

    var slices = (o.slices || []).filter(function (s) {
      return Store.num(s.value, 0) > 0;
    });

    if (!slices.length) {
      return '<div class="chart-empty">' + esc(o.emptyMessage || "Nothing to chart yet.") + "</div>";
    }

    // Fold the long tail into a single "Other" slice so the legend
    // stays readable no matter how many categories exist.
    if (slices.length > maxSlices) {
      var head = slices.slice(0, maxSlices - 1);
      var tail = slices.slice(maxSlices - 1);
      var tailTotal = tail.reduce(function (s, r) { return s + Store.num(r.value, 0); }, 0);
      head.push({
        label: "Other (" + tail.length + ")",
        value: tailTotal,
        hint: tail.map(function (t) { return t.label; }).join(", ")
      });
      slices = head;
    }

    var total = o.total != null
      ? Store.num(o.total, 0)
      : slices.reduce(function (s, r) { return s + Store.num(r.value, 0); }, 0);

    if (total <= 0) {
      return '<div class="chart-empty">' + esc(o.emptyMessage || "Nothing to chart yet.") + "</div>";
    }

    // Geometry. Using stroke-dasharray on concentric circles rather
    // than arc paths keeps a single 100% slice from degenerating.
    var R = 40, C = 2 * Math.PI * R;
    var GAP = slices.length > 1 ? 0.9 : 0;   // visual separation, in path units

    var rings = "";
    var legend = "";
    var offset = 0;

    slices.forEach(function (s, i) {
      var value = Store.num(s.value, 0);
      var fraction = value / total;
      var length = fraction * C;
      // Only carve a gap out of slices wide enough to survive it.
      var drawn = (GAP && length > GAP * 2) ? length - GAP : length;
      var colour = seriesColour(i);
      var pct = fraction * 100;

      rings +=
        '<circle class="donut-slice" cx="50" cy="50" r="' + R + '"' +
        ' fill="none" stroke="' + colour + '" stroke-width="16"' +
        ' stroke-dasharray="' + drawn.toFixed(3) + " " + (C - drawn).toFixed(3) + '"' +
        ' stroke-dashoffset="' + (-offset).toFixed(3) + '"' +
        ' transform="rotate(-90 50 50)">' +
        "<title>" + esc(s.label) + " — " + esc(format(value)) +
        " (" + pct.toFixed(1) + "%)</title></circle>";

      legend +=
        '<li class="legend-row">' +
        '<span class="legend-dot" style="background:' + colour + '"></span>' +
        '<span class="legend-label"' + (s.hint ? ' title="' + UI.attr(s.hint) + '"' : "") + ">" +
          esc(s.label) + "</span>" +
        '<span class="legend-pct">' + pct.toFixed(pct < 10 ? 1 : 0) + "%</span>" +
        '<span class="legend-value">' + esc(format(value)) + "</span>" +
        "</li>";

      offset += length;
    });

    // Screen readers get the same breakdown the legend shows.
    var summary = slices.map(function (s) {
      return s.label + " " + ((Store.num(s.value, 0) / total) * 100).toFixed(0) + "%";
    }).join(", ");

    var centreHTML = "";
    if (o.centre) {
      centreHTML =
        '<div class="donut-centre">' +
        '<span class="donut-centre-value">' + esc(o.centre.value) + "</span>" +
        (o.centre.label ? '<span class="donut-centre-label">' + esc(o.centre.label) + "</span>" : "") +
        "</div>";
    }

    return (
      '<div class="chart-donut">' +
        '<div class="donut-figure">' +
          '<svg viewBox="0 0 100 100" role="img" aria-label="' +
            UI.attr((o.title || "Breakdown") + ": " + summary) + '">' +
            '<circle cx="50" cy="50" r="' + R + '" fill="none"' +
            ' stroke="var(--surface-2)" stroke-width="16"></circle>' +
            rings +
          "</svg>" +
          centreHTML +
        "</div>" +
        '<ul class="chart-legend">' + legend + "</ul>" +
      "</div>"
    );
  }

  return {
    donut: donut,
    seriesColour: seriesColour,
    PALETTE_SIZE: PALETTE_SIZE
  };
})();
