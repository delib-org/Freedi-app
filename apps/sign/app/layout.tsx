import { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import {
  getTranslations,
  detectLanguage,
  NextTranslationProvider,
} from '@freedi/shared-i18n/next';
import { COOKIE_KEY } from '@freedi/shared-i18n';
import { GoogleAnalytics } from '@/components/analytics/GoogleAnalytics';
import { AuthSync } from '@/components/auth/AuthSync';
import './globals.scss';

export const metadata: Metadata = {
  title: 'WizCol Sign',
  description: 'Document signing and deliberation platform',
  icons: {
    icon: [
      { url: '/favicon.svg?v=wc2', type: 'image/svg+xml' },
      { url: '/icons/logo-192px.png?v=wc2', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/icons/apple-touch-icon.png?v=wc2',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0b6347',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Detect language from cookie or Accept-Language header
  const cookieStore = await cookies();
  const headersList = await headers();

  const cookieValue = cookieStore.get(COOKIE_KEY)?.value;
  const acceptLanguage = headersList.get('accept-language');

  const language = await detectLanguage(cookieValue, acceptLanguage);
  const { dir, dictionary } = getTranslations(language);

  return (
    <html lang={language} dir={dir}>
      <head>
        <link rel="preconnect" href="https://firebasestorage.googleapis.com" />
      </head>
      <body suppressHydrationWarning>
        <NextTranslationProvider
          initialLanguage={language}
          initialDictionary={dictionary}
        >
          <AuthSync />
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {children as any}
        </NextTranslationProvider>
        <GoogleAnalytics />
      </body>
    </html>
  );
}
