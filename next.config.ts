import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: "4mb",
    },
  },
  // The home page shows the same KRG dashboard as the Claude artifact (public/dashboard.html).
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/dashboard.html" }] };
  },
};

export default nextConfig;
