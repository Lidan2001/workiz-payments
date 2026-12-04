import { describe, expect, it } from 'vitest';
import { MOCK_CARD_LINES, MOCK_CHECK_LINES, parseCardText, parseCheckText } from './index';

describe('parseCardText', () => {
  it('reads number, expiry and name from typical OCR lines', () => {
    expect(parseCardText(MOCK_CARD_LINES)).toEqual({
      cardNumber: '4242424242424242',
      expMonth: 12,
      expYear: 2030,
      cardholderName: 'DANA COHEN',
    });
  });
  it('handles a number split over several lines (one group per line)', () => {
    const r = parseCardText(['5555', '5555', '5555', '4444', '08/29', 'NOAM LEVI']);
    expect(r.cardNumber).toBe('5555555555554444');
    expect(r.expMonth).toBe(8);
    expect(r.expYear).toBe(2029);
  });
  it('reads amex (4-6-5 grouping)', () => {
    expect(parseCardText(['3782 822463 10005', 'EXP 01/31']).cardNumber).toBe('378282246310005');
  });
  it('picks the later date when "valid from" and "valid thru" both appear', () => {
    const r = parseCardText(['4242 4242 4242 4242', 'VALID FROM 03/24', 'VALID THRU 03/29']);
    expect([r.expMonth, r.expYear]).toEqual([3, 2029]);
  });
  it('rejects a number with a bad checksum and does not guess', () => {
    expect(parseCardText(['4242 4242 4242 4241']).cardNumber).toBeUndefined();
  });
  it('does not mistake marketing text for a name', () => {
    expect(parseCardText(['PLATINUM REWARDS', 'VISA SIGNATURE']).cardholderName).toBeUndefined();
  });
});

describe('parseCheckText', () => {
  it('reads the MICR line (routing, account, check number)', () => {
    expect(parseCheckText(MOCK_CHECK_LINES)).toEqual({
      routingNumber: '021000021',
      accountNumber: '123456789',
      checkNumber: '1001',
    });
  });
  it('survives garbled MICR symbols', () => {
    const r = parseCheckText(['Memo', ':021000021: 987654321; 0042 |']);
    expect(r).toEqual({ routingNumber: '021000021', accountNumber: '987654321', checkNumber: '42' });
  });
  it('ignores a date and finds routing when check number is printed before it (on-us format)', () => {
    const r = parseCheckText(['Date 12/04/2026', '1001 ⑆021000021⑆ 123456789']);
    expect(r.routingNumber).toBe('021000021');
    expect(r.accountNumber).toBe('123456789');
    expect(r.checkNumber).toBe('1001');
  });
  it('regression: real ML Kit output split the MICR line and put the date before the check number', () => {
    const r = parseCheckText([
      'NOAM LEVI', 'Pay to the order of', 'Memo', '$ 75.00', ':021000021: 123456789;', 'Date 12/04/2026', '1001',
    ]);
    expect(r).toEqual({ routingNumber: '021000021', accountNumber: '123456789', checkNumber: '1001' });
  });
  it('leaves the check number empty instead of guessing from a date or amount', () => {
    const r = parseCheckText(['$ 75.00', 'Date 12/04/2026', ':021000021: 123456789;']);
    expect(r).toEqual({ routingNumber: '021000021', accountNumber: '123456789' });
  });
  it('returns nothing when no valid routing number exists', () => {
    expect(parseCheckText(['021000022 123456789 1001'])).toEqual({});
  });
});
