import { NextResponse } from 'next/server';

/** PWA manifest so the site can be added to a phone's home screen. */
export function GET() {
  return NextResponse.json({
    name: '1000 Beers',
    short_name: '1000 Beers',
    description: 'Collective beer count. A photo for every one.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0b0906',
    theme_color: '#0b0906',
    orientation: 'portrait',
    icons: [
      {
        // Inline SVG avoids shipping binary icon assets for a site whose logo
        // is, definitionally, the beer emoji.
        src:
          'data:image/svg+xml,' +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
              '<rect width="100" height="100" rx="22" fill="#0b0906"/>' +
              '<text y="72" x="50" font-size="58" text-anchor="middle">🍺</text></svg>',
          ),
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  });
}
