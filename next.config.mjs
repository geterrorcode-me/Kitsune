/** @type {import('next').NextConfig} */
const PB_ORIGIN = process.env.POCKETBASE_ORIGIN || "http://127.0.0.1:3101";

const nextConfig = {
  output: "standalone",
  reactStrictMode: true,
  serverExternalPackages: ["wreq-js"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
  // Browser pernah connect ke localhost:3101 (URL lama ke-bake di build).
  // Rewrite /pb/* -> PocketBase internal, jadi semua request tetap satu origin.
  // SW lama tidak boleh di-cache: browser wajib langsung ambil kill-switch terbaru
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/pb/:path*",
        destination: `${PB_ORIGIN}/:path*`,
      },

    ];
  },
};

export default nextConfig;
