import type React from 'react';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { Style } from '@react-pdf/types';
import type { QuoteWithItems } from '@/lib/types';
import type { CompanyInfo } from '@/lib/company';
import { money, shortDate } from '@/lib/format';
import { parseRichText, type RichBlock, type RichRun } from '@/lib/richtext-blocks';
import { sanitizeRichText } from '@/lib/richtext';
import { computeQuoteView } from './QuoteDocument';

/**
 * The customer-facing quote as a real PDF — text, rules and all drawn as PDF
 * objects rather than a screenshot of the page.
 *
 * It used to be a photograph: the HTML document was rasterised and the bitmap
 * sliced into letter-sized pages, which is why a line of text could be cut in
 * half at a page break, and why nothing in the file could be selected, searched
 * or edited afterwards. This renders the same document (`computeQuoteView`, the
 * same math, the same order of blocks) through @react-pdf/renderer instead, so
 * the green and grey rules are vector lines, the words are words, and a page
 * break can only fall between rows — never through one.
 *
 * Kept in step with `QuoteDocument.tsx`, which is the same document on screen:
 * a block added to one belongs in the other.
 *
 * Measurements are points. The screen document is 8.5in wide with 0.6in of
 * padding and Tailwind's px sizes; those are carried over at 0.75pt per px so
 * the PDF reads as the same page.
 */

const INK = '#1F2421';
const GRAY = '#777777';
const GREEN = '#98C73A';
/** black/10 and black/5 on white — the table rules on screen. */
const LINE = '#E6E6E6';
const HAIR = '#F2F2F2';

/** 0.6in — the screen document's padding. */
const PAGE_PAD = 43.2;
/** text-sm on screen, and the line height every Text gets — see `T`. */
const BODY_SIZE = 10.5;
const LINE_HEIGHT = 1.4;

const s = StyleSheet.create({
  page: {
    paddingTop: PAGE_PAD,
    paddingHorizontal: PAGE_PAD,
    // Room for the running footer.
    paddingBottom: PAGE_PAD + 14,
    fontFamily: 'Helvetica',
    fontSize: BODY_SIZE,
    color: INK,
  },
  bold: { fontFamily: 'Helvetica-Bold' },
  gray: { color: GRAY },
  small: { fontSize: 9, color: GRAY },
  eyebrow: {
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
    color: GRAY,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 1.5,
    borderBottomColor: GREEN,
    paddingBottom: 15,
  },
  title: { fontSize: 22.5, fontFamily: 'Helvetica-Bold', lineHeight: 1.1 },
  twoCol: { flexDirection: 'row', marginTop: 18 },
  thead: {
    flexDirection: 'row',
    borderBottomWidth: 1.5,
    borderBottomColor: LINE,
    paddingVertical: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderBottomWidth: 0.75,
    borderBottomColor: HAIR,
    paddingVertical: 6,
  },
  cellDesc: { flex: 1, paddingRight: 6 },
  cellPrice: { paddingLeft: 6, fontFamily: 'Helvetica-Bold', textAlign: 'right' },
  totalBox: {
    width: 192,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1.5,
    borderTopColor: GREEN,
    paddingTop: 6,
  },
  optionTotalBox: {
    width: 192,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 0.75,
    borderTopColor: GREEN,
    paddingTop: 4,
    marginTop: 6,
  },
  section: {
    marginTop: 24,
    borderTopWidth: 0.75,
    borderTopColor: LINE,
    paddingTop: 15,
  },
  para: { marginBottom: 3 },
  listItem: { flexDirection: 'row', marginBottom: 1 },
  signatureCell: { flexDirection: 'row', alignItems: 'flex-end', width: '50%' },
  signatureLine: {
    flex: 1,
    marginLeft: 6,
    height: 12,
    borderBottomWidth: 0.75,
    borderBottomColor: INK,
  },
  footer: {
    position: 'absolute',
    left: PAGE_PAD,
    right: PAGE_PAD,
    bottom: 24,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 7.5,
    color: GRAY,
  },
});

/** The logo, already sized for the page and in a format PDF can embed. */
export interface PdfLogo {
  /** PNG or JPEG — a URL or a data URL. */
  src: string;
  width: number;
  height: number;
}

