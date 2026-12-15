import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { customerActivityKey, listCustomerActivity, listCustomersWithContacts } from '@/lib/data';
import { mainContact } from '@/lib/customers';
import { ListMemory } from '@/components/ListMemory';
import { CustomersTable, type CustomerRow } from './CustomersTable';

export const dynamic = 'force-dynamic';

/**
 * Every customer on the books, one row each, with what the list is usually
 * scanned for: who to call, where they are, and when we last quoted or
 * finished something for them. Opening a row goes to the customer's own page.
 */
export default async function CustomersSettingsPage() {
  const me = await getCurrentUser();
  if (!me) redirect('/login');
  if (me.role !== 'admin' && me.role !== 'manager') redirect('/dashboard');

  const [customers, activity] = await Promise.all([
    listCustomersWithContacts(),
    listCustomerActivity(),
  ]);

  // Flattened here so the table gets one plain, sortable array.
  const rows: CustomerRow[] = customers.map((c) => {
    const main = mainContact(c.contacts);
    const act = activity.get(customerActivityKey(c.name));
    return {
      id: c.id,
      name: c.name,
      abbreviation: c.abbreviation,
      residential: c.residential,
      out_of_town: c.out_of_town,
      region: c.region,
      city: c.city,
      state: c.state,
      status: c.status,
      main_contact: main ? { name: main.name, email: main.email } : null,
      contact_count: c.contacts.length,
      quote_count: act?.quote_count ?? 0,
      last_job: act?.last_job ?? null,
      last_quote: act?.last_quote ?? null,
    };
  });

  return (
    <div>
      {/* Remembers the filters + scroll offset so "← Customers" lands here. */}
      <ListMemory listKey="customers" />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="brand-heading text-xl text-brand-ink">Customers</h2>
          <p className="mt-1 max-w-xl text-sm text-brand-gray">
            Every customer on the books — the same list the quote builder&apos;s customer picker
            and the schedule&apos;s site cards read from.
          </p>
        </div>
        <Link href="/settings/customers/new" className="btn-primary shrink-0">
          New Customer
        </Link>
      </div>
      <CustomersTable rows={rows} />
    </div>
  );
}
