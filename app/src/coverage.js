const LABELS = {
  missingEventId: "missing identifiers",
  missingLocation: "missing locations",
  invalidLocation: "invalid coordinates",
  duplicateEvents: "duplicate identifiers",
  unknownPasses: "unknown pass outcomes",
  unknownShotOutcomes: "unclassified shots excluded",
  unknownShotTargets: "unknown shot target classifications",
  nonSpatialEvents: "non-spatial records excluded",
  ownGoalExcluded: "own goals excluded",
  shootoutExcluded: "shootout records excluded",
};

// "available" when every expected appearance is included, "partial" when some are
// missing, "missing-location" when there are no located actions.
export function coverageStatus(profile) {
  const count = profile.events?.length ?? profile.summary?.retainedEvents ?? 0;
  if (!count) return "missing-location";
  const appearances = profile.appearanceCoverage;
  const includesExpectedAppearances =
    appearances &&
    appearances.missingAppearances === 0 &&
    appearances.selectedAppearances === appearances.expectedAppearances;
  return includesExpectedAppearances ? "available" : "partial";
}

// The short coverage label shown for a profile, e.g. "Partial sample · 7 matches".
export function coverageText(profile, compact = false) {
  const status = coverageStatus(profile);
  if (status === "missing-location") return "No location events";
  const matches =
    profile.coverage?.includedMatchIds?.length ?? profile.summary?.matches ?? 0;
  let label = "Partial sample";
  if (status === "available") {
    label = compact
      ? "Available"
      : "Available · all indexed expected appearances";
  }
  return `${label} · ${matches} matches`;
}

// Fills a profile's coverage box: the status line and the "Source and coverage"
// details (source, match IDs, loading check, data notes). Stays open if it was open.
export function renderCoverage(element, profile) {
  const expanded = element.querySelector("details")?.open ?? false;
  element.replaceChildren();
  element.dataset.coverageState = coverageStatus(profile);
  const status = document.createElement("p");
  status.className = "coverage-status";
  status.textContent = coverageText(profile, true);
  element.append(status);
  const details = document.createElement("details");
  details.open = expanded;
  const summary = document.createElement("summary");
  summary.textContent = "Source and coverage";
  details.append(summary);
  element.append(details);
  const add = (text) => {
    const line = document.createElement("p");
    line.textContent = text;
    details.append(line);
  };
  if (coverageStatus(profile) === "available")
    add(
      "All expected appearances in this index are included. This is not complete event or tracking coverage.",
    );
  if (!profile.events?.length)
    add(
      "No location records are available to plot. This does not mean the player had no actions.",
    );
  add(
    `Source: ${profile.sourceId === "huffpost-opta" ? "HuffPost / Opta" : "StatsBomb Open Data"}. Recorded ball actions, not running paths or complete tournament coverage.`,
  );
  const ids =
    profile.coverage?.includedMatchIds ?? profile.coverage?.matchIds ?? [];
  add(`Included match IDs: ${ids.length ? ids.join(", ") : "none"}.`);
  const stats = profile.coverage?.validation;
  if (stats) {
    add(
      `Loading check: ${stats.retainedEvents} located actions retained from ${stats.sourcePlayerEvents} player records.`,
    );
    const issues = Object.entries(LABELS)
      .filter(([key]) => stats[key] > 0)
      .map(([key, label]) => `${label}: ${stats[key]}`);
    add(
      issues.length
        ? `Data notes: ${issues.join("; ")}.`
        : "Data notes: no validation issues found.",
    );
  }
}
