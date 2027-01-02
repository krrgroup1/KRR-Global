import 'dotenv/config';
import http from 'http';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  initializeDatabase,
  isDatabaseConfigured,
  isDatabaseInitialized,
  getLastDatabaseError,
  getActiveEngine,
  dbQueryAll,
  dbQueryOne,
} from './server/db.ts';
import { seedDatabaseIfEmpty } from './server/seed.ts';
import { buildCoreRouter } from './server/routes.ts';
import { buildDomainsRouter } from './server/routesDomains.ts';
import { buildOperationsRouter } from './server/routesOperations.ts';
import { buildInfrastructureRouter } from './server/routesInfrastructure.ts';
import { buildParentServicesRouter } from './server/routesParentServices.ts';
import { buildReportCardsRouter } from './server/routesReportCards.ts';
import { buildAcademicEngineRouter } from './server/routesAcademicEngine.ts';
import { getSupabaseCredentials } from './server/services/supabaseStorage.ts';
import { getCloudinaryCredentials } from './server/services/cloudinaryService.ts';
import { resolveSmtpConfig } from './server/services/emailService.ts';
import { startReminderScheduler } from './server/services/reminderScheduler.ts';
import { validateStartupEnvironment } from './server/services/envSecretsService.ts';
import { enforceActiveSubscriptionMiddleware } from './server/services/subscriptionService.ts';
import { buildDeveloperMarketplaceRouter } from './server/routesDeveloperMarketplace.ts';
import { buildWhatsappRouter } from './server/routesWhatsapp.ts';
import { buildEducationRouter } from './server/routesEducation.ts';
import { buildTeachersRouter } from './server/routesTeachers.ts';
import { buildVirtualClassroomRouter } from './server/routesVirtualClassroom.ts';
import { buildStudyAndAiRouter } from './server/routesStudyAndAi.ts';
import { buildProgressionAndHonoursRouter } from './server/routesProgressionAndHonours.ts';
import { attachVcWebSocketServer } from './server/services/vcRealtimeHub.ts';
import { hydratePlatformRuntimeConfigs } from './server/services/platformConfigService.ts';
import {
  getPrimaryDomain,
  getResolvedDomainConfig,
  isOriginAllowedByConfig,
} from './server/services/domainConfigService.ts';
import { renderPublicRouteHtml } from './server/services/publicHtmlRenderer.ts';
import { BUILT_IN_GUIDES } from './src/components/public/publicSeoContent.ts';

let appPromise: Promise<express.Express> | null = null;
let seedDone = false;
let seedPromise: Promise<void> | null = null;

async function ensureNeonReady(): Promise<void> {
  if (!isDatabaseConfigured()) {
    const err: any = new Error(
      'Neon PostgreSQL DATABASE_URL is not configured. Add DATABASE_URL (postgresql://...) in your environment variables.'
    );
    err.status = 503;
    err.code = 'DATABASE_URL_REQUIRED';
    throw err;
  }
  await initializeDatabase();
  await hydratePlatformRuntimeConfigs();
  if (!seedDone) {
    if (!seedPromise) {
      seedPromise = seedDatabaseIfEmpty()
        .then(() => {
          seedDone = true;
        })
        .catch((err) => {
          console.error('[SEED BACKFILL WARN] Continuing with live Neon DB:', err?.message || err);
          seedDone = true;
          seedPromise = null;
        });
    }
    await seedPromise;
  }
}