/**
 * Body text: `Text` carrying the document's line height itself.
 *
 * The line height can't simply be set once on the page and inherited: with a
 * line height anywhere above it, react-pdf 4.9 lays out a `render`-prop Text
 * (the running footer) as nothing at all. And a unitless value is scaled by
 * the node's *own* font size — the library default when it has none — so each
 * T states its font size alongside it. Spans nested inside a T stay plain
 * `Text`: they take their line from the T.
 */
function T({ style, ...rest }: React.ComponentProps<typeof Text>) {
  const own = (Array.isArray(style) ? style : [style]).filter((x): x is Style => !!x);
  const fontSize = own.reduce<number>(
    (size, st) => (typeof st.fontSize === 'number' ? st.fontSize : size),
    BODY_SIZE
  );
  return <Text {...rest} style={[{ fontSize, lineHeight: LINE_HEIGHT }, ...own]} />;
}

/* ------------------------------------------------------------ rich text */

/** The standard-font variant for a run's weight and slant. */
function runStyle(run: RichRun): Style {
  const family = run.bold
    ? run.italic
      ? 'Helvetica-BoldOblique'
      : 'Helvetica-Bold'
    : run.italic
      ? 'Helvetica-Oblique'
      : 'Helvetica';
  return run.underline ? { fontFamily: family, textDecoration: 'underline' } : { fontFamily: family };
}

/**
 * A description's paragraphs and lists. Same shape as the `.rich-text` CSS on
 * screen: a little air under each paragraph except the last, bullets indented
 * with the marker in its own column.
 */
function RichBlocks({ blocks }: { blocks: RichBlock[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        const last = i === blocks.length - 1;
        if (b.type === 'paragraph') {
          return (
            <T key={i} style={last ? undefined : s.para}>
              {b.runs.map((r, j) => (
                <Text key={j} style={runStyle(r)}>
                  {r.text}
                </Text>
              ))}
            </T>
          );
        }
        return (
          <View key={i} style={{ marginTop: 1, marginBottom: last ? 0 : 3 }}>
            {b.items.map((it, n) => (
              <View key={n} style={s.listItem}>
                <T style={{ width: b.ordered ? 16 : 12 }}>{b.ordered ? `${n + 1}.` : '•'}</T>
                <View style={{ flex: 1 }}>
                  <RichBlocks blocks={it.blocks} />
                </View>
              </View>
            ))}
          </View>
        );
      })}
    </>
  );
}

/** A stored description, sanitized and parsed. */
const blocksOf = (html: string | null | undefined) => parseRichText(sanitizeRichText(html));

/* ------------------------------------------------------------- document */

