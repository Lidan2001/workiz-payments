/**
 * US ABA routing number: 9 digits, weighted checksum
 * 3(d1+d4+d7) + 7(d2+d5+d8) + (d3+d6+d9) must be divisible by 10,
 * and the first two digits must be a valid Federal Reserve prefix.
 */
export function validateRoutingNumber(input: string): boolean {
  if (!/^\d{9}$/.test(input)) return false;
  const d = input.split('').map(Number) as number[];
  const sum =
    3 * (d[0]! + d[3]! + d[6]!) + 7 * (d[1]! + d[4]! + d[7]!) + (d[2]! + d[5]! + d[8]!);
  if (sum % 10 !== 0) return false;
  const prefix = Number(input.slice(0, 2));
  const validPrefix =
    (prefix >= 0 && prefix <= 12) || // Federal Reserve banks
    (prefix >= 21 && prefix <= 32) || // thrifts
    (prefix >= 61 && prefix <= 72) || // electronic
    prefix === 80; // traveler's checks
  return validPrefix && input !== '000000000';
}

/** Account numbers are 4-17 digits in the US. */
export function validateAccountNumber(input: string): boolean {
  return /^\d{4,17}$/.test(input);
}

/** Check numbers are short sequence numbers (1-6 digits, no leading-zero-only value). */
export function validateCheckNumber(input: string): boolean {
  return /^\d{1,6}$/.test(input) && Number(input) > 0;
}
