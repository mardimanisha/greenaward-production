import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The site opens on the role picker (/preview/) with sample data, next to the real sign-in (/sign-in/).
  // Build with NEXT_PUBLIC_ROLE_PREVIEW=false to turn the picker off and open on sign-in.
  env: { NEXT_PUBLIC_ROLE_PREVIEW: process.env.NEXT_PUBLIC_ROLE_PREVIEW ?? 'true' },
  // Static export: the app is plain files, served by Vercel.
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  // Shared workspace packages are published as TypeScript source.
  transpilePackages: ['@gaf/access', '@gaf/auth', '@gaf/checklist-schema', '@gaf/offline-sync', '@gaf/scoring-engine', '@gaf/translations', '@gaf/ui'],
};

export default nextConfig;
