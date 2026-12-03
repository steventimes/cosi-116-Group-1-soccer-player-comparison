import { coverageText, renderCoverage } from "./coverage.js";
import { AREAS, WHOLE_FIELD, densityIndex, isWholeField } from "./model.js";
import { createPitchRenderer, paintLegend } from "./pitch.js";
import { loadDataset } from "./data.js";
import { renderComparison, renderLocalDetails } from "./comparison.js";
import { initializeActionTable, renderActionTable } from "./action-table.js";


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
  function rebuildPitch() {
    pitch = createPitchRenderer(densityIndex(data).grids);
  }
  rebuildPitch();
  paintLegend();
  const paintOverlay = (region = state.selection) =>
    pitch.paintOverlay(region, state.hoverCell);
  const labels = () => ({
    current: `${data.players.find((p) => p.id === sides.current.playerId).name} · ${sides.current.season}`,
    reference: `${data.players.find((p) => p.id === sides.reference.playerId).name} · ${sides.reference.season}`,
  });
  function updateCell() {
    renderLocalDetails(
      selectedProfile("current"),
      selectedProfile("reference"),
      state.selection,
      state.hoverCell,
      labels(),
    );
  }

  function render() {
    const names = labels();
    document.getElementById("current-label").textContent = names.current;
    document.getElementById("reference-label").textContent = names.reference;
    document.getElementById("legend-current").textContent =
      `A · ${data.players.find((p) => p.id === sides.current.playerId).name}`;
    document.getElementById("legend-reference").textContent =
      `B · ${data.players.find((p) => p.id === sides.reference.playerId).name}`;
    pitch.drawHeat("current", sides.current.playerId, sides.current.season);
    pitch.drawHeat(
      "reference",
      sides.reference.playerId,
      sides.reference.season,
    );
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
    renderCoverage(document.getElementById("coverage-current"), selectedProfile("current"));
    renderCoverage(document.getElementById("coverage-reference"), selectedProfile("reference"));
  }

  function clearArea() {
    state.selection = { ...WHOLE_FIELD };
    state.hoverCell = null;
    document.getElementById("region").value = "whole";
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
    const field = document.getElementById(`field-${kind}`);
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
        document.getElementById("region").value = "custom";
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
  function renderOverview() {
    const query = document.getElementById("player-search").value.toLowerCase().trim();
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
              document
                .querySelector(".controls")
                .scrollIntoView({ block: "start" });
            });
      });
    document.getElementById("overview-empty").hidden = rows.length > 0;
    document.getElementById("overview-count").textContent = `${rows.length} profiles`;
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
