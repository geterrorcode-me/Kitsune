import { CORS_PNA_HEADERS, handleHlsProxyRequest } from "@/lib/hls-proxy";
import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const RANGE_HEADERS = {
  "Access-Control-Expose-Headers":
    "Content-Range, Content-Length, Accept-Ranges",
};

// Jalur streaming Range untuk file video progresif (MP4 dari provider subindo
// dan sejenisnya). Proxy HLS lama mem-buffer seluruh file dan tidak meneruskan
// Range, sehingga MP4 ratusan MB tidak bisa diputar. Di sini kita teruskan
// Range apa adanya dan pipe body-nya langsung (tanpa buffer), sambil tetap
// menyuntikkan header CORS agar browser mengizinkan pemutaran.
async function handleRangeStream(request: NextRequest): Promise<Response | null> {
  const targetUrl = request.nextUrl.searchParams.get("url") || "";
  const refererParam = request.nextUrl.searchParams.get("referer") || "";
  const headersParam = request.nextUrl.searchParams.get("headers") || "";
  if (!targetUrl) return null;

  const clean = targetUrl.split("?")[0].toLowerCase();
  const isProgressiveVideo =
    clean.endsWith(".mp4") ||
    clean.endsWith(".mkv") ||
    clean.endsWith(".webm") ||
    clean.endsWith(".mov");
  if (!isProgressiveVideo) return null;

  const range = request.headers.get("range") || "";

  let customHeaders: Record<string, string> = {};
  if (headersParam) {
    try {
      const parsed = JSON.parse(headersParam);
      if (parsed && typeof parsed === "object") customHeaders = parsed;
    } catch {
      /* abaikan */
    }
  }

  let referer = refererParam || customHeaders.Referer || customHeaders.referer || "";
  const origin = (() => {
    try {
      return new URL(targetUrl).origin;
    } catch {
      return "";
    }
  })();
  if (!referer || /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(referer)) {
    referer = origin ? `${origin}/` : "";
  }
  const refererOrigin = (() => {
    try {
      return new URL(referer).origin;
    } catch {
      return origin;
    }
  })();

  const fetchHeaders: Record<string, string> = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "*/*",
    ...customHeaders,
    ...(referer ? { Referer: referer, Origin: refererOrigin } : {}),
    ...(range ? { Range: range } : {}),
  };

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl, { headers: fetchHeaders, redirect: "follow" });
  } catch {
    return new Response("Proxy upstream gagal", {
      status: 502,
      headers: { ...CORS_PNA_HEADERS, ...RANGE_HEADERS },
    });
  }

  if (!upstream.ok && (upstream.status === 404 || upstream.status === 403)) {
    try {
      upstream = await fetch(targetUrl, {
        headers: {
          "User-Agent": fetchHeaders["User-Agent"],
          Accept: "*/*",
          ...(range ? { Range: range } : {}),
        },
        redirect: "follow",
      });
    } catch {
      /* pakai respons sebelumnya */
    }
  }

  const headers: Record<string, string> = {
    ...CORS_PNA_HEADERS,
    ...RANGE_HEADERS,
    "Cache-Control": "no-store",
  };
  const ct = upstream.headers.get("content-type");
  if (ct) headers["Content-Type"] = ct;
  const cl = upstream.headers.get("content-length");
  if (cl) headers["Content-Length"] = cl;
  const cr = upstream.headers.get("content-range");
  if (cr) headers["Content-Range"] = cr;
  const ar = upstream.headers.get("accept-ranges");
  if (ar) headers["Accept-Ranges"] = ar;

  return new Response(upstream.body, { status: upstream.status, headers });
}

export async function GET(request: NextRequest) {
  const streamed = await handleRangeStream(request);
  if (streamed) return streamed;
  return handleHlsProxyRequest(request.url, "/api/proxy");
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { ...CORS_PNA_HEADERS, ...RANGE_HEADERS },
  });
}
