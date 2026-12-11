let cachedApp = null;
let readyFn = null;

async function getExpressApp() {
  if (!cachedApp || !readyFn) {
    const mod = await import('../server/dist/index.js');
    cachedApp = mod.createApp();
    readyFn = mod.ensureServerReady;
  }
  await readyFn();
  return cachedApp;
}

function normalizeVercelUrl(rawUrl) {
  const url = new URL(rawUrl || '/', 'http://localhost');
  if (url.pathname === '/api/index.mjs' || url.pathname === '/api/index') {
    const sub = url.searchParams.get('__path') || 'health';
    url.searchParams.delete('__path');
    const qs = url.searchParams.toString();
    return `/api/${sub.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
  }
  if (url.searchParams.has('__path')) {
    url.searchParams.delete('__path');
    const qs = url.searchParams.toString();
    return `${url.pathname}${qs ? `?${qs}` : ''}`;
  }
  return rawUrl;
}

export default async function handler(req, res) {
  try {
    req.url = normalizeVercelUrl(req.url);
    const app = await getExpressApp();
    return app(req, res);
  } catch (err) {
    console.error('[Vercel API Handler Error]', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : 'Server initialization failed',
        }),
      );
    }
  }
}
