// MegaPlay provider (added 2026-12-17).
//
// WHY: MegaPlay (megaplay.buzz) is a source measured to carry INDONESIAN
// subtitle tracks on some titles (Spy x Family ep1 via its data-id file:
// 12 caption tracks incl. `Indonesian`). Coverage follows the rip/file, not
// the show: One Piece ep1's own file carries English only, and Death Note
// ep1 carries English/Italian/Japanese. (An earlier draft of this provider
// claimed One Piece had 37 tracks incl. Indonesian — that reading came from
// querying getSources by settings `cid`, which returns a different title's
// file; see the contract note below.)
//
// CONTRACT (verified live from this host before this was written, 2026-12-17):
//   GET /stream/ani/{anilistId}/{ep}/{sub|dub}
//     -> player page with both a file `data-id` and settings `cid` inline.
//        Route also accepts `mal/{malId}` and `anilist` style IDs; AniList IDs
//        resolve via the `ani` kind, so /stream/ani/... is the primary path.
//   Stream extraction is delegated to the shared MegaPlay extractor in
//   ../extractors/megaplay.js (the same code Anikoto uses). It resolves the
//   file by the player element's data-id — the same id the site's own player
//   passes to getSources. The settings `cid` must NOT be used here: it is a
//   different id space and returns another title's file entirely (verified
//   2026-12-18: /stream/ani/21/1/sub by cid plays a different anime, while
//   by data-id it plays One Piece ep1). The extractor owns the legacy/modern
//   getSources routes, enc decryption, and optional token signing; this file
//   must not carry a second copy.
//   tracks[]: kind "captions" -> subtitle; kind "thumbnails" -> sprite sheet,
//        must be filtered. Subtitle files (mysubsplay.com) 403 when an Origin
//        header is present, so the browser can never fetch them directly —
//        they ride the existing /api/proxy path with a Referer injection,
//        which the player already prefers for its default track.
//
// TTLs: the shared extractor may sign URLs with a ~90s token and the m3u8
// hosts rotate, so ../index.js keeps this route on a 60s TTL (see
// MEGAPLAY_WATCH_TTL there) instead of the default 2h.
import { assertNotCooling, episodeMeta, json, tripCooldown } from "../core/new-provider-utils.js";
import { getMedia } from "../core/anilist.js";
import { get as cacheGet, set as cacheSet, isFresh, SHOW_IDENTITY_TTL } from "../core/smartcache.js";
import { wreqFetch } from "../core/wreq.js";
import { extractMegaPlayDetails } from "../extractors/megaplay.js";

const BASE = "https://megaplay.buzz";

const MP_UA = "Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0";

