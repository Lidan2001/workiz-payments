import { validateCardNumber } from './card';
import { validateAccountNumber, validateCheckNumber, validateRoutingNumber } from './check';

/**
 * Pure text -> fields parsers. They know nothing about cameras or ML Kit: any OCR engine
 * (ML Kit, a mock, a cloud API) only has to turn an image into an array of text lines.
 * Keeping them pure makes them trivially unit-testable.
 */
export interface CardScan {
  cardNumber?: string;
  expMonth?: number;
  expYear?: number; // 4-digit
  cardholderName?: string;
}

export interface CheckScan {
  routingNumber?: string;
  accountNumber?: string;
  checkNumber?: string;
}

const NOT_A_NAME =
  /VALID|THRU|GOOD|DEBIT|CREDIT|BANK|VISA|MASTER|AMERICAN|EXPRESS|DISCOVER|PLATINUM|GOLD|CLASSIC|MEMBER|SINCE|CARD|WORLD|BUSINESS|ELITE|SIGNATURE|INFINITE|TITANIUM|REWARDS|CASH|PREMIER|PAY|WAVE|ONLY|MONTH|YEAR|DATE|EXP/;

export function parseCardText(lines: string[]): CardScan {
  const out: CardScan = {};
  const clean = lines.map((l) => l.trim()).filter(Boolean);

  // 1) Card number: a Luhn-valid run of 13-19 digits (groups may be separated by spaces/dashes,
  //    or split over consecutive lines by the OCR engine).
  const candidates: string[] = [];
  for (const line of clean) for (const m of line.matchAll(/(?:\d[ -]?){12,19}\d/g)) candidates.push(m[0]);
  for (let i = 0; i < clean.length - 1; i++) {
    let joined = '';
    for (let j = i; j < Math.min(i + 5, clean.length); j++) {
      const l = clean[j]!;
      if (!/^[\d\s-]{3,}$/.test(l)) break;
      joined += l + ' ';
      if (j > i) candidates.push(joined.trim());
    }
  }
  let numberText = '';
  for (const c of candidates) {
    const r = validateCardNumber(c);
    if (r.ok) {
      out.cardNumber = r.digits;
      numberText = c;
      break;
    }
  }

  // 2) Expiry: MM/YY or MM/YYYY (ignore digits that belong to the card number). Cards often show
  //    "valid from" and "valid thru": the later date is the expiry.
  const rest = clean.join('\n').replace(numberText, ' ');
  let best: { m: number; y: number } | undefined;
  for (const m of rest.matchAll(/(?<!\d)(0[1-9]|1[0-2])\s*[/\-.]\s*(\d{4}|\d{2})(?!\d)/g)) {
    const month = Number(m[1]);
    const y = Number(m[2]);
    const year = y < 100 ? 2000 + y : y;
    if (!best || year > best.y || (year === best.y && month > best.m)) best = { m: month, y: year };
  }
  if (best) {
    out.expMonth = best.m;
    out.expYear = best.y;
  }

  // 3) Cardholder name: 2-4 uppercase words that are not card marketing text.
  for (const line of clean) {
    const t = line.toUpperCase().replace(/\s+/g, ' ');
    if (!/^[A-Z][A-Z.'-]*(?: [A-Z][A-Z.'-]*){1,3}$/.test(t)) continue;
    if (t.length < 5 || t.length > 28 || NOT_A_NAME.test(t)) continue;
    out.cardholderName = t;
    break;
  }
  return out;
}

/** Finds a 9-digit window inside `digits` that is a valid ABA routing number. */
function findRouting(digits: string): { value: string; end: number } | undefined {
  for (let i = 0; i + 9 <= digits.length; i++) {
    const w = digits.slice(i, i + 9);
    if (validateRoutingNumber(w)) return { value: w, end: i + 9 };
  }
  return undefined;
}

/** Lines that can be part of the MICR number line: no words, no money amounts, no dates. */
function isMicrLike(line: string): boolean {
  return (
    !/[A-Za-z]{2,}/.test(line) && // "Date", "Memo", names...
    !line.includes('$') &&
    !/\d[.,]\d/.test(line) && // 75.00
    !/\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(line) // 12/04/2026
  );
}

const digitGroups = (line: string) => line.replace(/\D+/g, ' ').trim().split(' ').filter(Boolean);

/**
 * Reads the MICR line at the bottom of a check: routing (9 digits), account (4-17), check number (1-6).
 * OCR engines turn the special MICR symbols into random characters (: ; ⑆ ⑈ I) and may split the line into
 * several pieces in any order, so we ignore non-digits, trust the ABA checksum for the routing number, and
 * only look for the other fields in lines that look like MICR (never dates, amounts or text).
 * When unsure we return nothing for a field rather than a wrong value: the user can type it.
 */
export function parseCheckText(lines: string[]): CheckScan {
  const out: CheckScan = {};
  const clean = lines.map((l) => l.trim()).filter(Boolean);

  // 1) Routing: a 9-digit window that passes the ABA checksum.
  let rLine = -1;
  let rGroup = -1;
  outer: for (let i = 0; i < clean.length; i++) {
    const groups = digitGroups(clean[i]!);
    for (let g = 0; g < groups.length; g++) {
      const found = findRouting(groups[g]!);
      if (found) {
        out.routingNumber = found.value;
        rLine = i;
        rGroup = g;
        break outer;
      }
    }
  }
  if (rLine < 0) return out;

  const sameLine = digitGroups(clean[rLine]!);
  const afterOnLine = sameLine.slice(rGroup + 1);
  const beforeOnLine = sameLine.slice(0, rGroup);
  // Other MICR-like lines: those after the routing line first (typical split), then the ones before it.
  const others = [...clean.slice(rLine + 1), ...clean.slice(0, rLine)].filter(isMicrLike).flatMap(digitGroups);

  // 2) Account number: first 4-17 digit group after the routing number.
  const account = [...afterOnLine, ...others].find((g) => validateAccountNumber(g));
  if (account) out.accountNumber = account;

  // 3) Check number: after the account on the same line, then before the routing, then other MICR-like lines.
  const rest = account && afterOnLine.includes(account) ? afterOnLine.slice(afterOnLine.indexOf(account) + 1) : afterOnLine;
  const check = [...rest, ...beforeOnLine, ...others].find((g) => g !== account && validateCheckNumber(g));
  if (check) out.checkNumber = String(Number(check)); // drop leading zeros
  return out;
}

/** Sample OCR output used by MockOcrService (and tests). Contains valid test data only. */
export const MOCK_CARD_LINES = ['VISA', '4242 4242 4242 4242', 'VALID THRU 12/30', 'DANA COHEN'];
export const MOCK_CHECK_LINES = [
  'Pay to the order of ________',
  'Date 12/04/2026',
  '⑆021000021⑆ 123456789⑈ 1001',
];
