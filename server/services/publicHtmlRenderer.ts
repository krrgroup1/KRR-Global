import fs from 'node:fs';
import path from 'node:path';
import { dbQueryAll, dbQueryOne, isDatabaseConfigured } from '../db.ts';
import { getResolvedDomainConfig } from './domainConfigService.ts';
import {
  ABOUT_SECTIONS,
  ABOUT_VALUES,
  BUILT_IN_GUIDES,
  CONTACT_HELP_TOPICS,
  CONTACT_RESPONSE_TIPS,
  FEATURES_FAQS,
  FEATURES_SEO_SECTIONS,
  HOME_EDITORIAL_PILLARS,
  PRICING_FAQS,
  PRICING_INCLUDED,
  PRICING_SEO_STEPS,
  VERIFY_CONFIRMS,
  VERIFY_FAQS,
  VERIFY_STEPS,
  VERIFY_TROUBLESHOOTING,
} from '../../src/components/public/publicSeoContent.ts';

const LEGAL_SLUGS = new Set([
  'privacy-policy',
  'terms-of-service',
  'cookie-policy',
  'disclaimer',
  'editorial-policy',
]);

// Routes where publisher content is substantial and AdSense script may safely load.
// Excluded: /pricing (checkout), /verify (utility tool), /login, legal policies, and all portals.
const AD_ELIGIBLE_ROUTES = new Set([
  'home',
  'features',
  'resources',
  'article',
  'about',
  'contact',
]);

type PublicRouteKind =
  | 'home'
  | 'features'
  | 'pricing'
  | 'resources'
  | 'article'
  | 'about'
  | 'contact'
  | 'verify'
  | 'legal';

interface SiteMetaRow {
  brand_name: string | null;
  tagline: string | null;
  seo_title: string | null;
  seo_description: string | null;
  hero_title: string | null;
  hero_subtitle: string | null;
  support_email: string | null;
  headquarters_address: string | null;
  footer_text: string | null;
  adsense_enabled: number | null;
  adsense_publisher_id: string | null;
}

interface PageRow {
  slug: string;
  title: string;
  meta_description: string | null;
  body_markdown: string | null;
  updated_at: string | null;
}

interface ArticleRow {
  slug: string;
  title: string;
  category: string;
  summary: string | null;
  content_body: string;
  author_name: string | null;
  read_minutes: number | null;
  cover_image_url: string | null;
  published_at: string | null;
}

function esc(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineMarkdown(text: string): string {
  // Escape HTML first, then apply safe inline formatting (**bold**, `code`)
  let out = esc(text);
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  return out;
}

function markdownToSafeHtml(markdown: string): string {
  const blocks = String(markdown || '').split(/\n{2,}/);
  const parts: string[] = [];

  for (const rawBlock of blocks) {
    const trimmed = rawBlock.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('## ')) {
      parts.push(`<h2>${esc(trimmed.slice(3).trim())}</h2>`);
      continue;
    }
    if (trimmed.startsWith('### ')) {
      parts.push(`<h3>${esc(trimmed.slice(4).trim())}</h3>`);
      continue;
    }
    if (trimmed.startsWith('> ')) {
      const quoteLines = trimmed
        .split('\n')
        .map((l) => l.replace(/^>\s?/, '').trim())
        .filter(Boolean);
      parts.push(
        `<blockquote style="border-left:3px solid #cbd5e1;padding-left:14px;color:#334155;">${quoteLines
          .map((l) => `<p>${renderInlineMarkdown(l)}</p>`)
          .join('')}</blockquote>`
      );
      continue;
    }

    const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);

    // Pipe tables: | A | B |
    if (lines.length >= 2 && lines.every((l) => l.startsWith('|') && l.endsWith('|'))) {
      const parseRow = (line: string) =>
        line
          .slice(1, -1)
          .split('|')
          .map((cell) => cell.trim());
      const rows = lines
        .filter((l) => !/^\|[\s\-:|]+\|$/.test(l))
        .map(parseRow);
      if (rows.length > 0) {
        const headCells = rows[0]
          .map((c) => `<th style="text-align:left;border:1px solid #cbd5e1;padding:8px;">${esc(c)}</th>`)
          .join('');
        const bodyRows = rows
          .slice(1)
          .map(
            (r) =>
              `<tr>${r
                .map((c) => `<td style="border:1px solid #e2e8f0;padding:8px;">${renderInlineMarkdown(c)}</td>`)
                .join('')}</tr>`
          )
          .join('');
        parts.push(
          `<table style="border-collapse:collapse;width:100%;margin:12px 0;"><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table>`
        );
        continue;
      }
    }

    if (lines.length > 0 && lines.every((l) => l.startsWith('- '))) {
      parts.push(`<ul>${lines.map((l) => `<li>${renderInlineMarkdown(l.slice(2))}</li>`).join('')}</ul>`);
      continue;
    }

    if (lines.length > 0 && lines.every((l) => /^\d+\.\s+/.test(l))) {
      parts.push(
        `<ol>${lines.map((l) => `<li>${renderInlineMarkdown(l.replace(/^\d+\.\s+/, ''))}</li>`).join('')}</ol>`
      );
      continue;
    }

    parts.push(`<p>${lines.map(renderInlineMarkdown).join('<br />')}</p>`);
  }

  return parts.join('\n');
}

