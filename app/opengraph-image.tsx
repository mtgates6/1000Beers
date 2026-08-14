import { ImageResponse } from 'next/og';
import { beerCount } from '@/lib/data';
import { GOAL } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const alt = '1000 Beers — collective progress';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/**
 * Link preview rendered fresh on each request with the live count.
 *
 * The whole project lives in a group chat, so every time someone pastes the
 * link the unfurl becomes a progress report. This is the feature people
 * actually notice.
 */
export default async function OpengraphImage() {
  let total = 0;
  try {
    total = await beerCount();
  } catch {
    // Render the empty state rather than failing the unfurl.
  }

  const percent = GOAL > 0 ? Math.min(100, (total / GOAL) * 100) : 0;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '80px',
          background: 'linear-gradient(135deg, #0b0906 0%, #1a1207 60%, #241a08 100%)',
          color: '#fdf3d8',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', fontSize: 34, color: '#f0a020', letterSpacing: 6 }}>
          🍺 1000 BEERS
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 24, marginTop: 20 }}>
          <span style={{ fontSize: 190, fontWeight: 900, lineHeight: 1, color: '#ffc247' }}>
            {total.toLocaleString()}
          </span>
          <span style={{ fontSize: 70, fontWeight: 700, color: '#9b8f7c', paddingBottom: 26 }}>
            / {GOAL.toLocaleString()}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            width: '100%',
            height: 26,
            background: '#241c11',
            borderRadius: 999,
            marginTop: 44,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${Math.max(percent, 1)}%`,
              height: '100%',
              background: 'linear-gradient(90deg, #f0a020, #ffc247)',
              borderRadius: 999,
            }}
          />
        </div>

        <div style={{ display: 'flex', fontSize: 36, color: '#9b8f7c', marginTop: 32 }}>
          {total >= GOAL
            ? 'Every single one of them. Done. 🏁'
            : `${(GOAL - total).toLocaleString()} to go · a photo for every one`}
        </div>
      </div>
    ),
    size,
  );
}
