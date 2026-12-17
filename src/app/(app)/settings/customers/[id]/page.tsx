import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { customerActivityKey, getCustomerWithContacts, listCustomerActivity } from '@/lib/data';
import { CustomerEditor } from '../CustomerEditor';

export const dynamic = 'force-dynamic';

/** One customer's card: the company, its billing, and the people there. */
export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me) redirect('/login');
  if (me.role !== 'admin' && me.role !== 'manager') redirect('/dashboard');

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const [customer, activity] = await Promise.all([
    getCustomerWithContacts(id),
    listCustomerActivity(),
  ]);
  if (!customer) notFound();

  return (
    <CustomerEditor
      customer={customer}
      activity={activity.get(customerActivityKey(customer.name)) ?? null}
    />
  );
}
