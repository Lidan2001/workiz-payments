import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Redis } from 'ioredis';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app';
import { loadConfig } from './config';

// Integration tests run against a REAL Redis (docker compose up -d redis), DB 15 so dev data is untouched.
const REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15';

let app: FastifyInstance;
let redis: Redis;
let token: string;

const card = {
  method: 'card',
  amountCents: 2500,
  customerName: 'Dana Cohen',
  cardholderName: 'Dana Cohen',
  cardNumber: '4242424242424242',
  expMonth: 12,
  expYear: 2032,
  cvv: '123',
};
const check = {
  method: 'check',
  amountCents: 9900,
  customerName: 'Noam Levi',
  routingNumber: '021000021',
  accountNumber: '123456789',
  checkNumber: '1001',
};

const auth = () => ({ authorization: `Bearer ${token}` });
let n = 0;
const key = () => `test-key-${Date.now()}-${n++}`;

async function post(body: unknown, idem = key()) {
  return app.inject({
    method: 'POST',
    url: '/payments',
    headers: { ...auth(), 'idempotency-key': idem },
    payload: body as object,
  });
}

beforeAll(async () => {
  redis = new Redis(REDIS_URL);
  app = await buildApp({
    redis,
    config: { ...loadConfig({ JWT_SECRET: 'test-secret' }), simulate: false, logLevel: 'silent', loginRateMax: 1000 },
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await redis.quit();
});

beforeEach(async () => {
  await redis.flushdb();
  const res = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email: 'tech@workiz.com', password: 'Workiz123!' },
  });
  token = res.json().token;
});

describe('auth', () => {
  it('rejects wrong credentials and missing tokens', async () => {
    const bad = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'tech@workiz.com', password: 'nope' },
    });
    expect(bad.statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/payments' })).statusCode).toBe(401);
  });

  it('logout invalidates the token on the server', async () => {
    expect((await app.inject({ method: 'GET', url: '/auth/me', headers: auth() })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/auth/logout', headers: auth() })).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/auth/me', headers: auth() })).statusCode).toBe(401);
  });
});

describe('POST /payments', () => {
  it('creates a card payment and never exposes or stores the PAN / CVV', async () => {
    const res = await post(card);
    expect(res.statusCode).toBe(201);
    const { payment } = res.json();
    expect(payment).toMatchObject({ method: 'card', status: 'approved', last4: '4242', cardBrand: 'visa', amountCents: 2500 });

    const everythingInRedis = JSON.stringify(
      await Promise.all((await redis.keys('*')).map(async (k) => [k, await redis.dump(k).then(String)])),
    );
    const stored = JSON.stringify(await redis.hgetall(`payment:${payment.id}`));
    expect(stored).not.toContain('4242424242424242');
    expect(stored).not.toContain('"cvv"');
    expect(JSON.stringify(res.json())).not.toContain('4242424242424242');
    expect(everythingInRedis).not.toContain('4242424242424242');
  });

  it('creates a check payment with masked account', async () => {
    const res = await post(check);
    expect(res.statusCode).toBe(201);
    expect(res.json().payment).toMatchObject({ method: 'check', routingLast4: '0021', accountLast4: '6789', checkNumber: '1001' });
  });

  it('declines the test card ending in 0002', async () => {
    const res = await post({ ...card, cardNumber: '4000000000000002' });
    expect(res.json().payment).toMatchObject({ status: 'declined', declineReason: 'card_declined' });
  });

  it('returns field errors for invalid input (server re-validates)', async () => {
    const res = await post({ ...card, cardNumber: '4242424242424241', cvv: '12' });
    expect(res.statusCode).toBe(400);
    expect(Object.keys(res.json().error.fields)).toEqual(expect.arrayContaining(['cardNumber', 'cvv']));
    expect((await post({ ...check, routingNumber: '021000022' })).statusCode).toBe(400);
  });

  it('requires an Idempotency-Key', async () => {
    const res = await app.inject({ method: 'POST', url: '/payments', headers: auth(), payload: card });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('idempotency_key_required');
  });
});

describe('idempotency', () => {
  it('retrying with the same key returns the same payment and does not charge twice', async () => {
    const k = key();
    const first = await post(card, k);
    const second = await post(card, k);
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(second.headers['idempotent-replay']).toBe('true');
    expect(second.json().payment.id).toBe(first.json().payment.id);
    expect(await redis.zcard('idx:payments:by_time')).toBe(1);
  });

  it('only one of many concurrent requests with the same key creates a payment', async () => {
    const k = key();
    const results = await Promise.all(Array.from({ length: 8 }, () => post(card, k)));
    expect(await redis.zcard('idx:payments:by_time')).toBe(1);
    const codes = results.map((r) => r.statusCode);
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect(codes.every((c) => [201, 200, 409].includes(c))).toBe(true);
  });

  it('rejects the same key with a different payment', async () => {
    const k = key();
    await post(card, k);
    const res = await post({ ...card, amountCents: 9999 }, k);
    expect(res.statusCode).toBe(422);
  });

  it('a validation failure does not burn the key', async () => {
    const k = key();
    expect((await post({ ...card, cvv: '1' }, k)).statusCode).toBe(400);
    expect((await post(card, k)).statusCode).toBe(201);
  });
});

describe('reports & stats', () => {
  it('lists, filters and totals', async () => {
    await post(card);
    await post({ ...card, amountCents: 1000 });
    await post(check);
    await post({ ...card, cardNumber: '4000000000000002', amountCents: 700 }); // declined

    const all = (await app.inject({ method: 'GET', url: '/payments', headers: auth() })).json();
    expect(all.total).toBe(4);
    expect(all.totals).toMatchObject({ count: 4, approvedCount: 3, declinedCount: 1, approvedCents: 2500 + 1000 + 9900 });

    const checks = (await app.inject({ method: 'GET', url: '/payments?method=check', headers: auth() })).json();
    expect(checks.items).toHaveLength(1);
    const declined = (await app.inject({ method: 'GET', url: '/payments?status=declined', headers: auth() })).json();
    expect(declined.items[0].amountCents).toBe(700);

    const future = new Date(Date.now() + 3_600_000).toISOString();
    const none = (await app.inject({ method: 'GET', url: `/payments?from=${encodeURIComponent(future)}`, headers: auth() })).json();
    expect(none.total).toBe(0);

    const page = (await app.inject({ method: 'GET', url: '/payments?limit=2&offset=0', headers: auth() })).json();
    expect(page.items).toHaveLength(2);
    expect(page.hasMore).toBe(true);
  });

  it('latest returns newest first', async () => {
    await post({ ...card, amountCents: 111 });
    await new Promise((r) => setTimeout(r, 5));
    await post({ ...card, amountCents: 222 });
    const latest = (await app.inject({ method: 'GET', url: '/payments/latest?limit=5', headers: auth() })).json();
    expect(latest.items.map((p: { amountCents: number }) => p.amountCents)).toEqual([222, 111]);
  });

  it('home stats update right after a payment', async () => {
    const before = (await app.inject({ method: 'GET', url: '/stats', headers: auth() })).json();
    expect(before.today.approvedCents).toBe(0);
    await post(card);
    const after = (await app.inject({ method: 'GET', url: '/stats?tzOffsetMinutes=120', headers: auth() })).json();
    expect(after.today.approvedCents).toBe(2500);
    expect(after.days).toHaveLength(7);
    expect(after.successRate).toBe(1);
  });
});

describe('health', () => {
  it('responds without auth', async () => {
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
  });
});
