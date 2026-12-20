import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The deploy's commit, baked in at build so the hosted connector can report which build answered (lib/mcp/server.ts).
  env: { BUILD_COMMIT: process.env.VERCEL_GIT_COMMIT_SHA ?? "" },
};

export default nextConfig;
