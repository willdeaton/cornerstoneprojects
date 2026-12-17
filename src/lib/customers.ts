/**
 * Customer vocabulary shared by the Customers pages, the quote builder and the
 * schedule: the regions a customer can be filed under, the fixed choices on the
 * billing card, and the few derivations (full address, main contact) that more
 * than one screen wants to agree on.
 *
 * Pure — no database — so client components can import it.
 */

import type { Customer, CustomerContact, CustomerStatus } from './types';

/* ----------------------------------------------------------------- Regions */

/** Where a customer sits for crew travel. Unassigned is `null` on the record. */
export const CUSTOMER_REGIONS = ['Core', 'East', 'Southwest', 'Louisville', 'West', 'NKY'] as const;
export type CustomerRegion = (typeof CUSTOMER_REGIONS)[number];

/** The region every residential customer is in — a homeowner is local work. */
export const RESIDENTIAL_REGION: CustomerRegion = 'Core';
/** The quote-number code every residential customer shares. */
export const RESIDENTIAL_ABBREVIATION = 'RES';

export function isCustomerRegion(v: unknown): v is CustomerRegion {
  return typeof v === 'string' && (CUSTOMER_REGIONS as readonly string[]).includes(v);
}

/** Label for a region that may be unset. */
export function regionLabel(region: string | null | undefined): string {
  return region && isCustomerRegion(region) ? region : 'Unassigned';
}

/**
 * Chip colours per region, keyed by `regionLabel`. Each region reads as its
 * own colour on the list so a glance down the column groups the territory.
 */
export const REGION_STYLES: Record<string, { chip: string; chipOn: string; dot: string }> = {
  Unassigned: {
    chip: 'bg-brand-gray/10 text-brand-gray-dark',
    chipOn: 'bg-brand-gray-dark text-white',
    dot: 'bg-brand-gray',
  },
  Core: {
    chip: 'bg-blue-500/10 text-blue-700',
    chipOn: 'bg-blue-600 text-white',
    dot: 'bg-blue-500',
  },
  East: {
    chip: 'bg-brand-green/15 text-brand-green-dark',
    chipOn: 'bg-brand-green-dark text-white',
    dot: 'bg-brand-green',
  },
  Southwest: {
    chip: 'bg-violet-500/10 text-violet-700',
    chipOn: 'bg-violet-600 text-white',
    dot: 'bg-violet-500',
  },
  Louisville: {
    chip: 'bg-red-500/10 text-red-700',
    chipOn: 'bg-red-600 text-white',
    dot: 'bg-red-500',
  },
  West: {
    chip: 'bg-orange-500/10 text-orange-700',
    chipOn: 'bg-orange-600 text-white',
    dot: 'bg-orange-500',
  },
  NKY: {
    chip: 'bg-brand-ink/10 text-brand-ink',
    chipOn: 'bg-brand-ink text-white',
    dot: 'bg-brand-ink',
  },
};

export function regionStyle(region: string | null | undefined) {
  return REGION_STYLES[regionLabel(region)] ?? REGION_STYLES.Unassigned;
}

/* ------------------------------------------------------------------ Status */

export const CUSTOMER_STATUSES: readonly CustomerStatus[] = ['active', 'inactive'];

export const CUSTOMER_STATUS_LABELS: Record<CustomerStatus, string> = {
  active: 'Active',
  inactive: 'Inactive',
};

export function isCustomerStatus(v: unknown): v is CustomerStatus {
  return v === 'active' || v === 'inactive';
}

/* ----------------------------------------------------------------- Billing */

/** Payment terms offered on the customer's billing card. */
export const CUSTOMER_TERMS = ['Due on receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60'] as const;

/** Sales-tax treatment offered on the customer's billing card. */
export const CUSTOMER_TAX_CODES = ['Taxable', 'Tax exempt', 'Resale'] as const;

/* ------------------------------------------------------------- Derivations */

type AddressParts = Pick<Customer, 'address' | 'city' | 'state' | 'zip'>;

/**
 * The customer's address on one line — `105 Stephen Dr, Georgetown, KY 40391`.
 * Older records carry everything in `address` (sometimes over several lines)
 * with no city/state/zip; those come through as they were typed, newlines
 * folded into commas. Empty string when nothing is filled in.
 */
export function customerFullAddress(c: AddressParts): string {
  const street = (c.address ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join(', ');
  const stateZip = [c.state?.trim(), c.zip?.trim()].filter(Boolean).join(' ');
  return [street, c.city?.trim(), stateZip].filter(Boolean).join(', ');
}

/** Where invoices for this customer go: the billing address, else the address. */
export function customerBillingAddress(c: Customer): string {
  return c.billing_address?.trim() || customerFullAddress(c);
}

/** Where the work for this customer is: the site address, else the address. */
export function customerSiteAddress(c: AddressParts & { site_address: string | null }): string {
  return c.site_address?.trim() || customerFullAddress(c);
}

/**
 * The contact to reach first: the one flagged main, else the first on the
 * list. Undefined when the customer has nobody on file.
 */
export function mainContact(contacts: readonly CustomerContact[]): CustomerContact | undefined {
  return contacts.find((ct) => ct.is_main) ?? contacts[0];
}
