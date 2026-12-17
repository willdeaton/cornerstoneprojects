import { redirect } from 'next/navigation';

/**
 * Receipts sit with the notes and files now — the paperwork that came with the
 * job, on one tab. The route stays as a redirect so older links still land.
 */
export default async function Redirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/projects/${id}/notes`);
}
