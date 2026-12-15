import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { CustomerEditor } from '../CustomerEditor';

export const dynamic = 'force-dynamic';

/** The same card as an existing customer's page, empty. Saving opens the new one. */
export default async function NewCustomerPage() {
  const me = await getCurrentUser();
  if (!me) redirect('/login');
  if (me.role !== 'admin' && me.role !== 'manager') redirect('/dashboard');

  return <CustomerEditor customer={null} activity={null} />;
}
