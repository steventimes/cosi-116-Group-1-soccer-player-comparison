export const GRID_WIDTH = 40;
export const GRID_HEIGHT = 26;
export const WHOLE_FIELD = { x0: 0, y0: 0, x1: 100, y1: 100 };
export const AREAS = {
  whole: WHOLE_FIELD,
  defensive: { x0: 0, y0: 0, x1: 100 / 3, y1: 100 },
  middle: { x0: 100 / 3, y0: 0, x1: 200 / 3, y1: 100 },
  attacking: { x0: 200 / 3, y0: 0, x1: 100, y1: 100 },
  upper: { x0: 0, y0: 0, x1: 100, y1: 20 },
  lower: { x0: 0, y0: 80, x1: 100, y1: 100 },
};

// True when the region covers the whole pitch, i.e. nothing is selected.
export function isWholeField(region) {
  return (
    region.x0 === 0 && region.y0 === 0 && region.x1 === 100 && region.y1 === 100
  );
}

// Whether an event lies in a region: a rectangle (x0–x1, y0–y1) or a freehand
// polygon (points). Points on the polygon's edge count as inside.
export function inside(event, region) {
  if (region.points) {
    const { x, y } = event;
    let contained = false;
    let previous = region.points.at(-1);
    for (const point of region.points) {
      const [ax, ay] = previous;
      const [bx, by] = point;
      const cross = (x - ax) * (by - ay) - (y - ay) * (bx - ax);
      if (
        Math.abs(cross) < 1e-9 &&
        x >= Math.min(ax, bx) &&
        x <= Math.max(ax, bx) &&
        y >= Math.min(ay, by) &&
        y <= Math.max(ay, by)
      )
        return true;
      if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) {
        contained = !contained;
      }
      previous = point;
    }
    return contained;
  }
  return (
    event.x >= region.x0 &&
    event.x <= region.x1 &&
    event.y >= region.y0 &&
    event.y <= region.y1
  );
}
// Whether an event lies in one 10% × 10% hover cell. The far edges are exclusive,
// except at the edge of the field (100%).
export function insideCell(event, cell) {
  return (
    event.x >= cell.x0 &&
    (event.x < cell.x1 || (cell.x1 === 100 && event.x === 100)) &&
    event.y >= cell.y0 &&
    (event.y < cell.y1 || (cell.y1 === 100 && event.y === 100))
  );
}

// Counts passes, shots and their outcomes for a list of events. Unknown outcomes are
// counted separately so the rates can leave them out.
export function summarize(events) {
  const totals = {
    n: events.length,
    passes: 0,
    knownPasses: 0,
    unknownPasses: 0,
    completed: 0,
    shots: 0,
    goals: 0,
    onTarget: 0,
    knownTargetShots: 0,
    unknownShotTargets: 0,
  };
  for (const event of events) {
    if (event.type === "pass") {
      totals.passes += 1;
      if (event.complete === null) totals.unknownPasses += 1;
      else {
        totals.knownPasses += 1;
        if (event.complete) totals.completed += 1;
      }
    } else if (event.type === "shot") {
      totals.shots += 1;
      if (event.goal) totals.goals += 1;
      if (event.onTarget === null) totals.unknownShotTargets += 1;
      else {
        totals.knownTargetShots += 1;
        if (event.onTarget) totals.onTarget += 1;
      }
    }
  }
  return totals;
}

// Heatmap grid for one profile: bins events into the 40 × 26 grid, smooths each bin
// with a Gaussian kernel, and scales the grid so all cells add up to 100%.
export function density(events) {
  const bins = Array(GRID_WIDTH * GRID_HEIGHT).fill(0);
  const grid = Array(GRID_WIDTH * GRID_HEIGHT).fill(0);
  for (const event of events) {
    const x = Math.min(
      GRID_WIDTH - 1,
      Math.floor((event.x / 100) * GRID_WIDTH),
    );
    const y = Math.min(
      GRID_HEIGHT - 1,
      Math.floor((event.y / 100) * GRID_HEIGHT),
    );
    bins[y * GRID_WIDTH + x] += 1;
  }
  for (let y = 0; y < GRID_HEIGHT; y += 1) {
    for (let x = 0; x < GRID_WIDTH; x += 1) {
      if (!bins[y * GRID_WIDTH + x]) continue;
      for (let dy = -3; dy <= 3; dy += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && xx < GRID_WIDTH && yy >= 0 && yy < GRID_HEIGHT) {
            grid[yy * GRID_WIDTH + xx] +=
              bins[y * GRID_WIDTH + x] *
              Math.exp(-(dx * dx + dy * dy) / (2 * 1.15 * 1.15));
          }
        }
      }
    }
  }
  const total = grid.reduce((sum, value) => sum + value, 0);
  return total ? grid.map((value) => (100 * value) / total) : grid;
}

const densityCache = new WeakMap();

// Density grids for every loaded profile, keyed "playerId_season". Each grid is
// cached per events array, so it is computed only once.
export function densityIndex(data) {
  const grids = new Map();
  for (const player of data.players) {
    for (const profile of player.profiles) {
      if (!profile.events) continue;
      let grid = densityCache.get(profile.events);
      if (!grid) {
        grid = density(profile.events);
        densityCache.set(profile.events, grid);
      }
      grids.set(`${player.id}_${profile.season}`, grid);
    }
  }
  return { grids };
}
