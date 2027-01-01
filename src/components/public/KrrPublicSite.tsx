import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiClient, downloadPdfFromApi, setConfiguredSiteDomain } from '../../services/api/apiClient.ts';
import {
  ShieldCheck,
  Building2,
  CreditCard,
  ArrowRight,
  Check,
  Smartphone,
  Mail,
  Phone,
  MapPin,
  FileText,
  Lock,
  Layers,
  Globe,
  X,
  CheckCircle2,
  AlertCircle,
  Clock,
  ChevronLeft,
  ChevronDown,
  Menu,
  Users,
  Search,
  HelpCircle,
  QrCode,
  Laptop,
} from 'lucide-react';
import { ParentRegistrationModal } from '../auth/ParentRegistrationModal.tsx';
import { PWAInstallButton } from '../common/PWAInstallButton.tsx';
import { ReportCardQrScanner } from '../common/ReportCardQrScanner.tsx';
import { QrCodeSvg } from '../common/QrCodeSvg.tsx';
import { TextSizeControl } from '../common/TextSizeControl.tsx';
import {
  BUILT_IN_GUIDES,
  HOME_EDITORIAL_PILLARS,
  FEATURES_SEO_SECTIONS,
  FEATURES_FAQS,
  PRICING_SEO_STEPS,
  PRICING_INCLUDED,
  PRICING_FAQS,
  VERIFY_STEPS,
  VERIFY_CONFIRMS,
  VERIFY_TROUBLESHOOTING,
  VERIFY_FAQS,
  ABOUT_SECTIONS,
  ABOUT_VALUES,
  CONTACT_RESPONSE_TIPS,
  CONTACT_HELP_TOPICS,
} from './publicSeoContent.ts';

const PUBLIC_FAQS: Array<{ q: string; a: string }> = [
  {
    q: 'Who can export official PDF and Word report cards?',
    a: 'By default, Principals, Vice Principals, School Secretaries, Examination Officers, Academic Coordinators, and Heads of Department can export PDF and Word (.docx) report cards. Super Administrators can add or revoke export rights for any role and toggle draft exports or audit logging inside Report Card Studio.',
  },
  {
    q: 'Does KRR Global support both Anglophone and Francophone schools?',
    a: 'Yes. One unified academic engine supports Anglophone General and Technical Education alongside Francophone General and Technical Education, including sequences, terms, coefficients, competency remarks, and bilingual report card layouts.',
  },
  {
    q: 'How does duty-post portal routing work after login?',
    a: 'Every institutional role—including Principal, Vice Principal, Bursar, Secretary, HOD, Exam Officer, Academic Coordinator, Discipline Master, Security Supervisor, Welfare Officer, Librarian, School Nurse, Guidance Counselor, Storekeeper, Lab Technician, Boarding Master, Sports Coordinator, Transport Officer, Cafeteria Manager, ICT Officer, Teacher, Student, and Parent—is routed automatically to its dedicated portal. Any additional custom role created by the Super Admin automatically opens a dynamic workspace tailored to its assigned permissions.',
  },
  {
    q: 'Are student, parent, or staff dashboards completely free of advertisements?',
    a: 'Yes. Login screens, password-reset screens, account activation pages, error screens, and every logged-in school workspace remain completely free of advertising so staff, students, and families can focus on school work without distractions.',
  },
  {
    q: 'How do schools pay for KRR Global subscriptions?',
    a: 'Schools subscribe monthly or annually via MTN Mobile Money (MoMo), Orange Money (OM), or any additional payment channel enabled by the Super Admin. Access activates once the submitted transaction reference is verified.',
  },
  {
    q: 'Can KRR Global be installed on mobile phones and laptops?',
    a: 'Yes. KRR Global is a Progressive Web App (PWA) with a standalone manifest, crisp icons, and offline shell caching. Tap Install App to install directly on Android, iPhone/iPad (Safari), Windows, macOS, Chromebook, or Firefox.',
  },
  {
    q: 'How can parents or employers verify a printed report card or tuition receipt?',
    a: 'Open the public Verify QR page, point your device camera at the QR code on the official document, or upload a screenshot/photo. The scanner checks the live institutional database to confirm authenticity and official approval status.',
  },
];

interface SiteConfig {
  brandName: string;
  tagline: string;
  domain: string;
  websiteUrl?: string;
  footerText?: string;
  loginFooterText?: string;
  footerLinks?: Array<{ label: string; url: string }>;
  supportEmail: string;
  supportPhone: string;
  headquartersAddress: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  adsenseEnabled: boolean;
  adsensePublisherId: string;
  heroTitle: string;
  heroSubtitle: string;
  heroCtaLabel: string;
  contactFormSmtpReady?: boolean;
  pwaAppName?: string;
  pwaShortName?: string;
  pwaDescription?: string;
  pwaThemeColor?: string;
  pwaBackgroundColor?: string;
  pwaInstallBannerEnabled?: boolean;
  pwaDownloadTagline?: string;
}

interface PublicPage {
  slug: string;
  title: string;
  metaDescription: string;
  category: string;
  bodyMarkdown: string;
  updatedAt: string;
}

interface PublicArticle {
  id: string;
  slug: string;
  title: string;
  category: string;
  summary: string;
  contentBody: string;
  authorName: string;
  readMinutes: number;
  coverImageUrl: string;
  publishedAt: string;
}

interface SaasPlan {
  id: string;
  code: string;
  name: string;
  tagline: string;
  targetAudience: string;
  monthlyPrice: number;
  annualPrice: number;
  annualDurationDays?: number;
  currency: string;
  maxStudents: number;
  maxStaff: number;
  storageLimitGb: number;
  features: string[];
  isFeatured: boolean;
}

interface PaymentMethod {
  id: string;
  code: string;
  name: string;
  providerType: string;
  accountName: string;
  accountNumber: string;
  ussdCode: string;
  instructions: string;
  currency: string;
}

interface KrrPublicSiteProps {
  onOpenLogin: () => void;
  onOpenMarketplace?: () => void;
  onOpenPortalRoute?: (routeSlug: string) => void;
}

type PublicView =
  | 'home'
  | 'features'
  | 'pricing'
  | 'resources'
  | 'verify'
  | 'article'
  | 'about'
  | 'contact'
  | 'legal';

