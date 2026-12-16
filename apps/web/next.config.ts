import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Until the AWS API is connected, the site opens on the role picker (/preview/) with sample data.
  // Setting NEXT_PUBLIC_API_URL switches it to the real sign-in and turns the role picker off.
  env: { NEXT_PUBLIC_ROLE_PREVIEW: process.env.NEXT_PUBLIC_API_URL ? 'false' : 'true' },
  // Static export: the app is plain files, served by Vercel.
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  // Shared workspace packages are published as TypeScript source.
  transpilePackages: ['@gaf/access', '@gaf/auth', '@gaf/checklist-schema', '@gaf/offline-sync', '@gaf/scoring-engine', '@gaf/translations', '@gaf/ui'],
};

export default nextConfig;
