import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { SettingsTabs } from './SettingsTabs';

export const dynamic = 'force-dynamic';

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentUser();
  if (!me) redirect('/login');
  if (me.role !== 'admin' && me.role !== 'manager') redirect('/dashboard');

  return (
    <div>
      <SettingsTabs />
      {children}
    </div>
  );
}
