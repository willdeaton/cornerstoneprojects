import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { fileResponse } from '@/lib/serve-file';
import { getProjectFile } from '@/lib/data';

export const runtime = 'nodejs';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  // Employees are time-clock-only — no access to project files.
  if (user.role === 'employee') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const file = await getProjectFile(Number(id));
  if (!file) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const download = new URL(_req.url).searchParams.get('download') === '1';
  return fileResponse(file, { download, fallbackName: 'file' });
}
