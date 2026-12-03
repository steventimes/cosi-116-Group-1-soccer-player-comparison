import { inside } from "./model.js";

const FILTERS = {
  all: { label: "All actions", test: () => true },
  pass: { label: "Passes", test: (event) => event.type === "pass" },
  shot: { label: "Shots", test: (event) => event.type === "shot" },
  other: { label: "Other actions", test: (event) => event.type === "other" },
};
const view = { side: "current", filter: "all", rows: [], profileName: "" };
let latest = null;

const TYPE_NAMES = { pass: "Pass", shot: "Shot", other: "Other" };
export function outcomeLabel(event) {
  if (event.type === "pass") {
    if (event.complete === null) return "Outcome unknown";
    return event.complete ? "Completed" : "Incomplete";
  }
  if (event.type === "shot") {
    if (event.goal) return "Goal";
    if (event.onTarget === null) return "Target unknown";
    return event.onTarget ? "On target" : "Off target";
  }
  return "Not classified";
}

const isUnusual = (event) =>
  (event.type === "pass" && event.complete === null) ||
  (event.type === "shot" && event.onTarget === null);

const clock = (event) =>
  `${event.minute ?? "?"}:${String(event.second ?? "??").padStart(2, "0")}`;

const percent = (value) => `${value.toFixed(1)}%`;
export function actionsInArea(events, selection, filter = "all") {
  return (events ?? []).filter(
    (event) => inside(event, selection) && FILTERS[filter].test(event),
  );
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
function downloadCsv() {
  const header = [
    "profile",
    "match_id",
    "match_date",
    "time",
    "type",
    "outcome",
    "length_pct",
    "width_pct",
  ];
  const lines = [header.join(",")].concat(
    view.rows.map((event) =>
      [
        view.profileName,
        event.matchId,
        event.matchDate,
        clock(event),
        TYPE_NAMES[event.type],
        outcomeLabel(event),
        event.x,
        event.y,
      ]
        .map(csvCell)
        .join(","),
    ),
  );
  const blob = new Blob([`${lines.join("\n")}\n`], { type: "text/csv" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${view.profileName.replace(/[^\w-]+/g, "_")}_${view.filter}_actions.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function draw() {
  if (!latest) return;
  const { profiles, names, selection, scope } = latest;
  const profile = profiles[view.side];
  view.profileName = names[view.side];
  const areaEvents = actionsInArea(profile?.events, selection);
  const inArea = areaEvents.length;
  view.rows =
    view.filter === "all"
      ? areaEvents
      : areaEvents.filter(FILTERS[view.filter].test);
  document.querySelectorAll("[data-action-side]").forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.actionSide === view.side),
    );
    const side = button.dataset.actionSide;
    button.textContent = `${side === "current" ? "A" : "B"} · ${names[side]}`;
  });
  document.querySelectorAll("[data-action-filter]").forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.actionFilter === view.filter),
    );
  });

  document.getElementById("actions-count").textContent =
    `${view.profileName} · ${scope} · ${view.rows.length} of ${inArea} actions in this area shown (${FILTERS[view.filter].label.toLowerCase()})`;
  window.d3
    .select("#actions-body")
    .selectAll("tr")
    .data(view.rows, (event) => event.id)
    .join("tr")
    .order()
    .attr("class", (event) =>
      [`action-${event.type}`, isUnusual(event) ? "unusual" : ""].join(" "),
    )
    .each(function (event) {
      const row = window.d3.select(this);
      row
        .selectAll("td")
        .data([
          event.matchDate ?? "—",
          clock(event),
          TYPE_NAMES[event.type],
          outcomeLabel(event),
          percent(event.x),
          percent(event.y),
        ])
        .join("td")
        .attr("class", (_, index) =>
          [1, 4, 5].includes(index) ? "number" : null,
        )
        .text((value) => value);
    });

  const empty = view.rows.length === 0;
  document.getElementById("actions-empty").hidden = !empty;
  document.getElementById("actions-empty").textContent = profile?.events?.length
    ? `No ${FILTERS[view.filter].label.toLowerCase()} start inside this area for ${view.profileName}. Try another filter or reset the area.`
    : `${view.profileName} has no located actions in this sample.`;
  document.getElementById("actions-scroll").hidden = empty;
  document.getElementById("actions-csv").disabled = empty;
}
export function renderActionTable(current, reference, names, selection, scope) {
  latest = {
    profiles: { current, reference },
    names,
    selection,
    scope,
  };
  draw();
}
export function initializeActionTable() {
  document.querySelectorAll("[data-action-side]").forEach((button) => {
    button.addEventListener("click", () => {
      view.side = button.dataset.actionSide;
      draw();
    });
  });
  document.querySelectorAll("[data-action-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      view.filter = button.dataset.actionFilter;
      draw();
    });
  });
  document.getElementById("actions-csv").addEventListener("click", downloadCsv);
}
