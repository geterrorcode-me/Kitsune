// AnimeHeaven provider (added 2026-12-17).
//
// WHY: 4 of the 12 providers are dead from this host's IP — anizone and
// animenosub answer Cloudflare challenges, aniwaves' domain was repurposed
// into an ad/parked page, and senshi.to no longer resolves. AnimeHeaven was
// the one new catalog verified reachable from our IP (HTTP 200 on / and a
// ~280KB schedule page), so it is the honest swap for that lost capacity.
//
// CONTRACT (verified live from inside the container before this was written):
//   GET /fastsearch.php?xhr=1&s=<title> -> anchors href="/anime.php?<id>",
//       title in <div class="fastname"> or the cover img alt.
//   GET /anime.php?<id> -> one anchor per episode; the episode key sits in an
//       inline gate('KEY') / gatea('KEY') handler (or ?key=/&id=), the number
//       in .watch2 or in the "episode N" text.
//   GET /gate.php with Cookie: key=<KEY> (+ the site's own session cookies,
//       which we keep in a small jar) -> <video><source src="https://ct|sr.
//       animeheaven.me/video.mp4?<signature>">. MP4 only, no HLS here.
// The signed MP4 urls expire, so the watch route uses a short cache TTL (see
// ANIMEHEAVEN_WATCH_TTL in ../index.js) — the same reason as animedunya.
import { assertNotCooling, json, episodeMeta, buildTitles, findTopSlugs, stripTags, tripCooldown } from "../core/new-provider-utils.js";
import { getMedia } from "../core/anilist.js";
import { get as cacheGet, set as cacheSet, isFresh, SHOW_IDENTITY_TTL } from "../core/smartcache.js";
import { wreqFetch } from "../core/wreq.js";

const BASE = "https://animeheaven.me";

const HEAVEN_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36";

const HTML_HEADERS = {
  "User-Agent": HEAVEN_UA,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9"
};

// Site is not behind Cloudflare, but keep the shared cooldown so a future
// 429/403 cannot turn into a hammer loop (same contract as the other providers).
const HEAVEN_NAME = "animeheaven";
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

// gate.php is session-bound: the episode key must ride as a `key=` cookie on
// top of whatever cookies the site handed us. wreq-js keeps its own session
// jar, but it will not know per-episode keys, so we mirror the jar here too
// (same approach as mkissa's storeCookies/cookieHeader).
const heavenCookies = new Map();

