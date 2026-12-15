'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import {
  createCustomer,
  updateCustomer,
  deleteCustomer,
  getCustomer,
  createContact,
  getContact,
  updateContact,
  deleteContact,
  createPricingItem,
  getPricingItem,
  updatePricingItem,
  deletePricingItem,
  createUnit,
  createCategory,
  type CustomerInput,
} from '@/lib/data';
import type { Category, CustomerContact, CustomerWithContacts, PricingItem, Unit } from '@/lib/types';
import { isValidAbbreviation, normalizeAbbreviation } from '@/lib/quote-number';
import {
  CUSTOMER_TAX_CODES,
  CUSTOMER_TERMS,
  RESIDENTIAL_ABBREVIATION,
  RESIDENTIAL_REGION,
  isCustomerRegion,
  isCustomerStatus,
} from '@/lib/customers';

/** Result of a save/delete action. */
export interface ActionResult {
  ok: boolean;
  error?: string;
}

async function requireManager() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'admin' && user.role !== 'manager') {
    throw new Error('Not authorized.');
  }
  return user;
}

async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  // Employees are time-clock-only — they may never touch the catalogs.
  if (user.role === 'employee') throw new Error('Not authorized.');
  return user;
}

/** Trim to a non-empty string, or null. */
function clean(v: unknown): string | null {
  const t = (v ?? '').toString().trim();
  return t === '' ? null : t;
}

/** Postgres unique-violation (duplicate customer name or abbreviation). */
function isUniqueViolation(err: unknown): boolean {
  return !!err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === '23505';
}

/**
 * Which duplicate a unique violation is about. Name and abbreviation have their
 * own indexes, so the constraint tells the user exactly what to change.
 */
function duplicateMessage(err: unknown): string {
  const constraint =
    err && typeof err === 'object' && 'constraint' in err
      ? String((err as { constraint?: string }).constraint ?? '')
      : '';
  return constraint.includes('abbreviation')
    ? 'That abbreviation is already used by another customer.'
    : 'A customer with that name already exists.';
}

/**
 * Validate a typed customer abbreviation. Blank is allowed (it stays unset and
 * the customer simply has no auto-generated quote numbers); anything present
 * must be exactly three letters.
 */
function checkAbbreviation(
  value: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  const raw = (value ?? '').toString().trim();
  if (raw === '') return { ok: true, value: null };
  const code = normalizeAbbreviation(raw);
  if (!isValidAbbreviation(code) || code.length !== raw.length) {
    return { ok: false, error: 'Abbreviation must be exactly 3 letters.' };
  }
  return { ok: true, value: code };
}

/* -------------------------------------------------------------- Customers */

export interface CustomerFields {
  id?: number;
  name: string;
  abbreviation?: string | null;
  residential?: boolean;
  region?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  status?: string | null;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
  billing_address?: string | null;
  site_address?: string | null;
  terms?: string | null;
  tax_code?: string | null;
  out_of_town?: boolean;
}

/** One of a fixed list of choices, or null when blank; anything else is refused. */
function pickFrom(
  value: unknown,
  choices: readonly string[],
  what: string
): { ok: true; value: string | null } | { ok: false; error: string } {
  const v = clean(value);
  if (v === null) return { ok: true, value: null };
  if (!choices.includes(v)) return { ok: false, error: `Unknown ${what}.` };
  return { ok: true, value: v };
}

/**
 * Validate the customer card into what the database takes. A residential
 * customer is always coded RES and always sits in the Core region, whatever
 * the form sent; a commercial customer may not take RES, since that code is
 * what says "homeowner" on a quote number.
 */
