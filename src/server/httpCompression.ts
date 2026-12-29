import { NextFunction, Request, Response } from 'express';
import zlib from 'zlib';

// Compression gzip applicative (le bloc Caddy de production n'a pas
// d'encode) : HTML/JS/CSS/JSON/SVG, jamais le flux SSE qui ne doit
// subir aucun buffering. Les gros assets statiques compressés sont
// gardés en cache mémoire, borné.
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml)|image\/svg\+xml)/;
const MIN_BYTES = 1024;
const MAX_CACHE_ENTRIES = 64;
const compressedCache = new Map<string, Buffer>();

function acceptsGzip(req: Request): boolean {
  const header = String(req.headers['accept-encoding'] || '');
  return /(^|,)\s*gzip\s*(;q=(?!0(?:\.0+)?(?:,|$))[^,]*)?(,|$)/i.test(header);
}

export function gzipCompression(req: Request, res: Response, next: NextFunction): void {
  if (
    req.method === 'HEAD' ||
    req.path.endsWith('/stream') ||
    !acceptsGzip(req)
  ) {
    next();
    return;
  }

  const chunks: Buffer[] = [];
  const originalWrite = res.write.bind(res) as any;
  const originalEnd = res.end.bind(res) as any;
  const originalWriteHead = res.writeHead.bind(res) as any;
  let ended = false;

  (res as any).writeHead = (statusCode: number, ...args: any[]) => {
    res.statusCode = statusCode;
    const headers = args.find((arg) => arg && typeof arg === 'object' && !Array.isArray(arg));
    if (headers) {
      for (const [name, value] of Object.entries(headers)) {
        if (value !== undefined) res.setHeader(name, value as any);
      }
    }
    return res;
  };

  (res as any).write = (chunk: any, encoding?: any, callback?: any) => {
    if (chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding as BufferEncoding : undefined));
    }
    const cb = typeof encoding === 'function' ? encoding : callback;
    if (typeof cb === 'function') cb();
    return true;
  };

  (res as any).end = (chunk?: any, encoding?: any, callback?: any) => {
    if (ended) return res;
    ended = true;
    if (chunk && typeof chunk !== 'function') {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding as BufferEncoding : undefined));
    }
    const cb = typeof chunk === 'function' ? chunk : typeof encoding === 'function' ? encoding : callback;
    const body = Buffer.concat(chunks);
    const contentType = String(res.getHeader('Content-Type') || '');
    const cacheControl = String(res.getHeader('Cache-Control') || '');
    const shouldCompress =
      body.length >= MIN_BYTES &&
      res.statusCode >= 200 && res.statusCode < 300 &&
      COMPRESSIBLE.test(contentType) &&
      !res.getHeader('Content-Encoding') &&
      !cacheControl.includes('no-transform');

    const finish = (payload: Buffer) => {
      (res as any).write = originalWrite;
      (res as any).end = originalEnd;
      (res as any).writeHead = originalWriteHead;
      res.setHeader('Content-Length', payload.length);
      originalEnd(payload, cb);
    };

    if (!shouldCompress) {
      finish(body);
      return res;
    }

    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.removeHeader('Content-Length');
    const etag = res.getHeader('ETag');
    if (typeof etag === 'string' && etag) {
      res.setHeader('ETag', etag.replace(/"$/, '-gzip"'));
    }

    const cacheKey = req.method === 'GET'
      ? `${req.originalUrl}|${String(etag || body.length)}`
      : null;
    const cached = cacheKey ? compressedCache.get(cacheKey) : undefined;
    if (cached) {
      finish(cached);
      return res;
    }
    zlib.gzip(body, { level: 6 }, (err, compressed) => {
      if (err) {
        res.removeHeader('Content-Encoding');
        finish(body);
        return;
      }
      if (cacheKey && compressed.length < body.length) {
        compressedCache.set(cacheKey, compressed);
        if (compressedCache.size > MAX_CACHE_ENTRIES) {
          const oldest = compressedCache.keys().next().value;
          if (oldest) compressedCache.delete(oldest);
        }
      }
      finish(compressed);
    });
    return res;
  };

  next();
}
