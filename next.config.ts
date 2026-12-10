import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  // The engine and DB are plain TypeScript in src/; node:sqlite is a Node builtin.
  turbopack: { root: __dirname },
  serverExternalPackages: ["@solana/web3.js"],
};

export default config;
