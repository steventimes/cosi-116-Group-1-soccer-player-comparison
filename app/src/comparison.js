import { inside, insideCell, isWholeField, summarize } from "./model.js";

// Formats a number with a fixed number of decimals (one by default).
const format = (number, digits = 1) =>
  number.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
// The text under a bar, e.g. "18 / 32", noting any attempts left out because their
// outcome is unknown in the source.
function fraction(totals, key, denominator) {
  const attempts = denominator === "knownPasses" ? totals.passes : totals.shots;
  const classifiedAttempts = totals[denominator];
  const unknown = attempts - classifiedAttempts;
  if (!attempts) return `${totals[key]} / ${classifiedAttempts} · no attempts`;
  const classification =
    denominator === "knownPasses"
      ? `pass outcome${unknown === 1 ? "" : "s"}`
      : `shot target classification${unknown === 1 ? "" : "s"}`;
  const note = unknown
    ? ` · ${attempts} attempts · ${unknown} ${classification} unknown in source`
    : "";
  return `${totals[key]} / ${classifiedAttempts}${note}`;
}

// HTML for one metric: its label, formula, and one bar each for A and B.
function metric(label, formula, key, denominator, selected, reference) {
  // One bar row: the bar, its fraction, and the percentage ("—" when there is
  // nothing to divide by).
  function row(totals, comparison) {
    const numerator = totals[key];
    const count = totals[denominator];
    const percentage = count ? (100 * numerator) / count : null;
    const barClass = comparison ? "ref" : "";
    const barWidth = percentage ?? 0;
    const percentageLabel =
      percentage === null ? "—" : `${format(percentage)}%`;
    return `<div class="bar-row"><div><div class="track"><div class="bar ${barClass}" style="width:${barWidth}%"></div></div><div class="fraction">${fraction(totals, key, denominator)}</div></div><div class="percentage">${percentageLabel}</div></div>`;
  }
  return `<section class="metric" data-metric="${key}" data-current-n="${selected[key]}" data-current-d="${selected[denominator]}" data-reference-n="${reference[key]}" data-reference-d="${reference[denominator]}"><h3 class="metric-label">${label}</h3><p class="formula">${formula}</p>${row(selected, false)}${row(reference, true)}</section>`;
}

// The floating card on the pitch: the hovered cell when it lies in the selection,
// otherwise the whole selection. Hidden when there is neither a selection nor a cell.
export function renderDetailCard(current, reference, selection, cell, names = {}) {
  const whole = isWholeField(selection);
  const card = document.getElementById("area-comparison");
  card.hidden = whole && !cell;
  if (card.hidden) return;
  const showCell = cell && inside({ x: cell.x0 + 5, y: cell.y0 + 5 }, selection);
  document.getElementById("clear-on-field").hidden = whole;
  document.getElementById("area-title").textContent = showCell
    ? `Length ${cell.x0}–${cell.x1}%, width ${cell.y0}–${cell.y1}%${whole ? "" : " · in selection"}`
    : "Selected area";
  for (const [side, profile, name] of [
    ["a", current, names.current],
    ["b", reference, names.reference],
  ]) {
    const totals = summarize(
      profile.events.filter(
        (event) =>
          inside(event, selection) && (!showCell || insideCell(event, cell)),
      ),
    );
    document.getElementById(`area-${side}`).title = name ?? "";
    document.getElementById(`area-actions-${side}`).textContent = totals.n;
    document.getElementById(`area-passes-${side}`).textContent =
      `${totals.completed} / ${totals.knownPasses}`;
    document.getElementById(`area-shots-${side}`).textContent =
      `${totals.goals} / ${totals.shots}`;
    document.getElementById(`area-target-${side}`).textContent =
      `${totals.onTarget} / ${totals.knownTargetShots}`;
  }
}

// Renders the "Passing and shooting" panel for the selected area, plus the summary
// line describing the selection.
export function renderComparison(current, reference, selection, names = {}) {
  const selected = summarize(
    current.events.filter((event) => inside(event, selection)),
  );
  const previous = summarize(
    reference.events.filter((event) => inside(event, selection)),
  );
  const whole = isWholeField(selection);
  document.getElementById("stats-scope").textContent = whole
    ? "Whole field"
    : "Selected area";
  document.getElementById("metrics").innerHTML = [
    metric(
      "Pass completion",
      "Completed passes / passes with known outcome",
      "completed",
      "knownPasses",
      selected,
      previous,
    ),
    metric(
      "Shot conversion",
      "Goals / attempted shots",
      "goals",
      "shots",
      selected,
      previous,
    ),
    metric(
      "Shots on target",
      "On-target shots / shots with known target classification",
      "onTarget",
      "knownTargetShots",
      selected,
      previous,
    ),
  ].join("");
  const scope = whole
    ? "Whole field"
    : selection.points
      ? "Freehand area"
      : `Selected area · length ${format(selection.x0, 0)}–${format(selection.x1, 0)}%, width ${format(selection.y0, 0)}–${format(selection.y1, 0)}%`;
  const counts = document.createElement("span");
  counts.textContent = `${names.current ?? current.season}: ${selected.n} sample actions · ${names.reference ?? reference.season}: ${previous.n} sample actions`;
  document
    .getElementById("selection-summary")
    .replaceChildren(
      document.createTextNode(scope),
      document.createElement("br"),
      counts,
    );
}
