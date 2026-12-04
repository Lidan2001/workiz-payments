export type CardBrand = 'visa' | 'mastercard' | 'amex' | 'discover' | 'diners' | 'jcb' | 'unknown';

/** Removes spaces and dashes users type while entering a card number. */
export function normalizeDigits(input: string): string {
  return input.replace(/[\s-]/g, '');
}

/** Luhn checksum: catches ~all single-digit typos and most swapped digits. */
export function luhnValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

export function detectBrand(digits: string): CardBrand {
  if (/^4/.test(digits)) return 'visa';
  if (/^(5[1-5]|2(2[2-9][1-9]|2[3-9]\d|[3-6]\d\d|7[01]\d|720))/.test(digits)) return 'mastercard';
  if (/^3[47]/.test(digits)) return 'amex';
  if (/^(6011|65|64[4-9])/.test(digits)) return 'discover';
  if (/^(30[0-5]|3095|36|38|39)/.test(digits)) return 'diners';
  if (/^35(2[89]|[3-8]\d)/.test(digits)) return 'jcb';
  return 'unknown';
}

const LENGTHS: Record<CardBrand, number[]> = {
  visa: [13, 16, 19],
  mastercard: [16],
  amex: [15],
  discover: [16, 19],
  diners: [14, 16, 19],
  jcb: [16, 19],
  unknown: [], // unknown brands are rejected
};

export type CardNumberError = 'format' | 'brand' | 'length' | 'luhn';

export function validateCardNumber(
  input: string,
): { ok: true; brand: CardBrand; digits: string } | { ok: false; error: CardNumberError } {
  const digits = normalizeDigits(input);
  if (!/^\d{12,19}$/.test(digits)) return { ok: false, error: 'format' };
  const brand = detectBrand(digits);
  if (brand === 'unknown') return { ok: false, error: 'brand' };
  if (!LENGTHS[brand].includes(digits.length)) return { ok: false, error: 'length' };
  if (!luhnValid(digits)) return { ok: false, error: 'luhn' };
  return { ok: true, brand, digits };
}

export type ExpiryError = 'format' | 'expired' | 'too_far';

/** A card is valid through the LAST day of its expiry month. Max 20 years ahead. */
export function validateExpiry(
  month: number,
  year: number,
  now: Date = new Date(),
): { ok: true } | { ok: false; error: ExpiryError } {
  if (!Number.isInteger(month) || month < 1 || month > 12) return { ok: false, error: 'format' };
  if (!Number.isInteger(year)) return { ok: false, error: 'format' };
  const fullYear = year < 100 ? 2000 + year : year;
  if (fullYear < 2000 || fullYear > 2200) return { ok: false, error: 'format' };
  const curY = now.getFullYear();
  const curM = now.getMonth() + 1;
  if (fullYear < curY || (fullYear === curY && month < curM)) return { ok: false, error: 'expired' };
  if (fullYear > curY + 20) return { ok: false, error: 'too_far' };
  return { ok: true };
}

export function validateCvv(cvv: string, brand: CardBrand): boolean {
  return brand === 'amex' ? /^\d{4}$/.test(cvv) : /^\d{3}$/.test(cvv);
}
