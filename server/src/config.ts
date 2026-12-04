export interface Config {
  port: number;
  redisUrl: string;
  jwtSecret: string;
  /** Simulated latency + random failures, to mimic a flaky real-world payment gateway. */
  simulate: boolean;
  simMinMs: number;
  simMaxMs: number;
  /** Probability (0..1) for each kind of simulated failure. */
  simErrorRate: number;
  logLevel: string;
  /** Max login attempts per IP per minute (brute-force protection). */
  loginRateMax: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const prod = env.NODE_ENV === 'production';
  if (prod && !env.JWT_SECRET) throw new Error('JWT_SECRET must be set in production');
  return {
    port: Number(env.PORT ?? 3000),
    redisUrl: env.REDIS_URL ?? 'redis://localhost:6379',
    jwtSecret: env.JWT_SECRET ?? 'dev-only-secret-change-me',
    simulate: (env.SIMULATE ?? 'true') === 'true',
    simMinMs: Number(env.SIM_MIN_MS ?? 300),
    simMaxMs: Number(env.SIM_MAX_MS ?? 1200),
    simErrorRate: Number(env.SIM_ERROR_RATE ?? 0.08),
    logLevel: env.LOG_LEVEL ?? 'info',
    loginRateMax: Number(env.LOGIN_RATE_MAX ?? 10),
  };
}
