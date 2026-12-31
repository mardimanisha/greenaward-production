import type { Metadata, Viewport } from 'next';
import { Poppins, Roboto_Condensed, Roboto_Mono, Source_Sans_3 } from 'next/font/google';
import '@gaf/ui/tokens.css';
import '@gaf/ui/base.css';
import '@/styles/shell.css';
import '@/styles/dashboard.css';
import '@/styles/audits.css';
import '@/styles/admin.css';
import '@/styles/ops.css';
import '@/styles/register.css';
import '@gaf/ui/auth.css';
import '@/styles/ux-dash.css';
import '@/styles/ux-lists.css';
import '@/styles/ux-cert.css';
import '@/styles/benchmark.css';
import '@/styles/ux-audit.css';
import '@/styles/ux-admin.css';
import '@/styles/ux-register.css';
import '@/styles/brand.css';
import '@/styles/responsive.css';
import { ThemeProvider, themeInitScript } from '@/lib/theme';
import { AuthSetup } from '@/lib/auth-setup';
import { OfflineRegister } from '@/lib/offline';
import { NavProgress } from '@/lib/nav-progress';

/* Brand guide 2026: Poppins for text. Headings are Univers Condensed Bold there, which needs a web licence; Roboto Condensed stands in for it. */
const body = Poppins({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700'], variable: '--font-body', display: 'swap' });
const display = Roboto_Condensed({ subsets: ['latin', 'latin-ext'], weight: ['600', '700'], variable: '--font-display', display: 'swap' });
/* Certificates, reports and invoices for clients keep the fonts they were approved with. */
const docs = Source_Sans_3({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-docs', display: 'swap', preload: false });
const mono = Roboto_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-mono', display: 'swap', preload: false });

export const metadata: Metadata = {
  title: { default: 'Green Award', template: '%s · Green Award' },
  description: 'Green Award certification platform: Seagoing and Inland audits',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/brand/green-award-icon.jpg', apple: '/brand/green-award-icon.jpg' },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#003768',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" className={`${body.variable} ${display.variable} ${docs.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <ThemeProvider>
          <AuthSetup />
          <OfflineRegister />
          <NavProgress />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
