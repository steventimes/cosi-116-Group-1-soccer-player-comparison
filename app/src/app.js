import { coverageText, renderCoverage } from "./coverage.js";
import {
  AREAS,
  WHOLE_FIELD,
  densityIndex,
  inside,
  isWholeField,
} from "./model.js";
import { createPitchRenderer, paintLegend } from "./pitch.js";
import { loadDataset } from "./data.js";
import { renderComparison, renderDetailCard } from "./comparison.js";
import { initializeActionTable, renderActionTable } from "./action-table.js";

// Builds the app once the dataset is loaded: keeps which profile each side shows and
// the current selection, and wires every control to re-render the linked views.
function createApplication(data) {
  const sides = {
    current: {
      playerId: data.metadata.featuredPlayerIds[0],
      season: data.metadata.defaultSeason,
      request: null,
    },
    reference: {
      playerId: data.metadata.featuredPlayerIds[1],
      season: data.metadata.defaultSeason,
      request: null,
    },
  };
  const state = {
    selection: { ...WHOLE_FIELD },
    hoverCell: null,
    drag: null,
  };
  // The profile currently shown on a side ("current" = A, "reference" = B).
  function selectedProfile(side) {
    const selection = sides[side];
    const player = data.players.find(
      (player) => player.id === selection.playerId,
    );
    return player.profiles.find(
      (profile) => profile.season === selection.season,
    );
  }
  let pitch;
  // Recomputes the density grids and redraws both heatmaps, after a profile or palette change.
  function rebuildPitch() {
    pitch = createPitchRenderer(densityIndex(data).grids);
    for (const [side, profile] of Object.entries(sides))
      pitch.drawHeat(side, profile.playerId, profile.season);
  }
  const heatColors = document.getElementById("heat-colors");
  paintLegend(heatColors.value);
  rebuildPitch();
  heatColors.addEventListener("change", () => {
    paintLegend(heatColors.value);
    rebuildPitch();
  });
  // Redraws the selection and the hover cell on both pitches.
  const paintOverlay = (region = state.selection) =>
    pitch.paintOverlay(region, state.hoverCell);
  // "Player · season" names for A and B.
  const labels = () => ({
    current: `${data.players.find((p) => p.id === sides.current.playerId).name} · ${sides.current.season}`,
    reference: `${data.players.find((p) => p.id === sides.reference.playerId).name} · ${sides.reference.season}`,
  });
  const card = document.getElementById("area-comparison");
  // Refreshes the floating detail card for the current selection or hover cell, then
  // repositions it.
  function updateCell() {
    renderDetailCard(
      selectedProfile("current"),
      selectedProfile("reference"),
      state.selection,
      state.hoverCell,
      labels(),
    );
    placeCard();
  }
  // Put the card just above the selection box (or the hovered cell when nothing is
  // selected); with no room above inside the field, put it below, even past the
  // field's edge, so it never covers the area being inspected.
  function placeCard() {
    if (state.drag) card.hidden = true;
    if (card.hidden || getComputedStyle(card).position !== "absolute") return;
    const field = card.parentElement.querySelector(".field");
    const box = isWholeField(state.selection)
      ? state.hoverCell
      : extent(state.selection);
    const x = (value) => field.offsetLeft + (value / 100) * field.offsetWidth;
    const y = (value) => field.offsetTop + (value / 100) * field.offsetHeight;
    const gap = 6;
    let top = y(box.y0) - card.offsetHeight - gap;
    if (top < field.offsetTop) top = y(box.y1) + gap;
    const centered = (x(box.x0) + x(box.x1) - card.offsetWidth) / 2;
    const left = Math.max(
      field.offsetLeft,
      Math.min(centered, field.offsetLeft + field.offsetWidth - card.offsetWidth),
    );
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }
  // Bounding box of a region; for a freehand area, the box around its points.
  const extent = (region) =>
    region.points
      ? {
          x0: Math.min(...region.points.map(([x]) => x)),
          x1: Math.max(...region.points.map(([x]) => x)),
          y0: Math.min(...region.points.map(([, y]) => y)),
          y1: Math.max(...region.points.map(([, y]) => y)),
        }
      : region;
  // Moves the detail card onto the pitch the pointer is on.
  const showCardOn = (field) => {
    if (card.parentElement !== field.parentElement)
      field.parentElement.append(card);
  };
  window.addEventListener("resize", placeCard);

  // Re-renders every linked view: labels, overlay, bar charts, action table, detail
  // card and coverage boxes.
  function render() {
    const names = labels();
    document.getElementById("current-label").textContent = names.current;
    document.getElementById("reference-label").textContent = names.reference;
    document.getElementById("legend-current").textContent =
      `A · ${data.players.find((p) => p.id === sides.current.playerId).name}`;
    document.getElementById("legend-reference").textContent =
      `B · ${data.players.find((p) => p.id === sides.reference.playerId).name}`;
    paintOverlay();
    renderComparison(
      selectedProfile("current"),
      selectedProfile("reference"),
      state.selection,
      names,
    );
    renderActionTable(
      selectedProfile("current"),
      selectedProfile("reference"),
      names,
      state.selection,
      isWholeField(state.selection) ? "Whole field" : "Selected area",
    );
    updateCell();
    renderCoverage(
      document.getElementById("coverage-current"),
      selectedProfile("current"),
    );
    renderCoverage(
      document.getElementById("coverage-reference"),
      selectedProfile("reference"),
    );
  }

  // Resets the selection to the whole field and clears the hover cell.
  function clearArea() {
    const popup = document.getElementById("area-comparison");
    if (popup.contains(document.activeElement)) {
      popup.parentElement
        .querySelector(".field")
        .focus({ preventScroll: true });
    }
    state.drag = null;
    state.selection = { ...WHOLE_FIELD };
    state.hoverCell = null;
    document.getElementById("region").value = "whole";
    render();
  }

  // Pointer position as field percentages (0–100), clamped to the field.
  function point(event, field) {
    const bounds = field.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(100, ((event.clientX - bounds.left) / bounds.width) * 100),
      ),
      y: Math.max(
        0,
        Math.min(100, ((event.clientY - bounds.top) / bounds.height) * 100),
      ),
    };
  }

  // The area being dragged: a rectangle from the start point, or the path so far for
  // the freehand tool.
  function draggedArea(drag, location) {
    if (drag.points) {
      const last = drag.points.at(-1);
      if (Math.hypot(location.x - last[0], location.y - last[1]) >= 0.4)
        drag.points.push([location.x, location.y]);
      return { points: drag.points };
    }
    return {
      x0: Math.min(drag.x, location.x),
      x1: Math.max(drag.x, location.x),
      y0: Math.min(drag.y, location.y),
      y1: Math.max(drag.y, location.y),
    };
  }

  // Pointer and keyboard handling on both pitches: drag to select an area, hover or
  // use the arrow keys to inspect a cell, click outside the selection to clear it.
  for (const kind of ["current", "reference"]) {
    pitch.initializePitch(kind);
    const field = document.getElementById(`field-${kind}`);
    field.addEventListener("pointerdown", (event) => {
      if (state.drag || !event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      const start = point(event, field);
      state.drag = {
        ...start,
        points:
          document.getElementById("selection-tool").value === "freehand"
            ? [[start.x, start.y]]
            : null,
        field,
        pointerId: event.pointerId,
      };
      state.hoverCell = null;
      field.focus({ preventScroll: true });
      paintOverlay();
      updateCell();
      field.setPointerCapture(event.pointerId);
    });
    field.addEventListener("pointermove", (event) => {
      const location = point(event, field);
      if (
        state.drag &&
        state.drag.field === field &&
        state.drag.pointerId === event.pointerId
      ) {
        paintOverlay(draggedArea(state.drag, location));
        return;
      }
      if (state.drag) return;
      const x = Math.min(90, Math.floor(location.x / 10) * 10);
      const y = Math.min(90, Math.floor(location.y / 10) * 10);
      if (state.hoverCell?.x0 === x && state.hoverCell.y0 === y) return;
      state.hoverCell = { x0: x, y0: y, x1: x + 10, y1: y + 10 };
      showCardOn(field);
      paintOverlay();
      updateCell();
    });
    field.addEventListener("pointerup", (event) => {
      if (
        !state.drag ||
        state.drag.field !== field ||
        state.drag.pointerId !== event.pointerId
      )
        return;
      const location = point(event, field);
      const start = state.drag;
      state.drag = null;
      const region = draggedArea(start, location);
      const hull = region.points && window.d3.polygonHull(region.points);
      const hasArea = region.points
        ? hull && Math.abs(window.d3.polygonArea(hull)) > 1
        : region.x1 - region.x0 > 1 && region.y1 - region.y0 > 1;
      showCardOn(field);
      if (hasArea) {
        state.selection = region;
        document.getElementById("region").value = "custom";
        state.hoverCell = null;
      } else if (
        Math.hypot(location.x - start.x, location.y - start.y) > 2 ||
        (start.points &&
          start.points.some(
            ([x, y]) => Math.hypot(x - start.x, y - start.y) > 2,
          ))
      ) {
        paintOverlay();
        updateCell();
        return;
      } else if (!inside(location, state.selection)) {
        clearArea();
        return;
      } else {
        const x = Math.min(90, Math.floor(location.x / 10) * 10);
        const y = Math.min(90, Math.floor(location.y / 10) * 10);
        state.hoverCell = { x0: x, y0: y, x1: x + 10, y1: y + 10 };
      }
      render();
    });
    field.addEventListener("pointercancel", (event) => {
      if (
        !state.drag ||
        state.drag.field !== field ||
        state.drag.pointerId !== event.pointerId
      )
        return;
      state.drag = null;
      paintOverlay();
      updateCell();
    });
    field.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "touch" || state.drag || !state.hoverCell)
        return;
      state.hoverCell = null;
      paintOverlay();
      updateCell();
    });
    field.tabIndex = 0;
    field.setAttribute("role", "group");
    const moves = {
      ArrowLeft: [-10, 0],
      ArrowRight: [10, 0],
      ArrowUp: [0, -10],
      ArrowDown: [0, 10],
    };
    field.addEventListener("keydown", (event) => {
      const move = moves[event.key];
      if (!move) return;
      event.preventDefault();
      const cell = state.hoverCell ?? { x0: 40 - move[0], y0: 40 - move[1] };
      const x = Math.max(0, Math.min(90, cell.x0 + move[0]));
      const y = Math.max(0, Math.min(90, cell.y0 + move[1]));
      state.hoverCell = { x0: x, y0: y, x1: x + 10, y1: y + 10 };
      showCardOn(field);
      paintOverlay();
      updateCell();
    });
    field.addEventListener("blur", () => {
      if (!state.hoverCell || state.drag) return;
      state.hoverCell = null;
      paintOverlay();
      updateCell();
    });
  }
  initializeActionTable();

  // Fills the player and competition menus for one side, or both.
  function renderSelectors(onlySide) {
    for (const side of ["current", "reference"]) {
      if (onlySide && side !== onlySide) continue;
      const playerSelect = document.getElementById(`player-${side}`),
        seasonSelect = document.getElementById(`season-${side}`);
      playerSelect.replaceChildren(
        ...data.players.map((p) => new Option(p.name, p.id)),
      );
      playerSelect.value = sides[side].playerId;
      seasonSelect.replaceChildren(
        ...data.players
          .find((p) => p.id === sides[side].playerId)
          .profiles.map((p) => new Option(p.season, p.season)),
      );
      seasonSelect.value = sides[side].season;
    }
  }
  // Switches a side to another player or season, loading its events if needed. A newer
  // request cancels an older one; on failure the previous comparison stays, with Retry.
  async function selectProfile(side, playerId, season, retry = false) {
    sides[side].request?.abort();
    const controller = new AbortController();
    sides[side].request = controller;
    document.getElementById(`player-${side}`).disabled = true;
    document.getElementById(`season-${side}`).disabled = true;
    const errorMessage = document.getElementById(`error-${side}`);
    const retryButton = document.getElementById(`retry-${side}`);
    errorMessage.hidden = true;
    retryButton.hidden = true;
    document.getElementById(`progress-${side}`).textContent =
      `Loading ${data.players.find((p) => p.id === playerId).name}, ${season}…`;
    try {
      let next = data.players
        .find((p) => p.id === playerId)
        .profiles.find((p) => p.season === season);
      if (!next.events || retry) {
        const loaded = await loadDataset({
          season,
          playerIds: [playerId],
          signal: controller.signal,
          retry,
        });
        next = loaded.players
          .find((p) => p.id === playerId)
          .profiles.find((p) => p.season === season);
        if (controller.signal.aborted) return;
        const profiles = data.players.find((p) => p.id === playerId).profiles;
        profiles[profiles.findIndex((p) => p.season === season)] = next;
      }
      if (controller.signal.aborted) return;
      sides[side].playerId = playerId;
      sides[side].season = season;
      rebuildPitch();
      renderSelectors(side);
      render();
    } catch (error) {
      if (controller.signal.aborted) return;
      const name = data.players.find((p) => p.id === playerId).name;
      errorMessage.dataset.coverageState = "load-failure";
      errorMessage.textContent = `Load failed for ${name}, ${season}. ${error.message} The previous comparison is still shown.`;
      errorMessage.hidden = false;
      retryButton.hidden = false;
      retryButton.onclick = () => selectProfile(side, playerId, season, true);
      renderSelectors(side);
    } finally {
      if (sides[side].request === controller) {
        document.getElementById(`progress-${side}`).textContent = "";
        sides[side].request = null;
        document.getElementById(`player-${side}`).disabled = false;
        document.getElementById(`season-${side}`).disabled = false;
      }
    }
  }
  for (const side of ["current", "reference"]) {
    document.getElementById(`player-${side}`).onchange = (event) => {
      const player = data.players.find((p) => p.id === event.target.value);
      const season = sides[side].season;
      const next =
        player.profiles.find((p) => p.season === season) ??
        player.profiles.at(-1);
      selectProfile(side, player.id, next.season);
    };
    document.getElementById(`season-${side}`).onchange = (event) =>
      selectProfile(side, sides[side].playerId, event.target.value);
  }
  renderSelectors();
  const overviewMaximum =
    window.d3.max(
      data.players.flatMap((player) => player.profiles),
      (profile) => profile.summary.retainedEvents,
    ) || 1;
  const overviewScale = window.d3
    .scaleLinear()
    .domain([0, overviewMaximum])
    .range([0, 100]);
  // Draws the profile browser table, filtered by the search box, with A and B buttons
  // for each profile.
  function renderOverview() {
    const query = document
      .getElementById("player-search")
      .value.toLowerCase()
      .trim();
    const rows = data.players
      .flatMap((player) =>
        player.profiles.map((profile) => ({ player, profile })),
      )
      .filter(({ player, profile }) =>
        `${player.name} ${profile.season}`.toLowerCase().includes(query),
      );
    window.d3
      .select("#overview-body")
      .selectAll("tr")
      .data(rows, ({ player, profile }) => `${player.id}_${profile.season}`)
      .join("tr")
      .each(function ({ player, profile }) {
        const row = window.d3.select(this);
        row.selectAll("*").remove();
        row.append("td").text(player.name);
        row.append("td").text(profile.season);
        const count = row.append("td");
        count.append("span").text(profile.summary.retainedEvents);
        count
          .append("div")
          .attr("class", "count-bar")
          .style("width", `${overviewScale(profile.summary.retainedEvents)}%`);
        row.append("td").text(coverageText(profile, true));
        const actions = row.append("td").attr("class", "compare-actions");
        for (const [side, label] of [
          ["current", "A"],
          ["reference", "B"],
        ])
          actions
            .append("button")
            .attr("type", "button")
            .attr(
              "aria-label",
              `Compare ${label}: ${player.name}, ${profile.season}`,
            )
            .text(label)
            .on("click", () => {
              selectProfile(side, player.id, profile.season);
              document.getElementById("profiles-overview").open = false;
              document.getElementById(`heading-${side}`).focus();
            });
      });
    document.getElementById("overview-empty").hidden = rows.length > 0;
    document.getElementById("overview-count").textContent =
      `${rows.length} profiles`;
  }
  document.getElementById("player-search").oninput = renderOverview;
  renderOverview();
  document.getElementById("region").addEventListener("change", (event) => {
    if (event.target.value === "custom") return;
    state.selection = { ...AREAS[event.target.value] };
    state.hoverCell = null;
    render();
  });
  document.getElementById("clear").addEventListener("click", clearArea);
  document
    .getElementById("clear-on-field")
    .addEventListener("click", clearArea);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (
      !state.drag &&
      !isWholeField(state.selection) &&
      !event.target.closest?.("input, select, textarea")
    ) {
      clearArea();
      return;
    }
    state.drag = null;
    state.hoverCell = null;
    paintOverlay();
    updateCell();
  });
  render();
}

// Loads the default profiles and starts the app; on failure shows the error and a
// Retry button.
async function start(retry = false) {
  const controls = document.querySelectorAll("button, select");
  controls.forEach((control) => {
    control.disabled = true;
  });
  document.getElementById("data-error").hidden = true;
  document.getElementById("initial-progress").hidden = false;
  document.getElementById("retry-start").hidden = true;
  try {
    const dataset = await loadDataset({ retry });
    createApplication(dataset);
    document.querySelectorAll("button, select").forEach((control) => {
      if (control.id !== "actions-csv") control.disabled = false;
    });
    document.getElementById("workspace").hidden = false;
  } catch (error) {
    document.getElementById("data-error").textContent =
      `Data could not be loaded. ${error.message}`;
    document.getElementById("data-error").hidden = false;
    document.getElementById("retry-start").hidden = false;
    document.getElementById("retry-start").disabled = false;
    document.getElementById("retry-start").onclick = () => start(true);
  } finally {
    document.getElementById("initial-progress").hidden = true;
  }
}
await start();
