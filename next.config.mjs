import path from "node:path";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Several lockfiles exist above this directory; pin the root explicitly.
  outputFileTracingRoot: path.resolve(process.cwd()),
  // PGlite ships WASM and resolves its own assets; bundling breaks that.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  images: {
    remotePatterns: [{ protocol: "https", hostname: "images.pokemontcg.io" }],
  },
};
export default nextConfig;
