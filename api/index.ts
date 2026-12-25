import { getInitializedApp } from '../server.ts';

export default async function handler(req: any, res: any) {
  try {
    const app = await getInitializedApp();
    return app(req, res);
  } catch (err: any) {
    console.error('[VERCEL API BOOT ERROR]', err?.stack || err?.message || err);
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.status(err?.status || 503).json({
        error: `Backend initialization failed: ${err?.message || 'Unknown database startup error.'}`,
        code: err?.code || 'BACKEND_INIT_FAILED',
      });
    }
  }
}
