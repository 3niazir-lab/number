import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/api-auth';
import { deletePhoneRecord } from '@/lib/db';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const deleted = deletePhoneRecord(id);
  if (!deleted) {
    return NextResponse.json({ error: 'رکورد شماره یافت نشد.' }, { status: 404 });
  }
  return NextResponse.json({ deleted: true });
}
