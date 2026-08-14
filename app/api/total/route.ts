import { NextResponse } from 'next/server';
import { beerCount } from '@/lib/data';
import { GOAL } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/**
 * Tiny polled endpoint that keeps an open tab's counter live without the
 * complexity of a websocket. A count query moves no rows.
 */
export async function GET() {
  try {
    const total = await beerCount();
    return NextResponse.json(
      { total, goal: GOAL },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return NextResponse.json({ error: 'Could not read the count.' }, { status: 500 });
  }
}
