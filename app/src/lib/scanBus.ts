import type { CardScan, CheckScan } from '@workiz/shared';

/**
 * Tiny hand-off between the camera screen and the payment form.
 * The camera screen calls publish(), goes back, and the form picks the result up once when it regains focus.
 * (Passing big objects through navigation params is brittle; a module-level mailbox is simpler.)
 */
export type ScanResult = { kind: 'card'; data: CardScan } | { kind: 'check'; data: CheckScan };

let pending: ScanResult | null = null;

export const publishScan = (r: ScanResult) => {
  pending = r;
};

export function takeScan(): ScanResult | null {
  const r = pending;
  pending = null;
  return r;
}
