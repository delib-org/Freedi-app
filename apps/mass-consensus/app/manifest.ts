import { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'WizCol: Mass Consensus',
    short_name: 'WizCol MC',
    description: 'Fast crowdsourced solution platform',
    start_url: '/',
    display: 'standalone',
    background_color: '#075b8a',
    theme_color: '#075b8a',
    icons: [
      {
        src: '/icons/logo-48px.png?v=wc2',
        sizes: '48x48',
        type: 'image/png',
      },
      {
        src: '/icons/logo-72px.png?v=wc2',
        sizes: '72x72',
        type: 'image/png',
      },
      {
        src: '/icons/logo-96px.png?v=wc2',
        sizes: '96x96',
        type: 'image/png',
      },
      {
        src: '/icons/logo-128px.png?v=wc2',
        sizes: '128x128',
        type: 'image/png',
      },
      {
        src: '/icons/logo-192px.png?v=wc2',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/logo-512px.png?v=wc2',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      { src: '/icons/icon-maskable-192.png?v=wc2', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon-maskable-512.png?v=wc2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
