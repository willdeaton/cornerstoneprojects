import { redirect } from 'next/navigation';

/**
 * This lives on the job's overview now, with the rest of the job. The route
 * stays as a redirect so older links and bookmarks still land on the job.
 */
export default async function Redirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/projects/${id}`);
}
