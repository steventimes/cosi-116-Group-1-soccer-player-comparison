import { inside, insideCell, isWholeField, summarize } from "./model.js";

const element = (id) => document.getElementById(id);
const format = (number, digits = 1) =>
  number.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

// Both views report the classified denominator and retain attempts with unknown source classifications.
function fraction(totals, key, denominator) {
  const attempts = denominator === "knownPasses" ? totals.passes : totals.shots;
  const known = totals[denominator];
  const unknown = attempts - known;
  if (!attempts) return `${totals[key]} / ${known} · no attempts`;
  const classification = denominator === "knownPasses"
    ? `pass outcome${unknown === 1 ? "" : "s"}`
    : `shot target classification${unknown === 1 ? "" : "s"}`;
  const note = unknown ? ` · ${attempts} attempts · ${unknown} ${classification} unknown in source` : "";
  return `${totals[key]} / ${known}${note}`;
}

function metric(label, formula, key, denominator, selected, reference) {
  function row(totals, comparison) {
    const numerator = totals[key];
    const count = totals[denominator];
    const percentage = count ? (100 * numerator) / count : null;
    return `<div class="bar-row"><div><div class="track"><div class="bar ${comparison ? "ref" : ""}" style="width:${percentage ?? 0}%"></div></div><div class="fraction">${fraction(totals, key, denominator)}</div></div><div class="percentage">${percentage === null ? "—" : `${format(percentage)}%`}</div></div>`;
  }
  return `<section class="metric" data-metric="${key}" data-current-n="${selected[key]}" data-current-d="${selected[denominator]}" data-reference-n="${reference[key]}" data-reference-d="${reference[denominator]}"><h3 class="metric-label">${label}</h3><p class="formula">${formula}</p>${row(selected, false)}${row(reference, true)}</section>`;
}

export function renderLocalDetails(current, reference, selection, cell, names = {}) {
  if (!cell) {
    element("cell-place").textContent =
      "Hover over or tap either field for action counts.";
    element("cell-details").replaceChildren();
    return;
  }
  element("cell-place").textContent =
    `Length ${cell.x0}–${cell.x1}%, width ${cell.y0}–${cell.y1}%.`;
  const rows = [current, reference].map((profile, index) => {
    const totals = summarize(profile.events.filter((event) => inside(event, selection) && insideCell(event, cell)));
    const row = document.createElement("div");
    row.className = "cell-row";
    const title = document.createElement("strong");
    title.textContent = `${names[index === 0 ? "current" : "reference"] ?? profile.season} · ${totals.n} actions`;
    const detail = document.createElement("span");
    detail.textContent = `Pass completion ${fraction(totals, "completed", "knownPasses")}\nGoals per shot ${fraction(totals, "goals", "shots")}\nShots on target ${fraction(totals, "onTarget", "knownTargetShots")}`;
    row.append(title, document.createElement("br"), detail);
    return row;
  });
  element("cell-details").replaceChildren(...rows);
}

export function renderComparison(current, reference, selection, names = {}) {
  const selected = summarize(
    current.events.filter((event) => inside(event, selection)),
  );
  const previous = summarize(
    reference.events.filter((event) => inside(event, selection)),
  );
  const region = selection;
  const whole = isWholeField(region);
  element("stats-scope").textContent = whole ? "Whole field" : "Selected area";
  element("metrics").innerHTML = [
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
    : `Selected area · length ${format(region.x0, 0)}–${format(region.x1, 0)}%, width ${format(region.y0, 0)}–${format(region.y1, 0)}%`;
  const counts = document.createElement("span");
  counts.textContent = `${names.current ?? current.season}: ${selected.n} sample actions · ${names.reference ?? reference.season}: ${previous.n} sample actions`;
  element("selection-summary").replaceChildren(document.createTextNode(scope), document.createElement("br"), counts);
}
