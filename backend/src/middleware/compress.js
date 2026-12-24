import zlib from 'node:zlib';

const COMPRESSIBLE_TYPES = /^(application\/json|text\/|application\/javascript)/i;

/**
 * Zero-dependency response compression middleware (Brotli / Gzip) using Node's native zlib.
 * Compresses responses >= 1024 bytes when the client supports br or gzip.
 */
export const compressResponse = (req, res, next) => {
  const acceptEncoding = req.headers['accept-encoding'] || '';
  if (req.method === 'HEAD' || (!acceptEncoding.includes('br') && !acceptEncoding.includes('gzip'))) {
    return next();
  }

  const originalJson = res.json.bind(res);
  const originalSend = res.send.bind(res);

  const sendCompressed = (payload, isJson) => {
    if (res.headersSent) return;

    const raw = isJson
      ? JSON.stringify(payload)
      : Buffer.isBuffer(payload)
      ? payload
      : typeof payload === 'string'
      ? payload
      : JSON.stringify(payload);

    const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw, 'utf8');

    if (buf.length < 1024) {
      if (isJson) return originalJson(payload);
      return originalSend(payload);
    }

    const contentType = res.getHeader('Content-Type') || (isJson ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8');
    if (!COMPRESSIBLE_TYPES.test(String(contentType))) {
      if (isJson) return originalJson(payload);
      return originalSend(payload);
    }

    if (isJson && !res.getHeader('Content-Type')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }

    const useBr = acceptEncoding.includes('br');
    const encoding = useBr ? 'br' : 'gzip';
    const compressFn = useBr ? zlib.brotliCompress : zlib.gzip;

    compressFn(buf, (err, compressed) => {
      if (err) {
        if (isJson) return originalJson(payload);
        return originalSend(payload);
      }
      res.setHeader('Content-Encoding', encoding);
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', compressed.length);
      res.end(compressed);
    });
  };

  res.json = (body) => {
    sendCompressed(body, true);
    return res;
  };

  res.send = (body) => {
    if (typeof body === 'object' && !Buffer.isBuffer(body) && body !== null) {
      sendCompressed(body, true);
      return res;
    }
    sendCompressed(body, false);
    return res;
  };

  next();
};

export default compressResponse;