function checkCustomer(
  input: CustomerFields
): { ok: true; value: CustomerInput } | { ok: false; error: string } {
  const name = (input.name ?? '').trim();
  if (!name) return { ok: false, error: 'Customer name is required.' };
  const residential = !!input.residential;

  let abbreviation: string | null;
  if (residential) {
    abbreviation = RESIDENTIAL_ABBREVIATION;
  } else {
    const abbrev = checkAbbreviation(input.abbreviation);
    if (!abbrev.ok) return abbrev;
    if (abbrev.value === RESIDENTIAL_ABBREVIATION) {
      return {
        ok: false,
        error: `${RESIDENTIAL_ABBREVIATION} is reserved for residential customers — tick "Residential" or choose another code.`,
      };
    }
    abbreviation = abbrev.value;
  }

  let region: string | null;
  if (residential) {
    region = RESIDENTIAL_REGION;
  } else {
    region = clean(input.region);
    if (region !== null && !isCustomerRegion(region)) return { ok: false, error: 'Unknown region.' };
  }

  const status = clean(input.status) ?? 'active';
  if (!isCustomerStatus(status)) return { ok: false, error: 'Unknown status.' };

  const terms = pickFrom(input.terms, CUSTOMER_TERMS, 'terms');
  if (!terms.ok) return terms;
  const taxCode = pickFrom(input.tax_code, CUSTOMER_TAX_CODES, 'tax code');
  if (!taxCode.ok) return taxCode;

  const state = clean(input.state)?.toUpperCase() ?? null;
  if (state !== null && state.length > 2) return { ok: false, error: 'State is the two-letter code.' };

  return {
    ok: true,
    value: {
      name,
      abbreviation,
      residential,
      region,
      address: clean(input.address),
      city: clean(input.city),
      state,
      zip: clean(input.zip),
      status,
      phone: clean(input.phone),
      email: clean(input.email),
      notes: clean(input.notes),
      billing_address: clean(input.billing_address),
      site_address: clean(input.site_address),
      terms: terms.value,
      tax_code: taxCode.value,
      out_of_town: !!input.out_of_town,
    },
  };
}

/** Both list pages and every customer's own page read the same rows. */
function revalidateCustomers() {
  revalidatePath('/settings/customers', 'layout');
}

/** Returns the saved customer's id, so a new one can open on its own page. */
export async function saveCustomerAction(
  input: CustomerFields
): Promise<ActionResult & { id?: number }> {
  await requireManager();
  const checked = checkCustomer(input);
  if (!checked.ok) return { ok: false, error: checked.error };
  let id = input.id;
  try {
    if (id) await updateCustomer(id, checked.value);
    else id = await createCustomer(checked.value);
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, error: duplicateMessage(err) };
    throw err;
  }
  revalidateCustomers();
  return { ok: true, id };
}

export async function deleteCustomerAction(id: number): Promise<ActionResult> {
  await requireManager();
  await deleteCustomer(id);
  revalidateCustomers();
  return { ok: true };
}

/* ------------------------------------------------------- Customer contacts */

export interface ContactFields {
  id?: number;
  customer_id: number;
  name: string;
  title?: string | null;
  email?: string | null;
  phone?: string | null;
  mobile?: string | null;
  is_main?: boolean;
}

export async function saveContactAction(input: ContactFields): Promise<ActionResult> {
  await requireManager();
  const name = (input.name ?? '').trim();
  if (!name) return { ok: false, error: 'Contact name is required.' };
  const fields = {
    name,
    title: clean(input.title),
    email: clean(input.email),
    phone: clean(input.phone),
    mobile: clean(input.mobile),
    is_main: !!input.is_main,
  };
  if (input.id) {
    await updateContact(input.id, fields);
  } else {
    if (!input.customer_id) return { ok: false, error: 'Missing customer.' };
    await createContact({ customer_id: input.customer_id, ...fields });
  }
  revalidateCustomers();
  return { ok: true };
}

export async function deleteContactAction(id: number): Promise<ActionResult> {
  await requireManager();
  await deleteContact(id);
  revalidateCustomers();
  return { ok: true };
}

/**
 * Add a customer (and an optional first contact) from the quote builder — any
 * signed-in user, mirroring the price-book quick-add. Returns the saved record
 * with its contacts so the builder can drop it into its in-memory list and
 * select it without a full page reload. The rest of the customer card — region,
 * billing — is filled in later on the Customers page.
 */
export async function quickAddCustomerAction(input: {
  name: string;
  abbreviation?: string | null;
  address?: string | null;
  contact?: { name?: string | null; title?: string | null; email?: string | null; phone?: string | null } | null;
}): Promise<ActionResult & { customer?: CustomerWithContacts }> {
  await requireUser();
  const checked = checkCustomer({
    name: input.name,
    abbreviation: input.abbreviation,
    address: input.address,
  });
  if (!checked.ok) return { ok: false, error: checked.error };
  let customerId: number;
  try {
    customerId = await createCustomer(checked.value);
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, error: duplicateMessage(err) };
    throw err;
  }
  const contacts: CustomerContact[] = [];
  const contactName = clean(input.contact?.name);
  if (contactName) {
    const contactId = await createContact({
      customer_id: customerId,
      name: contactName,
      title: clean(input.contact?.title),
      email: clean(input.contact?.email),
      phone: clean(input.contact?.phone),
      // The first person on file is the one to reach.
      is_main: true,
    });
    const ct = await getContact(contactId);
    if (ct) contacts.push(ct);
  }
  const customer = await getCustomer(customerId);
  if (!customer) return { ok: false, error: 'Could not load the new customer.' };
  revalidateCustomers();
  return { ok: true, customer: { ...customer, contacts } };
}

