import { createHash, randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import { validateCardNumber, type CreatePaymentInput, type Payment } from '@workiz/shared';
import { AppError } from './errors';
import { KEY, IDEMPOTENCY_TTL_SECONDS, getPaymentsByIds, savePayment } from './store';

export interface CreateResult {
  payment: Payment;
  replayed: boolean;
}

/**
 * Non-sensitive fingerprint of a request. It is used to detect a client re-using the same
 * Idempotency-Key for a DIFFERENT payment. It deliberately contains no card number/CVV.
 */
function fingerprint(input: CreatePaymentInput): string {
  const tail = input.method === 'card' ? input.cardNumber.replace(/\D/g, '').slice(-4) : input.checkNumber;
  return createHash('sha256')
    .update([input.method, input.amountCents, input.customerName, tail].join('|'))
    .digest('hex');
}

/** Builds the stored payment: ONLY masked data. The full card number and CVV never leave this function. */
function buildPayment(input: CreatePaymentInput): Payment {
  const base = {
    id: randomUUID(),
    amountCents: input.amountCents,
    currency: 'USD' as const,
    customerName: input.customerName,
    createdAt: new Date().toISOString(),
  };
  if (input.method === 'card') {
    const num = validateCardNumber(input.cardNumber);
    if (!num.ok) throw new AppError(400, 'validation', 'Invalid card number');
    const last4 = num.digits.slice(-4);
    // Test hook (like Stripe's 4000...0002): cards ending in 0002 are declined.
    const declined = last4 === '0002';
    return {
      ...base,
      method: 'card',
      status: declined ? 'declined' : 'approved',
      cardBrand: num.brand,
      last4,
      ...(declined ? { declineReason: 'card_declined' } : {}),
    };
  }
  // Test hook: accounts ending in 0000 bounce.
  const declined = input.accountNumber.endsWith('0000');
  return {
    ...base,
    method: 'check',
    status: declined ? 'declined' : 'approved',
    checkNumber: input.checkNumber,
    routingLast4: input.routingNumber.slice(-4),
    accountLast4: input.accountNumber.slice(-4),
    ...(declined ? { declineReason: 'insufficient_funds' } : {}),
  };
}

/**
 * Creates a payment exactly once per (technician, Idempotency-Key).
 *  1. SET NX claims the key atomically -> only ONE concurrent request can proceed.
 *  2. A repeat with the same key returns the stored payment instead of charging again.
 *  3. Same key + different body is rejected (422). Same key while the first is running -> 409.
 *  4. If saving fails, the claim is released so the client can safely retry.
 */
export async function createPayment(
  redis: Redis,
  techId: string,
  idemKey: string,
  input: CreatePaymentInput,
): Promise<CreateResult> {
  const key = KEY.idem(techId, idemKey);
  const fp = fingerprint(input);

  const claimed = await redis.set(key, JSON.stringify({ fp }), 'EX', IDEMPOTENCY_TTL_SECONDS, 'NX');
  if (claimed !== 'OK') {
    const raw = await redis.get(key);
    const rec = raw ? (JSON.parse(raw) as { fp: string; paymentId?: string }) : null;
    if (!rec) throw new AppError(409, 'request_in_progress', 'Please retry the request');
    if (rec.fp !== fp)
      throw new AppError(422, 'idempotency_key_reuse', 'Idempotency-Key was already used for a different payment');
    if (!rec.paymentId) throw new AppError(409, 'request_in_progress', 'The original request is still being processed');
    const [existing] = await getPaymentsByIds(redis, [rec.paymentId]);
    if (!existing) throw new AppError(409, 'request_in_progress', 'Please retry the request');
    return { payment: existing, replayed: true };
  }

  try {
    const payment = buildPayment(input);
    await savePayment(redis, payment, { key, value: JSON.stringify({ fp, paymentId: payment.id }) });
    return { payment, replayed: false };
  } catch (err) {
    await redis.del(key).catch(() => undefined); // release the claim so a retry can succeed
    throw err;
  }
}