const HTML_HEADERS = {
  "User-Agent": MP_UA,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

const MP_NAME = "megaplay";
const FETCH_TIMEOUT_MS = 15_000;

async function fetchWithTimeout(url, options = {}) {
  if (options.signal) return fetch(url, options);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ── fetch wrapper: megaplay is NOT behind Cloudflare (measured: plain fetch
//    200 in <1s), wreq stays as fallback only — same order as animeheaven.
async function fetchPage(target, extraHeaders = {}) {
  assertNotCooling(MP_NAME);
  const options = { headers: { ...HTML_HEADERS, ...extraHeaders } };
  let response;
  try {
    response = await fetchWithTimeout(target, { ...options, redirect: "follow" });
  } catch {
    response = await wreqFetch(target, {
      session: MP_NAME,
      warm: [{ url: `${BASE}/`, headers: { Accept: "text/html" } }],
      ...options
    });
  }
  if (response.status === 403 || response.status === 429) {
    throw tripCooldown(MP_NAME, new Error(`MegaPlay HTTP ${response.status}: ${target}`), response);
  }
  if (!response.ok) throw new Error(`MegaPlay HTTP ${response.status}: ${target}`);
  const text = await response.text();
  return { status: response.status, url: response.url || target, text };
}

// ── Episode listing ─────────────────────────────────────────────────────────
// The site keys shows by AniList id directly in the player URL, so the
// AniList id IS the site id — no search/match step. The player page is a
// ~5KB shell (window.settings with cid + cidu) and carries NO episode
// picker, so the episode list comes from AniZip's AniList-keyed episode
// map — same source episodeMeta reads, same as anikoto/mkissa do.
// Sub/dub availability is probed on episode 1 only (2 requests, cached):
// the per-episode watch route 404s gracefully for episodes a kind lacks.
const ANIZIP = "https://api.ani.zip/mappings";

async function getJSON(url, extraHeaders = {}) {
  assertNotCooling(MP_NAME);
  const response = await fetchWithTimeout(url, { headers: { ...HTML_HEADERS, ...extraHeaders } });
  if (response.status === 403 || response.status === 429) {
    throw tripCooldown(MP_NAME, new Error(`MegaPlay HTTP ${response.status}: ${url}`), response);
  }
  if (!response.ok) throw new Error(`MegaPlay HTTP ${response.status}: ${url}`);
  return response.json();
}

async function kindExists(anilistId, kind) {
  try {
    const page = await fetchPage(`${BASE}/stream/ani/${anilistId}/1/${kind}`, { Referer: `${BASE}/` });
    return Boolean(page.text.match(/data-id=["']([^"']+)["']/) || page.text.match(/\bcid\s*:\s*['"]([^'"]+)['"]/));
  } catch {
    return false;
  }
}

async function resolveEpisodes(anilistId, ctx = {}) {
  const cacheKey = `np:megaplay:eps:${anilistId}`;
  const cached = cacheGet(cacheKey);
  if (isFresh(cached)) return cached.data;

  const media = ctx.media ?? await getMedia(anilistId);
  if (!media?.id) throw new Error(`MegaPlay: AniList ${anilistId} not found`);

  const mappings = ctx.anizip ?? await getJSON(`${ANIZIP}?anilist_id=${anilistId}`).catch(() => null);
  const numbers = Object.keys(mappings?.episodes ?? {})
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 1)
    .sort((a, b) => a - b);
  if (!numbers.length) {
    throw new Error(`MegaPlay: no episode map from AniZip for AniList ${anilistId}`);
  }

  const [sub, dub] = await Promise.all([kindExists(anilistId, "sub"), kindExists(anilistId, "dub")]);
  const data = { episodes: numbers, hasSub: sub || !dub, hasDub: dub };
  cacheSet(cacheKey, data, SHOW_IDENTITY_TTL);
  return data;
}

export async function getEpisodes(anilistId, ctx = {}) {
  const { episodes, hasSub, hasDub } = await resolveEpisodes(anilistId, ctx);
  const build = (audio) => episodes.map((n) => {
    const meta = episodeMeta(n, ctx);
    return {
      id: `watch/megaplay/${anilistId}/${audio}/megaplay-${n}`,
      number: n,
      title: meta.title || `Episode ${n}`,
      duration: meta.duration,
      audio,
      filler: meta.filler || false,
      uncensored: false,
      description: meta.description,
      image: meta.image,
      airDate: meta.airDate
    };
  });

  const sub = hasSub ? build("sub") : [];
  const dub = hasDub ? build("dub") : [];

  return {
    meta: {
      title: ctx.media?.title?.english ?? ctx.media?.title?.romaji ?? null,
      source: "megaplay"
    },
    episodes: { sub, dub }
  };
}

// ── watch resolution ────────────────────────────────────────────────────────
// Delegate to the shared extractor's default (data-id) path — the same id
// the site's player uses. Do not add a cid-based path here: cid resolves to
// a different title's file (see header note).
async function handleWatch(anilistId, audio, epNum) {
  const number = Number(epNum);
  if (!Number.isFinite(number) || number < 1) return json({ error: "MegaPlay: invalid episode" }, 400);
  const kind = audio === "dub" ? "dub" : "sub";
  const playerUrl = `${BASE}/stream/ani/${anilistId}/${number}/${kind}`;

  let details;
  try {
    details = await extractMegaPlayDetails(playerUrl, {
      fetchImpl: fetchWithTimeout,
      userAgent: MP_UA,
      referer: `${BASE}/`,
    });
  } catch (error) {
    const status = /not found|no sources|client script|source routes|file id/i.test(error?.message || "") ? 404 : 502;
    return json({ error: `MegaPlay: ${error?.message || "stream extraction failed"}` }, status);
  }

  if (!details?.sources?.length) {
    return json({ error: `MegaPlay: no playable source for AniList ${anilistId} ep ${number}` }, 404);
  }

  // The subtitle hosts reject requests carrying an Origin header (measured:
  // 403 with Origin, 200 with plain Referer), so they must be proxied. The
  // player already sends its default track through /api/proxy with the
  // stream's referer attached.
  const subtitles = (details.tracks || [])
    .filter((t) => t?.file && (t.kind === "captions" || t.kind === "subtitles"))
    .map((t) => ({
      url: t.file,
      file: t.file,
      label: t.label || "Unknown",
      lang: t.label || "Unknown",
      srclang: (t.label || "en").slice(0, 12).toLowerCase(),
      kind: "captions",
      default: Boolean(t.default)
    }));

  const streams = details.sources.map((source, index) => ({
    url: source.url,
    type: "hls",
    server: "MegaPlay",
    variant: source.variant,
    audio: kind,
    referer: `${BASE}/`,
    priority: source.variant === "modern" ? 6 : 5,
    isActive: index === 0,
    subtitles
  }));

  // MegaPlay returns {start:0,end:0} placeholders for intro/outro — passing
  // them through would zero out AniZip's real skip times in
  // normalizeWatchPayload (`data.intro ?? skipTimes.intro`), so only forward
  // a genuine window.
  const validSkip = (skip) => {
    const start = Number(skip?.start);
    const end = Number(skip?.end);
    return skip && Number.isFinite(start) && Number.isFinite(end) && end > start ? { start, end } : undefined;
  };
  return json({
    anilistId: Number(anilistId),
    episode: number,
    audio: kind,
    streams,
    intro: validSkip(details.intro),
    outro: validSkip(details.outro)
  });
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET,OPTIONS",
          "Access-Control-Allow-Headers": "*"
        }
      });
    }
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/watch\/megaplay\/(\d+)\/(sub|dub)\/megaplay-(\d+)\/?$/);
    if (m) {
      try {
        return await handleWatch(m[1], m[2], m[3]);
      } catch (error) {
        return json({ error: error.message, stack: error.stack }, 500);
      }
    }
    const e = url.pathname.match(/^\/episodes\/megaplay\/(\d+)\/?$/);
    if (e) {
      try {
        return json(await getEpisodes(Number(e[1])));
      } catch (error) {
        return json({ error: error.message, stack: error.stack }, 500);
      }
    }
    return json({ error: "Not found", routes: ["GET /watch/megaplay/:anilistId/:audio/megaplay-:ep", "GET /episodes/megaplay/:anilistId"] }, 404);
  }
};
