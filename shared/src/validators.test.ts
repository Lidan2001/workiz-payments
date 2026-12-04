import { describe, expect, it } from 'vitest';
import {
  CreatePaymentSchema,
  detectBrand,
  formatCents,
  luhnValid,
  parseAmountToCents,
  validateAccountNumber,
  validateCardNumber,
  validateCheckNumber,
  validateCvv,
  validateExpiry,
  validateRoutingNumber,
} from './index';

describe('luhn / card number', () => {
  it('accepts well-known test numbers', () => {
    expect(luhnValid('4242424242424242')).toBe(true);
    expect(validateCardNumber('5555 5555 5555 4444')).toMatchObject({ ok: true, brand: 'mastercard' });
    expect(validateCardNumber('3782-822463-10005')).toMatchObject({ ok: true, brand: 'amex' });
    expect(validateCardNumber('6011111111111117')).toMatchObject({ ok: true, brand: 'discover' });
  });
  it('rejects a single wrong digit (Luhn)', () => {
    expect(validateCardNumber('4242424242424241')).toEqual({ ok: false, error: 'luhn' });
  });
  it('rejects letters, short numbers and unknown brands', () => {
    expect(validateCardNumber('4242 abcd 4242 4242')).toEqual({ ok: false, error: 'format' });
    expect(validateCardNumber('42424242')).toEqual({ ok: false, error: 'format' });
    expect(validateCardNumber('9999999999999995')).toEqual({ ok: false, error: 'brand' });
  });
  it('enforces brand-specific length', () => {
    // Amex must be 15 digits; this is a Luhn-valid 16 digit number starting with 37
    expect(detectBrand('3782822463100050')).toBe('amex');
    expect(validateCardNumber('3782822463100050')).toMatchObject({ ok: false });
  });
  it('detects mastercard 2-series range', () => {
    expect(detectBrand('2221000000000009')).toBe('mastercard');
    expect(detectBrand('2720990000000007')).toBe('mastercard');
    expect(detectBrand('2721000000000000')).toBe('unknown');
  });
});

describe('expiry', () => {
  const now = new Date('2026-12-04T10:00:00Z');
  it('is valid through the end of the expiry month', () => {
    expect(validateExpiry(12, 2026, now)).toEqual({ ok: true });
    expect(validateExpiry(11, 2026, now)).toEqual({ ok: false, error: 'expired' });
  });
  it('accepts 2-digit years', () => {
    expect(validateExpiry(1, 28, now)).toEqual({ ok: true });
  });
  it('rejects bad months and far future', () => {
    expect(validateExpiry(0, 2028, now)).toEqual({ ok: false, error: 'format' });
    expect(validateExpiry(13, 2028, now)).toEqual({ ok: false, error: 'format' });
    expect(validateExpiry(1, 2060, now)).toEqual({ ok: false, error: 'too_far' });
  });
});

describe('cvv', () => {
  it('is 3 digits normally and 4 for amex', () => {
    expect(validateCvv('123', 'visa')).toBe(true);
    expect(validateCvv('1234', 'visa')).toBe(false);
    expect(validateCvv('1234', 'amex')).toBe(true);
    expect(validateCvv('123', 'amex')).toBe(false);
  });
});

describe('check fields', () => {
  it('validates ABA routing numbers (checksum + prefix)', () => {
    expect(validateRoutingNumber('021000021')).toBe(true);
    expect(validateRoutingNumber('011401533')).toBe(true);
    expect(validateRoutingNumber('121000358')).toBe(true);
    expect(validateRoutingNumber('021000022')).toBe(false); // bad checksum
    expect(validateRoutingNumber('12345678')).toBe(false); // 8 digits
    expect(validateRoutingNumber('abcdefghi')).toBe(false);
    expect(validateRoutingNumber('000000000')).toBe(false);
  });
  it('validates account and check numbers', () => {
    expect(validateAccountNumber('1234')).toBe(true);
    expect(validateAccountNumber('123')).toBe(false);
    expect(validateAccountNumber('1'.repeat(18))).toBe(false);
    expect(validateCheckNumber('1001')).toBe(true);
    expect(validateCheckNumber('0')).toBe(false);
    expect(validateCheckNumber('1234567')).toBe(false);
  });
});

describe('money', () => {
  it('parses to integer cents without float errors', () => {
    expect(parseAmountToCents('12')).toBe(1200);
    expect(parseAmountToCents('12.5')).toBe(1250);
    expect(parseAmountToCents('1,234.56')).toBe(123456);
    expect(parseAmountToCents('0.07')).toBe(7);
    expect(parseAmountToCents('19.99')).toBe(1999);
  });
  it('rejects zero, negative, too many decimals and too large', () => {
    for (const bad of ['0', '-5', '1.234', 'abc', '', '50000.01', '1e3']) {
      expect(parseAmountToCents(bad)).toBeNull();
    }
    expect(parseAmountToCents('50000')).toBe(5_000_000);
  });
  it('formats cents', () => {
    expect(formatCents(123456)).toBe('$1,234.56');
  });
});

describe('CreatePaymentSchema', () => {
  const card = {
    method: 'card' as const,
    amountCents: 2500,
    customerName: 'Dana Cohen',
    cardholderName: 'Dana Cohen',
    cardNumber: '4242424242424242',
    expMonth: 12,
    expYear: 2030,
    cvv: '123',
  };
  const check = {
    method: 'check' as const,
    amountCents: 9900,
    customerName: 'Dana Cohen',
    routingNumber: '021000021',
    accountNumber: '123456789',
    checkNumber: '1001',
  };
  it('accepts valid card and check payments', () => {
    expect(CreatePaymentSchema.safeParse(card).success).toBe(true);
    expect(CreatePaymentSchema.safeParse(check).success).toBe(true);
  });
  it('reports field-level errors for the card (refinements run through the union)', () => {
    const r = CreatePaymentSchema.safeParse({ ...card, cardNumber: '4242424242424241', cvv: '12' });
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('cardNumber');
      expect(paths).toContain('cvv');
    }
  });
  it('rejects a bad routing number on a check', () => {
    const r = CreatePaymentSchema.safeParse({ ...check, routingNumber: '021000022' });
    expect(r.success).toBe(false);
  });
  it('rejects float / non-positive amounts and unknown methods', () => {
    expect(CreatePaymentSchema.safeParse({ ...card, amountCents: 12.5 }).success).toBe(false);
    expect(CreatePaymentSchema.safeParse({ ...card, amountCents: 0 }).success).toBe(false);
    expect(CreatePaymentSchema.safeParse({ ...card, method: 'cash' }).success).toBe(false);
  });
});
