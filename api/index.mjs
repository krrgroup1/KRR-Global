export default async function handler(req, res) {
  try {
    const serverMod = await import('./_server.mjs');
    const getInitializedApp = serverMod.getInitializedApp;
    if (typeof getInitializedApp !== 'function') {
      throw new Error('Bundled server handler missing getInitializedApp export.');
    }
    const app = await getInitializedApp();
    return app(req, res);
  } catch (err) {
    console.error('[VERCEL API BOOT ERROR]', err && err.stack ? err.stack : err);
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.status((err && err.status) || 503).json({
        error: `Backend initialization failed: ${(err && err.message) || 'Unknown serverless startup error.'}`,
        code: (err && err.code) || 'BACKEND_INIT_FAILED',
      });
    }
  }
}
