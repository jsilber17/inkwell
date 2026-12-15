/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export served by Firebase Hosting; /api/** is rewritten to Cloud Run.
  output: "export",
  images: { unoptimized: true },
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
