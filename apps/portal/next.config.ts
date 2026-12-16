import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Static export: the app is served from S3 behind CloudFront (see the tech stack).
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  // Shared workspace packages are published as TypeScript source.
  transpilePackages: ['@gaf/auth', '@gaf/ui'],
};

export default nextConfig;
