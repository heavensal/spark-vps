import { configuration } from './config.js';
import { createApp } from './app.js';
const config = configuration();
const server = createApp(config);
server.listen(config.port, config.host, () => console.log(`Spark: http://${config.host}:${config.port} · origine WebAuthn ${config.origin}`));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
