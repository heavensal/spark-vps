import { resolve } from 'node:path';

export function configuration(env = process.env) {
  const origin = env.SPARK_ORIGIN ?? 'http://localhost:5173';
  const url = new URL(origin);
  if (url.origin !== origin || url.username || url.password) throw new Error('SPARK_ORIGIN doit être une origine sans chemin ni slash final.');
  const local = url.protocol === 'http:' && url.hostname === 'localhost';
  if (!local && url.protocol !== 'https:') throw new Error('HTTPS est obligatoire hors localhost.');
  if (env.NODE_ENV === 'production' && local) throw new Error('HTTPS est obligatoire en production.');
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT invalide.');
  return {
    origin, rpID: url.hostname, secure: !local,
    dataDir: resolve(env.SPARK_DATA_DIR ?? 'data'),
    host: env.HOST ?? '127.0.0.1', port,
    sessionMs: 8 * 60 * 60_000, idleMs: 30 * 60_000, recentMs: 5 * 60_000,
    challengeMs: 5 * 60_000,
  };
}
export type Config = ReturnType<typeof configuration>;
