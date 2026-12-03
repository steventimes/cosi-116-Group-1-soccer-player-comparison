import { inside, insideCell, isWholeField, summarize } from "./model.js";

const format = (number, digits = 1) =>
  number.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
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

function metric(label, formula, key, denominator, selected, reference) {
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

export function renderLocalDetails(
  current,
  reference,
  selection,
  cell,
  names = {},
) {
  if (!cell) {
    document.getElementById("cell-place").textContent =
      "Hover over or tap either field for action counts.";
    document.getElementById("cell-details").replaceChildren();
    return;
  }
  document.getElementById("cell-place").textContent =
    `Length ${cell.x0}–${cell.x1}%, width ${cell.y0}–${cell.y1}%.`;
  const rows = [current, reference].map((profile, index) => {
    const totals = summarize(
      profile.events.filter(
        (event) => insideCell(event, cell) && inside(event, selection),
      ),
    );
    const row = document.createElement("div");
    row.className = "cell-row";
    const title = document.createElement("strong");
    title.textContent = `${names[index === 0 ? "current" : "reference"] ?? profile.season} · ${totals.n} actions`;
    const detail = document.createElement("span");
    detail.textContent = `Pass completion ${fraction(totals, "completed", "knownPasses")}\nGoals per shot ${fraction(totals, "goals", "shots")}\nShots on target ${fraction(totals, "onTarget", "knownTargetShots")}`;
    row.append(title, document.createElement("br"), detail);
    return row;
  });
  document.getElementById("cell-details").replaceChildren(...rows);
}

export function renderComparison(current, reference, selection, names = {}) {
  const selected = summarize(
    current.events.filter((event) => inside(event, selection)),
  );
  const previous = summarize(
    reference.events.filter((event) => inside(event, selection)),
  );
  const whole = isWholeField(selection);
  document.getElementById("area-comparison").hidden = whole;
  if (!whole) {
    for (const [side, totals, name] of [
      ["a", selected, names.current],
      ["b", previous, names.reference],
    ]) {
      document.getElementById(`area-${side}`).title = name ?? "";
      document.getElementById(`area-actions-${side}`).textContent = totals.n;
      document.getElementById(`area-passes-${side}`).textContent =
        `${totals.completed} / ${totals.knownPasses}`;
      document.getElementById(`area-shots-${side}`).textContent =
        `${totals.goals} / ${totals.shots}`;
    }
  }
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
