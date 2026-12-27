// Vite dev/preview middleware emulating Vercel Node serverless functions (/api/<name> -> api/<name>.js).
// Body is intentionally NOT pre-parsed so api/_lib/http.js readJsonBody reads the raw Node stream
// and enforces maxBytes, malformed JSON 400, and empty-body {} identically to production.

import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULT_ROOT = fileURLToPath(new URL('..', import.meta.url));
const VALID_HANDLER_NAME = /^[a-z0-9-]+$/i;

// 셸에서 지정한 값이 .env.local보다 우선한다. doctor와 같은 파서를 사용한다.
export function loadEnvLocal(rootDir = DEFAULT_ROOT) {
  try {
    process.loadEnvFile(join(rootDir, '.env.local'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

/**
 * Enhances Node (req, res) with Vercel-compatible helpers without consuming the request body stream.
 */
export function enhanceVercelReqRes(req, res, parsedUrl) {
  req.query = Object.fromEntries(parsedUrl.searchParams);
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (obj) => {
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(JSON.stringify(obj));
    return res;
  };
  res.send = (val) => {
    if (typeof val === 'object' && val !== null && !Buffer.isBuffer(val)) {
      return res.json(val);
    }
    res.end(val === undefined ? '' : val);
    return res;
  };
  return parsedUrl;
}

/**
 * Creates a Connect-compatible middleware routing /api/<name> to <rootDir>/api/<name>.js.
 */
export function createApiMiddleware(rootDir = DEFAULT_ROOT) {
  return async function apiMiddleware(req, res, next) {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    if (!parsedUrl.pathname.startsWith('/api/')) {
      return next();
    }

    enhanceVercelReqRes(req, res, parsedUrl);

    const rawName = parsedUrl.pathname.slice('/api/'.length).replace(/\/+$/, '');
    if (!rawName || !VALID_HANDLER_NAME.test(rawName)) {
      res.status(404).end('not found');
      return;
    }

    const handlerPath = join(rootDir, 'api', `${rawName}.js`);
    try {
      await access(handlerPath);
    } catch {
      res.status(404).end('not found');
      return;
    }

    try {
      const mod = await import(pathToFileURL(handlerPath).href);
      if (typeof mod?.default !== 'function') {
        res.status(404).end('not found');
        return;
      }
      await mod.default(req, res);
    } catch {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      console.error(`[api-middleware] /api/${rawName} error`);
      res.status(500).json({
        ok: false,
        error: {
          code: 'INTERNAL',
          message: '요청 처리 중 오류가 발생했어요.',
        },
      });
    }
  };
}

/**
 * Vite plugin wiring the /api/* middleware into both `vite dev` and `vite preview`.
 */
export function apiMiddlewarePlugin(rootDir = DEFAULT_ROOT) {
  return {
    name: 'career-mbti-api-middleware',
    config(config, { command }) {
      if (command !== 'serve') return;
      loadEnvLocal(rootDir);
      if (config.server?.port == null && Number(process.env.PORT)) {
        return { server: { port: Number(process.env.PORT) } };
      }
    },
    configureServer(server) {
      server.middlewares.use(createApiMiddleware(rootDir));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createApiMiddleware(rootDir));
    },
  };
}
