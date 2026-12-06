import sourceIndex from "../../data/source-index.json" with { type: "json" };
import { convertStatsBombEvent } from "./statsbomb.js";
import { convertHuffPostEvent } from "./huffpost.js";

// playerId → season → the set of match IDs in that player's profile.
const PROFILE_MATCH_IDS = new Map(
  sourceIndex.players.map((player) => [
    player.id,
    new Map(
      player.profiles.map((profile) => [
        profile.season,
        new Set(profile.summary.matchIds),
      ]),
    ),
  ]),
);
// season → HuffPost player ID → our player ID, used to match HuffPost events to players.
const HUFFPOST_PLAYER_IDS = new Map(
  sourceIndex.seasons.map((season) => [
    season,
    new Map(
      sourceIndex.players.flatMap((player) =>
        player.profiles
          .filter(
            (profile) => profile.season === season && profile.providerPlayerId,
          )
          .map((profile) => [profile.providerPlayerId, player.id]),
      ),
    ),
  ]),
);
const REQUEST_TIMEOUT_MS = 30000;
const MAX_CONCURRENCY = 2;

// SHA-256 of a downloaded file, as a hex string.
function sha256Hex(bytes) {
  return crypto.subtle
    .digest("SHA-256", bytes)
    .then((digest) =>
      [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join(""),
    );
}

// Abort signal for one request: aborts after REQUEST_TIMEOUT_MS or when the caller
// cancels. Call dispose() when the request is done.
function requestSignal(parentSignal) {
  const controller = new AbortController();
  const timeout = setTimeout(
    () =>
      controller.abort(
        new DOMException("Source request timed out.", "TimeoutError"),
      ),
    REQUEST_TIMEOUT_MS,
  );
  const abort = () =>
    controller.abort(
      parentSignal.reason ||
        new DOMException("Loading was cancelled.", "AbortError"),
    );
  if (parentSignal) {
    if (parentSignal.aborted) abort();
    else parentSignal.addEventListener("abort", abort, { once: true });
  }
  return {
    signal: controller.signal,
    dispose() {
      clearTimeout(timeout);
      parentSignal?.removeEventListener("abort", abort);
    },
  };
}

// Zeroed counters for the loading check: records kept, and why others were dropped.
export function emptyStats() {
  return {
    sourcePlayerEvents: 0,
    retainedEvents: 0,
    missingEventId: 0,
    missingLocation: 0,
    invalidLocation: 0,
    duplicateEvents: 0,
    unknownPasses: 0,
    unknownShotOutcomes: 0,
    nonSpatialEvents: 0,
    ownGoalExcluded: 0,
    shootoutExcluded: 0,
    unknownShotTargets: 0,
  };
}

// An empty profile map for every player in the index.
function emptyProfiles() {
  return new Map(sourceIndex.players.map((player) => [player.id, new Map()]));
}

// Converts one match's events and adds them to the requested players' profiles,
// recording which matches each profile includes.
export function addToProfiles(profiles, match, events, seen, playerIds) {
  const isHuffPost = match.sourceId === "huffpost-opta";
  const convertEvent = isHuffPost
    ? convertHuffPostEvent
    : convertStatsBombEvent;
  const retainedPlayerIds = new Set();
  for (const playerId of playerIds) {
    if (!PROFILE_MATCH_IDS.get(playerId)?.get(match.season)?.has(match.matchId))
      continue;
    const playerProfiles = profiles.get(playerId);
    if (!playerProfiles.has(match.season)) {
      playerProfiles.set(match.season, {
        season: match.season,
        coverage: {
          matches: 0,
          matchIds: [],
          includedMatchIds: [],
          note: "Partial sample",
          unknownPasses: 0,
          validation: emptyStats(),
        },
        events: [],
      });
    }
    playerProfiles
      .get(match.season)
      .coverage.includedMatchIds.push(match.matchId);
  }
  for (const event of events) {
    if (!event || typeof event !== "object" || Array.isArray(event)) {
      throw new Error(
        `Match ${match.matchId} contains an invalid event record.`,
      );
    }
    const playerId = isHuffPost
      ? HUFFPOST_PLAYER_IDS.get(match.season)?.get(event.player_id)
      : String(event.player?.id ?? "");
    if (!playerIds.has(playerId)) continue;
    if (!PROFILE_MATCH_IDS.get(playerId)?.get(match.season)?.has(match.matchId))
      continue;
    if (!isHuffPost && Number(event.period) >= 5) continue;
    const stats = profiles.get(playerId).get(match.season).coverage.validation;
    const action = convertEvent(event, match, stats, seen);
    if (!action) continue;
    const profile = profiles.get(playerId).get(match.season);
    profile.events.push(action);
    retainedPlayerIds.add(playerId);
    if (action.type === "pass" && action.complete === null)
      profile.coverage.unknownPasses += 1;
  }
  for (const playerId of retainedPlayerIds) {
    profiles
      .get(playerId)
      .get(match.season)
      .coverage.matchIds.push(match.matchId);
  }
}

// Downloads one match file, checks its SHA-256 against the index, and returns its
// event array. Error messages name the provider and the match.
async function fetchVerifiedMatch(
  match,
  fetchImpl,
  parentSignal,
  reload = false,
) {
  const isHuffPost = match.sourceId === "huffpost-opta";
  if (match.sourceId && !isHuffPost && match.sourceId !== "statsbomb") {
    throw new Error(`Unknown match source ${match.sourceId}.`);
  }
  const provider = isHuffPost ? "HuffPost/Opta" : "StatsBomb";
  if (
    isHuffPost &&
    (typeof match.eventUrl !== "string" ||
      !match.eventUrl.startsWith("https://"))
  ) {
    throw new Error(
      `HuffPost/Opta match ${match.matchId} needs an explicit HTTPS event URL.`,
    );
  }
  const url = isHuffPost
    ? match.eventUrl
    : `${sourceIndex.rawBaseUrl}/${match.eventPath}`;
  const request = requestSignal(parentSignal);
  try {
    const response = await fetchImpl(url, {
      signal: request.signal,
      cache: reload ? "reload" : "force-cache",
    });
    if (!response.ok)
      throw new Error(
        `${provider} match ${match.matchId} request failed with HTTP ${response.status}.`,
      );
    const bytes = await response.arrayBuffer();
    const actualHash = await sha256Hex(bytes);
    if (actualHash !== match.sha256) {
      throw new Error(
        `${provider} match ${match.matchId} SHA-256 mismatch. Expected ${match.sha256}, received ${actualHash}.`,
      );
    }
    let events;
    try {
      const payload = JSON.parse(new TextDecoder().decode(bytes));
      events = isHuffPost ? payload?.events : payload;
    } catch {
      throw new Error(
        `${provider} match ${match.matchId} returned invalid JSON.`,
      );
    }
    if (!Array.isArray(events))
      throw new Error(
        `${provider} match ${match.matchId} data is not an event array.`,
      );
    return events;
  } catch (error) {
    if (
      request.signal.aborted &&
      request.signal.reason?.name === "TimeoutError"
    ) {
      throw new Error(
        `${provider} match ${match.matchId} request timed out after ${REQUEST_TIMEOUT_MS} ms.`,
      );
    }
    throw error;
  } finally {
    request.dispose();
  }
}
const matchRequests = new WeakMap();
// Shares one download among callers that need the same match. The download is
// cancelled only when every caller has cancelled.
function sharedMatch(match, fetchImpl, signal, reload) {
  let matchCache = matchRequests.get(fetchImpl);
  if (!matchCache) {
    matchCache = new Map();
    matchRequests.set(fetchImpl, matchCache);
  }
  const matchKey = `${match.sourceId}:${match.matchId}:${match.sha256}`;
  let sharedRequest = reload ? null : matchCache.get(matchKey);
  if (!sharedRequest) {
    const controller = new AbortController();
    sharedRequest = { controller, consumers: 0, settled: false };
    matchCache.set(matchKey, sharedRequest);
    sharedRequest.promise = fetchVerifiedMatch(
      match,
      fetchImpl,
      controller.signal,
      reload,
    ).then(
      (events) => {
        sharedRequest.settled = true;
        return events;
      },
      (error) => {
        sharedRequest.settled = true;
        if (matchCache.get(matchKey) === sharedRequest)
          matchCache.delete(matchKey);
        throw error;
      },
    );
  }
  sharedRequest.consumers += 1;
  return new Promise((resolve, reject) => {
    let consumerFinished = false;
    const finishConsumer = (callback, value) => {
      if (consumerFinished) return;
      consumerFinished = true;
      signal.removeEventListener("abort", abort);
      sharedRequest.consumers -= 1;
      if (!sharedRequest.consumers && !sharedRequest.settled) {
        if (matchCache.get(matchKey) === sharedRequest)
          matchCache.delete(matchKey);
        sharedRequest.controller.abort();
      }
      callback(value);
    };
    const abort = () => finishConsumer(reject, signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    sharedRequest.promise.then(
      (events) => finishConsumer(resolve, events),
      (error) => finishConsumer(reject, error),
    );
    if (signal.aborted) abort();
  });
}

const datasetCaches = new WeakMap();

// Loads one season for the given players: fetches their matches (at most
// MAX_CONCURRENCY at a time), builds their profiles, and returns the dataset with only
// those profiles' events filled in. Results are cached; retry reloads them.
export async function loadSourceDataset({
  season = sourceIndex.defaultSeason,
  playerIds = sourceIndex.featuredPlayerIds,
  signal,
  fetchImpl = fetch,
  retry = false,
} = {}) {
  if (!sourceIndex.seasons.includes(season))
    throw new Error(`Unknown competition edition ${season}.`);
  if (!Array.isArray(playerIds) || !playerIds.length)
    throw new Error("At least one player profile must be requested.");
  const targetIds = new Set(playerIds);
  const matchIds = new Set();
  for (const playerId of targetIds) {
    const ids = PROFILE_MATCH_IDS.get(playerId)?.get(season);
    if (!ids) throw new Error(`Unknown player profile ${playerId}, ${season}.`);
    for (const matchId of ids) matchIds.add(matchId);
  }
  const matches = sourceIndex.matches.filter(
    (match) => match.season === season && matchIds.has(match.matchId),
  );
  const cacheKey = JSON.stringify([
    season,
    [...targetIds].sort(),
    matches.map((match) => match.matchId),
  ]);
  signal?.throwIfAborted();
  let datasetCache = datasetCaches.get(fetchImpl);
  if (!datasetCache) {
    datasetCache = new Map();
    datasetCaches.set(fetchImpl, datasetCache);
  }
  if (retry) datasetCache.delete(cacheKey);
  if (datasetCache.has(cacheKey)) return datasetCache.get(cacheKey);
  if (!globalThis.crypto?.subtle)
    throw new Error(
      "Secure SHA-256 verification is unavailable in this browser context.",
    );
  const profiles = emptyProfiles();
  const seen = new Set();
  const matchCount = matches.length;
  let nextMatchIndex = 0;
  const operation = new AbortController();
  const operationSignal = signal
    ? AbortSignal.any([signal, operation.signal])
    : operation.signal;

  // One download worker: takes the next match from the list until none are left.
  async function loadMatches() {
    while (true) {
      operationSignal.throwIfAborted();
      const matchIndex = nextMatchIndex++;
      if (matchIndex >= matchCount) return;
      const match = matches[matchIndex];
      const events = await sharedMatch(
        match,
        fetchImpl,
        operationSignal,
        retry,
      );
      operationSignal.throwIfAborted();
      addToProfiles(profiles, match, events, seen, targetIds);
    }
  }

  try {
    await Promise.all(
      Array.from(
        { length: Math.min(MAX_CONCURRENCY, matchCount) },
        loadMatches,
      ),
    );
  } finally {
    operation.abort();
  }
  signal?.throwIfAborted();

  const matchOrder = new Map(
    sourceIndex.matches.map((match, index) => [match.matchId, index]),
  );
  for (const playerProfiles of profiles.values()) {
    for (const profile of playerProfiles.values()) {
      profile.coverage.matchIds.sort(
        (left, right) => matchOrder.get(left) - matchOrder.get(right),
      );
      profile.coverage.includedMatchIds.sort(
        (left, right) => matchOrder.get(left) - matchOrder.get(right),
      );
      profile.coverage.matches = profile.coverage.matchIds.length;
      profile.events.sort(
        (left, right) =>
          left.matchDate.localeCompare(right.matchDate) ||
          left.minute - right.minute ||
          left.second - right.second ||
          left.id.localeCompare(right.id),
      );
    }
  }
  const players = sourceIndex.players.map((player) => {
    return {
      id: player.id,
      name: player.name,
      profiles: player.profiles.map((entry) => {
        const isLoaded = entry.season === season && targetIds.has(player.id);
        const loaded = isLoaded
          ? profiles.get(player.id).get(entry.season)
          : null;
        return {
          season: entry.season,
          summary: entry.summary,
          sourceId:
            sourceIndex.editions.find(
              (edition) => edition.season === entry.season,
            )?.sourceId ?? "statsbomb",
          appearanceCoverage:
            sourceIndex.focusCoverage?.find(
              (item) =>
                item.playerId === player.id && item.season === entry.season,
            ) ?? null,
          loadState: isLoaded ? "loaded" : "not loaded",
          coverage: loaded
            ? { ...loaded.coverage, note: entry.summary.note }
            : {
                matches: entry.summary.matches,
                matchIds: entry.summary.matchIds,
                note: entry.summary.note,
                unknownPasses: entry.summary.unknownPasses,
              },
          events: isLoaded ? loaded.events : null,
        };
      }),
    };
  });
  const dataset = {
    kind: "observed events",
    metadata: {
      source: sourceIndex.source,
      defaultSeason: sourceIndex.defaultSeason,
      featuredPlayerIds: sourceIndex.featuredPlayerIds,
      sourceUrl: sourceIndex.sourceUrl,
      commit: sourceIndex.commit,
      coverageNote: sourceIndex.coverageNote,
    },
    seasons: sourceIndex.seasons,
    players,
  };
  datasetCache.set(cacheKey, dataset);
  return dataset;
}
