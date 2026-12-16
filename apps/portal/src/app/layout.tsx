import type { Metadata, Viewport } from 'next';
import { Roboto, Roboto_Mono, Source_Sans_3 } from 'next/font/google';
import '@gaf/ui/tokens.css';
import '@gaf/ui/base.css';
import '@gaf/ui/auth.css';
import './portal.css';

const body = Source_Sans_3({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-body', display: 'swap' });
const display = Roboto({ subsets: ['latin'], weight: ['500', '700'], variable: '--font-display', display: 'swap' });
const mono = Roboto_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-mono', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Green Award Client Portal', template: '%s · Green Award Client Portal' },
  description: 'Certificates, audit results and CO2 reporting for Green Award certificate holders',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/brand/green-award-icon.jpg', apple: '/brand/green-award-icon.jpg' },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#003767' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" className={`${body.variable} ${display.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
