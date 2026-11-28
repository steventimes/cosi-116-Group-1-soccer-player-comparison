import { coverageText, renderCoverage } from "./coverage.js";
import { AREAS, WHOLE_FIELD, densityIndex, isWholeField } from "./model.js";
import { createPitchRenderer, paintLegend } from "./pitch.js";
import { loadDataset } from "./data.js";
import { renderComparison, renderLocalDetails } from "./comparison.js";
import { initializeActionTable, renderActionTable } from "./action-table.js";

const element = (id) => document.getElementById(id);

function createApplication(data) {
  const state = {
    player: data.metadata.featuredPlayerIds[0],
    other: data.metadata.featuredPlayerIds[1],
    season: data.metadata.defaultSeason,
    reference: data.metadata.defaultSeason,
    selection: { ...WHOLE_FIELD },
    hoverCell: null,
    drag: null,
  };
  const profile = (season, player = state.player) =>
    data.players
      .find((p) => p.id === player)
      ?.profiles.find((p) => p.season === season);
  let pitch;
  function rebuildPitch() {
    pitch = createPitchRenderer(densityIndex(data).grids);
  }
  rebuildPitch();
  paintLegend();
  const paintOverlay = (region = state.selection) =>
    pitch.paintOverlay(region, state.hoverCell);
  const labels = () => ({
    current: `${data.players.find((p) => p.id === state.player).name} · ${state.season}`,
    reference: `${data.players.find((p) => p.id === state.other).name} · ${state.reference}`,
  });
  function updateCell() {
    renderLocalDetails(
      profile(state.season),
      profile(state.reference, state.other),
      state.selection,
      state.hoverCell,
      labels(),
    );
  }

  function render() {
    const names = labels();
    element("current-label").textContent = names.current;
    element("reference-label").textContent = names.reference;
    element("legend-current").textContent =
      `A · ${data.players.find((p) => p.id === state.player).name}`;
    element("legend-reference").textContent =
      `B · ${data.players.find((p) => p.id === state.other).name}`;
    pitch.drawHeat("current", state.player, state.season);
    pitch.drawHeat("reference", state.other, state.reference);
    paintOverlay();
    renderComparison(
      profile(state.season),
      profile(state.reference, state.other),
      state.selection,
      names,
    );
    // The action table reads the same shared selection as the rates above.
    renderActionTable(
      profile(state.season),
      profile(state.reference, state.other),
      names,
      state.selection,
      isWholeField(state.selection) ? "Whole field" : "Selected area",
    );
    updateCell();
    renderCoverage(element("coverage-current"), profile(state.season));
    renderCoverage(
      element("coverage-reference"),
      profile(state.reference, state.other),
    );
  }

  function clearArea() {
    state.selection = { ...WHOLE_FIELD };
    state.hoverCell = null;
    element("region").value = "whole";
    render();
  }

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

  for (const kind of ["current", "reference"]) {
    pitch.initializePitch(kind);
    const field = element(`field-${kind}`);
    field.addEventListener("pointerdown", (event) => {
      if (state.drag || !event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      state.drag = {
        ...point(event, field),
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
        paintOverlay({
          x0: Math.min(state.drag.x, location.x),
          x1: Math.max(state.drag.x, location.x),
          y0: Math.min(state.drag.y, location.y),
          y1: Math.max(state.drag.y, location.y),
        });
        return;
      }
      if (state.drag) return;
      const x = Math.min(90, Math.floor(location.x / 10) * 10);
      const y = Math.min(90, Math.floor(location.y / 10) * 10);
      state.hoverCell = { x0: x, y0: y, x1: x + 10, y1: y + 10 };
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
      const region = {
        x0: Math.min(start.x, location.x),
        x1: Math.max(start.x, location.x),
        y0: Math.min(start.y, location.y),
        y1: Math.max(start.y, location.y),
      };
      if (region.x1 - region.x0 > 1 && region.y1 - region.y0 > 1) {
        state.selection = region;
        element("region").value = "custom";
        state.hoverCell = null;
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
    });
    field.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "touch" || state.drag || !state.hoverCell)
        return;
      state.hoverCell = null;
      paintOverlay();
      updateCell();
    });
    // Keyboard access to local inspection: arrow keys move the same 10% cell
    // that pointer hover uses, so both input methods show identical details.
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

  const pending = { current: null, reference: null };
  function selectors(onlySide) {
    for (const [side, playerKey, seasonKey] of [
      ["current", "player", "season"],
      ["reference", "other", "reference"],
    ]) {
      if (onlySide && side !== onlySide) continue;
      const playerSelect = element(`player-${side}`),
        seasonSelect = element(`season-${side}`);
      playerSelect.replaceChildren(
        ...data.players.map((p) => new Option(p.name, p.id)),
      );
      playerSelect.value = state[playerKey];
      seasonSelect.replaceChildren(
        ...data.players
          .find((p) => p.id === state[playerKey])
          .profiles.map((p) => new Option(p.season, p.season)),
      );
      seasonSelect.value = state[seasonKey];
    }
  }
  async function choose(side, playerId, season, retry = false) {
    pending[side]?.abort();
    const controller = new AbortController();
    pending[side] = controller;
    element(`player-${side}`).disabled = true;
    element(`season-${side}`).disabled = true;
    const error = element(`error-${side}`),
      again = element(`retry-${side}`);
    error.hidden = true;
    again.hidden = true;
    element(`progress-${side}`).textContent =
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
      state[side === "current" ? "player" : "other"] = playerId;
      state[side === "current" ? "season" : "reference"] = season;
      rebuildPitch();
      selectors(side);
      render();
    } catch (e) {
      if (controller.signal.aborted) return;
      const name = data.players.find((p) => p.id === playerId).name;
      error.dataset.coverageState = "load-failure";
      error.textContent = `Load failed for ${name}, ${season}. ${e.message} The previous comparison is still shown.`;
      error.hidden = false;
      again.hidden = false;
      again.onclick = () => choose(side, playerId, season, true);
      selectors(side);
    } finally {
      if (pending[side] === controller) {
        element(`progress-${side}`).textContent = "";
        pending[side] = null;
        element(`player-${side}`).disabled = false;
        element(`season-${side}`).disabled = false;
      }
    }
  }
  for (const side of ["current", "reference"]) {
    element(`player-${side}`).onchange = (event) => {
      const player = data.players.find((p) => p.id === event.target.value);
      const season = state[side === "current" ? "season" : "reference"];
      const next =
        player.profiles.find((p) => p.season === season) ??
        player.profiles.at(-1);
      choose(side, player.id, next.season);
    };
    element(`season-${side}`).onchange = (event) =>
      choose(
        side,
        state[side === "current" ? "player" : "other"],
        event.target.value,
      );
  }
  selectors();
  const overviewMaximum =
    window.d3.max(
      data.players.flatMap((player) => player.profiles),
      (profile) => profile.summary.retainedEvents,
    ) || 1;
  const overviewScale = window.d3
    .scaleLinear()
    .domain([0, overviewMaximum])
    .range([0, 100]);
  function overview() {
    const query = element("player-search").value.toLowerCase().trim();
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
              choose(side, player.id, profile.season);
              element("profiles-overview").open = false;
              document
                .querySelector(".controls")
                .scrollIntoView({ block: "start" });
            });
      });
    element("overview-empty").hidden = rows.length > 0;
    element("overview-count").textContent = `${rows.length} profiles`;
  }
  element("player-search").oninput = overview;
  overview();
  element("region").addEventListener("change", (event) => {
    if (event.target.value === "custom") return;
    state.selection = { ...AREAS[event.target.value] };
    state.hoverCell = null;
    render();
  });
  element("clear").addEventListener("click", clearArea);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    state.drag = null;
    state.hoverCell = null;
    paintOverlay();
    updateCell();
  });
  render();
}

async function start(retry = false) {
  const controls = document.querySelectorAll("button, select");
  controls.forEach((control) => {
    control.disabled = true;
  });
  element("data-error").hidden = true;
  element("initial-progress").hidden = false;
  element("retry-start").hidden = true;
  try {
    const dataset = await loadDataset({ retry });
    createApplication(dataset);
    document.querySelectorAll("button, select").forEach((control) => {
      if (control.id !== "actions-csv") control.disabled = false;
    });
    element("workspace").hidden = false;
  } catch (error) {
    element("data-error").textContent =
      `Data could not be loaded. ${error.message}`;
    element("data-error").hidden = false;
    element("retry-start").hidden = false;
    element("retry-start").disabled = false;
    element("retry-start").onclick = () => start(true);
  } finally {
    element("initial-progress").hidden = true;
  }
}
await start();
