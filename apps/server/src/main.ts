import http from 'node:http';
import { boot, type GengaServer } from './boot';
import { createListener } from './server';

let server: GengaServer;
try {
  server = await boot();
} catch (error) {
  // Settings and config errors list every problem: print them without a stack trace.
  const name = (error as Error | undefined)?.name;
  const known = name === 'SettingsError' || name === 'ConfigError';
  console.error(known ? `[genga] ${(error as Error).message}` : error);
  process.exit(1);
}

const listener = createListener(server);
const httpServer = http.createServer((req, res) => {
  listener(req, res).catch((error: unknown) => {
    console.error('[genga] The request failed:', error);
    if (res.headersSent) res.destroy();
    else {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal error.');
    }
  });
});

httpServer.keepAliveTimeout = 65_000;
httpServer.listen(server.settings.port, '0.0.0.0', () =>
  console.log(`[genga] Listening on port ${server.settings.port}.`),
);

/** Stops the webhook sender and closes the database pool. */
async function closeGenga() {
  try {
    await server.genga.close();
  } catch (error) {
    console.error('[genga] Close failed:', error);
  }
}

function shutdown(signal: string) {
  console.log(`[genga] ${signal}: closing.`);
  httpServer.close(() => void closeGenga().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
