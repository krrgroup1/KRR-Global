import {
  SchoolProfile,
  SchoolConfiguration,
  GradingScaleConfig,
  GradeScaleItem,
  SubjectCoefficientVersion,
  ModuleId,
} from '../../types/index.ts';

export class ConfigEngine {
  private static loadedFonts = new Set<string>();

  /**
   * Applies the white-label theme to document CSS variables, HTML head metadata, and document title dynamically.
   * Allows live preview and zero-source-code customization for each school tenant.
   */
  public static applySchoolTheme(
    branding: Partial<SchoolProfile['theme']> | any,
    schoolInfo?: { name?: string; shortName?: string; faviconUrl?: string; logoUrl?: string }
  ) {
    if (typeof document === 'undefined' || !branding) return;

    const root = document.documentElement;

    // 1. Color Tokens
    if (branding.primaryColor) {
      root.style.setProperty('--school-primary', branding.primaryColor);
      root.style.setProperty('--school-primary-light', `${branding.primaryColor}1a`); // 10% opacity
    }
    if (branding.secondaryColor) root.style.setProperty('--school-secondary', branding.secondaryColor);
    if (branding.accentColor) root.style.setProperty('--school-accent', branding.accentColor);
    if (branding.backgroundColor) root.style.setProperty('--school-bg', branding.backgroundColor);
    if (branding.surfaceColor) root.style.setProperty('--school-surface', branding.surfaceColor);
    if (branding.textColor) root.style.setProperty('--school-text', branding.textColor);

    // 2. Border Radius Token
    const radiusMap: Record<string, string> = {
      none: '0px',
      sm: '4px',
      md: '8px',
      lg: '16px',
      xl: '24px',
      full: '9999px',
    };
    if (branding.borderRadius) {
      root.style.setProperty('--school-radius', radiusMap[branding.borderRadius] || '8px');
    }

    // 3. Card & Shadow Style Token
    const cardShadowMap: Record<string, string> = {
      flat: 'none',
      elevated: '0 4px 14px -2px rgba(0, 0, 0, 0.08), 0 2px 6px -2px rgba(0, 0, 0, 0.04)',
      outlined: '0 0 0 1px rgba(0, 0, 0, 0.06)',
      glass: '0 8px 32px 0 rgba(31, 38, 135, 0.07)',
    };
    if (branding.cardStyle) {
      root.style.setProperty('--school-card-shadow', cardShadowMap[branding.cardStyle] || 'none');
    }

    // 4. Sidebar Aesthetic Tokens
    if (branding.sidebarStyle) {
      if (branding.sidebarStyle === 'dark') {
        root.style.setProperty('--school-sidebar-bg', '#0f172a');
        root.style.setProperty('--school-sidebar-text', '#cbd5e1');
        root.style.setProperty('--school-sidebar-border', '#1e293b');
      } else if (branding.sidebarStyle === 'light') {
        root.style.setProperty('--school-sidebar-bg', '#ffffff');
        root.style.setProperty('--school-sidebar-text', '#334155');
        root.style.setProperty('--school-sidebar-border', '#e2e8f0');
      } else if (branding.sidebarStyle === 'brand') {
        root.style.setProperty('--school-sidebar-bg', branding.primaryColor || '#1e3a8a');
        root.style.setProperty('--school-sidebar-text', '#ffffff');
        root.style.setProperty('--school-sidebar-border', 'rgba(255,255,255,0.1)');
      } else if (branding.sidebarStyle === 'glass') {
        root.style.setProperty('--school-sidebar-bg', 'rgba(15, 23, 42, 0.85)');
        root.style.setProperty('--school-sidebar-text', '#f8fafc');
        root.style.setProperty('--school-sidebar-border', 'rgba(255,255,255,0.1)');
      }
    }

    // 5. Typography Font Injection
    const fontHeading = branding.fontHeadings || branding.fontFamily;
    const fontBody = branding.fontBody || branding.fontFamily;

    if (fontHeading) {
      root.style.setProperty('--school-font-heading', fontHeading);
      this.ensureGoogleFontLoaded(fontHeading);
    }
    if (fontBody) {
      root.style.setProperty('--school-font-body', fontBody);
      this.ensureGoogleFontLoaded(fontBody);
    }

    // 6. Color Scheme (Light / Dark / System)
    if (branding.colorScheme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
    } else if (branding.colorScheme === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      root.classList.remove('dark', 'light');
    }

    // 7. Custom CSS Injection (if provided)
    if (branding.customCss) {
      let customStyleEl = document.getElementById('school-custom-css');
      if (!customStyleEl) {
        customStyleEl = document.createElement('style');
        customStyleEl.id = 'school-custom-css';
        document.head.appendChild(customStyleEl);
      }
      customStyleEl.textContent = branding.customCss;
    }

    // 8. Dynamic Browser Title
    if (schoolInfo?.name) {
      document.title = `${schoolInfo.name} | School Management System`;
    }

    // 9. Dynamic Favicon Injection
    const faviconUrl = schoolInfo?.faviconUrl || schoolInfo?.logoUrl || branding.faviconUrl || branding.logoUrl;
    if (faviconUrl) {
      let link: HTMLLinkElement | null = document.querySelector("link[rel~='icon']");
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.getElementsByTagName('head')[0].appendChild(link);
      }
      link.href = faviconUrl;
    }

