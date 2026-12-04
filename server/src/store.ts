import type { Redis } from 'ioredis';
import type { Payment, PaymentMethod, PaymentStatus } from '@workiz/shared';

/**
 * Redis data model
 *  payment:{id}              HASH   one payment (flat string fields)
 *  idx:payments:by_time      ZSET   member=id, score=createdAt ms   -> date range queries
 *  idx:payments:method:{m}   SET    ids by method                   -> secondary index
 *  idx:payments:status:{s}   SET    ids by status                   -> secondary index
 *  idem:{techId}:{key}       STRING JSON {fp, paymentId?} with TTL  -> duplicate prevention
 *  denied:{jti}              STRING marks a logged-out JWT until it would have expired
 *
 * Redis has no automatic indexes: we maintain them by hand on every write,
 * which is exactly the "index = faster reads, slower writes + more memory" trade-off.
 */
export const KEY = {
  payment: (id: string) => `payment:${id}`,
  byTime: 'idx:payments:by_time',
  byMethod: (m: PaymentMethod) => `idx:payments:method:${m}`,
  byStatus: (s: PaymentStatus) => `idx:payments:status:${s}`,
  idem: (techId: string, key: string) => `idem:${techId}:${key}`,
  denied: (jti: string) => `denied:${jti}`,
};

export const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

function toHash(p: Payment): Record<string, string> {
  const h: Record<string, string> = {};
  for (const [k, v] of Object.entries(p)) if (v !== undefined) h[k] = String(v);
  return h;
}

function fromHash(h: Record<string, string>): Payment {
  return { ...h, amountCents: Number(h.amountCents) } as unknown as Payment;
}

export interface IdempotencyWrite {
  key: string;
  value: string;
}

/**
 * Saves the payment and ALL its index entries in one MULTI/EXEC transaction:
 * either everything is written or nothing is. Optionally also marks the idempotency
 * record as completed in the same transaction, so a crash can never leave
 * "payment saved but retry would charge again".
 */
export async function savePayment(redis: Redis, p: Payment, idem?: IdempotencyWrite): Promise<void> {
  const tx = redis
    .multi()
    .hset(KEY.payment(p.id), toHash(p))
    .zadd(KEY.byTime, new Date(p.createdAt).getTime(), p.id)
    .sadd(KEY.byMethod(p.method), p.id)
    .sadd(KEY.byStatus(p.status), p.id);
  if (idem) tx.set(idem.key, idem.value, 'EX', IDEMPOTENCY_TTL_SECONDS);
  const results = await tx.exec();
  const failed = results?.find(([err]) => err);
  if (!results || failed) throw failed?.[0] ?? new Error('Redis transaction failed');
}

export async function getPaymentsByIds(redis: Redis, ids: string[]): Promise<Payment[]> {
  if (ids.length === 0) return [];
  const pipeline = redis.pipeline();
  for (const id of ids) pipeline.hgetall(KEY.payment(id));
  const results = (await pipeline.exec()) ?? [];
  const out: Payment[] = [];
  for (const [err, h] of results) {
    if (!err && h && Object.keys(h as object).length > 0) out.push(fromHash(h as Record<string, string>));
  }
  return out;
}

export interface PaymentFilter {
  fromMs?: number;
  toMs?: number;
  method?: PaymentMethod;
  status?: PaymentStatus;
}

/** Newest first. Uses the sorted set for the date range and the sets for method/status. */
export async function queryPayments(redis: Redis, f: PaymentFilter): Promise<Payment[]> {
  const min = f.fromMs ?? '-inf';
  const max = f.toMs ?? '+inf';
  let ids = await redis.zrevrangebyscore(KEY.byTime, max, min);
  if (ids.length === 0) return [];
  if (f.method) ids = await keepMembers(redis, KEY.byMethod(f.method), ids);
  if (f.status) ids = await keepMembers(redis, KEY.byStatus(f.status), ids);
  return getPaymentsByIds(redis, ids);
}

async function keepMembers(redis: Redis, setKey: string, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const flags = await redis.smismember(setKey, ...ids);
  return ids.filter((_, i) => flags[i] === 1);
}
