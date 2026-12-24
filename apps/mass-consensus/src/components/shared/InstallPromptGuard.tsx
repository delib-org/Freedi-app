'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { allowsInstallPrompt } from '@/lib/utils/installPrompt';

/**
 * Stops the browser's own "Install app" pop-up for survey takers.
 * Admin pages keep it. Renders nothing.
 */
export default function InstallPromptGuard(): null {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      if (!allowsInstallPrompt(pathnameRef.current ?? '')) {
        event.preventDefault();
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  return null;
}