function classifyPublicRoute(reqPath: string): { kind: PublicRouteKind; slug?: string } | null {
  const clean = (reqPath.split('?')[0] || '/').replace(/\/+$/, '') || '/';

  // Never touch API routes, login, or static files
  if (
    clean.startsWith('/api/') ||
    clean === '/api' ||
    clean === '/login' ||
    /\.(js|mjs|css|map|png|jpe?g|webp|svg|ico|json|txt|xml|webmanifest|woff2?)$/i.test(clean)
  ) {
    return null;
  }

  if (clean === '/') return { kind: 'home' };
  if (clean === '/features') return { kind: 'features' };
  if (clean === '/pricing') return { kind: 'pricing' };
  if (clean === '/resources') return { kind: 'resources' };
  if (clean.startsWith('/resources/')) {
    const slug = decodeURIComponent(clean.slice('/resources/'.length)).trim();
    if (!slug || slug.includes('/')) return null;
    return { kind: 'article', slug };
  }
  if (clean === '/about') return { kind: 'about' };
  if (clean === '/contact') return { kind: 'contact' };
  if (clean === '/verify') return { kind: 'verify' };

  const maybeLegal = clean.slice(1);
  if (LEGAL_SLUGS.has(maybeLegal)) return { kind: 'legal', slug: maybeLegal };

  return null;
}

function loadDistTemplate(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'dist', 'index.html'),
    path.resolve(process.cwd(), 'index.html'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return fs.readFileSync(candidate, 'utf8');
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

function replaceMetaTag(html: string, regex: RegExp, replacement: string): string {
  if (regex.test(html)) {
    return html.replace(regex, replacement);
  }
  return html.replace('</head>', `  ${replacement}\n  </head>`);
}

function normalizePublisherId(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^ca-pub-\d{10,20}$/i.test(trimmed)) return trimmed.toLowerCase();
  if (/^pub-\d{10,20}$/i.test(trimmed)) return `ca-${trimmed.toLowerCase()}`;
  return '';
}

function buildNavAndFooter(brandName: string, domain: string, supportEmail: string, bodyHtml: string): string {
  return `<div style="max-width:960px;margin:0 auto;padding:24px 20px;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;line-height:1.65;">
  <header style="border-bottom:1px solid #e2e8f0;padding-bottom:16px;margin-bottom:28px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
    <a href="/" style="font-size:20px;font-weight:800;color:#0f172a;text-decoration:none;">${esc(brandName)}</a>
    <nav aria-label="Primary navigation" style="display:flex;flex-wrap:wrap;gap:16px;font-size:15px;">
      <a href="/features" style="color:#1e3a8a;text-decoration:none;">Features</a>
      <a href="/pricing" style="color:#1e3a8a;text-decoration:none;">Pricing</a>
      <a href="/resources" style="color:#1e3a8a;text-decoration:none;">Guides &amp; Articles</a>
      <a href="/verify" style="color:#1e3a8a;text-decoration:none;">Verify Report</a>
      <a href="/about" style="color:#1e3a8a;text-decoration:none;">About Us</a>
      <a href="/contact" style="color:#1e3a8a;text-decoration:none;">Contact</a>
    </nav>
  </header>
  <main>
${bodyHtml}
  </main>
  <footer style="border-top:1px solid #e2e8f0;margin-top:48px;padding-top:20px;font-size:14px;color:#475569;">
    <p><strong>${esc(brandName)}</strong> — ${esc(domain)}${supportEmail ? ` · Contact: ${esc(supportEmail)}` : ''}</p>
    <p style="display:flex;flex-wrap:wrap;gap:14px;">
      <a href="/about">About Us</a>
      <a href="/contact">Contact &amp; Help</a>
      <a href="/editorial-policy">Editorial Policy</a>
      <a href="/privacy-policy">Privacy Policy</a>
      <a href="/terms-of-service">Terms of Service</a>
      <a href="/cookie-policy">Cookie Policy</a>
      <a href="/disclaimer">Disclaimer</a>
    </p>
  </footer>
</div>`;
}

