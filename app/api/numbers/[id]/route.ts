import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import { deleteVerifiedNumber, getDb } from '@/lib/server/db';

export const runtime = 'nodejs';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await requireAdminRequest(req))) {
    return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
  }

  const { id } = await context.params;
  const db = await getDb();
  const ok = await deleteVerifiedNumber(db, id);
  if (!ok) {
    return NextResponse.json({ error: 'رکورد مورد نظر یافت نشد.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