export function QuotePdfDocument({
  quote,
  company,
  logo,
}: {
  quote: QuoteWithItems;
  company: CompanyInfo;
  /** Null prints the company name alone, as the screen does when the image fails. */
  logo: PdfLogo | null;
}) {
  const { displayItems, optionGroups, hasItems, shownAmounts, total } = computeQuoteView(quote);
  const exclusions = blocksOf(quote.exclusions);
  const showBase = hasItems || optionGroups.length === 0;
  const contactLines = [company.phone, company.email, company.website].filter(Boolean);

  // "Exclusions:" goes directly under the last line item. On an options-only
  // quote there is no base table, so it follows the options instead — still
  // the last priced line on the page.
  const exclusionsBlock =
    exclusions.length > 0 ? (
      <View key="exclusions" style={s.row} wrap={false}>
        <View style={s.cellDesc}>
          <T style={[s.bold, { marginBottom: 2 }]}>Exclusions:</T>
          <RichBlocks blocks={exclusions} />
        </View>
      </View>
    ) : null;

  // The base table's rows, in print order, the Exclusions row last when there
  // is one. Built as a list so the last of them can be grouped with the Total.
  const baseRows: React.ReactNode[] = !hasItems
    ? [
        <View key="bid" style={s.row} wrap={false}>
          <T style={s.cellDesc}>{quote.project_name || quote.customer}</T>
          <T style={s.cellPrice}>{money(quote.bid_value, { cents: true })}</T>
        </View>,
      ]
    : displayItems.map((li, idx) => (
        <View key={li.id} style={s.row} wrap={false}>
          <View style={s.cellDesc}>
            <RichBlocks blocks={blocksOf(li.description)} />
          </View>
          <T style={s.cellPrice}>{money(shownAmounts[idx], { cents: true })}</T>
        </View>
      ));
  if (exclusionsBlock) baseRows.push(exclusionsBlock);

  return (
    <Document
      title={quote.quote_number ? `Quote ${quote.quote_number}` : 'Quote'}
      author={company.name}
      subject={quote.project_name ?? undefined}
      creator={company.name}
      producer={company.name}
    >
      <Page size="LETTER" style={s.page}>
        {/* Header */}
        <View style={s.header} wrap={false}>
          <View style={{ flex: 1, paddingRight: 18 }}>
            {logo && (
              <Image
                src={logo.src}
                style={{ width: logo.width, height: logo.height, marginBottom: 9 }}
              />
            )}
            <T style={s.bold}>{company.name}</T>
            {company.addressLines.map((l) => (
              <T key={l} style={s.small}>
                {l}
              </T>
            ))}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T style={s.title}>Quote</T>
            {quote.quote_number && (
              <T style={[s.gray, { marginTop: 3 }]}>
                No. <Text style={[s.bold, { color: INK }]}>{quote.quote_number}</Text>
              </T>
            )}
            <T style={[s.small, { marginTop: 6 }]}>
              Issued <Text style={{ color: INK }}>{shortDate(quote.issue_date)}</Text>
            </T>
            {quote.valid_until && (
              <T style={s.small}>
                Valid until <Text style={{ color: INK }}>{shortDate(quote.valid_until)}</Text>
              </T>
            )}
            {contactLines.length > 0 && (
              <View style={{ marginTop: 9, alignItems: 'flex-end' }}>
                {contactLines.map((l) => (
                  <T key={l} style={s.small}>
                    {l}
                  </T>
                ))}
              </View>
            )}
          </View>
        </View>

        {/* Bill-to / project */}
        <View style={s.twoCol} wrap={false}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <T style={[s.eyebrow, { marginBottom: 3 }]}>Prepared For</T>
            <T style={s.bold}>{quote.customer}</T>
            {quote.customer_contact && <T style={s.gray}>{quote.customer_contact}</T>}
            {quote.customer_address && <T style={s.gray}>{quote.customer_address}</T>}
            {quote.customer_phone && <T style={s.gray}>{quote.customer_phone}</T>}
            {quote.customer_email && <T style={s.gray}>{quote.customer_email}</T>}
          </View>
          <View style={{ flex: 1, paddingLeft: 12 }}>
            <T style={[s.eyebrow, { marginBottom: 3 }]}>Project</T>
            {quote.project_name && <T style={s.bold}>{quote.project_name}</T>}
            {quote.project_location && <T style={s.gray}>{quote.project_location}</T>}
            {quote.category && <T style={s.gray}>{quote.category}</T>}
            {quote.prepared_by && (
              <T style={[s.small, { marginTop: 6 }]}>Prepared by {quote.prepared_by}</T>
            )}
          </View>
        </View>

        {/* Line items + Total. Skipped when the quote is options-only. Each row
            is unbreakable, so a page can end between two items but never
            inside one; the last row travels with the Total, so the Total is
            never left alone at the top of a page. */}
        {showBase && (
          <>
            <View style={{ marginTop: 18 }}>
              <View style={s.thead} wrap={false} minPresenceAhead={48}>
                <T style={[s.eyebrow, s.cellDesc]}>Description</T>
                <T style={[s.eyebrow, { paddingLeft: 6 }]}>Price</T>
              </View>
              {baseRows.slice(0, -1)}
            </View>
            <View wrap={false}>
              {baseRows[baseRows.length - 1]}
              <View style={{ marginTop: 12, alignItems: 'flex-end' }}>
                <View style={s.totalBox}>
                  <T style={[s.bold, { fontSize: 12 }]}>Total</T>
                  <T style={[s.bold, { fontSize: 12 }]}>{money(total, { cents: true })}</T>
                </View>
              </View>
            </View>
          </>
        )}

        {/* Pricing options — each totalled on its own, never added together. */}
        {optionGroups.length > 0 && (
          <View style={{ marginTop: 18 }}>
            <T style={[s.eyebrow, { marginBottom: 3 }]} minPresenceAhead={48}>
              Pricing Options{optionGroups.length > 1 ? ' — select one' : ''}
            </T>
            {optionGroups.every((g) => g.bare)
              ? optionGroups.map((g) => (
                  <View key={g.rows[0].id} style={s.row} wrap={false}>
                    <View style={s.cellDesc}>
                      <RichBlocks blocks={blocksOf(g.rows[0].description)} />
                    </View>
                    <T style={s.cellPrice}>{money(g.shownAmounts[0], { cents: true })}</T>
                  </View>
                ))
              : optionGroups.map((g, gi) =>
                  g.bare ? (
                    <View key={g.rows[0].id} style={[s.row, { marginTop: 6 }]} wrap={false}>
                      <T style={s.cellDesc}>{g.name}</T>
                      <T style={s.cellPrice}>{money(g.shownAmounts[0], { cents: true })}</T>
                    </View>
                  ) : (
                    <View key={g.rows[0].id} style={{ marginTop: gi === 0 ? 6 : 12 }}>
                      <T
                        style={[s.bold, { borderBottomWidth: 0.75, borderBottomColor: LINE, paddingBottom: 3 }]}
                        minPresenceAhead={48}
                      >
                        {g.name}
                      </T>
                      {g.rows.map((li, idx) => {
                        const row = (
                          <View key={li.id} style={s.row} wrap={false}>
                            <View style={s.cellDesc}>
                              <RichBlocks blocks={blocksOf(li.description)} />
                            </View>
                            <T style={s.cellPrice}>{money(g.shownAmounts[idx], { cents: true })}</T>
                          </View>
                        );
                        if (idx < g.rows.length - 1) return row;
                        // The option's last row and its total stay together.
                        return (
                          <View key={li.id} wrap={false}>
                            {row}
                            <View style={{ alignItems: 'flex-end' }}>
                              <View style={s.optionTotalBox}>
                                {/* Just "Total" — the option's name heads the block above. */}
                                <T style={s.bold}>Total</T>
                                <T style={s.bold}>{money(g.total, { cents: true })}</T>
                              </View>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )
                )}
            {!showBase && <View style={{ marginTop: 6 }}>{exclusionsBlock}</View>}
          </View>
        )}

        {/* Notes */}
        {quote.notes && (
          <View style={s.section}>
            <T style={[s.eyebrow, { marginBottom: 3 }]} minPresenceAhead={36}>
              Notes
            </T>
            <T style={s.gray}>{quote.notes}</T>
          </View>
        )}

        {/* Acceptance — the signature block the customer fills in. One piece. */}
        <View style={s.section} wrap={false}>
          <T style={[s.bold, { marginBottom: 15 }]}>Accepted By:</T>
          <View style={{ flexDirection: 'row' }}>
            <View style={[s.signatureCell, { paddingRight: 18 }]}>
              <T>Name:</T>
              <View style={s.signatureLine} />
            </View>
            <View style={[s.signatureCell, { paddingLeft: 18 }]}>
              <T>Date:</T>
              <View style={s.signatureLine} />
            </View>
          </View>
          <View style={{ flexDirection: 'row', marginTop: 24 }}>
            <View style={[s.signatureCell, { paddingRight: 18 }]}>
              <T>Signature:</T>
              <View style={s.signatureLine} />
            </View>
            <View style={[s.signatureCell, { paddingLeft: 18 }]}>
              <T>PO Number:</T>
              <View style={s.signatureLine} />
            </View>
          </View>
        </View>

        <T style={[s.small, { marginTop: 30, textAlign: 'center' }]}>
          Thank you for the opportunity to earn your business. — {company.name}
        </T>

        {/* Terms & Conditions — small italics at the foot of the document */}
        {quote.terms && (
          // The usual few lines of terms stay in one piece; only a block long
          // enough to need it is allowed to run across pages.
          <View style={[s.section, { marginTop: 30, paddingTop: 12 }]} wrap={quote.terms.length > 1500}>
            <T style={[s.eyebrow, { fontSize: 7.5, marginBottom: 3 }]} minPresenceAhead={30}>
              Terms &amp; Conditions
            </T>
            <T style={{ fontSize: 7.5, fontFamily: 'Helvetica-Oblique', color: GRAY }}>
              {quote.terms}
            </T>
          </View>
        )}

        {/* Running footer, only once there is more than one page to keep in order. */}
        <View style={s.footer} fixed>
          <Text
            render={({ totalPages }) =>
              totalPages > 1 && quote.quote_number ? `Quote No. ${quote.quote_number}` : ''
            }
          />
          <Text
            render={({ pageNumber, totalPages }) =>
              totalPages > 1 ? `Page ${pageNumber} of ${totalPages}` : ''
            }
          />
        </View>
      </Page>
    </Document>
  );
}
