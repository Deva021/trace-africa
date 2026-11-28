import type { NextConfig } from "next";

// Lot evidence files may be up to 10 MiB (see features/commodities/evidence.ts and the
// lot-evidence bucket limit). Multipart overhead needs a little headroom on both the
// Server Action body limit (default 1 MB) and the proxy's buffered body (default 10 MB).
const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: {
    serverActions: { bodySizeLimit: "11mb" },
    proxyClientMaxBodySize: "11mb",
  },
};
export default nextConfig;
