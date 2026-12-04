import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import jwt from '@fastify/jwt';
import bcrypt from 'bcryptjs';
import { ZodError, z } from 'zod';
import type { Redis } from 'ioredis';
import { CreatePaymentSchema, LoginSchema, ReportQuerySchema } from '@workiz/shared';
import type { Config } from './config';
import { AppError } from './errors';
import { createPayment } from './service';
import { computeHomeStats, computeTotals } from './stats';
import { KEY, getPaymentsByIds, queryPayments } from './store';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; email: string };
    user: { sub: string; email: string; jti: string; exp: number };
  }
}

// The single demo technician required by the assignment. Only a bcrypt HASH is kept in memory.
const TECH = { id: 'tech-1', email: 'tech@workiz.com', name: 'Tech Demo' };
const TECH_HASH = bcrypt.hashSync('Workiz123!', 10);
const DUMMY_HASH = bcrypt.hashSync('not-the-password', 10); // equalises timing for unknown emails

const TOKEN_TTL = '7d';
const IDEM_KEY_RE = /^[A-Za-z0-9_-]{8,64}$/;
const DAY_MS = 86_400_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function buildApp(opts: { redis: Redis; config: Config }): Promise<FastifyInstance> {
  const { redis, config } = opts;

  const app = Fastify({
    trustProxy: true, // behind Railway's proxy: use the real client IP (rate limiting, logs)
    bodyLimit: 16 * 1024,
    logger: {
      level: config.logLevel,
      // Defence in depth: bodies are not logged by default, but never let secrets in even if someone adds it.
      redact: ['req.headers.authorization', 'req.body.cardNumber', 'req.body.cvv', 'req.body.accountNumber'],
    },
  });

  await app.register(helmet);
  await app.register(cors, { origin: true });
  await app.register(rateLimit, { global: false });
  await app.register(jwt, { secret: config.jwtSecret });

  // ---- errors -----------------------------------------------------------
  app.setErrorHandler((err: unknown, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send({ error: { code: err.code, message: err.message, fields: err.fields } });
    }
    if (err instanceof ZodError) return sendValidation(reply, err);
    const e = err as { statusCode?: number; message?: string };
    if (e.statusCode && e.statusCode < 500) {
      return reply.status(e.statusCode).send({ error: { code: 'bad_request', message: e.message } });
    }
    req.log.error({ err }, 'unhandled error');
    return reply.status(500).send({ error: { code: 'internal', message: 'Something went wrong' } });
  });

  // ---- auth -------------------------------------------------------------
  const authenticate = async (req: FastifyRequest) => {
    try {
      await req.jwtVerify();
    } catch {
      throw new AppError(401, 'unauthorized', 'Please sign in again');
    }
    if (await redis.exists(KEY.denied(req.user.jti))) throw new AppError(401, 'unauthorized', 'Please sign in again');
  };

  // ---- simulated gateway behaviour (latency + flaky errors) ---------------
  const simulate = async () => {
    if (!config.simulate) return;
    await sleep(config.simMinMs + Math.random() * (config.simMaxMs - config.simMinMs));
    if (Math.random() < config.simErrorRate) {
      throw new AppError(503, 'service_unavailable', 'The payment gateway is temporarily unavailable. Please retry.');
    }
  };

  app.get('/health', async () => {
    await redis.ping();
    return { status: 'ok', uptime: Math.round(process.uptime()) };
  });

  app.post(
    '/auth/login',
    { config: { rateLimit: { max: config.loginRateMax, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = LoginSchema.safeParse(req.body);
      if (!body.success) return sendValidation(reply, body.error);
      const emailOk = body.data.email === TECH.email;
      const passOk = await bcrypt.compare(body.data.password, emailOk ? TECH_HASH : DUMMY_HASH);
      if (!emailOk || !passOk) throw new AppError(401, 'invalid_credentials', 'Wrong email or password');
      const token = app.jwt.sign({ sub: TECH.id, email: TECH.email }, { jti: randomUUID(), expiresIn: TOKEN_TTL });
      return { token, user: TECH };
    },
  );

  app.get('/auth/me', { preHandler: authenticate }, async () => ({ user: TECH }));

  // Logout: the JWT is stateless, so we deny-list its id until it would have expired anyway.
  app.post('/auth/logout', { preHandler: authenticate }, async (req, reply) => {
    const ttl = Math.max(1, req.user.exp - Math.floor(Date.now() / 1000));
    await redis.set(KEY.denied(req.user.jti), '1', 'EX', ttl);
    return reply.status(204).send();
  });

  // ---- payments ---------------------------------------------------------
  app.post('/payments', { preHandler: [authenticate, simulate] }, async (req, reply) => {
    const idemKey = req.headers['idempotency-key'];
    if (typeof idemKey !== 'string' || !IDEM_KEY_RE.test(idemKey)) {
      throw new AppError(400, 'idempotency_key_required', 'Send an Idempotency-Key header (8-64 chars: letters, digits, - _)');
    }
    const parsed = CreatePaymentSchema.safeParse(req.body);
    if (!parsed.success) return sendValidation(reply, parsed.error);

    const { payment, replayed } = await createPayment(redis, req.user.sub, idemKey, parsed.data);

    // Simulates "payment saved, but the response was lost". The client retries with the SAME key
    // and gets the original payment back, instead of charging the customer twice.
    if (!replayed && config.simulate && Math.random() < config.simErrorRate) {
      throw new AppError(503, 'service_unavailable', 'The connection dropped. Please retry.');
    }
    if (replayed) reply.header('Idempotent-Replay', 'true');
    return reply.status(replayed ? 200 : 201).send({ payment });
  });

  app.get('/payments', { preHandler: [authenticate, simulate] }, async (req, reply) => {
    const q = ReportQuerySchema.safeParse(req.query);
    if (!q.success) return sendValidation(reply, q.error);
    const { from, to, method, status, limit, offset } = q.data;
    const matches = await queryPayments(redis, {
      fromMs: from ? Date.parse(from) : undefined,
      toMs: to ? Date.parse(to) : undefined,
      method,
      status,
    });
    return {
      items: matches.slice(offset, offset + limit),
      total: matches.length,
      hasMore: offset + limit < matches.length,
      totals: computeTotals(matches),
    };
  });

  app.get('/payments/latest', { preHandler: [authenticate, simulate] }, async (req) => {
    const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(20).default(5) }).parse(req.query);
    const ids = await redis.zrevrange(KEY.byTime, 0, limit - 1);
    return { items: await getPaymentsByIds(redis, ids) };
  });

  app.get('/stats', { preHandler: [authenticate, simulate] }, async (req) => {
    const q = z
      .object({
        tzOffsetMinutes: z.coerce.number().int().min(-840).max(840).default(0),
        days: z.coerce.number().int().min(1).max(31).default(7),
      })
      .parse(req.query);
    const now = Date.now();
    const localMidnight = Math.floor((now + q.tzOffsetMinutes * 60_000) / DAY_MS) * DAY_MS - q.tzOffsetMinutes * 60_000;
    const payments = await queryPayments(redis, { fromMs: localMidnight - (q.days - 1) * DAY_MS });
    return computeHomeStats(payments, now, q.tzOffsetMinutes, q.days);
  });

  return app;
}

function sendValidation(reply: FastifyReply, err: ZodError) {
  const fields: Record<string, string> = {};
  for (const issue of err.issues) {
    const path = issue.path.join('.') || '_';
    fields[path] ??= issue.message; // keep the first message per field
  }
  return reply.status(400).send({ error: { code: 'validation', message: 'Please fix the highlighted fields', fields } });
}
