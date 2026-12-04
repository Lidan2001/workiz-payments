/** Hard ceiling for a single field payment: $50,000.00 */
export const MAX_AMOUNT_CENTS = 5_000_000;

/**
 * Parses what a user typed ("12", "12.5", "1,234.56") into integer cents.
 * Money is NEVER stored as float: 0.1 + 0.2 !== 0.3 in JavaScript.
 */
export function parseAmountToCents(input: string): number | null {
  const cleaned = input.trim().replace(/,/g, '');
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0);
  if (cents <= 0 || cents > MAX_AMOUNT_CENTS) return null;
  return cents;
}

export function formatCents(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}