function storeCookies(headers) {
  const raw = typeof headers?.getSetCookie === "function" ? headers.getSetCookie() : [headers?.get?.("set-cookie")].filter(Boolean);
  for (const value of raw || []) {
    for (const part of String(value).split(/,(?=[^;,]+=)/)) {
      const pair = part.split(";")[0]?.trim();
      const index = pair?.indexOf("=");
      if (index > 0) heavenCookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
  }
}

function cookieHeader(episodeKey) {
  const jar = [...heavenCookies].map(([name, value]) => `${name}=${value}`);
  if (episodeKey) jar.push(`key=${episodeKey}`);
  return jar.join("; ");
}

async function fetchPage(target, extraHeaders = {}) {
  assertNotCooling(HEAVEN_NAME);
  const options = {
    headers: { ...HTML_HEADERS, ...extraHeaders }
  };
  let response;
  // AnimeHeaven is NOT behind Cloudflare (measured 2026-12-17: plain fetch
  // answers in <1s, the wreq client gets tcp connect timeouts), so plain fetch
  // is the primary path here — the reverse of anizone/animedunya. The
  // impersonated session stays as a fallback in case the site ever adds a
  // challenge. Redirects are followed manually so the gate placeholder check
  // still sees the final body.
  try {
    response = await fetchWithTimeout(target, { ...options, redirect: "follow" });
  } catch {
    try {
      response = await wreqFetch(target, {
        session: HEAVEN_NAME,
        warm: [{ url: `${BASE}/`, headers: { Accept: "text/html" } }],
        ...options
      });
    } catch (error) {
      throw error;
    }
  }
  if (response.status === 403 || response.status === 429) {
    throw tripCooldown(HEAVEN_NAME, new Error(`AnimeHeaven HTTP ${response.status}: ${target}`), response);
  }
  if (!response.ok) throw new Error(`AnimeHeaven HTTP ${response.status}: ${target}`);
  storeCookies(response.headers);
  const text = await response.text();
  return { status: response.status, url: response.url || target, text };
}

function parseSearch(html) {
  const out = [];
  // The site mixes single and double quotes depending on cache state.
  for (const m of html.matchAll(/<a[^>]*href=["']\/anime\.php\?([^'"&\s]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const block = m[2] || "";
    const title = (block.match(/class=["']fastname["'][^>]*>([^<]+)/i)
      || block.match(/alt=["']([^"']+)["']/i)
      || [])[1] || "";
    if (m[1] && title) out.push({ slug: m[1], text: title.trim() });
  }
  return out;
}

async function search(query) {
  const page = await fetchPage(`${BASE}/fastsearch.php?xhr=1&s=${encodeURIComponent(query)}`, { Referer: `${BASE}/` });
  return parseSearch(page.text);
}

async function resolveHeavenId(anilistId, ctx = {}) {
  const cacheKey = `np:animeheaven:${anilistId}`;
  const cached = cacheGet(cacheKey);
  if (isFresh(cached)) return cached.data;

  const media = ctx.media ?? await getMedia(anilistId);
  if (!media?.id) throw new Error(`AnimeHeaven: AniList ${anilistId} not found`);
  const titles = buildTitles(media, ctx.anizip);
  if (!titles.length) throw new Error(`AnimeHeaven: no titles to search for AniList ${anilistId}`);

  // findTopSlugs swallows search failures, so an empty result would be
  // reported as "not confident" even when the site never answered (measured
  // 2026-12-17: the site starts refusing connections after a burst). Keep the
  // failures and say which one it actually was.
  const failures = [];
  const guardedSearch = async (query) => {
    try {
      return await search(query);
    } catch (error) {
      failures.push(String(error?.message || error).slice(0, 90));
      return [];
    }
  };
  // findTopSlugs already enforces identity >= 0.6 (titleIdentityScore) and
  // best >= 0.5, so an empty result means "not confident" — same contract as
  // the other providers, and deliberately NOT loosened.
  const top = await findTopSlugs(titles, guardedSearch, 6);
  if (!top.length) {
    if (failures.length) throw new Error(`AnimeHeaven search unreachable for AniList ${anilistId} (${failures[0]})`);
    throw new Error(`AnimeHeaven match not confident for AniList ${anilistId}`);
  }

  cacheSet(cacheKey, top[0].slug, SHOW_IDENTITY_TTL);
  return top[0].slug;
}

function parseEpisodes(html) {
  const episodes = [];
  for (const anchor of html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)) {
    const block = anchor[0];
    const attrs = `${block} ${anchor[1] || ""}`;
    if (!/(?:gate[ha]\s*\(|gate\.php|episode)/i.test(attrs)) continue;
    const key = (block.match(/gate[ha]\s*\(\s*["']([^"']+)["']/i)?.[1]
      || block.match(/gate[ha]\s*\(\s*([^,)\s]+)/i)?.[1]
      || block.match(/[?&](?:key|id)=([^&#'"]+)/i)?.[1]);
    if (!key) continue;
    // The site writes the number div as `class= ' watch2 bc ' >1180` (space
    // after =, extra classes, zero-padded), so match watch2 as a class token,
    // not an exact attribute value. The remaining fallbacks read *text*, not
    // markup — Number("") is 0 and would poison every episode into number 0.
    const text = stripTags(anchor[1] || "");
    const rawNum = (block.match(/class\s*=\s*["']\s*watch2\b[^"']*["']\s*>([^<]+)/i)?.[1]
      || text.match(/episode\s*([0-9]+(?:\.[0-9]+)?)/i)?.[1]
      || text.match(/^\s*([0-9]+(?:\.[0-9]+)?)\s*$/)?.[1]
      || "").trim();
    const number = Number(rawNum.replace(/^0+(?=\d)/, ""));
    if (!rawNum || !Number.isFinite(number) || number < 1) continue;
    episodes.push({ number, key: decodeURIComponent(key) });
  }
  const unique = new Map();
  for (const ep of episodes) if (!unique.has(ep.number)) unique.set(ep.number, ep);
  return [...unique.values()].sort((a, b) => a.number - b.number);
}

async function resolveEpisodeKeys(anilistId, ctx = {}) {
  const cacheKey = `np:animeheaven:eps:${anilistId}`;
  const cached = cacheGet(cacheKey);
  if (isFresh(cached)) return cached.data;

  const heavenId = await resolveHeavenId(anilistId, ctx);
  const page = await fetchPage(`${BASE}/anime.php?${heavenId}`, { Referer: `${BASE}/` });
  const episodes = parseEpisodes(page.text);
  if (!episodes.length) throw new Error(`AnimeHeaven has no episodes for AniList ${anilistId} (id ${heavenId})`);

  cacheSet(cacheKey, episodes, SHOW_IDENTITY_TTL);
  return episodes;
}

export async function getEpisodes(anilistId, ctx = {}) {
  const episodes = await resolveEpisodeKeys(anilistId, ctx);
  // AnimeHeaven is a subbed-only catalog — there is no dub track to expose.
  const sub = episodes.map((ep) => {
    const meta = episodeMeta(ep.number, ctx);
    return {
      id: `watch/animeheaven/${anilistId}/sub/animeheaven-${ep.number}`,
      number: ep.number,
      title: meta.title || `Episode ${ep.number}`,
      duration: meta.duration,
      audio: "sub",
      filler: meta.filler || false,
      uncensored: false,
      description: meta.description,
      image: meta.image,
      airDate: meta.airDate
    };
  });

  return {
    meta: {
      title: ctx.media?.title?.english ?? ctx.media?.title?.romaji ?? null,
      source: "animeheaven"
    },
    episodes: { sub, dub: [] }
  };
}

// The gate page lists several signed copies of the same episode, and the first
// entries are a ~2.4MB / 15s PREVIEW, not the episode (measured 2026-12-17 on
// Attack on Titan ep1: 6 sources, first = 2,391,446B, the real file = 261MB on
// cy.animeheaven.me). Picking by position or host serves the preview, so we
// measure each candidate with a 1-byte range request and take the largest —
// with a position-based fallback if the CDN refuses to answer.
async function probeSize(url) {
  try {
    const res = await fetchWithTimeout(url, {
      headers: { ...HTML_HEADERS, Referer: `${BASE}/`, Range: "bytes=0-0" },
      redirect: "manual"
    });
    const total = res.headers?.get?.("content-range")?.match(/\/(\d+)\s*$/)?.[1]
      || (res.status === 200 ? res.headers?.get?.("content-length") : null);
    const bytes = Number(total);
    return Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  } catch {
    return 0;
  }
}

async function pickMp4(sources) {
  const unique = [...new Set(sources)];
  if (!unique.length) return null;
  const sizes = await Promise.all(unique.map(probeSize));
  let bestIndex = -1;
  let bestSize = 0;
  for (let i = 0; i < unique.length; i++) {
    if (sizes[i] > bestSize) { bestSize = sizes[i]; bestIndex = i; }
  }
  if (bestIndex >= 0) return unique[bestIndex];
  // Nothing answered a range probe: prefer a non-bot host over the first
  // (preview) entry rather than trusting the page order.
  return unique.find((url) => !/[?&]bot(=|&|$)/i.test(url)) || unique[unique.length - 1];
}

async function handleWatch(anilistId, audio, epNum) {
  if (audio === "dub") {
    return json({ anilistId: Number(anilistId), episode: Number(epNum), audio, streams: [] });
  }
  const number = Number(epNum);
  if (!Number.isFinite(number) || number < 1) return json({ error: "AnimeHeaven: invalid episode" }, 400);

  const episodes = await resolveEpisodeKeys(anilistId);
  const episode = episodes.find((ep) => ep.number === number);
  if (!episode) return json({ error: `AnimeHeaven episode ${number} not found` }, 404);

  const page = await fetchPage(`${BASE}/gate.php`, {
    Cookie: cookieHeader(episode.key),
    Referer: `${BASE}/anime.php`,
    Origin: BASE,
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "same-origin",
    "Cache-Control": "no-cache"
  });
  // gate.php can answer with the site's placeholder player ("watch episode on
  // animeheaven.me") instead of the requested episode — never serve that.
  if (/watch\s+episode\s+on\s+animeheaven\.me/i.test(page.text.replace(/<[^>]+>/g, " "))) {
    return json({ error: "AnimeHeaven: gate returned the placeholder player" }, 404);
  }

  const sources = [...page.text.matchAll(/<source[^>]*src=["']([^"']+)["']/gi)]
    .map((m) => m[1].trim())
    .filter((url) => /^https?:\/\//i.test(url));
  const url = await pickMp4(sources);
  if (!url) return json({ error: "AnimeHeaven: no playable source" }, 404);

  // MP4 rides the existing Range-streaming proxy path (same as subindo did):
  // the player sends type "mp4" and /api/proxy forwards Range to the CDN.
  const streams = [{
    url,
    type: "mp4",
    server: "AnimeHeaven",
    audio: "sub",
    referer: `${BASE}/`,
    priority: 6,
    isActive: true,
    subtitles: []
  }];

  return json({
    anilistId: Number(anilistId),
    episode: number,
    audio,
    streams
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
    const m = url.pathname.match(/^\/watch\/animeheaven\/(\d+)\/(sub|dub)\/animeheaven-(\d+)\/?$/);
    if (m) {
      try {
        return await handleWatch(m[1], m[2], m[3]);
      } catch (error) {
        return json({ error: error.message, stack: error.stack }, 500);
      }
    }
    const e = url.pathname.match(/^\/episodes\/animeheaven\/(\d+)\/?$/);
    if (e) {
      try {
        return json(await getEpisodes(Number(e[1])));
      } catch (error) {
        return json({ error: error.message, stack: error.stack }, 500);
      }
    }
    return json({ error: "Not found", routes: ["GET /watch/animeheaven/:anilistId/:audio/animeheaven-:ep", "GET /episodes/animeheaven/:anilistId"] }, 404);
  }
};