import { GRID_HEIGHT, GRID_WIDTH, isWholeField } from "./model.js";

const DENSITY_MAX = 1;
const palette = [
  getComputedStyle(document.documentElement).getPropertyValue("--pitch").trim(),
  "#49795b",
  "#a9bc55",
  "#ffe64a",
  "#fa4226",
  "#d52137",
  "#920e38",
];
// The color-blind ramps run light (few actions) to dark (many) and their lightness never
// turns back, so the order of densities survives that color-vision deficiency (checked with
// the Machado et al. 2009 simulation). Standard's dark green and dark red ends merge for
// red–green color blindness.
const ramps = {
  standard: window.d3.piecewise(window.d3.interpolateRgb, palette),
  "red-green": (t) => window.d3.interpolateCividis(1 - t),
  "blue-yellow": (t) => window.d3.interpolateMagma(1 - t),
};
const colorScale = window.d3
  .scaleSequentialSqrt(ramps.standard)
  .domain([0, DENSITY_MAX])
  .clamp(true);
// Maps a density value to an [r, g, b] color on the current scale.
const color = (value) => {
  const rgb = window.d3.color(colorScale(value));
  return [rgb.r, rgb.g, rgb.b];
};

// Switches the heat colors to the chosen palette (standard, red-green or blue-yellow)
// and redraws the legend gradient.
export function paintLegend(mode = "standard") {
  colorScale.interpolator(ramps[mode]);
  // 13 stops include all of Standard's 7 color stops (every 1/6).
  document.getElementById("heat-gradient").style.background =
    `linear-gradient(90deg in srgb, ${window.d3.quantize(ramps[mode], 13).join(", ")})`;
  document.getElementById("heat-scale-mid").textContent = `${DENSITY_MAX / 4}%`;
  document.getElementById("heat-scale-max").textContent = `≥ ${DENSITY_MAX}%`;
}

// Returns the drawing functions for the two pitches, using the precomputed density grids.
export function createPitchRenderer(grids) {
  // Paints one profile's density grid onto a pitch canvas ("current" = A,
  // "reference" = B), scaled up with smoothing.
  function drawHeat(kind, player, season) {
    const canvas = document.getElementById(`heat-${kind}`);
    const context = canvas.getContext("2d");
    const gridCanvas = document.createElement("canvas");
    gridCanvas.width = GRID_WIDTH;
    gridCanvas.height = GRID_HEIGHT;
    const gridContext = gridCanvas.getContext("2d");
    const pixels = gridContext.createImageData(GRID_WIDTH, GRID_HEIGHT);
    grids.get(`${player}_${season}`).forEach((value, index) => {
      pixels.data.set([...color(value), 255], index * 4);
    });
    gridContext.putImageData(pixels, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(gridCanvas, 0, 0, canvas.width, canvas.height);
  }

  // Draws the pitch markings (SVG) and adds empty layers for the dimmed outside area,
  // the selection outline and the hover cell.
  function initializePitch(kind) {
    const pitch = document.getElementById(`pitch-${kind}`);
    pitch.innerHTML =
      '<rect class="pitch-line" x=".4" y=".4" width="99.2" height="64.2"/><path class="pitch-line" d="M50 .4V64.6 M.4 17H17V48H.4 M99.6 17H83V48H99.6 M.4 25H6V40H.4 M99.6 25H94V40H99.6"/><circle class="pitch-line" cx="50" cy="32.5" r="8.7"/><circle class="pitch-line" cx="50" cy="32.5" r=".45"/>';
    for (const [tag, attrs] of [
      ["path", { class: "outside", "fill-rule": "evenodd" }],
      ["path", { class: "selection", hidden: true }],
      ["rect", { class: "hover-cell", hidden: true }],
    ]) {
      const node = window.d3.select(pitch).append(tag);
      Object.entries(attrs).forEach(([key, value]) => node.attr(key, value));
    }
  }

  // Updates both pitches: dims everything outside the selected region, outlines it,
  // and shows the hover cell if there is one.
  function paintOverlay(region, hoverCell) {
    const whole = isWholeField(region);
    const outline = region.points
      ? "M" + region.points.map(([x, y]) => `${x} ${y * 0.65}`).join("L") + "Z"
      : `M${region.x0} ${region.y0 * 0.65}H${region.x1}V${region.y1 * 0.65}H${region.x0}Z`;
    for (const kind of ["current", "reference"]) {
      const pitch = document.getElementById(`pitch-${kind}`);
      const outside = pitch.querySelector(".outside");
      const selection = pitch.querySelector(".selection");
      const hover = pitch.querySelector(".hover-cell");
      outside.setAttribute("d", whole ? "" : `M0 0H100V65H0Z ${outline}`);
      selection.toggleAttribute("hidden", whole);
      selection.setAttribute("d", outline);
      hover.toggleAttribute("hidden", !hoverCell);
      if (hoverCell) {
        const cell = {
          x: hoverCell.x0,
          y: hoverCell.y0 * 0.65,
          width: 10,
          height: 6.5,
        };
        for (const [key, value] of Object.entries(cell))
          hover.setAttribute(key, value);
      }
    }
  }

  return { drawHeat, initializePitch, paintOverlay };
}