    // 10. Dynamic PWA Theme-Color Meta Tag
    if (branding.primaryColor) {
      let metaTheme = document.querySelector("meta[name='theme-color']");
      if (!metaTheme) {
        metaTheme = document.createElement('meta');
        metaTheme.setAttribute('name', 'theme-color');
        document.head.appendChild(metaTheme);
      }
      metaTheme.setAttribute('content', branding.primaryColor);
    }
  }

  /**
   * Loads Google Webfonts dynamically into document head if needed
   */
  private static ensureGoogleFontLoaded(fontName: string) {
    if (typeof document === 'undefined') return;
    const cleanName = fontName.split(',')[0].trim().replace(/['"]/g, '');
    const standardWebSafe = ['Arial', 'Helvetica', 'Times New Roman', 'Georgia', 'system-ui', 'sans-serif', 'serif', 'monospace'];
    if (standardWebSafe.includes(cleanName) || this.loadedFonts.has(cleanName)) return;

    this.loadedFonts.add(cleanName);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(cleanName)}:wght@300;400;500;600;700;800&display=swap`;
    document.head.appendChild(link);
  }

  /**
   * Evaluates if a given module is enabled for the school.
   */
  public static isModuleEnabled(config: SchoolConfiguration, moduleId: ModuleId): boolean {
    if (config.modules[moduleId] !== undefined) {
      return config.modules[moduleId];
    }
    // Default core modules to true
    return true;
  }

  /**
   * Resolves the historical coefficient for a subject in a specific academic year.
   * Ensures historical integrity: changes in 2026-2027 never rewrite 2025-2026 calculations!
   */
  public static getHistoricalCoefficient(
    config: SchoolConfiguration,
    subjectId: string,
    academicYearId: string,
    defaultCoefficient: number = 1
  ): number {
    const versionMatch = config.academicRules.coefficientVersions.find(
      (v) => v.subjectId === subjectId && v.academicYearId === academicYearId
    );
    if (versionMatch) {
      return versionMatch.coefficient;
    }
    return defaultCoefficient;
  }

  /**
   * Calculates the Grade Item (Letter, GPA, Remarks, Color) given a percentage and active grading scale.
   */
  public static calculateGrade(
    scale: GradingScaleConfig,
    percentage: number
  ): GradeScaleItem {
    const sorted = [...scale.grades].sort((a, b) => b.minPercentage - a.minPercentage);
    for (const item of sorted) {
      if (percentage >= item.minPercentage && percentage <= item.maxPercentage) {
        return item;
      }
    }
    return (
      sorted[sorted.length - 1] || {
        letter: 'F',
        minPercentage: 0,
        maxPercentage: 49,
        gpaPoint: 0.0,
        remarks: 'Fail',
        color: '#ef4444',
      }
    );
  }

  /**
   * Computes weighted GPA / average for a series of subjects respecting frozen/historical coefficients.
   */
  public static computeWeightedAverage(
    results: { scorePercentage: number; appliedCoefficient: number }[]
  ): { weightedAverage: number; totalCoefficients: number } {
    if (results.length === 0) {
      return { weightedAverage: 0, totalCoefficients: 0 };
    }
    let totalWeightedScore = 0;
    let totalCoefficients = 0;

    for (const res of results) {
      const coeff = res.appliedCoefficient || 1;
      totalWeightedScore += res.scorePercentage * coeff;
      totalCoefficients += coeff;
    }

    const weightedAverage = totalCoefficients > 0 ? totalWeightedScore / totalCoefficients : 0;
    return {
      weightedAverage: Math.round(weightedAverage * 100) / 100,
      totalCoefficients,
    };
  }
}
