import child_process from "node:child_process";
import { json, episodeMeta } from "../core/new-provider-utils.js";
import { getMedia } from "../core/anilist.js";
import { get as cacheGet, set as cacheSet, isFresh, SHOW_IDENTITY_TTL } from "../core/smartcache.js";
import { wreqFetch } from "../core/wreq.js";

const BASE = "https://anime-dunya.com";

async function resolveMalId(anilistId) {
  const cacheKey = `np:animedunya:${anilistId}`;
  const cached = cacheGet(cacheKey);
  if (isFresh(cached)) return cached.data;

  const media = await getMedia(anilistId);
  if (!media?.idMal) throw new Error("AnimeDunya: no MAL ID found");

  cacheSet(cacheKey, media.idMal, SHOW_IDENTITY_TTL);
  return media.idMal;
}

const DUNYA_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

// Circuit breaker 429/403 (2026-12-14): situs animedunya men-throttle IP kita
// setelah panggilan beruntun. Begitu kena 429/403, gearbox berhenti total
// (tidak lanjut ke jalur fallback yang makin menghammer) dan masuk cooldown
// (hormati Retry-After bila ada, default 5 menit, maks 30 menit). Cache Redis
// yang sehat tidak tersentuh — hanya scrape segar yang dihentikan.
let dunyaCooldownUntil = 0;

function dunyaRetryAfterMs(response) {
  const raw = response?.headers?.get?.("retry-after");
  if (!raw) return null;
  const secs = Number(raw);
  if (Number.isFinite(secs) && secs > 0) return secs * 1000;
  const when = Date.parse(raw);
  return Number.isFinite(when) ? Math.max(0, when - Date.now()) : null;
}

function dunyaTrip429(error, response) {
  const wait = dunyaRetryAfterMs(response);
  const cooldown = Math.min(30 * 60 * 1000, Math.max(wait ?? 5 * 60 * 1000, 60 * 1000));
  dunyaCooldownUntil = Date.now() + cooldown;
  error.retryAfterMs = cooldown;
  error.cooldownUntil = dunyaCooldownUntil;
  return error;
}

async function fetchHtml(url) {
  if (Date.now() < dunyaCooldownUntil) {
    const err = new Error(`AnimeDunya: cooldown ${Math.ceil((dunyaCooldownUntil - Date.now()) / 1000)}s (429/403 backoff)`);
    err.retryAfterMs = dunyaCooldownUntil - Date.now();
    err.cooldownUntil = dunyaCooldownUntil;
    throw err;
  }
  const headers = {
    "User-Agent": DUNYA_UA,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
  };
  try {
    const res = await wreqFetch(url, { session: "animedunya", headers });
    if (res.status === 429 || res.status === 403) {
      throw dunyaTrip429(new Error(`AnimeDunya HTTP ${res.status}: cooldown (backoff)`), res);
    }
    if (res.ok) return await res.text();
  } catch (e) {
    if (e?.retryAfterMs) throw e;
  }
  try {
    const res = await fetch(url, { headers });
    if (res.status === 429 || res.status === 403) {
      throw dunyaTrip429(new Error(`AnimeDunya HTTP ${res.status}: cooldown (backoff)`), res);
    }
    if (res.ok) return await res.text();
  } catch (e) {
    if (e?.retryAfterMs) throw e;
  }
  return child_process.execFileSync(
    "curl",
    [
      "-fsSL",
      "-A", DUNYA_UA,
      "-H", `Accept: ${headers.Accept}`,
      "-H", `Accept-Language: ${headers["Accept-Language"]}`,
      url,
    ],
    { encoding: "utf-8", maxBuffer: 10 * 1024 * 1024 }
  );
}

