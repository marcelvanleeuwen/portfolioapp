import { execSync } from "node:child_process";
import type { NextConfig } from "next";

// Flux Orbit builds the app separately on every node. All nodes must share the
// same build ID, so we use the Git commit hash that Orbit checked out.
function gitCommit(): string | null {
  try {
    return execSync("git rev-parse HEAD").toString().trim();
  } catch {
    return null;
  }
}

const nextConfig: NextConfig = {
  generateBuildId: async () => gitCommit(),
  poweredByHeader: false,
  // Other websites may not show this app inside their own page, where they could trick you into clicking.
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      ],
    },
  ],
  // Room for a CSV import and for restoring a backup (see MAX_BACKUP_BYTES). The default is 1 MB.
  experimental: { serverActions: { bodySizeLimit: "9mb" } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