/**
 * Add a contact to an existing customer from the quote builder — any signed-in
 * user. Returns the saved contact so the builder can update its list in place.
 */
export async function quickAddContactAction(
  input: ContactFields
): Promise<ActionResult & { contact?: CustomerContact }> {
  await requireUser();
  const name = (input.name ?? '').trim();
  if (!name) return { ok: false, error: 'Contact name is required.' };
  if (!input.customer_id) return { ok: false, error: 'Missing customer.' };
  const contactId = await createContact({
    customer_id: input.customer_id,
    name,
    title: clean(input.title),
    email: clean(input.email),
    phone: clean(input.phone),
    mobile: clean(input.mobile),
    is_main: !!input.is_main,
  });
  const contact = await getContact(contactId);
  if (!contact) return { ok: false, error: 'Could not load the new contact.' };
  revalidateCustomers();
  return { ok: true, contact };
}

/* --------------------------------------------------------- Pricing items */

export interface PricingFields {
  id?: number;
  description: string;
  unit?: string | null;
  unit_price: number;
  category?: string | null;
}

export async function savePricingItemAction(input: PricingFields): Promise<ActionResult> {
  await requireManager();
  const description = (input.description ?? '').trim();
  if (!description) return { ok: false, error: 'Description is required.' };
  const price = Number(input.unit_price);
  const payload = {
    description,
    unit: clean(input.unit),
    unit_price: Number.isFinite(price) ? Math.max(0, price) : 0,
    category: clean(input.category),
  };
  if (input.id) await updatePricingItem(input.id, payload);
  else await createPricingItem(payload);
  revalidatePath('/settings/pricing');
  return { ok: true };
}

export async function deletePricingItemAction(id: number): Promise<ActionResult> {
  await requireManager();
  await deletePricingItem(id);
  revalidatePath('/settings/pricing');
  return { ok: true };
}

/**
 * Add a price-book entry from the quote builder (any signed-in user), used by
 * the "add this to your pricing list?" prompt. Returns the saved item so the
 * builder can drop it into its in-memory price book without a full refresh.
 */
export async function quickAddPricingItemAction(
  input: PricingFields
): Promise<ActionResult & { item?: PricingItem }> {
  await requireUser();
  const description = (input.description ?? '').trim();
  if (!description) return { ok: false, error: 'Description is required.' };
  const price = Number(input.unit_price);
  const id = await createPricingItem({
    description,
    unit: clean(input.unit),
    unit_price: Number.isFinite(price) ? Math.max(0, price) : 0,
    category: clean(input.category),
  });
  const item = await getPricingItem(id);
  revalidatePath('/settings/pricing');
  return { ok: true, item };
}

/* --------------------------------------------------------------- Units */

/**
 * Add a unit of measure (from the quote view or the pricing list). Idempotent
 * by label, so re-adding an existing unit just returns it. Returns the unit so
 * callers can update their local list immediately.
 */
export async function addUnitAction(label: string): Promise<ActionResult & { unit?: Unit }> {
  await requireUser();
  const clean = (label ?? '').trim();
  if (!clean) return { ok: false, error: 'Unit is required.' };
  if (clean.length > 16) return { ok: false, error: 'Unit is too long.' };
  const unit = await createUnit(clean);
  revalidatePath('/settings/pricing');
  return { ok: true, unit };
}

/* ---------------------------------------------------------- Categories */

/**
 * Add a quote/work category from the quote builder. Idempotent by name, so
 * re-adding an existing category just returns it. Returns the category so
 * callers can update their local list immediately.
 */
export async function addCategoryAction(name: string): Promise<ActionResult & { category?: Category }> {
  await requireUser();
  const cleanName = (name ?? '').trim();
  if (!cleanName) return { ok: false, error: 'Category is required.' };
  if (cleanName.length > 60) return { ok: false, error: 'Category is too long.' };
  const category = await createCategory(cleanName);
  return { ok: true, category };
}
