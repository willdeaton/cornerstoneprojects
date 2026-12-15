import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { BackupPanel } from './BackupPanel';

export const dynamic = 'force-dynamic';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A `?from=`/`?to=` query value, kept only when it is a plain YYYY-MM-DD. */
function dateParam(v: string | string[] | undefined): string | undefined {
  return typeof v === 'string' && DATE_RE.test(v) ? v : undefined;
}

export default async function BackupSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await getCurrentUser();
  if (!me) redirect('/login');
  if (me.role !== 'admin' && me.role !== 'manager') redirect('/dashboard');

  // The monthly backup email links here with its month preset.
  const params = await searchParams;
  const from = dateParam(params.from);
  const to = dateParam(params.to);
  const preset = from && to && from <= to ? { from, to } : undefined;

  return (
    <div>
      <div className="mb-4">
        <h2 className="brand-heading text-sm text-brand-gray">Backup / Export</h2>
        <p className="text-sm text-brand-gray">
          Pick a date range and download a single ZIP with a spreadsheet of every quote, project and
          time record from that period — plus a PDF of each quote. Customers and the pricing catalog
          are always included as reference data. The same backup also goes out by email when each
          month closes, to everyone subscribed to it under Users.
        </p>
      </div>
      <BackupPanel initialFrom={preset?.from} initialTo={preset?.to} />
    </div>
  );
}