export const KrrPublicSite: React.FC<KrrPublicSiteProps> = ({
  onOpenLogin,
  onOpenMarketplace,
  onOpenPortalRoute,
}) => {
  const [siteConfig, setSiteConfig] = useState<SiteConfig>({
    brandName: 'KRR Global',
    tagline: 'Enterprise School Management & Academic Governance Platform',
    domain: 'https://krrglobal.online',
    supportEmail: 'kreboya603@gmail.com',
    supportPhone: '',
    headquartersAddress: 'KRR Global Education Technology Center, Yaounde & Douala',
    seoTitle: 'KRR Global – Cloud School Management Information System (SMIS)',
    seoDescription:
      'Unified school administration, academic governance, bursary ledgers with MoMo & Orange Money billing, and cloud document management.',
    seoKeywords: 'KRR Global, SMIS, school management platform, school SaaS',
    adsenseEnabled: true,
    adsensePublisherId: 'ca-pub-7227721489757915',
    heroTitle: 'Unified School Governance & Academic Operations on One Cloud Platform',
    heroSubtitle:
      'Manage admissions, timetables, grading scales, staff payroll, bursary collections via MTN MoMo and Orange Money, and parent engagement with enterprise role-based access control.',
    heroCtaLabel: 'Subscribe Your School',
  });

  const [pages, setPages] = useState<PublicPage[]>([]);
  const [articles, setArticles] = useState<PublicArticle[]>([]);
  const [plans, setPlans] = useState<SaasPlan[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [plansError, setPlansError] = useState<string | null>(null);
  const [siteReloadTick, setSiteReloadTick] = useState(0);

  const [activeView, setActiveView] = useState<PublicView>('home');
  const [legalSlug, setLegalSlug] = useState<string>('privacy-policy');
  const [selectedArticleSlug, setSelectedArticleSlug] = useState<string | null>(null);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('annual');
  const [resourceSearch, setResourceSearch] = useState('');
  const [resourceCategory, setResourceCategory] = useState('All');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [guideBusy, setGuideBusy] = useState<'download' | 'preview' | null>(null);
  const [guideError, setGuideError] = useState<string | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const handleGuidePdf = async (inline: boolean) => {
    setGuideError(null);
    setGuideBusy(inline ? 'preview' : 'download');
    try {
      await downloadPdfFromApi('/public/system-guide.pdf', 'KRR-Global-Navigation-Guide.pdf', { inline });
    } catch (err: any) {
      setGuideError(err?.message || 'Unable to download the PDF guide right now. Please try again.');
    } finally {
      setGuideBusy(null);
    }
  };

  useEffect(() => {
    if (!moreMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMoreMenuOpen(false);
        setMobileNavOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [moreMenuOpen]);

  // SaaS Subscribe Modal
  const [checkoutPlan, setCheckoutPlan] = useState<SaasPlan | null>(null);
  const [showParentRegModal, setShowParentRegModal] = useState(false);
  const [subForm, setSubForm] = useState({
    schoolName: '',
    contactEmail: '',
    contactPhone: '',
    paymentMethodCode: 'momo',
    payerPhone: '',
    payerName: '',
    transactionRef: '',
    proofNotes: '',
  });
  const [subSubmitting, setSubSubmitting] = useState(false);
  const [subFeedback, setSubFeedback] = useState<{ ok: boolean; msg: string; refId?: string } | null>(null);

  // Contact Inquiry Form
  const [contactForm, setContactForm] = useState({
    fullName: '',
    email: '',
    schoolName: '',
    subject: '',
    message: '',
  });
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactFeedback, setContactFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;

    const applyPaymentMethods = (methods: PaymentMethod[]) => {
      setPaymentMethods(methods);
      if (methods.length > 0) {
        setSubForm((prev) => ({
          ...prev,
          paymentMethodCode: methods.some((pm: any) => pm.code === prev.paymentMethodCode)
            ? prev.paymentMethodCode
            : methods[0].code,
        }));
      }
    };

    const fetchPlansFallback = async (): Promise<boolean> => {
      try {
        const planRes = await apiClient.get('/public/plans');
        if (!active) return false;
        if (Array.isArray(planRes.paymentMethods) && planRes.paymentMethods.length > 0) {
          applyPaymentMethods(planRes.paymentMethods);
        }
        if (Array.isArray(planRes.plans)) {
          setPlans(planRes.plans);
          setPlansError(null);
          return planRes.plans.length > 0;
        }
      } catch (fallbackErr: any) {
        if (!active) return false;
        const msg = String(fallbackErr?.message || '').trim();
        if (msg) setPlansError(msg);
      }
      return false;
    };

    const fetchLivePublicSite = async (attempt = 0) => {
      if (inFlight && attempt === 0) return;
      inFlight = true;
      try {
        const res = await apiClient.get('/public/site');
        if (!active) return;
        if (res.siteConfig) {
          setSiteConfig(res.siteConfig);
          setConfiguredSiteDomain(
            res.siteConfig.domain,
            res.siteConfig.effectiveApiBaseUrl || res.siteConfig.apiBaseUrl
          );
        }
        if (Array.isArray(res.pages)) setPages(res.pages);
        if (Array.isArray(res.articles)) setArticles(res.articles);
        if (Array.isArray(res.paymentMethods)) {
          applyPaymentMethods(res.paymentMethods);
        }
        if (Array.isArray(res.plans) && res.plans.length > 0) {
          setPlans(res.plans);
          setPlansError(null);
        } else {
          // If /public/site returned empty plans, double-check the dedicated live Neon /public/plans endpoint
          const ok = await fetchPlansFallback();
          if (!ok && Array.isArray(res.plans)) {
            setPlans(res.plans);
          }
        }
      } catch (err: any) {
        if (!active) return;
        const ok = await fetchPlansFallback();
        if (!ok) {
          const msg = String(err?.message || 'Unable to load subscription plans from the live database.').trim();
          setPlansError(msg || 'Unable to load subscription plans from the live database.');
          if (attempt < 2 && active) {
            const delayMs = attempt === 0 ? 800 : 1800;
            retryTimer = setTimeout(() => {
              if (active) void fetchLivePublicSite(attempt + 1);
            }, delayMs);
          }
        }
      } finally {
        inFlight = false;
        if (active) setLoading(false);
      }
    };

    void fetchLivePublicSite(0);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void fetchLivePublicSite(0);
    };
    const onFocus = () => void fetchLivePublicSite(0);
    const onSiteUpdated = () => void fetchLivePublicSite(0);
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === 'krr_cms_updated_at') void fetchLivePublicSite(0);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('krr-public-site-updated', onSiteUpdated);
    window.addEventListener('storage', onStorage);

    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('krr-public-site-updated', onSiteUpdated);
      window.removeEventListener('storage', onStorage);
    };
  }, [siteReloadTick]);

  // Sync browser URL path to public sections cleanly
  useEffect(() => {
    const syncFromPath = () => {
      const p = window.location.pathname.replace(/\/+$/, '') || '/';
      if (p === '/login') {
        onOpenLogin();
        return;
      }
      if (['/developer', '/developers', '/marketplace'].includes(p) && onOpenMarketplace) {
        onOpenMarketplace();
        return;
      }
      if (p === '/features') setActiveView('features');
      else if (p === '/pricing') setActiveView('pricing');
      else if (p === '/resources') setActiveView('resources');
      else if (p === '/verify') setActiveView('verify');
      else if (p.startsWith('/resources/')) {
        setSelectedArticleSlug(p.replace('/resources/', ''));
        setActiveView('article');
      } else if (p === '/about') setActiveView('about');
      else if (p === '/contact') setActiveView('contact');
      else if (
        ['/privacy-policy', '/terms-of-service', '/cookie-policy', '/disclaimer', '/editorial-policy'].includes(p)
      ) {
        setLegalSlug(p.slice(1));
        setActiveView('legal');
      } else {
        setActiveView('home');
      }
    };
    syncFromPath();
    window.addEventListener('popstate', syncFromPath);
    return () => window.removeEventListener('popstate', syncFromPath);
  }, [onOpenLogin, onOpenMarketplace]);

  const isPlaceholderContact = (val?: string | null) => {
    const s = String(val || '').trim();
    if (!s) return true;
    return /000\s*000|000\s*100|000\s*200|6XX|example\.com|placeholder/i.test(s);
  };

  const normalizedCaPubId = (() => {
    const raw = String(siteConfig.adsensePublisherId || '').trim().replace(/\s+/g, '');
    const m = raw.match(/^(?:ca-)?pub-(\d{10,20})$/i);
    return m ? `ca-pub-${m[1]}` : '';
  })();

  // Load Google AdSense script ONLY on content-rich public editorial routes
  // (never on /pricing checkout, /verify tool, legal policies, /login, or authenticated portals).
  useEffect(() => {
    const scriptId = 'krr-google-adsense-script';
    const existing = document.getElementById(scriptId);
    const adEligibleView =
      activeView === 'home' ||
      activeView === 'features' ||
      activeView === 'resources' ||
      activeView === 'article' ||
      activeView === 'about' ||
      activeView === 'contact';
    const shouldLoad = Boolean(
      siteConfig.adsenseEnabled && normalizedCaPubId && adEligibleView
    );
    if (!shouldLoad) {
      if (existing) existing.remove();
      return;
    }
    const targetSrc = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(normalizedCaPubId)}`;
    const alreadyInHead = Array.from(document.head.querySelectorAll('script[src*="adsbygoogle.js"]')).some((el) =>
      (el.getAttribute('src') || '').includes(normalizedCaPubId)
    );
    if (!existing && !alreadyInHead) {
      const s = document.createElement('script');
      s.id = scriptId;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = targetSrc;
      document.head.appendChild(s);
    }
    return () => {
      const el = document.getElementById(scriptId);
      if (el) el.remove();
    };
  }, [siteConfig.adsenseEnabled, normalizedCaPubId, activeView]);

  const navigatePublic = (view: PublicView, extraSlug?: string) => {
    setActiveView(view);
    setMobileNavOpen(false);
    setMoreMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    let nextPath = '/';
    if (view === 'features') nextPath = '/features';
    else if (view === 'pricing') nextPath = '/pricing';
    else if (view === 'resources') nextPath = '/resources';
    else if (view === 'verify') nextPath = '/verify';
    else if (view === 'article' && extraSlug) {
      setSelectedArticleSlug(extraSlug);
      nextPath = `/resources/${extraSlug}`;
    } else if (view === 'about') nextPath = '/about';
    else if (view === 'contact') nextPath = '/contact';
    else if (view === 'legal' && extraSlug) {
      setLegalSlug(extraSlug);
      nextPath = `/${extraSlug}`;
    }
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
  };

  // Combine live database articles with original built-in practical guides so
  // visitors and reviewers always have complete, readable guides (DB wins on slug match).
  const availableArticles = useMemo<PublicArticle[]>(() => {
    const bySlug = new Map<string, PublicArticle>();
    for (const art of articles) {
      if (art?.slug) bySlug.set(art.slug, art);
    }
    for (const guide of BUILT_IN_GUIDES) {
      if (!bySlug.has(guide.slug)) bySlug.set(guide.slug, guide);
    }
    return Array.from(bySlug.values()).sort(
      (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );
  }, [articles]);

  // Dynamic SEO document title, meta description, canonical, OG/Twitter & JSON-LD per public view
  useEffect(() => {
    const baseDomain = (siteConfig.domain || 'https://krrglobal.online').replace(/\/$/, '');
    let title = siteConfig.seoTitle;
    let desc = siteConfig.seoDescription;
    let canonicalPath = '/';
    let dynamicSchema: Record<string, unknown> | null = null;

    let ogImageUrl = `${baseDomain}/assets/images/krr_hero_campus_1797348959985.jpg`;

    const buildBreadcrumbs = (label: string, path: string) => ({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseDomain}/` },
        { '@type': 'ListItem', position: 2, name: label, item: `${baseDomain}${path}` },
      ],
    });

    if (activeView === 'article' && selectedArticleSlug) {
      canonicalPath = `/resources/${selectedArticleSlug}`;
      const art = availableArticles.find((a) => a.slug === selectedArticleSlug);
      if (art) {
        title = `${art.title} | ${siteConfig.brandName}`;
        desc = art.summary;
        const resolvedCover = art.coverImageUrl
          ? /^https?:\/\//i.test(art.coverImageUrl)
            ? art.coverImageUrl
            : `${baseDomain}${art.coverImageUrl.startsWith('/') ? '' : '/'}${art.coverImageUrl}`
          : ogImageUrl;
        ogImageUrl = resolvedCover;
        dynamicSchema = {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'Article',
              headline: art.title,
              description: art.summary,
              author: { '@type': 'Organization', name: art.authorName || siteConfig.brandName },
              publisher: {
                '@type': 'Organization',
                name: siteConfig.brandName,
                logo: { '@type': 'ImageObject', url: `${baseDomain}/pwa-512x512.png` },
              },
              datePublished: art.publishedAt,
              dateModified: art.publishedAt,
              mainEntityOfPage: `${baseDomain}${canonicalPath}`,
              image: resolvedCover,
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: `${baseDomain}/` },
                { '@type': 'ListItem', position: 2, name: 'Guides & Articles', item: `${baseDomain}/resources` },
                { '@type': 'ListItem', position: 3, name: art.title, item: `${baseDomain}${canonicalPath}` },
              ],
            },
          ],
        };
      }
    } else if (activeView === 'legal') {
      canonicalPath = `/${legalSlug}`;
      const pg = pages.find((p) => p.slug === legalSlug);
      if (pg) {
        title = `${pg.title} | ${siteConfig.brandName}`;
        desc = pg.metaDescription;
      }
    } else if (activeView === 'home') {
      dynamicSchema = {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: PUBLIC_FAQS.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      };
    } else if (activeView === 'features') {
      canonicalPath = '/features';
      const pg = pages.find((p) => p.slug === 'features');
      title = pg?.title
        ? `${pg.title} | ${siteConfig.brandName}`
        : `School Features for Nursery, Primary & Secondary | ${siteConfig.brandName}`;
      desc =
        pg?.metaDescription ||
        'Explore plain-language features for Nursery, Primary, and Secondary schools: attendance, marks, report cards, fees, and live online classrooms.';
      dynamicSchema = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebPage',
            name: title,
            description: desc,
            url: `${baseDomain}${canonicalPath}`,
          },
          {
            '@type': 'FAQPage',
            mainEntity: FEATURES_FAQS.map((f) => ({
              '@type': 'Question',
              name: f.q,
              acceptedAnswer: { '@type': 'Answer', text: f.a },
            })),
          },
          buildBreadcrumbs('Features', canonicalPath),
        ],
      };
    } else if (activeView === 'pricing') {
      canonicalPath = '/pricing';
      title = `Simple School Pricing (MoMo & Orange Money) | ${siteConfig.brandName}`;
      desc =
        'Clear monthly and annual school plans payable with MTN Mobile Money or Orange Money. No hidden per-parent or report-card export charges.';
      dynamicSchema = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebPage',
            name: title,
            description: desc,
            url: `${baseDomain}${canonicalPath}`,
          },
          {
            '@type': 'FAQPage',
            mainEntity: PRICING_FAQS.map((f) => ({
              '@type': 'Question',
              name: f.q,
              acceptedAnswer: { '@type': 'Answer', text: f.a },
            })),
          },
          buildBreadcrumbs('Pricing', canonicalPath),
        ],
      };
    } else if (activeView === 'resources') {
      canonicalPath = '/resources';
      title = `Guides & Articles for Schools | ${siteConfig.brandName}`;
      desc =
        'Plain-language guides for principals, bursars, and teachers on report cards, mobile money fees, online classes, and keeping student records safe.';
      dynamicSchema = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'CollectionPage',
            name: title,
            description: desc,
            url: `${baseDomain}${canonicalPath}`,
          },
          buildBreadcrumbs('Guides & Articles', canonicalPath),
        ],
      };
    } else if (activeView === 'verify') {
      canonicalPath = '/verify';
      title = `Verify a Report Card or Fee Receipt | ${siteConfig.brandName}`;
      desc =
        'Check whether a printed or digital school report card or fee receipt is genuine by scanning its QR code, uploading a photo, or typing the code.';
      dynamicSchema = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebPage',
            name: title,
            description: desc,
            url: `${baseDomain}${canonicalPath}`,
          },
          {
            '@type': 'FAQPage',
            mainEntity: VERIFY_FAQS.map((f) => ({
              '@type': 'Question',
              name: f.q,
              acceptedAnswer: { '@type': 'Answer', text: f.a },
            })),
          },
          buildBreadcrumbs('Verify Report', canonicalPath),
        ],
      };
    } else if (activeView === 'about') {
      canonicalPath = '/about';
      const pg = pages.find((p) => p.slug === 'about');
      title = pg?.title ? `${pg.title} | ${siteConfig.brandName}` : `About Us | ${siteConfig.brandName}`;
      desc =
        pg?.metaDescription ||
        'Learn why we built KRR Global to give Nursery, Primary, Secondary, and bilingual schools calm, honest, easy-to-use digital records.';
      dynamicSchema = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'AboutPage',
            name: title,
            description: desc,
            url: `${baseDomain}${canonicalPath}`,
          },
          buildBreadcrumbs('About Us', canonicalPath),
        ],
      };
    } else if (activeView === 'contact') {
      canonicalPath = '/contact';
      const pg = pages.find((p) => p.slug === 'contact');
      title = pg?.title
        ? `${pg.title} | ${siteConfig.brandName}`
        : `Contact & Help for Schools | ${siteConfig.brandName}`;
      desc =
        pg?.metaDescription ||
        'Get friendly help with school onboarding, login questions, report card exports, payment activation, and live classroom camera or audio setup.';
      dynamicSchema = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'ContactPage',
            name: title,
            description: desc,
            url: `${baseDomain}${canonicalPath}`,
          },
          buildBreadcrumbs('Contact & Help', canonicalPath),
        ],
      };
    }

    const canonicalUrl = `${baseDomain}${canonicalPath}`;
    document.title = title;

    const setMeta = (selector: string, attr: string, value: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute(attr, value);
    };
    setMeta('meta[name="description"]', 'content', desc);
    if (siteConfig.seoKeywords) setMeta('meta[name="keywords"]', 'content', siteConfig.seoKeywords);
    if (normalizedCaPubId) setMeta('meta[name="google-adsense-account"]', 'content', normalizedCaPubId);
    setMeta('meta[property="og:site_name"]', 'content', siteConfig.brandName);
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:description"]', 'content', desc);
    setMeta('meta[property="og:url"]', 'content', canonicalUrl);
    setMeta('meta[property="og:image"]', 'content', ogImageUrl);
    setMeta('meta[name="twitter:title"]', 'content', title);
    setMeta('meta[name="twitter:description"]', 'content', desc);
    setMeta('meta[name="twitter:image"]', 'content', ogImageUrl);
    setMeta('link[rel="canonical"]', 'href', canonicalUrl);
    if (siteConfig.pwaThemeColor && /^#[0-9a-f]{6}$/i.test(siteConfig.pwaThemeColor)) {
      setMeta('meta[name="theme-color"]', 'content', siteConfig.pwaThemeColor);
    }

    const ldId = 'krr-dynamic-ld';
    let ldScript = document.getElementById(ldId) as HTMLScriptElement | null;
    if (dynamicSchema) {
      if (!ldScript) {
        ldScript = document.createElement('script');
        ldScript.id = ldId;
        ldScript.type = 'application/ld+json';
        document.head.appendChild(ldScript);
      }
      ldScript.textContent = JSON.stringify(dynamicSchema);
    } else if (ldScript) {
      ldScript.remove();
    }

    return () => {
      const existing = document.getElementById(ldId);
      if (existing && activeView === 'article') existing.remove();
    };
  }, [activeView, legalSlug, selectedArticleSlug, siteConfig, pages, availableArticles, normalizedCaPubId]);

  const handleOpenSubscribe = (plan: SaasPlan) => {
    setCheckoutPlan(plan);
    setSubFeedback(null);
    if (paymentMethods.length > 0 && !subForm.paymentMethodCode) {
      setSubForm((prev) => ({ ...prev, paymentMethodCode: paymentMethods[0].code }));
    }
  };

  const handleSubscribeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutPlan) return;
    setSubSubmitting(true);
    setSubFeedback(null);
    try {
      const res = await apiClient.post('/public/saas/subscribe', {
        ...subForm,
        planId: checkoutPlan.id,
        billingCycle,
      });
      setSubFeedback({
        ok: true,
        msg: res.message || 'Subscription submitted for verification.',
        refId: res.subscriptionId,
      });
      setSubForm({
        schoolName: '',
        contactEmail: '',
        contactPhone: '',
        paymentMethodCode: paymentMethods[0]?.code || 'momo',
        payerPhone: '',
        payerName: '',
        transactionRef: '',
        proofNotes: '',
      });
    } catch (err: any) {
      setSubFeedback({ ok: false, msg: err.message || 'Unable to submit subscription.' });
    } finally {
      setSubSubmitting(false);
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactSubmitting(true);
    setContactFeedback(null);
    try {
      const res = await apiClient.post('/public/contact', contactForm);
      setContactFeedback({ ok: true, msg: res.message });
      setContactForm({ fullName: '', email: '', schoolName: '', subject: '', message: '' });
    } catch (err: any) {
      setContactFeedback({ ok: false, msg: err.message || 'Failed to send inquiry.' });
    } finally {
      setContactSubmitting(false);
    }
  };

  const selectedMethod = paymentMethods.find((m) => m.code === subForm.paymentMethodCode) || paymentMethods[0];
  const currentArticle = availableArticles.find((a) => a.slug === selectedArticleSlug);
  const getPageBySlug = (slug: string) => pages.find((p) => p.slug === slug);

  const resourceCategories = useMemo(() => {
    const cats = Array.from(new Set(availableArticles.map((a) => a.category).filter(Boolean)));
    return ['All', ...cats];
  }, [availableArticles]);

  const filteredArticles = useMemo(() => {
    const q = resourceSearch.trim().toLowerCase();
    return availableArticles.filter((art) => {
      const matchCat = resourceCategory === 'All' || art.category === resourceCategory;
      const matchQuery =
        !q ||
        art.title.toLowerCase().includes(q) ||
        art.summary.toLowerCase().includes(q) ||
        art.category.toLowerCase().includes(q);
      return matchCat && matchQuery;
    });
  }, [availableArticles, resourceCategory, resourceSearch]);

  const renderInlineStrong = (line: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={i} className="font-semibold text-slate-900">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code key={i} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-900 text-[0.92em] font-mono">
            {part.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  const renderFormattedBody = (text: string) => (
    <div className="space-y-4 text-slate-700 leading-relaxed text-[15.5px]">
      {text.split('\n\n').map((block, idx) => {
        const trimmed = block.trim();
        if (!trimmed) return null;
        if (trimmed.startsWith('## ')) {
          return (
            <h2 key={idx} className="text-xl font-bold text-slate-950 tracking-tight pt-3">
              {trimmed.slice(3)}
            </h2>
          );
        }
        if (trimmed.startsWith('### ')) {
          return (
            <h3 key={idx} className="text-lg font-bold text-slate-900 tracking-tight pt-2">
              {trimmed.slice(4)}
            </h3>
          );
        }
        if (trimmed.startsWith('> ')) {
          const quoteLines = trimmed
            .split('\n')
            .map((l) => l.replace(/^>\s?/, '').trim())
            .filter(Boolean);
          return (
            <blockquote
              key={idx}
              className="border-l-4 border-blue-200 bg-slate-50 rounded-r-xl pl-4 pr-4 py-3 text-slate-800 space-y-1.5"
            >
              {quoteLines.map((l, qi) => (
                <p key={qi} className="text-[15px] leading-relaxed">
                  {renderInlineStrong(l)}
                </p>
              ))}
            </blockquote>
          );
        }
        const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
        if (lines.length >= 2 && lines.every((l) => l.startsWith('|') && l.endsWith('|'))) {
          const rows = lines
            .filter((l) => !/^\|[\s\-:|]+\|$/.test(l))
            .map((line) =>
              line
                .slice(1, -1)
                .split('|')
                .map((cell) => cell.trim())
            );
          if (rows.length > 0) {
            return (
              <div key={idx} className="overflow-x-auto rounded-xl border border-slate-200 my-2">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="bg-slate-50 text-slate-900 font-semibold">
                    <tr>
                      {rows[0].map((cell, ci) => (
                        <th key={ci} className="px-3.5 py-2.5 border-b border-slate-200 whitespace-nowrap">
                          {cell}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {rows.slice(1).map((row, ri) => (
                      <tr key={ri} className="align-top">
                        {row.map((cell, ci) => (
                          <td key={ci} className="px-3.5 py-2.5 text-slate-700">
                            {renderInlineStrong(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
        }
        if (lines.length > 0 && lines.every((l) => l.startsWith('- '))) {
          return (
            <ul key={idx} className="list-disc pl-6 space-y-1.5 text-slate-700">
              {lines.map((l, li) => (
                <li key={li}>{renderInlineStrong(l.slice(2))}</li>
              ))}
            </ul>
          );
        }
        if (lines.length > 0 && lines.every((l) => /^\d+\.\s+/.test(l))) {
          return (
            <ol key={idx} className="list-decimal pl-6 space-y-1.5 text-slate-700">
              {lines.map((l, li) => (
                <li key={li}>{renderInlineStrong(l.replace(/^\d+\.\s+/, ''))}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className="whitespace-pre-line">
            {renderInlineStrong(trimmed)}
          </p>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col font-sans antialiased">
      {/* Three-Zone Senior-Friendly Top Bar */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-[72px] flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigatePublic('home')}
            className="flex items-center gap-3 text-left shrink-0 cursor-pointer rounded-lg py-1"
          >
            <img
              src="/assets/images/krr_platform_crest_1797348958579.jpg"
              alt={siteConfig.brandName}
              className="w-10 h-10 rounded-lg object-cover border border-slate-200"
            />
            <span className="font-bold text-xl tracking-tight text-slate-950 whitespace-nowrap leading-none">
              {siteConfig.brandName}
            </span>
          </button>

          {/* Zone 2: Calm Primary Links + More Dropdown */}
          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-7 text-base font-medium text-slate-700">
            {[
              { label: 'Home', view: 'home' as PublicView },
              { label: 'Features', view: 'features' as PublicView },
              { label: 'Pricing', view: 'pricing' as PublicView },
              { label: 'Verify Report', view: 'verify' as PublicView },
            ].map((item) => {
              const isActive = activeView === item.view;
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => navigatePublic(item.view)}
                  className={`min-h-[44px] px-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-blue-700 font-semibold border-blue-700'
                      : 'border-transparent hover:text-slate-950'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}

            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                aria-expanded={moreMenuOpen}
                aria-haspopup="menu"
                onClick={() => setMoreMenuOpen((prev) => !prev)}
                className={`min-h-[44px] px-3 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  moreMenuOpen || ['resources', 'article', 'about', 'contact', 'legal'].includes(activeView)
                    ? 'bg-slate-100 text-blue-700 font-semibold'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                }`}
              >
                <span>More</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${moreMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {moreMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-50 space-y-1"
                >
                  {[
                    { label: 'Guides & Articles', view: 'resources' as PublicView },
                    { label: 'About Us', view: 'about' as PublicView },
                    { label: 'Contact & Help', view: 'contact' as PublicView },
                  ].map((item) => (
                    <button
                      key={item.view}
                      type="button"
                      role="menuitem"
                      onClick={() => navigatePublic(item.view)}
                      className={`w-full min-h-[44px] px-3.5 rounded-lg text-left text-[15px] font-medium flex items-center justify-between cursor-pointer transition-colors ${
                        activeView === item.view || (item.view === 'resources' && activeView === 'article')
                          ? 'bg-blue-700 text-white font-semibold'
                          : 'text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <span>{item.label}</span>
                      <ArrowRight className="w-4 h-4 opacity-60 shrink-0" />
                    </button>
                  ))}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setShowParentRegModal(true);
                    }}
                    className="w-full min-h-[44px] px-3.5 rounded-lg text-left text-[15px] font-medium text-slate-800 hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Users className="w-4 h-4 text-blue-700 shrink-0" />
                    <span>Parent Registration</span>
                  </button>

                  {onOpenMarketplace && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenMarketplace();
                      }}
                      className="w-full min-h-[44px] px-3.5 rounded-lg text-left text-[15px] font-medium text-slate-800 hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Layers className="w-4 h-4 text-slate-600 shrink-0" />
                      <span>Developer API</span>
                    </button>
                  )}

                  <div className="pt-2 mt-2 border-t border-slate-200 px-2 pb-1 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-700">Text Size</span>
                      <TextSizeControl />
                    </div>
                    <PWAInstallButton
                      label="Install App on This Device"
                      className="w-full min-h-[44px] justify-center text-sm font-semibold"
                    />
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Zone 3: Single Primary Action + Mobile Menu Button */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenLogin}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-base font-semibold shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span>School Login</span>
            </button>
            <button
              type="button"
              aria-expanded={mobileNavOpen}
              aria-label={mobileNavOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMobileNavOpen((prev) => !prev)}
              className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 text-base font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              <span>{mobileNavOpen ? 'Close' : 'Menu'}</span>
            </button>
          </div>
        </div>

        {/* Senior-Friendly Mobile Full-Width Menu */}
        {mobileNavOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2 shadow-lg"
          >
            {[
              { label: 'Home', view: 'home' as PublicView },
              { label: 'Features', view: 'features' as PublicView },
              { label: 'Pricing', view: 'pricing' as PublicView },
              { label: 'Verify Report', view: 'verify' as PublicView },
              { label: 'Guides & Articles', view: 'resources' as PublicView },
              { label: 'About Us', view: 'about' as PublicView },
              { label: 'Contact & Help', view: 'contact' as PublicView },
            ].map((item) => {
              const isActive =
                activeView === item.view || (item.view === 'resources' && activeView === 'article');
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => navigatePublic(item.view)}
                  className={`w-full min-h-[48px] px-4 rounded-lg text-left text-base font-semibold flex items-center justify-between cursor-pointer ${
                    isActive
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-50 text-slate-900 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <span>{item.label}</span>
                  <ArrowRight className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                setShowParentRegModal(true);
              }}
              className="w-full min-h-[48px] px-4 rounded-lg text-left text-base font-semibold bg-slate-50 text-blue-800 hover:bg-blue-50 border border-blue-200 flex items-center gap-2.5 cursor-pointer"
            >
              <Users className="w-5 h-5 shrink-0" />
              <span>Parent Registration</span>
            </button>

            {onOpenMarketplace && (
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onOpenMarketplace();
                }}
                className="w-full min-h-[48px] px-4 rounded-lg text-left text-base font-semibold bg-slate-50 text-slate-900 hover:bg-slate-100 border border-slate-200 flex items-center gap-2.5 cursor-pointer"
              >
                <Layers className="w-5 h-5 shrink-0 text-slate-600" />
                <span>Developer API</span>
              </button>
            )}

            <div className="pt-3 mt-3 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-3 px-1">
                <span className="text-base font-medium text-slate-800">Text Size</span>
                <TextSizeControl />
              </div>
              <PWAInstallButton
                label="Install App on This Device"
                className="w-full min-h-[48px] justify-center text-base font-semibold"
              />
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* HOME VIEW */}
        {activeView === 'home' && (
          <>
            {/* Editorial Hero Section */}
            <section className="relative bg-slate-950 text-white overflow-hidden">
              <div className="absolute inset-0">
                <img
                  src="/assets/images/krr_hero_campus_1797348959985.jpg"
                  alt="KRR Global Campus Administration"
                  className="w-full h-full object-cover opacity-35"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/90 to-slate-950/60" />
              </div>

              <div className="relative max-w-4xl mx-auto px-4 sm:px-6 py-20 lg:py-28 text-center space-y-6">
                <p className="text-sm font-semibold uppercase tracking-widest text-amber-400">
                  {siteConfig.tagline}
                </p>
                <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.15] text-white">
                  {siteConfig.heroTitle}
                </h1>
                <p className="text-base sm:text-xl text-slate-200 leading-relaxed max-w-2xl mx-auto">
                  {siteConfig.heroSubtitle}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => navigatePublic('pricing')}
                    className="min-h-[50px] inline-flex items-center gap-2 px-7 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-base transition-colors cursor-pointer"
                  >
                    {siteConfig.heroCtaLabel}
                    <ArrowRight className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="min-h-[50px] inline-flex items-center gap-2 px-7 py-3 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-bold text-base transition-colors cursor-pointer"
                  >
                    Sign In to Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => navigatePublic('verify')}
                    className="min-h-[50px] inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/30 font-semibold text-base transition-colors cursor-pointer"
                  >
                    <QrCode className="w-5 h-5" />
                    Verify Report
                  </button>
                  <button
                    type="button"
                    disabled={guideBusy !== null}
                    onClick={() => handleGuidePdf(false)}
                    className="min-h-[50px] inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-60 text-white border border-blue-500/40 font-semibold text-base transition-colors cursor-pointer"
                  >
                    <FileText className="w-5 h-5" />
                    {guideBusy === 'download' ? 'Preparing PDF...' : 'Download Navigation Guide'}
                  </button>
                </div>
              </div>
            </section>

            {/* Simple 3-Card Overview */}
            <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
              <div className="text-center max-w-2xl mx-auto mb-10">
                <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
                  Everything Your School Needs in One Simple Place
                </h2>
                <p className="text-base text-slate-600 mt-2">
                  Designed so principals, teachers, bursars, parents, and students can find what they need quickly without confusing menus.
                </p>
              </div>

              <div className="grid md:grid-cols-3 gap-6">
                {[
                  {
                    icon: Building2,
                    title: 'Nursery, Primary & Secondary',
                    desc: 'All three school levels are linked together. Manage classes, daily attendance, student marks, promotions, and report cards from one screen.',
                  },
                  {
                    icon: CreditCard,
                    title: 'Fees & Mobile Money Receipts',
                    desc: 'Record cash, bank, MTN Mobile Money, and Orange Money payments clearly and print numbered receipts that parents can verify anytime.',
                  },
                  {
                    icon: Globe,
                    title: 'Live Online Classroom',
                    desc: 'Teachers start an online lesson with one button and students join right inside the portal — with video, audio, and a full-size whiteboard.',
                  },
                ].map((feat) => (
                  <div
                    key={feat.title}
                    className="p-7 rounded-2xl border border-slate-200 bg-white space-y-3"
                  >
                    <feat.icon className="w-7 h-7 text-blue-700" />
                    <h3 className="text-lg font-bold text-slate-950">{feat.title}</h3>
                    <p className="text-[15px] text-slate-600 leading-relaxed">{feat.desc}</p>
                  </div>
                ))}
              </div>
              <div className="text-center mt-8">
                <button
                  type="button"
                  onClick={() => navigatePublic('features')}
                  className="inline-flex items-center gap-2 text-base font-bold text-blue-700 hover:underline cursor-pointer"
                >
                  See all features in plain language <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>

            {/* SaaS Pricing Preview */}
            <section className="bg-slate-50 border-y border-slate-200 py-20">
              <div className="max-w-7xl mx-auto px-4 sm:px-6">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-2">
                      School Plans &amp; Pricing
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
                      Simple Plans Paid by MTN MoMo or Orange Money
                    </h2>
                  </div>

                  <div className="inline-flex rounded-lg border border-slate-300 bg-white p-1 self-start">
                    <button
                      type="button"
                      onClick={() => setBillingCycle('monthly')}
                      className={`px-4 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                        billingCycle === 'monthly' ? 'bg-slate-900 text-white' : 'text-slate-600'
                      }`}
                    >
                      Monthly
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingCycle('annual')}
                      className={`px-4 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                        billingCycle === 'annual' ? 'bg-slate-900 text-white' : 'text-slate-600'
                      }`}
                    >
                      Annual (Save ~17%)
                    </button>
                  </div>
                </div>

                {loading && plans.length === 0 ? (
                  <div className="text-sm text-slate-500 py-8">Loading live subscription plans...</div>
                ) : plansError && plans.length === 0 ? (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                      <p className="text-sm font-bold text-amber-900">Unable to load subscription plans from the live database.</p>
                      <p className="text-xs text-amber-800 mt-1">{plansError}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLoading(true);
                        setPlansError(null);
                        setSiteReloadTick((t) => t + 1);
                      }}
                      className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      Retry Loading Plans
                    </button>
                  </div>
                ) : plans.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <p className="text-sm text-slate-600">No active subscription plans are currently published. Please publish plans in the Super Admin dashboard or check back shortly.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setLoading(true);
                        setSiteReloadTick((t) => t + 1);
                      }}
                      className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      Refresh Plans
                    </button>
                  </div>
                ) : (
                  <div className="grid md:grid-cols-3 gap-6">
                    {plans.map((plan) => {
                      const price = billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;
                      return (
                        <div
                          key={plan.id}
                          className={`rounded-2xl p-7 bg-white flex flex-col justify-between ${
                            plan.isFeatured
                              ? 'border-2 border-blue-700 shadow-lg'
                              : 'border border-slate-200'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <h3 className="text-lg font-bold text-slate-950">{plan.name}</h3>
                              {plan.isFeatured && (
                                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                                  Popular
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-slate-600 mb-5">{plan.tagline}</p>

                            <div className="pb-5 mb-5 border-b border-slate-100 tabular-nums">
                              <span className="text-3xl font-extrabold text-slate-950">
                                {plan.currency} {price.toLocaleString()}
                              </span>
                              <span className="text-sm text-slate-500 ml-1.5">
                                / {billingCycle === 'annual' ? `${plan.annualDurationDays || 365}d` : 'month'}
                              </span>
                              <p className="text-xs text-slate-500 mt-1">
                                Up to {plan.maxStudents.toLocaleString()} students · {plan.maxStaff.toLocaleString()} staff · {plan.storageLimitGb} GB storage
                              </p>
                            </div>

                            <ul className="space-y-2.5 text-sm text-slate-700 mb-8">
                              {plan.features.map((f, idx) => (
                                <li key={idx} className="flex items-start gap-2.5">
                                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                  <span>{f}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleOpenSubscribe(plan)}
                            className={`w-full py-3 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                              plan.isFeatured
                                ? 'bg-blue-700 hover:bg-blue-800 text-white'
                                : 'bg-slate-900 hover:bg-slate-800 text-white'
                            }`}
                          >
                            Subscribe via MoMo / OM
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Resources Editorial Section */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-20 space-y-12">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-2">
                    Free Practical Guides
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
                    Practical Guides for School Offices, Teachers &amp; Parents
                  </h2>
                  <p className="text-[15px] text-slate-600 mt-2 max-w-2xl">
                    Honest checklists, worked examples, and plain-language notes you can put to use right away—whether your school uses our platform or still runs on paper registers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigatePublic('resources')}
                  className="text-sm font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer self-start sm:self-end"
                >
                  View all {availableArticles.length} guides →
                </button>
              </div>

              <div className="grid md:grid-cols-3 gap-5">
                {HOME_EDITORIAL_PILLARS.map((pillar) => (
                  <div
                    key={pillar.title}
                    className="rounded-2xl border border-slate-200 bg-slate-50 p-6 space-y-2"
                  >
                    <h3 className="text-base font-bold text-slate-950">{pillar.title}</h3>
                    <p className="text-[14.5px] text-slate-700 leading-relaxed">{pillar.body}</p>
                  </div>
                ))}
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                {availableArticles.slice(0, 6).map((art) => (
                  <article
                    key={art.id}
                    className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col sm:flex-row hover:border-slate-300 transition-colors"
                  >
                    {art.coverImageUrl && (
                      <img
                        src={art.coverImageUrl}
                        alt={art.title}
                        className="sm:w-44 h-44 sm:h-auto object-cover shrink-0 bg-slate-100"
                      />
                    )}
                    <div className="p-5 flex flex-col justify-between">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-blue-700 mb-1">
                          {art.category}
                        </p>
                        <h3 className="text-base font-bold text-slate-950 mb-2 leading-snug">
                          {art.title}
                        </h3>
                        <p className="text-sm text-slate-600 line-clamp-3 mb-3">{art.summary}</p>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> {art.readMinutes} min read
                        </span>
                        <button
                          type="button"
                          onClick={() => navigatePublic('article', art.slug)}
                          className="font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          Read guide →
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-2 text-sm font-semibold">
                <button
                  type="button"
                  onClick={() => navigatePublic('about')}
                  className="text-slate-700 hover:text-blue-700 hover:underline cursor-pointer"
                >
                  Who writes these guides →
                </button>
                <button
                  type="button"
                  onClick={() => navigatePublic('legal', 'editorial-policy')}
                  className="text-slate-700 hover:text-blue-700 hover:underline cursor-pointer"
                >
                  Read our Editorial Policy →
                </button>
              </div>
            </section>

            {/* Simple 3-Step Guide */}
            <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-16">
              <div className="rounded-3xl bg-slate-50 border border-slate-200 p-8 sm:p-10 space-y-8">
                <div className="max-w-xl space-y-2">
                  <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
                    How It Works in 3 Simple Steps
                  </h2>
                  <p className="text-base text-slate-600">
                    Clear, step-by-step daily workflows built for real schools and families.
                  </p>
                </div>
                <div className="grid md:grid-cols-3 gap-5">
                  {[
                    {
                      step: '1',
                      title: 'Set Up Your School',
                      desc: 'Add your school name, logo, classes (Nursery, Primary, Secondary), subjects, and staff accounts.',
                    },
                    {
                      step: '2',
                      title: 'Teach & Record Progress',
                      desc: 'Teachers take attendance, enter student marks, and run live online lessons right inside the portal.',
                    },
                    {
                      step: '3',
                      title: 'Share Official Reports',
                      desc: 'School leaders approve report cards and fee receipts that parents can read and verify anytime.',
                    },
                  ].map((item) => (
                    <div key={item.step} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-2">
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-blue-700 text-white text-sm font-bold">
                        {item.step}
                      </span>
                      <h3 className="text-base font-bold text-slate-950">{item.title}</h3>
                      <p className="text-[15px] text-slate-600 leading-relaxed">{item.desc}</p>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigatePublic('verify')}
                    className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold transition-colors cursor-pointer"
                  >
                    <QrCode className="w-4 h-4" />
                    Verify Report Card or Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => navigatePublic('resources')}
                    className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-900 text-sm font-bold transition-colors cursor-pointer"
                  >
                    Read Helpful Guides
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </section>

            {/* Cross-Device App Download Section */}
            {siteConfig.pwaInstallBannerEnabled !== false && (
              <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-20">
                <div className="rounded-3xl border border-blue-200 bg-gradient-to-br from-blue-50 via-white to-slate-50 p-7 sm:p-10 flex flex-col lg:flex-row items-center justify-between gap-8">
                  <div className="space-y-4 max-w-2xl">
                    <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5" />
                      Cross-Device Progressive Web App
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
                      Install {siteConfig.pwaAppName || siteConfig.brandName} on Every Phone, Tablet &amp; Computer
                    </h2>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      {siteConfig.pwaDownloadTagline ||
                        'Install KRR Global on Android, iPhone, iPad, Windows, Mac, or Chromebook for fast one-tap access, full-screen dashboards, and reliable offline shell launch.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-700">
                      <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
                        <Smartphone className="w-3.5 h-3.5 text-blue-700" /> Android Chrome / Edge
                      </span>
                      <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
                        <Smartphone className="w-3.5 h-3.5 text-blue-700" /> iPhone &amp; iPad Safari
                      </span>
                      <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
                        <Laptop className="w-3.5 h-3.5 text-blue-700" /> Windows, Mac &amp; Chromebook
                      </span>
                      <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
                        <Globe className="w-3.5 h-3.5 text-blue-700" /> Firefox &amp; Samsung Internet
                      </span>
                    </div>
                    <div className="pt-1 flex flex-wrap items-center gap-3">
                      <PWAInstallButton
                        label={`Download & Install ${siteConfig.pwaShortName || 'App'}`}
                        appName={siteConfig.pwaAppName || siteConfig.brandName}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col items-center gap-2 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs shrink-0">
                    <QrCodeSvg value={typeof window !== 'undefined' ? window.location.origin : siteConfig.domain} size={118} />
                    <span className="text-[11px] font-semibold text-slate-700">Scan to open &amp; install on phone</span>
                  </div>
                </div>
              </section>
            )}

            {/* Frequently Asked Questions */}
            <section className="bg-slate-50 border-t border-slate-200 py-20">
              <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-10">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-2">
                    Common Questions
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
                    Frequently Asked Questions
                  </h2>
                </div>
                <div className="grid gap-4">
                  {PUBLIC_FAQS.map((item) => (
                    <details
                      key={item.q}
                      className="group bg-white border border-slate-200 rounded-xl p-5 open:border-blue-300 transition-colors"
                    >
                      <summary className="flex items-start justify-between gap-3 cursor-pointer list-none font-bold text-sm sm:text-[15px] text-slate-950">
                        <span className="flex items-center gap-2.5">
                          <HelpCircle className="w-4 h-4 text-blue-700 shrink-0" />
                          {item.q}
                        </span>
                        <span className="text-slate-400 group-open:rotate-45 transition-transform text-lg leading-none">+</span>
                      </summary>
                      <p className="text-sm text-slate-600 leading-relaxed mt-3 pl-6.5">{item.a}</p>
                    </details>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}

        {/* FEATURES VIEW */}
        {activeView === 'features' && (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-16 space-y-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-2">
                Platform Capabilities
              </p>
              <h1 className="text-3xl font-extrabold text-slate-950 tracking-tight">
                {getPageBySlug('features')?.title || 'Platform Capabilities & Duty Portals'}
              </h1>
            </div>
            <img
              src="/assets/images/krr_admin_workspace_1797348960186.jpg"
              alt="KRR Global Administration Workspace"
              className="w-full h-72 object-cover rounded-2xl border border-slate-200"
            />
            {renderFormattedBody(
              getPageBySlug('features')?.bodyMarkdown ||
                'KRR Global delivers dedicated role-based school portals backed by PostgreSQL and cloud document storage.'
            )}

            <div className="pt-8 border-t border-slate-200 space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-1">
                  Role-Based Workspace Architecture
                </p>
                <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
                  Campus Duty-Post Portals Directory
                </h2>
                <p className="text-slate-600 text-sm mt-2 leading-relaxed">
                  Each employee signs in once and lands directly inside the portal tied to their assigned duty post. Super Administrators can rename routes, adjust module permissions, grant or revoke PDF and Word report-card export authority, or create new custom duty posts without touching code.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-5">
                {[
                  {
                    group: 'Executive & Governance',
                    desc: 'Institutional oversight, approvals, academic governance, and report-card sign-off.',
                    portals: [
                      ['Super Admin', '/super-admin', 'Multi-school control, RBAC, custom roles, export policy, billing & infrastructure'],
                      ['School Proprietor', '/proprietor', 'School owner executive governance across finance, academics & staff'],
                      ['Principal', '/principal', 'Approvals, staff oversight, report validation & executive summaries'],
                      ['Head Teacher', '/head-teacher', 'Nursery & Primary executive leadership, approvals & staff oversight'],
                      ['Vice Principal', '/vice-principal', 'Timetables, instructional supervision, mark reviews & provisioning'],
                      ['VP Academics', '/vp-academics', 'Academic oversight, teaching timetables, syllabus tracking & exams'],
                      ['School Administrator', '/admin', 'Day-to-day office coordination, records & institutional memos'],
                    ],
                  },
                  {
                    group: 'Academics & Teaching',
                    desc: 'Anglophone & Francophone General and Technical education on one unified engine.',
                    portals: [
                      ['Dean of Studies', '/dean-of-studies', 'Academic planning, curriculum coordination & performance reviews'],
                      ['Head of Department (HOD)', '/hod', 'Subject syllabus checks, teacher mark reviews & department planning'],
                      ['Examination Officer', '/exam-officer', 'Sequence windows, seating schedules, score verification & exports'],
                      ['Academic Coordinator', '/academic-coordinator', 'Programme calendars, coefficients, curriculum balance & reviews'],
                      ['Nursery Coordinator', '/nursery-coordinator', 'Nursery curriculum, assessments & teaching supervision'],
                      ['Primary Coordinator', '/primary-coordinator', 'Primary curriculum, assessments & syllabus tracking'],
                      ['Teacher / Faculty', '/teacher', 'Roll call, lesson notes, assignments, AI prep & subject mark entry'],
                      ['Nursery Teacher', '/nursery-teacher', 'Nursery classroom instruction, daily attendance & marks entry'],
                      ['Primary Teacher', '/primary-teacher', 'Primary classroom instruction, attendance & marks entry'],
                      ['Secondary Teacher', '/secondary-teacher', 'Secondary & technical instruction, attendance & marks entry'],
                      ['Class Teacher', '/class-teacher', 'Homeroom leadership, roll call, conduct remarks & parent liaison'],
                      ['Subject Teacher', '/subject-teacher', 'Subject teaching, assignments, assessments & AI lesson prep'],
                      ['Nursery Assistant', '/nursery-assistant', 'Early childhood classroom support, check-ins & learner care'],
                    ],
                  },
                  {
                    group: 'Finance & Registry',
                    desc: 'Auditable fee ledgers, receipts, admissions dossiers, transcripts, and document archives.',
                    portals: [
                      ['School Bursar / Accountant', '/bursar', 'Tuition invoicing, MoMo / Orange Money verification, cashbook & receipts'],
                      ['Cashier / Accounts Clerk', '/cashier', 'Tuition payments intake, receipt issuance & daily cashbook'],
                      ['Fees & Billing Officer', '/fees-officer', 'Fee schedules, installment reminders & arrears follow-up'],
                      ['School Secretary / Registrar', '/secretary', 'Admissions, official letters, archive registry & PDF/Word report exports'],
                      ['Admissions Officer', '/admissions-officer', 'Prospective student applications & enrollment dossiers'],
                      ['Records & Archives Officer', '/records-officer', 'Academic files, transcripts, certificates & document registry'],
                    ],
                  },
                  {
                    group: 'Discipline, Welfare & Safety',
                    desc: 'Privacy-separated spaces for conduct, health, pastoral guidance, and campus security.',
                    portals: [
                      ['Discipline Master', '/discipline-master', 'Behavioural logs, incident reviews & parent hearing notices'],
                      ['VP Discipline', '/vp-discipline', 'Student conduct oversight, hearings & attendance follow-up'],
                      ['Senior Discipline Master', '/senior-discipline', 'Campus-wide conduct supervision & incident logs'],
                      ['Dean of Students', '/dean-of-students', 'Student life, welfare support & parent liaison'],
                      ['Student Welfare Officer', '/welfare', 'Student care cases, attendance follow-ups & family liaison'],
                      ['Guidance Counselor', '/counselor', 'Academic mentoring, career guidance & confidential check-ins'],
                      ['Chaplain / Pastoral Officer', '/chaplain', 'Pastoral mentoring, values guidance & counseling'],
                      ['School Nurse / Clinic', '/clinic', 'Infirmary visit logs, health alerts & emergency pickup coordination'],
                      ['PTA & Community Liaison', '/pta-coordinator', 'Parent-teacher announcements, outreach & community meetings'],
                      ['Security Supervisor', '/security', 'Campus gate logs, visitor badges & approved pickup verification'],
                    ],
                  },
                  {
                    group: 'Campus Operations & Technical',
                    desc: 'Dedicated operational portals for libraries, labs, workshops, boarding, fleet, meals & IT.',
                    portals: [
                      ['School Librarian', '/librarian', 'Book catalogue, loans, overdue reminders & reading room stock'],
                      ['Storekeeper / Assets', '/storekeeper', 'Consumables stock register, asset loans & requisitions'],
                      ['Maintenance & Facilities', '/maintenance', 'Campus repairs, furniture register & supply requisitions'],
                      ['Lab Technician', '/lab-technician', 'Science & technical workshop benches, reagents & safety logs'],
                      ['Workshop Instructor', '/workshop-instructor', 'Trade practical sessions, safety logs & tool readiness'],
                      ['Boarding Master', '/boarding', 'Hostel roll calls, exeat approvals & evening supervision'],
                      ['Boarding Matron', '/boarding-matron', 'Girls hostel roll calls, exeat passes & care logs'],
                      ['Sports Master', '/sports', 'Athletics fixtures, team timetables & sports gear tracking'],
                      ['Transport Officer', '/transport', 'Bus routes, rider rosters & vehicle inspection schedules'],
                      ['Cafeteria Manager', '/cafeteria', 'Kitchen supplies, weekly menus, allergy notes & dining counts'],
                      ['ICT Officer / Lab Admin', '/ict-admin', 'Device register, lab uptime, backups & IT support logs'],
                      ['Support & Technical Staff', '/staff', 'Non-teaching staff workspace, attendance & leave requests'],
                    ],
                  },
                  {
                    group: 'Learners, Families & Developer API',
                    desc: 'Self-service portals plus dynamic workspaces for any school-specific duty post.',
                    portals: [
                      ['Student Portal', '/student', 'Timetable PDF, grades, past questions, AI tutor & fee balance'],
                      ['Parent / Guardian Portal', '/parent', 'Multi-child overview, verified receipts, notices & messages'],
                      ['Developer Partner Portal', '/developers', 'API applications, scoped keys, usage & webhook integration'],
                      ['Custom Duty-Post Portal', 'Configurable', 'Automatically renders assigned modules for any Proprietor/Principal/VP custom post'],
                    ],
                  },
                ].map((section) => (
                  <div
                    key={section.group}
                    className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
                  >
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{section.group}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">{section.desc}</p>
                    </div>
                    <ul className="space-y-2.5">
                      {section.portals.map(([name, slug, summary]) => {
                        const isClickable = slug.startsWith('/');
                        return (
                          <li key={name} className="text-sm border-t border-slate-100 pt-2 first:border-t-0 first:pt-0">
                            <div className="flex items-baseline justify-between gap-2">
                              {isClickable ? (
                                <a
                                  href={slug}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    if (slug === '/developers' && onOpenMarketplace) {
                                      onOpenMarketplace();
                                    } else if (onOpenPortalRoute) {
                                      onOpenPortalRoute(slug);
                                    } else {
                                      window.location.assign(slug);
                                    }
                                  }}
                                  className="font-semibold text-slate-800 hover:text-blue-700 transition-colors"
                                >
                                  {name}
                                </a>
                              ) : (
                                <span className="font-semibold text-slate-800">{name}</span>
                              )}
                              {isClickable ? (
                                <a
                                  href={slug}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    if (slug === '/developers' && onOpenMarketplace) {
                                      onOpenMarketplace();
                                    } else if (onOpenPortalRoute) {
                                      onOpenPortalRoute(slug);
                                    } else {
                                      window.location.assign(slug);
                                    }
                                  }}
                                  className="text-[11px] font-mono text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/70 px-1.5 py-0.5 rounded shrink-0 transition-colors"
                                  title={`Open ${name} login shortcut (${slug})`}
                                >
                                  {slug}
                                </a>
                              ) : (
                                <code className="text-[11px] font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                                  {slug}
                                </code>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{summary}</p>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-8 border-t border-slate-200 space-y-8">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-1">
                  Built for Real School Work
                </p>
                <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
                  How {siteConfig.brandName} Helps Your School Every Day
                </h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed max-w-3xl">
                  From the first day a parent walks in to enroll a child, to the final afternoon when report cards are stamped and handed out, the goal is simple: less paperwork stress, fewer mistakes, and clear records everyone can trust.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-5">
                {FEATURES_SEO_SECTIONS.map((sec) => (
                  <article
                    key={sec.title}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 space-y-3"
                  >
                    {sec.eyebrow && (
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                        {sec.eyebrow}
                      </p>
                    )}
                    <h3 className="text-lg font-bold text-slate-950 leading-snug">{sec.title}</h3>
                    <p className="text-sm text-slate-700 leading-relaxed">{sec.body}</p>
                    {sec.points && sec.points.length > 0 && (
                      <ul className="space-y-2 pt-1">
                        {sec.points.map((pt) => (
                          <li key={pt} className="flex items-start gap-2 text-sm text-slate-700 leading-relaxed">
                            <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                ))}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="text-xl font-bold text-slate-950">Common Questions About Our Features</h2>
                <div className="divide-y divide-slate-100">
                  {FEATURES_FAQS.map((item) => (
                    <div key={item.q} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                      <h3 className="text-sm font-bold text-slate-900">{item.q}</h3>
                      <p className="text-sm text-slate-600 leading-relaxed">{item.a}</p>
                    </div>
                  ))}
                </div>
                <div className="pt-3 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => navigatePublic('pricing')}
                    className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
                  >
                    Compare Plans &amp; Pricing
                  </button>
                  <button
                    type="button"
                    onClick={() => navigatePublic('resources')}
                    className="px-5 py-2.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold cursor-pointer"
                  >
                    Read Practical Guides
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* PRICING VIEW */}
        {activeView === 'pricing' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-12">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-2">
                  SaaS Subscriptions & Manual Verification
                </p>
                <h1 className="text-3xl font-extrabold text-slate-950 tracking-tight">
                  Subscribe Your School with MTN MoMo or Orange Money
                </h1>
                <p className="text-slate-600 mt-3">
                  Select a plan, send payment using any enabled mobile money or Super Admin-configured gateway below, and submit your transaction reference for rapid activation.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-1 self-start">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    billingCycle === 'monthly' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('annual')}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    billingCycle === 'annual' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  Annual
                </button>
              </div>
            </div>

            {loading && plans.length === 0 ? (
              <div className="text-sm text-slate-500 py-8">Loading live subscription plans...</div>
            ) : plansError && plans.length === 0 ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-amber-900">Unable to load subscription plans from the live database.</p>
                  <p className="text-xs text-amber-800 mt-1">{plansError}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    setPlansError(null);
                    setSiteReloadTick((t) => t + 1);
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Retry Loading Plans
                </button>
              </div>
            ) : plans.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <p className="text-sm text-slate-600">No active subscription plans are currently published. Please publish plans in the Super Admin dashboard or check back shortly.</p>
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    setSiteReloadTick((t) => t + 1);
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Refresh Plans
                </button>
              </div>
            ) : (
              <div className="grid md:grid-cols-3 gap-6">
                {plans.map((plan) => {
                  const price = billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;
                  return (
                    <div
                      key={plan.id}
                      className={`rounded-2xl p-7 bg-white flex flex-col justify-between ${
                        plan.isFeatured ? 'border-2 border-blue-700 shadow-lg' : 'border border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-xl font-bold text-slate-950">{plan.name}</h2>
                          {plan.isFeatured && (
                            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                              Popular
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-600 mt-1 mb-5">{plan.tagline}</p>
                        <div className="pb-5 mb-5 border-b border-slate-100 tabular-nums">
                          <span className="text-3xl font-extrabold text-slate-950">
                            {plan.currency} {price.toLocaleString()}
                          </span>
                          <span className="text-sm text-slate-500 ml-1">
                            / {billingCycle === 'annual' ? `${plan.annualDurationDays || 365}d` : 'month'}
                          </span>
                          <p className="text-xs text-slate-500 mt-1">
                            Up to {plan.maxStudents.toLocaleString()} students · {plan.maxStaff.toLocaleString()} staff · {plan.storageLimitGb} GB storage
                          </p>
                        </div>
                        <ul className="space-y-2.5 text-sm text-slate-700 mb-8">
                          {plan.features.map((f, i) => (
                            <li key={i} className="flex items-start gap-2.5">
                              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenSubscribe(plan)}
                        className="w-full py-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors cursor-pointer"
                      >
                        Subscribe & Submit Payment Ref
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Active Payment Channels Display */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 sm:p-8">
              <h2 className="text-lg font-bold text-slate-950 mb-4 flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-blue-700" />
                Active KRR Global Payment Channels
              </h2>
              <div className="grid sm:grid-cols-2 gap-5">
                {paymentMethods.map((pm) => (
                  <div key={pm.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-950">{pm.name}</span>
                      <span className="text-xs font-mono text-slate-500 uppercase">{pm.code}</span>
                    </div>
                    <p className="text-sm text-slate-700">
                      Account Name: <strong>{pm.accountName || 'KRR Global'}</strong>
                    </p>
                    <p className="text-sm text-slate-700 tabular-nums">
                      Merchant / Number:{' '}
                      <strong>
                        {isPlaceholderContact(pm.accountNumber)
                          ? 'Provided upon inquiry via support email'
                          : pm.accountNumber}
                      </strong>{' '}
                      {pm.ussdCode && <span className="text-xs text-blue-700 ml-1">(USSD: {pm.ussdCode})</span>}
                    </p>
                    <p className="text-xs text-slate-500 leading-relaxed">{pm.instructions}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Plain-Language Pricing Guide & FAQs */}
            <div className="grid md:grid-cols-3 gap-6 pt-4">
              {PRICING_SEO_STEPS.map((item) => (
                <div key={item.step} className="rounded-xl border border-slate-200 bg-white p-6 space-y-2">
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-blue-50 text-blue-700 font-bold text-sm">
                    {item.step}
                  </span>
                  <h2 className="text-base font-bold text-slate-950">{item.title}</h2>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>

            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50 p-6 sm:p-7 space-y-4">
                <h2 className="text-xl font-bold text-slate-950">Included with Every School Plan</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  We believe pricing should be easy to explain at a PTA or board meeting—no surprise add-ons later in the term.
                </p>
                <ul className="space-y-3">
                  {PRICING_INCLUDED.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-sm text-slate-700 leading-relaxed">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 space-y-4">
                <h2 className="text-xl font-bold text-slate-950">Questions About Billing &amp; Activation</h2>
                <div className="divide-y divide-slate-100">
                  {PRICING_FAQS.map((item) => (
                    <div key={item.q} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                      <h3 className="text-sm font-bold text-slate-900">{item.q}</h3>
                      <p className="text-sm text-slate-600 leading-relaxed">{item.a}</p>
                    </div>
                  ))}
                </div>
                <p className="text-sm text-slate-600 pt-2">
                  Not sure which plan fits your student count?{' '}
                  <button
                    type="button"
                    onClick={() => navigatePublic('contact')}
                    className="font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Ask our team for a plain recommendation →
                  </button>
                </p>
              </div>
            </div>
          </section>
        )}

        {/* RESOURCES INDEX VIEW */}
        {activeView === 'resources' && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 py-16 space-y-8">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">
                Resource Center
              </p>
              <h1 className="text-3xl font-extrabold text-slate-950 tracking-tight">
                Practical Guides for School Leadership, Bursary &amp; Report Cards
              </h1>
              <p className="text-sm text-slate-600 max-w-2xl">
                Plain-language checklists written from everyday school office workflows—covering bilingual report cards, mobile money reconciliation, exam controls, and student welfare.
              </p>
            </div>

            {/* Featured Downloadable Self-Paced Navigation Guide (PDF) */}
            <div className="rounded-2xl bg-slate-950 text-white p-6 sm:p-8 border border-slate-800 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  <p className="text-xs font-bold uppercase tracking-widest text-sky-400">
                    Self-Paced Printable Handbook (8 Pages · PDF)
                  </p>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                    KRR Global User &amp; Navigation Guide (PDF)
                  </h2>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Read at your own pace to learn how to sign in, configure Nursery, Primary, and Secondary classes, navigate all 27 staff portals, run live classrooms, issue QR report cards, verify receipts, and install the app on your phone.
                  </p>
                </div>
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    disabled={guideBusy !== null}
                    onClick={() => handleGuidePdf(true)}
                    className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-60 text-white border border-white/25 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    {guideBusy === 'preview' ? 'Opening...' : 'Preview PDF'}
                  </button>
                  <button
                    type="button"
                    disabled={guideBusy !== null}
                    onClick={() => handleGuidePdf(false)}
                    className="min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    {guideBusy === 'download' ? 'Preparing PDF...' : 'Download Guide (PDF)'}
                  </button>
                </div>
              </div>
              {guideError && (
                <div className="rounded-lg bg-rose-950/70 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-100">
                  {guideError}
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between border-b border-slate-200 pb-4">
              <div className="flex flex-wrap gap-2">
                {resourceCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setResourceCategory(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      resourceCategory === cat
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="relative sm:w-64 shrink-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={resourceSearch}
                  onChange={(e) => setResourceSearch(e.target.value)}
                  placeholder="Search guides..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="space-y-6">
              {filteredArticles.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                  No guides match your filter. Try selecting &ldquo;All&rdquo; or clearing the search box.
                </div>
              ) : (
                filteredArticles.map((art) => (
                  <article
                    key={art.id}
                    className="border border-slate-200 rounded-2xl p-6 bg-white flex flex-col sm:flex-row gap-6 hover:border-blue-300 transition-colors"
                  >
                    {art.coverImageUrl && (
                      <img
                        src={art.coverImageUrl}
                        alt={art.title}
                        className="sm:w-56 h-44 object-cover rounded-xl shrink-0 bg-slate-100"
                      />
                    )}
                    <div className="flex flex-col justify-between space-y-3 flex-1">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-blue-700 mb-1">
                          {art.category} · {art.readMinutes} min read
                        </p>
                        <h2 className="text-xl font-bold text-slate-950 mb-2">{art.title}</h2>
                        <p className="text-sm text-slate-600 leading-relaxed">{art.summary}</p>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
                        <span>By {art.authorName}</span>
                        <button
                          type="button"
                          onClick={() => navigatePublic('article', art.slug)}
                          className="text-sm font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          Read full guide →
                        </button>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 sm:p-7 grid md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <h2 className="text-lg font-bold text-slate-950">How These Guides Are Written</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Every article in our resource center is written in plain everyday language around real school-office tasks—checking marks before closing day, reconciling tuition transfers, guiding live online lessons, and protecting family records.
                </p>
              </div>
              <div className="space-y-2">
                <h2 className="text-lg font-bold text-slate-950">Have a Topic You Would Like Covered?</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  If your school office runs into a recurring headache—from nursery progress templates to exam seating checklists—send us a short note and we will gladly prepare a clear guide for other educators too.
                </p>
                <div className="flex flex-wrap gap-4 pt-1 text-sm font-semibold">
                  <button
                    type="button"
                    onClick={() => navigatePublic('contact')}
                    className="text-blue-700 hover:underline cursor-pointer"
                  >
                    Suggest a guide →
                  </button>
                  <button
                    type="button"
                    onClick={() => navigatePublic('legal', 'editorial-policy')}
                    className="text-slate-700 hover:text-blue-700 hover:underline cursor-pointer"
                  >
                    Read our Editorial Policy
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* SINGLE ARTICLE VIEW */}
        {activeView === 'article' && (
          <article className="max-w-3xl mx-auto px-4 sm:px-6 py-16 space-y-6">
            <button
              type="button"
              onClick={() => navigatePublic('resources')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" /> Back to Resources
            </button>
            {currentArticle ? (
              <>
                <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">
                  {currentArticle.category} · {currentArticle.readMinutes} min read
                </p>
                <h1 className="text-3xl font-extrabold text-slate-950 leading-tight">
                  {currentArticle.title}
                </h1>
                <p className="text-sm text-slate-500">
                  By {currentArticle.authorName} · Published{' '}
                  {new Date(currentArticle.publishedAt).toLocaleDateString()}
                </p>
                {currentArticle.coverImageUrl && (
                  <img
                    src={currentArticle.coverImageUrl}
                    alt={currentArticle.title}
                    className="w-full h-72 object-cover rounded-2xl border border-slate-200"
                  />
                )}
                {renderFormattedBody(currentArticle.contentBody)}

                <div className="pt-8 mt-8 border-t border-slate-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-950">More Practical Guides</h2>
                    <button
                      type="button"
                      onClick={() => navigatePublic('legal', 'editorial-policy')}
                      className="text-xs font-semibold text-slate-500 hover:text-blue-700 cursor-pointer"
                    >
                      Editorial Policy →
                    </button>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    {availableArticles
                      .filter((a) => a.slug !== currentArticle.slug)
                      .slice(0, 2)
                      .map((rel) => (
                        <button
                          key={rel.id}
                          type="button"
                          onClick={() => navigatePublic('article', rel.slug)}
                          className="text-left p-4 rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-300 transition-colors cursor-pointer"
                        >
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 mb-1">
                            {rel.category}
                          </p>
                          <p className="text-sm font-bold text-slate-950 leading-snug">{rel.title}</p>
                        </button>
                      ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="py-12 text-slate-600">Article not found.</div>
            )}
          </article>
        )}

        {/* ABOUT VIEW */}
        {activeView === 'about' && (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-16 space-y-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-2">
                About {siteConfig.brandName}
              </p>
              <h1 className="text-3xl font-extrabold text-slate-950 tracking-tight">
                {getPageBySlug('about')?.title || `About ${siteConfig.brandName}`}
              </h1>
            </div>
            <img
              src="/assets/images/krr_classroom_analytics_1797348961372.jpg"
              alt="KRR Global Academic Technology"
              className="w-full h-72 object-cover rounded-2xl border border-slate-200"
            />
            {renderFormattedBody(getPageBySlug('about')?.bodyMarkdown || '')}

            <div className="space-y-6 pt-4">
              {ABOUT_SECTIONS.map((sec) => (
                <article key={sec.title} className="space-y-2 border-t border-slate-200 pt-6 first:border-t-0 first:pt-0">
                  {sec.eyebrow && (
                    <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">
                      {sec.eyebrow}
                    </p>
                  )}
                  <h2 className="text-2xl font-bold text-slate-950 tracking-tight">{sec.title}</h2>
                  <p className="text-[15.5px] text-slate-700 leading-relaxed">{sec.body}</p>
                </article>
              ))}
            </div>

            <div className="space-y-5 pt-6 border-t border-slate-200">
              <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
                What We Care About Most
              </h2>
              <div className="grid sm:grid-cols-2 gap-5">
                {ABOUT_VALUES.map((val) => (
                  <div key={val.title} className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-1.5">
                    <h3 className="text-base font-bold text-slate-950">{val.title}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{val.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 max-w-xl">
                <h2 className="text-lg font-bold text-slate-950">Want to see how it fits your school?</h2>
                <p className="text-sm text-slate-600">
                  Read our plain-language guides or send us a question about your Nursery, Primary, or Secondary setup.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => navigatePublic('features')}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold cursor-pointer"
                >
                  Explore Features
                </button>
                <button
                  type="button"
                  onClick={() => navigatePublic('contact')}
                  className="px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
                >
                  Contact Us
                </button>
              </div>
            </div>
          </section>
        )}

        {/* CONTACT VIEW */}
        {activeView === 'contact' && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 py-16 grid md:grid-cols-12 gap-10">
            <div className="md:col-span-5 space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 mb-2">
                  Contact & Onboarding
                </p>
                <h1 className="text-3xl font-extrabold text-slate-950 tracking-tight">
                  {getPageBySlug('contact')?.title || 'Contact KRR Global'}
                </h1>
              </div>
              {renderFormattedBody(getPageBySlug('contact')?.bodyMarkdown || '')}
              <div className="space-y-3 pt-4 border-t border-slate-200 text-sm text-slate-700">
                <p className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-blue-700" /> {siteConfig.supportEmail}
                </p>
                {!isPlaceholderContact(siteConfig.supportPhone) && (
                  <p className="flex items-center gap-2.5">
                    <Phone className="w-4 h-4 text-blue-700" /> {siteConfig.supportPhone}
                  </p>
                )}
                <p className="flex items-center gap-2.5">
                  <MapPin className="w-4 h-4 text-blue-700" /> {siteConfig.headquartersAddress}
                </p>
              </div>
            </div>

            <div className="md:col-span-7 bg-slate-50 border border-slate-200 rounded-2xl p-6 sm:p-8">
              <h2 className="text-xl font-bold text-slate-950 mb-4">Send an Institutional Inquiry</h2>
              {siteConfig.contactFormSmtpReady === false && (
                <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Email delivery via SMTP is currently being finalized. Please email{' '}
                    <strong>{siteConfig.supportEmail}</strong> directly while SMTP settings are completed in the Super Admin dashboard.
                  </span>
                </div>
              )}
              <form onSubmit={handleContactSubmit} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={contactForm.fullName}
                      onChange={(e) => setContactForm({ ...contactForm, fullName: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address *</label>
                    <input
                      type="email"
                      required
                      value={contactForm.email}
                      onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm"
                    />
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">School / Institution</label>
                    <input
                      type="text"
                      value={contactForm.schoolName}
                      onChange={(e) => setContactForm({ ...contactForm, schoolName: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Subject *</label>
                    <input
                      type="text"
                      required
                      value={contactForm.subject}
                      onChange={(e) => setContactForm({ ...contactForm, subject: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Message *</label>
                  <textarea
                    rows={4}
                    required
                    value={contactForm.message}
                    onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm"
                  />
                </div>
                {contactFeedback && (
                  <div
                    className={`p-3 rounded-lg text-sm flex items-center gap-2 ${
                      contactFeedback.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
                    }`}
                  >
                    {contactFeedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                    <span>{contactFeedback.msg}</span>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={contactSubmitting}
                  className="px-6 py-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {contactSubmitting ? 'Sending Inquiry...' : 'Submit Inquiry'}
                </button>
              </form>
            </div>

            <div className="md:col-span-12 pt-8 border-t border-slate-200 space-y-8">
              <div className="grid md:grid-cols-12 gap-6">
                <div className="md:col-span-5 rounded-2xl border border-slate-200 bg-slate-50 p-6 space-y-3">
                  <h2 className="text-lg font-bold text-slate-950">Helpful Details to Include</h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Sharing a few short details in your first message helps us give you a clear answer without going back and forth:
                  </p>
                  <ul className="space-y-2.5">
                    {CONTACT_RESPONSE_TIPS.map((tip) => (
                      <li key={tip} className="flex items-start gap-2 text-sm text-slate-700 leading-relaxed">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="md:col-span-7 space-y-4">
                  <h2 className="text-xl font-bold text-slate-950">Quick Help Topics</h2>
                  <div className="grid sm:grid-cols-2 gap-4">
                    {CONTACT_HELP_TOPICS.map((topic) => (
                      <div key={topic.title} className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
                        <h3 className="text-sm font-bold text-slate-950">{topic.title}</h3>
                        <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">{topic.answer}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-sm text-slate-700">
                  Looking for self-service help right now? Browse our step-by-step guides or check a report card QR code instantly.
                </p>
                <div className="flex flex-wrap gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigatePublic('resources')}
                    className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold cursor-pointer"
                  >
                    Guides &amp; Articles
                  </button>
                  <button
                    type="button"
                    onClick={() => navigatePublic('verify')}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
                  >
                    Verify Report
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* VERIFY QR VIEW */}
        {activeView === 'verify' && (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-14 space-y-10">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">
                Public Document Authenticity Check
              </p>
              <h1 className="text-3xl font-extrabold text-slate-950 tracking-tight">
                Verify Report Cards &amp; Official Fee Receipts
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
                Confirm whether a printed or digital report card or tuition receipt issued on {siteConfig.brandName} is genuinely approved and unaltered by scanning its QR code with your camera, uploading a photo/screenshot, or entering the verification code.
              </p>
            </div>
            <ReportCardQrScanner
              initialCode={
                typeof window !== 'undefined'
                  ? new URLSearchParams(window.location.search).get('code') || ''
                  : ''
              }
            />

            <div className="pt-6 border-t border-slate-200 space-y-8">
              <div>
                <h2 className="text-2xl font-bold text-slate-950 tracking-tight mb-4">
                  How Document Verification Works
                </h2>
                <div className="grid md:grid-cols-3 gap-5">
                  {VERIFY_STEPS.map((item) => (
                    <div key={item.step} className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-blue-50 text-blue-700 font-bold text-sm">
                        {item.step}
                      </span>
                      <h3 className="text-base font-bold text-slate-950">{item.title}</h3>
                      <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 space-y-3">
                  <h2 className="text-lg font-bold text-slate-950">What a Confirmed Check Tells You</h2>
                  <ul className="space-y-2.5">
                    {VERIFY_CONFIRMS.map((item) => (
                      <li key={item} className="flex items-start gap-2.5 text-sm text-slate-700 leading-relaxed">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
                  <h2 className="text-lg font-bold text-slate-950">If a Code Does Not Match Right Away</h2>
                  <div className="space-y-3">
                    {VERIFY_TROUBLESHOOTING.map((row) => (
                      <div key={row.issue} className="space-y-0.5">
                        <h3 className="text-sm font-bold text-slate-900">{row.issue}</h3>
                        <p className="text-sm text-slate-600 leading-relaxed">{row.fix}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="text-xl font-bold text-slate-950">Questions About Verification</h2>
                <div className="divide-y divide-slate-100">
                  {VERIFY_FAQS.map((item) => (
                    <div key={item.q} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                      <h3 className="text-sm font-bold text-slate-900">{item.q}</h3>
                      <p className="text-sm text-slate-600 leading-relaxed">{item.a}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* LEGAL & COMPLIANCE PAGES VIEW */}
        {activeView === 'legal' && (
          <section className="max-w-3xl mx-auto px-4 sm:px-6 py-16 space-y-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">
              Platform Compliance & Policies
            </p>
            <h1 className="text-3xl font-extrabold text-slate-950 tracking-tight">
              {getPageBySlug(legalSlug)?.title || 'Platform Policy'}
            </h1>
            {renderFormattedBody(getPageBySlug(legalSlug)?.bodyMarkdown || 'Policy content unavailable.')}
          </section>
        )}
      </main>

      {/* Public Footer */}
      <footer className="bg-slate-950 text-slate-200 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 grid sm:grid-cols-2 md:grid-cols-4 gap-10">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <img
                src="/assets/images/krr_platform_crest_1797348958579.jpg"
                alt={siteConfig.brandName}
                className="w-9 h-9 rounded object-cover"
              />
              <span className="font-bold text-lg text-white">{siteConfig.brandName}</span>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">{siteConfig.tagline}</p>
            {(siteConfig.websiteUrl || siteConfig.domain) && (
              <a
                href={siteConfig.websiteUrl || siteConfig.domain}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-sm text-blue-300 hover:text-white hover:underline break-all"
              >
                {siteConfig.websiteUrl || siteConfig.domain}
              </a>
            )}
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white mb-4">Quick Links</h3>
            <ul className="space-y-2.5 text-[15px]">
              <li><button type="button" onClick={() => navigatePublic('features')} className="text-slate-200 hover:text-white hover:underline cursor-pointer py-0.5">Features</button></li>
              <li><button type="button" onClick={() => navigatePublic('pricing')} className="text-slate-200 hover:text-white hover:underline cursor-pointer py-0.5">Pricing</button></li>
              <li><button type="button" onClick={() => navigatePublic('resources')} className="text-slate-200 hover:text-white hover:underline cursor-pointer py-0.5">Guides & Articles</button></li>
              <li>
                <button
                  type="button"
                  disabled={guideBusy !== null}
                  onClick={() => handleGuidePdf(false)}
                  className="text-sky-300 hover:text-white hover:underline py-0.5 inline-block font-medium cursor-pointer disabled:opacity-60"
                >
                  Download Navigation Guide (PDF)
                </button>
              </li>
              <li><button type="button" onClick={() => navigatePublic('verify')} className="text-slate-200 hover:text-white hover:underline cursor-pointer py-0.5">Verify a Report Card</button></li>
              {onOpenMarketplace && (
                <li><button type="button" onClick={onOpenMarketplace} className="text-slate-200 hover:text-white hover:underline cursor-pointer py-0.5">Developer API</button></li>
              )}
              <li><button type="button" onClick={onOpenLogin} className="text-slate-200 hover:text-white hover:underline cursor-pointer py-0.5">School Login</button></li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white mb-4">Policies</h3>
            <ul className="space-y-2.5 text-[15px]">
              <li><button type="button" onClick={() => navigatePublic('legal', 'privacy-policy')} className="text-slate-200 hover:text-white hover:underline cursor-pointer py-0.5">Privacy Policy</button></li>
              <li><button type="button" onClick={() => navigatePublic('legal', 'terms-of-service')} className="text-slate-200 hover:text-white hover:underline cursor-pointer py-0.5">Terms of Service</button></li>
              <li><button type="button" onClick={() => navigatePublic('legal', 'cookie-policy')} className="text-slate-200 hover:text-white hover:underline cursor-pointer py-0.5">Cookie Policy</button></li>
              <li><button type="button" onClick={() => navigatePublic('legal', 'disclaimer')} className="text-slate-200 hover:text-white hover:underline cursor-pointer py-0.5">Editorial Disclaimer</button></li>
              <li><button type="button" onClick={() => navigatePublic('legal', 'editorial-policy')} className="text-slate-200 hover:text-white hover:underline cursor-pointer py-0.5">Editorial Policy</button></li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white mb-4">Help & Support</h3>
            <ul className="space-y-2.5 text-[15px] text-slate-300">
              <li>Email: {siteConfig.supportEmail}</li>
              {!isPlaceholderContact(siteConfig.supportPhone) && (
                <li>Phone: {siteConfig.supportPhone}</li>
              )}
              <li>{siteConfig.headquartersAddress}</li>
              <li><button type="button" onClick={() => navigatePublic('contact')} className="text-blue-300 hover:text-white hover:underline cursor-pointer py-0.5 font-medium">Contact Us →</button></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-slate-800 py-5 px-4 text-center text-sm text-slate-300 space-y-2">
          {Array.isArray(siteConfig.footerLinks) && siteConfig.footerLinks.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-5 text-slate-200">
              {siteConfig.footerLinks.map((lnk) => (
                <a
                  key={`${lnk.label}-${lnk.url}`}
                  href={lnk.url}
                  target={lnk.url.startsWith('/') ? undefined : '_blank'}
                  rel={lnk.url.startsWith('/') ? undefined : 'noreferrer'}
                  className="hover:text-white hover:underline"
                >
                  {lnk.label}
                </a>
              ))}
            </div>
          )}
          <p>
            {siteConfig.footerText ||
              `© ${new Date().getFullYear()} ${siteConfig.brandName} (${siteConfig.websiteUrl || siteConfig.domain}). All rights reserved.`}
          </p>
        </div>
      </footer>

      {/* SaaS Subscription Manual Payment Checkout Modal */}
      {checkoutPlan && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 my-8">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 mb-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                  School SaaS Subscription Checkout
                </p>
                <h2 className="text-xl font-bold text-slate-950">
                  {checkoutPlan.name} ·{' '}
                  <span className="tabular-nums">
                    {checkoutPlan.currency}{' '}
                    {(billingCycle === 'annual' ? checkoutPlan.annualPrice : checkoutPlan.monthlyPrice).toLocaleString()}
                  </span>{' '}
                  ({billingCycle})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {subFeedback?.ok ? (
              <div className="space-y-4 py-4">
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-2">
                  <div className="flex items-center gap-2 font-bold">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    Subscription Payment Submitted
                  </div>
                  <p className="text-sm">{subFeedback.msg}</p>
                  {subFeedback.refId && (
                    <p className="text-xs font-mono bg-white px-2.5 py-1.5 rounded border border-emerald-200 inline-block">
                      Subscription Reference: {subFeedback.refId}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setCheckoutPlan(null)}
                  className="w-full py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubscribeSubmit} className="space-y-4">
                {/* Payment Channel Selector */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    1. Select Payment Method (Configured by Super Admin) *
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {paymentMethods.map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setSubForm({ ...subForm, paymentMethodCode: pm.code })}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          subForm.paymentMethodCode === pm.code
                            ? 'border-blue-700 bg-blue-50/70'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-950">{pm.name}</div>
                        <div className="text-[11px] text-slate-600 tabular-nums mt-0.5">
                          {isPlaceholderContact(pm.accountNumber) ? 'Request active line via support' : pm.accountNumber}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {selectedMethod && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                    <p className="font-bold">
                      Send {checkoutPlan.currency}{' '}
                      {(billingCycle === 'annual' ? checkoutPlan.annualPrice : checkoutPlan.monthlyPrice).toLocaleString()} to{' '}
                      {selectedMethod.accountName} (
                      {isPlaceholderContact(selectedMethod.accountNumber)
                        ? 'contact support for active number'
                        : selectedMethod.accountNumber}
                      )
                    </p>
                    <p>{selectedMethod.instructions}</p>
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">School Name *</label>
                    <input
                      type="text"
                      required
                      value={subForm.schoolName}
                      onChange={(e) => setSubForm({ ...subForm, schoolName: e.target.value })}
                      placeholder="e.g. Victoria Bilingual College"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Official Admin Email *</label>
                    <input
                      type="email"
                      required
                      value={subForm.contactEmail}
                      onChange={(e) => setSubForm({ ...subForm, contactEmail: e.target.value })}
                      placeholder="director@school.edu"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Payer Full Name *</label>
                    <input
                      type="text"
                      required
                      value={subForm.payerName}
                      onChange={(e) => setSubForm({ ...subForm, payerName: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Payer Phone Number *</label>
                    <input
                      type="text"
                      required
                      value={subForm.payerPhone}
                      onChange={(e) => setSubForm({ ...subForm, payerPhone: e.target.value })}
                      placeholder="e.g. +237 671 234 567"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Transaction ID / Reference *
                    </label>
                    <input
                      type="text"
                      required
                      value={subForm.transactionRef}
                      onChange={(e) => setSubForm({ ...subForm, transactionRef: e.target.value })}
                      placeholder="e.g. MOMO-94810293"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Billing Cycle</label>
                    <select
                      value={billingCycle}
                      onChange={(e) => setBillingCycle(e.target.value as 'monthly' | 'annual')}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    >
                      <option value="monthly">Monthly ({checkoutPlan.currency} {checkoutPlan.monthlyPrice.toLocaleString()})</option>
                      <option value="annual">Annual ({checkoutPlan.currency} {checkoutPlan.annualPrice.toLocaleString()})</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Proof / Notes (Optional)</label>
                  <input
                    type="text"
                    value={subForm.proofNotes}
                    onChange={(e) => setSubForm({ ...subForm, proofNotes: e.target.value })}
                    placeholder="SMS confirmation timestamp or campus branch note"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>

                {subFeedback && !subFeedback.ok && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{subFeedback.msg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={subSubmitting}
                  className="w-full py-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {subSubmitting ? 'Submitting Payment...' : 'Submit Subscription for Super Admin Verification'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
      <ParentRegistrationModal
        isOpen={showParentRegModal}
        onClose={() => setShowParentRegModal(false)}
      />
    </div>
  );
};
