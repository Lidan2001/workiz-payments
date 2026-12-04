import { Redis } from 'ioredis';
import { buildApp } from './app';
import { loadConfig } from './config';

const config = loadConfig();

// family: 0 -> resolve both IPv4 and IPv6. Railway's private network hostnames are IPv6-only.
const redis = new Redis(config.redisUrl, { family: 0, maxRetriesPerRequest: 3 });
redis.on('error', (err) => console.error('[redis]', err.message));

const app = await buildApp({ redis, config });

async function shutdown(signal: string) {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await redis.quit();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ port: config.port, host: '0.0.0.0' }); // 0.0.0.0 is required inside containers
