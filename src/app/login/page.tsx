import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getBrandingUrls } from '@/lib/branding-store';
import { IDLE_TIMEOUT_MS } from '@/lib/session-policy';
import { LoginForm } from './LoginForm';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string; timeout?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect('/dashboard');

  const { reset, timeout } = await searchParams;
  const branding = await getBrandingUrls();

  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-ink px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={branding.full} alt="Cornerstone Facility Solutions" className="h-16 w-auto max-w-[280px] object-contain" />
        </div>
        <div className="card p-6">
          <h1 className="brand-heading mb-1 text-lg text-brand-ink">Project Tracker</h1>
          <p className="mb-5 text-sm text-brand-gray">Sign in to continue.</p>
          {reset && (
            <p className="mb-4 rounded-lg bg-brand-green/15 px-3 py-2 text-sm text-brand-green-dark">
              Your password has been reset. Sign in with your new password.
            </p>
          )}
          {timeout && (
            <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              You were signed out after {IDLE_TIMEOUT_MS / 60_000} minutes of inactivity. Sign
              in again to continue.
            </p>
          )}
          <LoginForm />
        </div>
        <p className="mt-6 text-center text-xs text-white/50">
          Cornerstone Facility Solutions · DLOM Group
        </p>
      </div>
    </main>
  );
}
