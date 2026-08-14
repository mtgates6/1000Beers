import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { db } from '@/lib/supabase';

/**
 * Edit and delete a beer. Admin only, enforced here on the server -- the UI
 * hiding these controls is cosmetic and must never be the only check.
 */

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  try {
    await requireAdmin();
  } catch (response) {
    return response as Response;
  }

  const { id } = await params;

  let body: { memberId?: string; caption?: string; drankAt?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};

  if (body.memberId) patch.member_id = body.memberId;
  if (body.caption !== undefined) patch.caption = body.caption.trim().slice(0, 280) || null;

  let reorder = false;
  if (body.drankAt) {
    const parsed = new Date(body.drankAt);
    if (Number.isNaN(parsed.getTime())) {
      return NextResponse.json({ error: 'That date does not look right.' }, { status: 400 });
    }
    if (parsed.getTime() > Date.now() + 5 * 60 * 1000) {
      return NextResponse.json({ error: 'That date is in the future.' }, { status: 400 });
    }
    patch.drank_at = parsed.toISOString();
    reorder = true;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'Nothing to change.' }, { status: 400 });
  }

  const supabase = db();
  const { error } = await supabase.from('beers').update(patch).eq('id', id);
  if (error) return NextResponse.json({ error: 'Could not save the change.' }, { status: 500 });

  // Changing when a beer was drunk changes where it sits in the sequence.
  if (reorder) {
    const { error: renumberError } = await supabase.rpc('renumber_beers');
    if (renumberError) {
      return NextResponse.json(
        { error: 'Saved, but renumbering failed. Hit "Renumber now".' },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({ ok: true, renumbered: reorder });
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    await requireAdmin();
  } catch (response) {
    return response as Response;
  }

  const { id } = await params;

  // Soft delete: closes the gap in the numbering but keeps the row, so a
  // misclick is always recoverable from the admin console.
  const { error } = await db().rpc('delete_beer', { p_id: id });
  if (error) return NextResponse.json({ error: 'Could not delete that beer.' }, { status: 500 });

  return NextResponse.json({ ok: true });
}
