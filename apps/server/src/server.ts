import type { IncomingMessage, ServerResponse } from 'node:http';
import { toNodeListener } from '@genga-cms/node';
import type { GengaServer } from './boot';

const JSON_HEADERS = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, JSON_HEADERS);
  res.end(JSON.stringify(body));
}

/** Liveness: the process answers and the database answers a ping. */
async function healthz({ genga }: GengaServer, res: ServerResponse) {
  try {
    await genga.sql`SELECT 1`;
    send(res, 200, { status: 'ok' });
  } catch {
    send(res, 503, { status: 'error', database: 'unreachable' });
  }
}

/** Readiness: the config loaded, the migrations ran and the database answers. */
async function readyz({ genga }: GengaServer, res: ServerResponse) {
  try {
    await genga.ready();
    await genga.sql`SELECT 1`;
    send(res, 200, { status: 'ready' });
  } catch {
    send(res, 503, { status: 'not_ready' });
  }
}

function pathnameOf(req: IncomingMessage): string | null {
  try {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  } catch {
    return null;
  }
}

/**
 * The request listener of the headless server: the health routes, a redirect from `/` to the
 * admin, then `genga.handle` for the admin, the media, the public API and MCP.
 */
export function createListener(server: GengaServer) {
  const genga = toNodeListener(server.genga, {
    fallback: (_req, res) => {
      res.writeHead(404, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    },
  });
  return async function listener(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const pathname = pathnameOf(req);
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (read && pathname === '/healthz') return healthz(server, res);
    if (read && pathname === '/readyz') return readyz(server, res);
    if (read && pathname === '/') {
      res.writeHead(302, { Location: server.settings.adminPath, 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    return genga(req, res);
  };
}
