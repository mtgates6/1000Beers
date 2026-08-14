import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/supabase';
import { displayName, isValidName, slugify } from '@/lib/me';

/**
 * The remaining admin operations, dispatched on an `action` field rather than
 * scattered across five near-identical route files.
 */
export async function POST(request: Request) {
  try {
    await requireAdmin();
  } catch (response) {
    return response as Response;
  }

  let body: Record<string, string>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const supabase = db();

  switch (body.action) {
    case 'renumber': {
      const { error } = await supabase.rpc('renumber_beers');
      if (error) return NextResponse.json({ error: 'Renumbering failed.' }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    case 'restore': {
      const { error } = await supabase.rpc('restore_beer', { p_id: body.beerId });
      if (error) return NextResponse.json({ error: 'Could not restore.' }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    case 'rename': {
      if (!isValidName(body.name ?? '')) {
        return NextResponse.json({ error: 'That name will not work.' }, { status: 400 });
      }
      const { error } = await supabase
        .from('members')
        .update({ name: displayName(body.name), slug: slugify(body.name) })
        .eq('id', body.memberId);

      if (error) {
        if (error.code === '23505') {
          return NextResponse.json(
            { error: 'Someone already has that name — merge them instead.' },
            { status: 409 },
          );
        }
        return NextResponse.json({ error: 'Could not rename.' }, { status: 500 });
      }
      return NextResponse.json({ ok: true });
    }

    case 'merge': {
      if (!body.fromId || !body.intoId) {
        return NextResponse.json({ error: 'Pick both people.' }, { status: 400 });
      }
      // Moves every beer across, then deletes the emptied member.
      const { error } = await supabase.rpc('merge_members', {
        p_from: body.fromId,
        p_into: body.intoId,
      });
      if (error) return NextResponse.json({ error: 'Could not merge.' }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    case 'setEmoji': {
      const emoji = (body.emoji ?? '').trim().slice(0, 8) || null;
      const { error } = await supabase
        .from('members')
        .update({ emoji })
        .eq('id', body.memberId);
      if (error) return NextResponse.json({ error: 'Could not save.' }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    default:
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  }
}