function extractEpisodesList(html) {
  const match = html.match(/\\?"episodes\\?":\s*\[/);
  if (!match) return [];
  const idx = match.index;
  const matchLen = match[0].length;
  let braceCount = 1;
  let result = "[";
  for (let i = idx + matchLen; i < html.length; i++) {
    const char = html[i];
    if (char === "[") braceCount++;
    else if (char === "]") braceCount--;
    result += char;
    if (braceCount === 0) break;
  }
  try {
    const cleanStr = result.replace(/\\u0026/g, "&").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    return JSON.parse(cleanStr);
  } catch (e) {
    return [];
  }
}

function extractStream(html) {
  const match = html.match(/\\?"stream\\?":\s*/);
  if (!match) return null;
  const idx = match.index;
  const matchLen = match[0].length;
  let braceCount = 0;
  let started = false;
  let result = "";
  for (let i = idx + matchLen; i < html.length; i++) {
    const char = html[i];
    if (char === "{") {
      braceCount++;
      started = true;
    } else if (char === "}") {
      braceCount--;
    }
    if (started) {
      result += char;
      if (braceCount === 0) break;
    }
  }
  try {
    const cleanStr = result.replace(/\\u0026/g, "&").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    return JSON.parse(cleanStr);
  } catch (e) {
    const sourceMatch = html.match(/"source"\s*:\s*"([^"]+)"/);
    if (sourceMatch) {
      return { source: sourceMatch[1].replace(/\\/g, "") };
    }
    return null;
  }
}

export async function getEpisodes(anilistId, ctx = {}) {
  const malId = await resolveMalId(anilistId);
  const html = await fetchHtml(`${BASE}/en/anime/${malId}`);
  if (!html) throw new Error("AnimeDunya: episodes fetch failed");

  let cdnBase = "https://cdn.anime-dunya.com/thumbnail/";
  let cdnExt = "small.jpg";

  const thumbMatch = html.match(/(https?:\/\/[^\s"'`<>]+?\/thumbnail\/)([a-zA-Z0-9]+?)\/((?:small|large)\.jpg)/);
  if (thumbMatch) {
    cdnBase = thumbMatch[1];
    cdnExt = thumbMatch[3];
  }

  const episodes = extractEpisodesList(html);
  const watchable = episodes.filter(ep => ep.streamId !== null && ep.streamId !== undefined);
  const sub = [];

  for (const ep of watchable) {
    const epNum = ep.episodeNumber;
    const meta = episodeMeta(epNum, ctx);
    const customTitle = Array.isArray(ep.translations)
      ? ep.translations.find(t => t.language === "en")?.title
      : ep.translations?.title;
    sub.push({
      id: `watch/animedunya/${anilistId}/sub/animedunya-${epNum}`,
      number: epNum,
      title: customTitle || meta.title || `Episode ${epNum}`,
      duration: meta.duration,
      audio: "sub",
      filler: ep.filler || meta.filler || false,
      uncensored: false,
      description: meta.description,
      image: ep.streamId ? `${cdnBase}${ep.streamId}/${cdnExt}` : meta.image,
      airDate: meta.airDate
    });
  }

  sub.sort((a, b) => a.number - b.number);

  return {
    meta: {
      title: ctx.media?.title?.english ?? ctx.media?.title?.romaji ?? null,
      malId,
      source: "animedunya"
    },
    episodes: { sub, dub: [] }
  };
}

async function handleWatch(anilistId, audio, epNum) {
  const malId = await resolveMalId(anilistId);
  const html = await fetchHtml(`${BASE}/en/play/${malId}/${epNum}`);
  if (!html) return json({ error: "AnimeDunya watch fetch failed" }, 500);

  const streamData = extractStream(html);
  if (!streamData || !streamData.source) {
    return json({ error: "AnimeDunya: stream source not found" }, 404);
  }

  const subtitles = (streamData.subtitles || []).map(s => ({
    url: s.src,
    label: s.label,
    srclang: s.srclang,
    default: s.default || false
  }));

  const streams = [{
    url: streamData.source,
    type: "hls",
    server: "AnimeDunya",
    referer: `${BASE}/`,
    subtitles,
    priority: 5,
    isActive: true
  }];

  return json({
    anilistId: Number(anilistId),
    malId,
    episode: Number(epNum),
    audio,
    streams
  });
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET,OPTIONS",
          "Access-Control-Allow-Headers": "*"
        }
      });
    }
    const url = new URL(request.url);
    try {
      const m = url.pathname.match(/^\/watch\/animedunya\/(\d+)\/(sub|dub)\/animedunya-(\d+)\/?$/);
      if (m) return await handleWatch(m[1], m[2], m[3]);
      return json({ error: "Not found" }, 404);
    } catch (err) {
      return json({ error: err.message, stack: err.stack }, 500);
    }
  }
};