export async function createApp(): Promise<express.Express> {
  const envCheck = validateStartupEnvironment();
  if (envCheck.warnings.length > 0 && process.env.START_SERVER !== 'false') {
    for (const w of envCheck.warnings) {
      console.warn(`[ENV CHECK] ${w}`);
    }
  }
  if (isDatabaseConfigured()) {
    try {
      await ensureNeonReady();
    } catch (err: any) {
      console.error('[NEON BOOT ERROR]', err?.stack || err?.message || err);
    }
  } else if (process.env.START_SERVER !== 'false') {
    console.error('[NEON CONFIG ERROR] DATABASE_URL is not set. API routes will return 503 JSON until a Neon PostgreSQL URL is provided.');
  }

  const app = express();
  app.set('trust proxy', 1);
  app.set('etag', false);
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Dynamic CORS policy driven by Super Admin Live Domains & Infrastructure settings
  app.use(async (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self), geolocation=()');
    const origin = req.headers.origin;
    if (origin) {
      const domainCfg = await getResolvedDomainConfig().catch(() => null);
      const allowed = domainCfg
        ? isOriginAllowedByConfig(origin, domainCfg)
        : origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:');
      if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Authorization, Content-Type, X-API-Key, X-Krr-Signature, X-Webhook-Signature'
        );
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      }
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  app.use(
    express.json({
      limit: '16mb',
      verify: (req: any, _res, buf) => {
        if (typeof req.originalUrl === 'string' && req.originalUrl.includes('/webhooks/whatsapp')) {
          req.rawBody = Buffer.from(buf);
        }
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Live SEO & AdSense Compliance Endpoints (Root)
  app.get('/robots.txt', async (_req, res) => {
    const domain = await getResolvedDomainConfig(true)
      .then((c) => c.primaryDomain)
      .catch(() => 'https://krrglobal.online');
    res
      .type('text/plain')
      .set('Cache-Control', 'no-cache, no-store, must-revalidate')
      .send(`User-agent: *\nAllow: /\nDisallow: /api/v1/\nDisallow: /api/\nSitemap: ${domain}/sitemap.xml\n`);
  });

  app.get('/ads.txt', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const site = await dbQueryOne<{ adsense_enabled: number; adsense_publisher_id: string; ads_txt_content: string }>(
      `SELECT adsense_enabled, adsense_publisher_id, ads_txt_content FROM public_site_config WHERE id = 'default'`
    ).catch(() => null);

    if (site?.ads_txt_content && site.ads_txt_content.trim() && !site.ads_txt_content.startsWith('# Configure')) {
      const normalized = site.ads_txt_content.replace(/google\.com,\s*ca-(pub-\d+)/gi, 'google.com, $1');
      return res.type('text/plain').send(normalized.endsWith('\n') ? normalized : `${normalized}\n`);
    }
    if (site?.adsense_publisher_id && site.adsense_publisher_id.trim()) {
      const pubId = site.adsense_publisher_id.trim().replace(/^ca-/i, '');
      return res.type('text/plain').send(`google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`);
    }
    return res
      .type('text/plain')
      .send('google.com, pub-7227721489757915, DIRECT, f08c47fec0942fa0\n');
  });

  app.get('/sitemap.xml', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const base = await getResolvedDomainConfig(true)
        .then((c) => c.primaryDomain)
        .catch(() => 'https://krrglobal.online');
      const pages = await dbQueryAll<{ slug: string; updated_at: string }>(
        `SELECT slug, updated_at FROM public_pages WHERE is_published = 1`
      );
      const articles = await dbQueryAll<{ slug: string; updated_at: string }>(
        `SELECT slug, updated_at FROM public_articles WHERE is_published = 1`
      );
      const escapeXml = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
      const today = new Date().toISOString().slice(0, 10);
      const urlMap = new Map<string, { loc: string; lastmod: string; priority: string }>();
      const addUrl = (pathSuffix: string, lastmod: string, priority: string) => {
        const loc = `${base}${pathSuffix}`;
        if (!urlMap.has(loc)) {
          urlMap.set(loc, { loc, lastmod: String(lastmod || today).slice(0, 10), priority });
        }
      };
      addUrl('/', today, '1.0');
      addUrl('/features', today, '0.9');
      addUrl('/pricing', today, '0.9');
      addUrl('/resources', today, '0.9');
      addUrl('/verify', today, '0.8');
      addUrl('/about', today, '0.8');
      addUrl('/contact', today, '0.8');
      addUrl('/editorial-policy', today, '0.6');
      addUrl('/privacy-policy', today, '0.6');
      addUrl('/terms-of-service', today, '0.6');
      addUrl('/cookie-policy', today, '0.5');
      addUrl('/disclaimer', today, '0.5');
      for (const p of pages) {
        if (p.slug) addUrl(`/${p.slug}`, p.updated_at || today, '0.7');
      }
      for (const a of articles) {
        if (a.slug) addUrl(`/resources/${a.slug}`, a.updated_at || today, '0.7');
      }
      for (const g of BUILT_IN_GUIDES) {
        if (g.slug) addUrl(`/resources/${g.slug}`, g.publishedAt || today, '0.8');
      }
      const urls = Array.from(urlMap.values());
      const xml =
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        urls
          .map((u) => `  <url><loc>${escapeXml(u.loc)}</loc><lastmod>${escapeXml(u.lastmod)}</lastmod><priority>${u.priority}</priority></url>`)
          .join('\n') +
        `\n</urlset>`;
      res.type('application/xml').send(xml);
    } catch {
      res.status(500).type('text/plain').send('Error generating sitemap');
    }
  });

  // Dynamic Web App Manifest reflecting Super Admin PWA settings (falls back cleanly if DB unavailable)
  app.get('/manifest.webmanifest', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    let cfg: any = null;
    if (isDatabaseConfigured()) {
      try {
        await ensureNeonReady();
        cfg = await dbQueryOne<any>(
          `SELECT brand_name, pwa_app_name, pwa_short_name, pwa_description, pwa_theme_color, pwa_background_color
           FROM public_site_config WHERE id = 'default'`
        );
      } catch {
        cfg = null;
      }
    }
    const appName = String(cfg?.pwa_app_name || cfg?.brand_name || 'KRR Global').trim().slice(0, 60);
    const shortName = String(cfg?.pwa_short_name || 'KRR Global').trim().slice(0, 12);
    const description = String(
      cfg?.pwa_description ||
        'Unified multi-school academic administration, bursary ledger, QR report card verification, and institutional governance platform.'
    ).trim();
    const themeColor = /^#[0-9a-f]{6}$/i.test(String(cfg?.pwa_theme_color || '')) ? cfg.pwa_theme_color : '#0f172a';
    const backgroundColor = /^#[0-9a-f]{6}$/i.test(String(cfg?.pwa_background_color || '')) ? cfg.pwa_background_color : '#0f172a';

    res.type('application/manifest+json').json({
      id: '/',
      name: `${appName} — School Management`,
      short_name: shortName,
      description,
      start_url: '/',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait-primary',
      theme_color: themeColor,
      background_color: backgroundColor,
      prefer_related_applications: false,
      categories: ['education', 'productivity', 'business'],
      icons: [
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
      shortcuts: [
        { name: 'School Login', short_name: 'Login', url: '/login', icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }] },
        { name: 'Verify Report Card', short_name: 'Verify QR', url: '/verify', icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }] },
      ],
    });
  });

  // Mount versioned & primary API routers
  const apiRouter = express.Router();

  const healthHandler = async (_req: Request, res: Response) => {
    const configured = isDatabaseConfigured();
    try {
      await ensureNeonReady();
      await dbQueryOne('SELECT 1 as ok');
      const engine = getActiveEngine();
      const supa = getSupabaseCredentials();
      const cloud = getCloudinaryCredentials();
      const smtp = await resolveSmtpConfig();

      const domainCfg = await getResolvedDomainConfig().catch(() => null);

      res.json({
        status: 'ok',
        service: 'krr-global-smis',
        domain: domainCfg?.primaryDomain || 'https://krrglobal.online',
        apiBaseUrl: domainCfg?.effectiveApiBaseUrl || domainCfg?.apiBaseUrl || '/api',
        database: {
          engine,
          configured: true,
          connected: true,
        },
        storage: {
          supabaseConfigured: supa.configured,
          cloudinaryConfigured: cloud.configured,
        },
        smtp: {
          configured: smtp.configured,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      res.status(503).json({
        status: configured ? 'unhealthy' : 'database_not_configured',
        service: 'krr-global-smis',
        code: err?.code || (configured ? 'DATABASE_UNAVAILABLE' : 'DATABASE_URL_REQUIRED'),
        error: err?.message || getLastDatabaseError() || 'Neon PostgreSQL connection failed',
        database: {
          engine: 'neon_postgres',
          configured,
          connected: false,
        },
        storage: {
          supabaseConfigured: getSupabaseCredentials().configured,
          cloudinaryConfigured: getCloudinaryCredentials().configured,
        },
        timestamp: new Date().toISOString(),
      });
    }
  };

  apiRouter.get('/health', healthHandler);
  apiRouter.get('/healthz', healthHandler);

  // Prevent CDN/browser caching on all API endpoints so live Super Admin edits reflect immediately
  apiRouter.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Ensure Neon PostgreSQL is connected & seeded (auto-retries transient serverless cold starts)
  apiRouter.use(async (req, res, next) => {
    if (req.path === '/health' || req.path === '/healthz') return next();
    if (req.path === '/public/system-guide.pdf') {
      await ensureNeonReady().catch(() => null);
      return next();
    }
    try {
      await ensureNeonReady();
      next();
    } catch (err: any) {
      console.error(`[API DB GUARD ${req.method} ${req.originalUrl}]`, err?.message || err);
      res.status(503).json({
        error: err?.message || 'Neon PostgreSQL database is unavailable. Verify DATABASE_URL in Vercel/Netlify environment variables.',
        code: err?.code || 'DATABASE_UNAVAILABLE',
      });
    }
  });

  // Enforce tenant subscription active status globally before protected tenant routes
  apiRouter.use(enforceActiveSubscriptionMiddleware);

  apiRouter.use(buildCoreRouter());
  apiRouter.use(buildDeveloperMarketplaceRouter());
  apiRouter.use(buildParentServicesRouter());
  apiRouter.use(buildReportCardsRouter());
  apiRouter.use(buildAcademicEngineRouter());
  apiRouter.use(buildInfrastructureRouter());
  apiRouter.use(buildDomainsRouter());
  apiRouter.use(buildOperationsRouter());
  apiRouter.use(buildWhatsappRouter());
  apiRouter.use(buildEducationRouter());
  apiRouter.use(buildTeachersRouter());
  apiRouter.use(buildVirtualClassroomRouter());
  apiRouter.use(buildStudyAndAiRouter());
  apiRouter.use(buildProgressionAndHonoursRouter());

  app.use('/api/v1', apiRouter);
  app.use('/api', apiRouter);

  if (process.env.VERCEL !== '1' && isDatabaseInitialized()) {
    startReminderScheduler();
  }

  // API 404 fallback (prevent HTML fallback on missing /api routes)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // JSON error handler for API routes
  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    console.error(`Server API error [${req.method} ${req.originalUrl}]:`, err?.stack || err?.message || err);
    const pgCode = err?.code || err?.cause?.code;
    if (pgCode === '42703') {
      return res.status(500).json({
        error: `Database schema update required (42703): ${err?.message || 'missing column'}. Redeploy or run database bootstrap and retry.`,
        code: '42703',
        detail: String(err?.detail || err?.hint || err?.message || ''),
      });
    }
    res.status(err?.status || 500).json({
      error: err?.message || 'Internal server error.',
      ...(pgCode ? { code: String(pgCode) } : {}),
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const isVercel = process.env.VERCEL === '1';
  const distDir = path.resolve(process.cwd(), 'dist');

  const publicHtmlPaths = [
    '/',
    '/features',
    '/pricing',
    '/resources',
    '/resources/:slug',
    '/about',
    '/contact',
    '/verify',
    '/privacy-policy',
    '/terms-of-service',
    '/cookie-policy',
    '/disclaimer',
    '/editorial-policy',
  ];

  if (!isProd && !isVercel) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (isVercel) {
    // On Vercel, static assets are served by CDN while public routes rewrite to /api/index.mjs
    app.get(publicHtmlPaths, async (req, res, next) => {
      try {
        const rendered = await renderPublicRouteHtml(req.path);
        if (rendered) {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          return res.send(rendered);
        }
        return next();
      } catch {
        return next();
      }
    });
  } else if (fs.existsSync(distDir)) {
    app.get(publicHtmlPaths, async (req, res, next) => {
      try {
        const rendered = await renderPublicRouteHtml(req.path);
        if (rendered) {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          return res.send(rendered);
        }
        return next();
      } catch {
        return next();
      }
    });
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (
            normalized.endsWith('/index.html') ||
            normalized.endsWith('/sw.js') ||
            normalized.endsWith('/registerSW.js') ||
            normalized.endsWith('/version.json') ||
            normalized.endsWith('/manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            if (normalized.endsWith('/sw.js')) {
              res.setHeader('Service-Worker-Allowed', '/');
            }
          } else if (
            normalized.includes('/assets/') &&
            !normalized.includes('/assets/images/')
          ) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', async (req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      try {
        const rendered = await renderPublicRouteHtml(req.path);
        if (rendered) {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          return res.send(rendered);
        }
      } catch {
        // fall through to static SPA shell
      }
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

export async function getInitializedApp(): Promise<express.Express> {
  if (!appPromise) {
    appPromise = createApp().catch((err) => {
      // Never cache a permanently rejected cold-start promise
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}

// Start server when run directly (ignored under Vercel serverless or when START_SERVER=false)
const isMainModule = (() => {
  if (process.env.VERCEL === '1' || process.env.START_SERVER === 'false') return false;
  if (!process.argv[1]) return false;
  try {
    const metaUrl = typeof import.meta !== 'undefined' && import.meta?.url ? import.meta.url : '';
    if (!metaUrl) return false;
    return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(metaUrl));
  } catch {
    return false;
  }
})();
if (isMainModule) {
  const portFlagIdx = process.argv.indexOf('--port');
  const hostFlagIdx = process.argv.indexOf('--host');
  const cliPort = portFlagIdx !== -1 ? Number(process.argv[portFlagIdx + 1]) : NaN;
  const cliHost = hostFlagIdx !== -1 ? process.argv[hostFlagIdx + 1] : undefined;
  const PORT = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT) || 3000;
  const HOST = cliHost || process.env.HOST || '0.0.0.0';
  getInitializedApp()
    .then((app) => {
      const server = http.createServer(app);
      attachVcWebSocketServer(server);
      server.listen(PORT, HOST, () => {
        console.log(`KRR Global SMIS server listening on http://${HOST}:${PORT} (engine=${getActiveEngine()}, ws=/api/vc-ws)`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
