import Link from 'next/link';

/**
 * The one link a tab offers *out* of the job: the same concern on the page
 * that holds every job — this schedule on the board, this billing on the
 * desk — landing already focused on this one.
 */
export function TabOutLink({ href, label }: { href: string; label: string }) {
  return (
    <div className="no-print mb-4 flex justify-end">
      <Link href={href} className="text-sm font-semibold text-brand-green-dark hover:underline">
        {label} →
      </Link>
    </div>
  );
}
