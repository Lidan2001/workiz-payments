import { detectBrand, normalizeDigits } from '@workiz/shared';

/** "4242424242424242" -> "4242 4242 4242 4242" (Amex: 4-6-5). Accepts partially typed input. */
export function formatCardNumber(input: string): string {
  const d = normalizeDigits(input).replace(/\D/g, '').slice(0, 19);
  if (detectBrand(d) === 'amex') {
    return [d.slice(0, 4), d.slice(4, 10), d.slice(10, 15)].filter(Boolean).join(' ');
  }
  return d.replace(/(.{4})/g, '$1 ').trim();
}

/** Typing "1230" -> "12/30". */
export function formatExpiry(input: string): string {
  const d = input.replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}

/** "12/30" -> { month: 12, year: 2030 } or null while incomplete. */
export function parseExpiry(input: string): { month: number; year: number } | null {
  const m = /^(\d{2})\/(\d{2})$/.exec(input);
  return m ? { month: Number(m[1]), year: 2000 + Number(m[2]) } : null;
}

/** Keeps only digits and one decimal point with at most 2 decimals while the user types an amount. */
export function sanitizeAmountInput(input: string): string {
  const cleaned = input.replace(/[^\d.]/g, '');
  const [int = '', ...rest] = cleaned.split('.');
  const dec = rest.join('').slice(0, 2);
  const intPart = int.replace(/^0+(?=\d)/, '').slice(0, 7);
  return rest.length ? `${intPart || '0'}.${dec}` : intPart;
}

export const BRAND_LABEL: Record<string, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'Amex',
  discover: 'Discover',
  diners: 'Diners',
  jcb: 'JCB',
  unknown: 'Card',
};

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return sameDay ? `Today, ${time}` : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}

export function shortDay(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short' });
}