export async function renderPublicRouteHtml(
  reqPath: string,
  templateOverride?: string
): Promise<string | null> {
  const route = classifyPublicRoute(reqPath);
  if (!route) return null;

  const template = templateOverride || loadDistTemplate();
  if (!template) return null;

  let domain = 'https://krrglobal.online';
  let site: SiteMetaRow | null = null;
  let dbPages: PageRow[] = [];
  let dbArticles: ArticleRow[] = [];

  if (isDatabaseConfigured()) {
    try {
      const resolved = await getResolvedDomainConfig(false);
      if (resolved?.primaryDomain) domain = resolved.primaryDomain.replace(/\/$/, '');
    } catch {
      // keep default domain
    }
    try {
      site = await dbQueryOne<SiteMetaRow>(
        `SELECT brand_name, tagline, seo_title, seo_description, hero_title, hero_subtitle,
                support_email, headquarters_address, footer_text, adsense_enabled, adsense_publisher_id
         FROM public_site_config WHERE id = 'default'`
      );
      dbPages = await dbQueryAll<PageRow>(
        `SELECT slug, title, meta_description, body_markdown, updated_at
         FROM public_pages WHERE is_published = 1`
      );
      dbArticles = await dbQueryAll<ArticleRow>(
        `SELECT slug, title, category, summary, content_body, author_name, read_minutes, cover_image_url, published_at
         FROM public_articles WHERE is_published = 1 ORDER BY published_at DESC`
      );
    } catch {
      // gracefully render built-in content if DB is unavailable during cold start
    }
  }

  const brandName = site?.brand_name?.trim() || 'KRR Global';
  const supportEmail = site?.support_email?.trim() || 'kreboya603@gmail.com';
  const pageBySlug = new Map(dbPages.map((p) => [p.slug, p]));

  // Merge live DB articles with built-in guides (DB wins on slug match)
  const mergedArticlesMap = new Map<string, ArticleRow>();
  for (const a of dbArticles) {
    if (a?.slug) mergedArticlesMap.set(a.slug, a);
  }
  for (const g of BUILT_IN_GUIDES) {
    if (!mergedArticlesMap.has(g.slug)) {
      mergedArticlesMap.set(g.slug, {
        slug: g.slug,
        title: g.title,
        category: g.category,
        summary: g.summary,
        content_body: g.contentBody,
        author_name: g.authorName,
        read_minutes: g.readMinutes,
        cover_image_url: g.coverImageUrl,
        published_at: g.publishedAt,
      });
    }
  }
  const allArticles = Array.from(mergedArticlesMap.values()).sort(
    (a, b) => new Date(b.published_at || 0).getTime() - new Date(a.published_at || 0).getTime()
  );

  let title = site?.seo_title?.trim() || `${brandName} – School Management System & Practical Guides`;
  let description =
    site?.seo_description?.trim() ||
    'Practical school management guides and cloud software for Nursery, Primary, and Secondary schools—report cards, fees, attendance, and online classrooms.';
  let canonicalPath = '/';
  let bodyHtml = '';

  if (route.kind === 'home') {
    const heroTitle =
      site?.hero_title?.trim() || 'Simple School Management for Nursery, Primary & Secondary';
    const heroSubtitle =
      site?.hero_subtitle?.trim() ||
      'Manage attendance, marks, report cards, fees, and live online classrooms in one clear place—plus free practical guides for school offices, teachers, and parents.';
    const guideLinks = allArticles
      .slice(0, 8)
      .map(
        (a) =>
          `<article style="margin-bottom:20px;">
            <h3><a href="/resources/${esc(a.slug)}" style="color:#1e3a8a;text-decoration:none;">${esc(a.title)}</a></h3>
            <p style="font-size:13px;color:#475569;margin:2px 0;">${esc(a.category)} · ${a.read_minutes || 6} min read</p>
            <p>${esc(a.summary || '')}</p>
          </article>`
      )
      .join('\n');
    const pillarHtml = HOME_EDITORIAL_PILLARS.map(
      (p) => `<div><h3>${esc(p.title)}</h3><p>${esc(p.body)}</p></div>`
    ).join('\n');

    bodyHtml = `
      <section>
        <h1>${esc(heroTitle)}</h1>
        <p>${esc(heroSubtitle)}</p>
      </section>
      <section>
        <h2>Everything Your School Needs in One Simple Place</h2>
        <ul>
          <li><strong>Nursery, Primary &amp; Secondary:</strong> Keep classes, attendance, student marks, promotions, and report cards linked cleanly.</li>
          <li><strong>Fees &amp; Mobile Money Receipts:</strong> Record cash, bank, MTN Mobile Money, and Orange Money payments with clear receipt history.</li>
          <li><strong>Live Online Classroom:</strong> Start live video lessons with a full-size digital whiteboard, local recording, and student peer study rooms.</li>
        </ul>
      </section>
      <section>
        <h2>Practical Guides for School Offices, Teachers &amp; Parents</h2>
        ${pillarHtml}
        ${guideLinks}
        <p><a href="/resources">Browse all ${allArticles.length} practical guides →</a></p>
      </section>`;
  } else if (route.kind === 'features') {
    canonicalPath = '/features';
    const pg = pageBySlug.get('features');
    title = `${pg?.title || 'Platform Features'} | ${brandName}`;
    description =
      pg?.meta_description ||
      'Plain-language overview of features for Nursery, Primary, and Secondary schools: report cards, fee ledgers, attendance, and online classrooms.';
    const secHtml = FEATURES_SEO_SECTIONS.map(
      (s) =>
        `<section><h2>${esc(s.title)}</h2><p>${esc(s.body)}</p>${
          s.points ? `<ul>${s.points.map((pt) => `<li>${esc(pt)}</li>`).join('')}</ul>` : ''
        }</section>`
    ).join('\n');
    const faqHtml = FEATURES_FAQS.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('\n');
    bodyHtml = `<h1>${esc(pg?.title || 'School Features in Plain Language')}</h1>
      ${pg?.body_markdown ? markdownToSafeHtml(pg.body_markdown) : ''}
      ${secHtml}
      <section><h2>Common Questions</h2>${faqHtml}</section>`;
  } else if (route.kind === 'pricing') {
    canonicalPath = '/pricing';
    title = `School Plans & Pricing | ${brandName}`;
    description =
      'Clear monthly and annual school plans payable via MTN Mobile Money or Orange Money, with no hidden per-parent or report-card export charges.';
    const stepsHtml = PRICING_SEO_STEPS.map(
      (s) => `<li><strong>${esc(s.title)}:</strong> ${esc(s.desc)}</li>`
    ).join('');
    const includedHtml = PRICING_INCLUDED.map((i) => `<li>${esc(i)}</li>`).join('');
    const faqHtml = PRICING_FAQS.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('\n');
    bodyHtml = `<h1>School Plans &amp; Pricing</h1>
      <p>Choose a plan suited to your school size and pay directly with MTN Mobile Money or Orange Money.</p>
      <section><h2>How Subscription Works</h2><ol>${stepsHtml}</ol></section>
      <section><h2>Included in Every Plan</h2><ul>${includedHtml}</ul></section>
      <section><h2>Pricing Questions</h2>${faqHtml}</section>`;
  } else if (route.kind === 'resources') {
    canonicalPath = '/resources';
    title = `Guides & Articles for School Offices | ${brandName}`;
    description =
      'Free, practical guides on report card checks, mobile money fee reconciliation, live online teaching, parent notices, exam prep, and student record safety.';
    const listHtml = allArticles
      .map(
        (a) =>
          `<article style="border-bottom:1px solid #e2e8f0;padding-bottom:16px;margin-bottom:16px;">
            <p style="font-size:12px;color:#1e3a8a;text-transform:uppercase;margin:0 0 4px;">${esc(a.category)} · ${a.read_minutes || 6} min read</p>
            <h2 style="margin:0 0 6px;"><a href="/resources/${esc(a.slug)}" style="color:#0f172a;text-decoration:none;">${esc(a.title)}</a></h2>
            <p style="margin:0 0 6px;">${esc(a.summary || '')}</p>
            <p style="font-size:13px;color:#64748b;margin:0;">By ${esc(a.author_name || `${brandName} Team`)}</p>
          </article>`
      )
      .join('\n');
    bodyHtml = `<h1>Guides &amp; Articles for School Leaders, Teachers &amp; Parents</h1>
      <p>Plain-language, original checklists and worked examples written around real school-office routines.</p>
      ${listHtml}`;
  } else if (route.kind === 'article' && route.slug) {
    canonicalPath = `/resources/${route.slug}`;
    const art = allArticles.find((a) => a.slug === route.slug);
    if (!art) {
      title = `Guide Not Found | ${brandName}`;
      description = 'Browse all practical school administration guides in our resource center.';
      bodyHtml = `<h1>Guide Not Found</h1><p>This guide could not be found. <a href="/resources">Browse all practical guides</a>.</p>`;
    } else {
      title = `${art.title} | ${brandName}`;
      description = art.summary || title;
      const pubDate = art.published_at ? new Date(art.published_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
      const related = allArticles
        .filter((a) => a.slug !== art.slug)
        .slice(0, 4)
        .map((r) => `<li><a href="/resources/${esc(r.slug)}">${esc(r.title)}</a></li>`)
        .join('');
      bodyHtml = `<article>
        <p style="font-size:13px;color:#1e3a8a;text-transform:uppercase;">${esc(art.category)} · ${art.read_minutes || 6} min read</p>
        <h1>${esc(art.title)}</h1>
        <p style="font-size:14px;color:#475569;">By ${esc(art.author_name || `${brandName} Team`)}${pubDate ? ` · Published ${esc(pubDate)}` : ''}</p>
        ${markdownToSafeHtml(art.content_body)}
      </article>
      <section style="margin-top:32px;"><h2>More Practical Guides</h2><ul>${related}</ul></section>`;
    }
  } else if (route.kind === 'about') {
    canonicalPath = '/about';
    const pg = pageBySlug.get('about');
    title = `${pg?.title || `About ${brandName}`} | ${brandName}`;
    description =
      pg?.meta_description ||
      `Learn how ${brandName} builds calm school management software and free plain-language guides for Nursery, Primary, and Secondary schools.`;
    const secHtml = ABOUT_SECTIONS.map(
      (s) => `<section><h2>${esc(s.title)}</h2><p>${esc(s.body)}</p></section>`
    ).join('\n');
    const valHtml = ABOUT_VALUES.map(
      (v) => `<li><strong>${esc(v.title)}:</strong> ${esc(v.desc)}</li>`
    ).join('');
    bodyHtml = `<h1>${esc(pg?.title || `About ${brandName}`)}</h1>
      ${pg?.body_markdown ? markdownToSafeHtml(pg.body_markdown) : ''}
      ${secHtml}
      <section><h2>What We Care About Most</h2><ul>${valHtml}</ul></section>`;
  } else if (route.kind === 'contact') {
    canonicalPath = '/contact';
    const pg = pageBySlug.get('contact');
    title = `${pg?.title || `Contact ${brandName}`} | ${brandName}`;
    description =
      pg?.meta_description ||
      `Contact ${brandName} for school onboarding, payment confirmation, editorial corrections, or technical help.`;
    const tipsHtml = CONTACT_RESPONSE_TIPS.map((t) => `<li>${esc(t)}</li>`).join('');
    const topicsHtml = CONTACT_HELP_TOPICS.map(
      (t) => `<h3>${esc(t.title)}</h3><p>${esc(t.answer)}</p>`
    ).join('\n');
    bodyHtml = `<h1>${esc(pg?.title || `Contact ${brandName}`)}</h1>
      ${pg?.body_markdown ? markdownToSafeHtml(pg.body_markdown) : ''}
      <section><h2>Helpful Details to Include</h2><ul>${tipsHtml}</ul></section>
      <section><h2>Quick Answers</h2>${topicsHtml}</section>`;
  } else if (route.kind === 'verify') {
    canonicalPath = '/verify';
    title = `Verify Report Card or Fee Receipt | ${brandName}`;
    description =
      'Check the authenticity of a printed report card or tuition receipt issued on KRR Global by scanning the QR code or entering the verification code.';
    const stepsHtml = VERIFY_STEPS.map(
      (s) => `<li><strong>${esc(s.title)}:</strong> ${esc(s.desc)}</li>`
    ).join('');
    const confirmsHtml = VERIFY_CONFIRMS.map((c) => `<li>${esc(c)}</li>`).join('');
    const fixHtml = VERIFY_TROUBLESHOOTING.map(
      (r) => `<li><strong>${esc(r.issue)}:</strong> ${esc(r.fix)}</li>`
    ).join('');
    const faqHtml = VERIFY_FAQS.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('\n');
    bodyHtml = `<h1>Verify a Report Card or Fee Receipt</h1>
      <p>Use the interactive checker to scan a QR square or enter the code printed beneath it.</p>
      <section><h2>How It Works</h2><ol>${stepsHtml}</ol></section>
      <section><h2>What Verification Confirms</h2><ul>${confirmsHtml}</ul></section>
      <section><h2>Troubleshooting</h2><ul>${fixHtml}</ul></section>
      <section><h2>Questions About Verification</h2>${faqHtml}</section>`;
  } else if (route.kind === 'legal' && route.slug) {
    canonicalPath = `/${route.slug}`;
    const pg = pageBySlug.get(route.slug);
    const fallbackTitle = route.slug
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    title = `${pg?.title || fallbackTitle} | ${brandName}`;
    description = pg?.meta_description || `${fallbackTitle} for ${brandName}.`;
    bodyHtml = `<h1>${esc(pg?.title || fallbackTitle)}</h1>
      ${pg?.body_markdown ? markdownToSafeHtml(pg.body_markdown) : `<p>Please visit <a href="/contact">Contact Us</a> for policy questions.</p>`}`;
  }

  const canonicalUrl = `${domain}${canonicalPath}`;
  let out = template;
  out = replaceMetaTag(out, /<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`);
  out = replaceMetaTag(
    out,
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${esc(description)}" />`
  );
  out = replaceMetaTag(
    out,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${esc(canonicalUrl)}" />`
  );
  out = replaceMetaTag(
    out,
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${esc(title)}" />`
  );
  out = replaceMetaTag(
    out,
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${esc(description)}" />`
  );
  out = replaceMetaTag(
    out,
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${esc(canonicalUrl)}" />`
  );
  out = replaceMetaTag(
    out,
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${esc(title)}" />`
  );
  out = replaceMetaTag(
    out,
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${esc(description)}" />`
  );

  // Route-scoped AdSense script: ONLY on content-rich editorial routes (never pricing, verify, login, legal, or portals)
  const pubId = normalizePublisherId(site?.adsense_publisher_id || 'ca-pub-7227721489757915');
  const allowAdsHere =
    AD_ELIGIBLE_ROUTES.has(route.kind) &&
    site?.adsense_enabled !== 0 &&
    Boolean(pubId) &&
    !(route.kind === 'article' && !allArticles.some((a) => a.slug === route.slug));

  if (allowAdsHere) {
    const adScript = `<script id="krr-google-adsense-script" async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(pubId)}" crossorigin="anonymous"></script>`;
    out = out.replace('</head>', `    ${adScript}\n  </head>`);
  }

  // Inject real semantic HTML inside #root (replaced seamlessly by React when hydrated)
  const rootHtml = buildNavAndFooter(brandName, domain, supportEmail, bodyHtml);
  out = out.replace(/<div id="root">[\s\S]*?<\/div>/i, `<div id="root">\n${rootHtml}\n    </div>`);

  return out;
}
