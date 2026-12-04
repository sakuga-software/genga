import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { GengaHandler } from 'genga/server';

/** What `toNodeListener` needs from a Genga instance: its Fetch handler. */
export type GengaHandlerSource = { handle: GengaHandler };

/** The `next` function of Express and Connect. */
export type NextFunction = (error?: unknown) => void;

/** Answers a request that is not for Genga. */
export type NodeFallback = (req: IncomingMessage, res: ServerResponse, next?: NextFunction) => unknown;

export type ToNodeListenerOptions = {
  /**
   * Answers the paths that are not Genga paths. Default: `next()` under Express, else a 404.
   */
  fallback?: NodeFallback;
};

/** A listener for `http.createServer` and a middleware for Express. */
export type NodeListener = (req: IncomingMessage, res: ServerResponse, next?: NextFunction) => Promise<void>;

const BODYLESS = new Set(['GET', 'HEAD']);

/**
 * The body of a request as a Web stream that reads the Node stream at the first pull only.
 * If Genga does not answer, the body stays unread for the next middleware (`express.json()`).
 * If Genga stops in the middle (a body over its limit), the rest of the body is read and
 * dropped: a destroyed request would also close the connection before the answer.
 */
function lazyBody(req: IncomingMessage): ReadableStream<Uint8Array> {
  // An aborted request emits `error`. Without a listener, the error before the first read, or
  // after a cancel, ends the process.
  req.on('error', () => {});
  let started = false;
  let canceled = false;
  let onData: (chunk: Buffer) => void = () => {};
  let onEnd = () => {};
  let onError: (error: Error) => void = () => {};
  return new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (started) {
          req.resume();
          return;
        }
        started = true;
        onData = (chunk) => {
          controller.enqueue(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
          if ((controller.desiredSize ?? 0) <= 0) req.pause();
        };
        req.on('data', onData);
        onEnd = () => {
          if (!canceled) controller.close();
        };
        onError = (error) => {
          if (!canceled) controller.error(error);
        };
        req.once('end', onEnd);
        req.once('error', onError);
      },
      cancel() {
        canceled = true;
        req.off('data', onData);
        req.off('end', onEnd);
        req.off('error', onError);
        req.resume();
      },
    },
    { highWaterMark: 0 },
  );
}

function headersOf(req: IncomingMessage): Headers {
  const headers = new Headers();
  for (let index = 0; index < req.rawHeaders.length; index += 2) {
    headers.append(req.rawHeaders[index], req.rawHeaders[index + 1]);
  }
  return headers;
}

function urlOf(req: IncomingMessage): URL {
  // Express removes the mount path from `req.url` and keeps the full path in `originalUrl`.
  const path = (req as IncomingMessage & { originalUrl?: string }).originalUrl ?? req.url ?? '/';
  const encrypted = (req.socket as { encrypted?: boolean }).encrypted === true;
  return new URL(path, `${encrypted ? 'https' : 'http'}://${req.headers.host ?? 'localhost'}`);
}

function toRequest(req: IncomingMessage, signal: AbortSignal): Request {
  const method = req.method ?? 'GET';
  const hasBody = !BODYLESS.has(method.toUpperCase());
  return new Request(urlOf(req), {
    method,
    headers: headersOf(req),
    body: hasBody ? lazyBody(req) : undefined,
    duplex: hasBody ? 'half' : undefined,
    signal,
  } as RequestInit);
}

async function writeResponse(req: IncomingMessage, res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status;
  if (response.statusText) res.statusMessage = response.statusText;
  for (const [name, value] of response.headers) {
    if (name !== 'set-cookie') res.setHeader(name, value);
  }
  const cookies = response.headers.getSetCookie();
  if (cookies.length) res.setHeader('set-cookie', cookies);
  if (!response.body || req.method === 'HEAD') {
    await response.body?.cancel();
    res.end();
    return;
  }
  // Each chunk goes out when it arrives: a stream of events is not buffered.
  res.flushHeaders();
  await pipeline(Readable.fromWeb(response.body as import('node:stream/web').ReadableStream), res);
}

function plain(res: ServerResponse, status: number, message: string) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(message);
}

/**
 * Turns `genga.handle` into a listener for `node:http`, or a middleware for Express. It answers
 * the Genga paths (admin, admin API, media, public API, MCP) and gives the others to `fallback`.
 *
 * WARNING: mount it before any body parser. It reads the body of a Genga request as a stream.
 *
 * The listener gives the TCP peer to Genga, which counts it as one more proxy hop. Set
 * `trustedProxies` to the number of proxies in front of the Node server.
 */
export function toNodeListener(genga: GengaHandlerSource, options: ToNodeListenerOptions = {}): NodeListener {
  return async function gengaListener(req, res, next) {
    const controller = new AbortController();
    const abortOnClose = () => {
      if (!res.writableFinished) controller.abort();
    };
    res.once('close', abortOnClose);
    let request: Request;
    try {
      request = toRequest(req, controller.signal);
    } catch {
      plain(res, 400, 'Bad Request: the request line or a header is not valid.');
      return;
    }
    let response: Response | null;
    try {
      response = await genga.handle(request, { peerAddress: req.socket.remoteAddress });
    } catch (error) {
      res.off('close', abortOnClose);
      if (next) return next(error);
      console.error('[genga] The request failed:', error);
      plain(res, 500, 'Internal error.');
      return;
    }
    if (!response) {
      res.off('close', abortOnClose);
      if (options.fallback) await options.fallback(req, res, next);
      else if (next) next();
      else plain(res, 404, 'Not found.');
      return;
    }
    try {
      await writeResponse(req, res, response);
    } catch (error) {
      // The client went away, or the stream of the response failed after its headers.
      if (!controller.signal.aborted) console.error('[genga] The response failed:', error);
      res.destroy();
    }
  };
}
