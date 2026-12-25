import React, { useState, useEffect } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { THEME_PRESETS, ThemePresetDefinition } from '../../engine/config/themePresets.ts';
import { ConfigEngine } from '../../engine/config/ConfigEngine.ts';
import { ThemePresetName, BorderRadiusOption, ButtonStyleOption, CardStyleOption, SidebarStyleOption, ColorSchemeOption } from '../../types/school.ts';
import {
  Palette,
  Check,
  RefreshCw,
  Sparkles,
  Building,
  Phone,
  Mail,
  MapPin,
  Sliders,
  Type,
  Globe,
  Share2,
  ShieldCheck,
  Eye,
  Layout,
  FileText,
  DollarSign,
  Smartphone,
  CheckCircle2,
  Video,
  Image as ImageIcon,
  Maximize2,
  Undo2,
  Layers,
  Save,
  Download,
} from 'lucide-react';

interface BrandingStudioProps {
  onOpenLoginPreview?: () => void;
}

export const BrandingStudio: React.FC<BrandingStudioProps> = ({ onOpenLoginPreview }) => {
  const { currentSchool, completeConfig, saveDraftCategory, publishConfiguration, resetCategoryToDefault, governancePolicy, formatSchoolMoney } = useTenant();

  const [activeSubTab, setActiveSubTab] = useState<'presets' | 'identity' | 'theme' | 'typography' | 'login' | 'documents' | 'pwa'>('presets');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [previewDocumentType, setPreviewDocumentType] = useState<'report_card' | 'invoice' | 'receipt' | 'email'>('report_card');

  // Form State
  const [profileForm, setProfileForm] = useState({
    name: completeConfig.profile?.name || currentSchool.name,
    shortName: completeConfig.profile?.shortName || currentSchool.shortName,
    tenantCode: completeConfig.profile?.tenantCode || currentSchool.tenantCode,
    motto: completeConfig.profile?.motto || currentSchool.motto,
    establishedYear: completeConfig.profile?.establishedYear || currentSchool.establishedYear,
    accreditationNumber: completeConfig.profile?.accreditationNumber || currentSchool.accreditationNumber || '',
    taxId: completeConfig.profile?.taxId || currentSchool.taxId || '',
    email: completeConfig.profile?.email || currentSchool.email,
    phone: completeConfig.profile?.phone || currentSchool.phone,
    website: completeConfig.profile?.website || currentSchool.website || '',
    street: completeConfig.profile?.address?.street || currentSchool.address.street,
    city: completeConfig.profile?.address?.city || currentSchool.address.city,
    stateProvince: completeConfig.profile?.address?.stateProvince || currentSchool.address.stateProvince,
    postalCode: completeConfig.profile?.address?.postalCode || currentSchool.address.postalCode,
    country: completeConfig.profile?.address?.country || currentSchool.address.country,
    twitter: completeConfig.profile?.socialLinks?.twitter || currentSchool.socialLinks?.twitter || '',
    facebook: completeConfig.profile?.socialLinks?.facebook || currentSchool.socialLinks?.facebook || '',
    instagram: completeConfig.profile?.socialLinks?.instagram || currentSchool.socialLinks?.instagram || '',
    linkedin: completeConfig.profile?.socialLinks?.linkedin || currentSchool.socialLinks?.linkedin || '',
    youtube: completeConfig.profile?.socialLinks?.youtube || currentSchool.socialLinks?.youtube || '',
  });

  const [brandingForm, setBrandingForm] = useState({
    logoUrl: completeConfig.branding?.logoUrl || currentSchool.logoUrl,
    darkLogoUrl: completeConfig.branding?.darkLogoUrl || currentSchool.darkLogoUrl || '',
    faviconUrl: completeConfig.branding?.faviconUrl || currentSchool.faviconUrl || '',
    schoolSealUrl: completeConfig.branding?.schoolSealUrl || currentSchool.schoolSealUrl || '',
    primaryColor: completeConfig.branding?.primaryColor || currentSchool.theme.primaryColor,
    secondaryColor: completeConfig.branding?.secondaryColor || currentSchool.theme.secondaryColor,
    accentColor: completeConfig.branding?.accentColor || currentSchool.theme.accentColor,
    backgroundColor: completeConfig.branding?.backgroundColor || currentSchool.theme.backgroundColor,
    surfaceColor: completeConfig.branding?.surfaceColor || currentSchool.theme.surfaceColor,
    textColor: completeConfig.branding?.textColor || currentSchool.theme.textColor,
    borderRadius: (completeConfig.branding?.borderRadius || currentSchool.theme.borderRadius || 'md') as BorderRadiusOption,
    buttonStyle: (completeConfig.branding?.buttonStyle || currentSchool.theme.buttonStyle || 'solid') as ButtonStyleOption,
    cardStyle: (completeConfig.branding?.cardStyle || currentSchool.theme.cardStyle || 'outlined') as CardStyleOption,
    sidebarStyle: (completeConfig.branding?.sidebarStyle || currentSchool.theme.sidebarStyle || 'dark') as SidebarStyleOption,
    fontHeadings: completeConfig.branding?.fontHeadings || currentSchool.theme.fontHeadings || 'Plus Jakarta Sans, sans-serif',
    fontBody: completeConfig.branding?.fontBody || currentSchool.theme.fontBody || 'Inter, sans-serif',
    fontScale: (completeConfig.branding?.fontScale || currentSchool.theme.fontScale || 'normal') as 'compact' | 'normal' | 'large',
    activePreset: (completeConfig.branding?.activePreset || 'Classic') as ThemePresetName,
    customCss: completeConfig.branding?.customCss || '',
  });

  const [themeForm, setThemeForm] = useState({
    colorScheme: (completeConfig.theme?.colorScheme || 'light') as ColorSchemeOption,
    density: completeConfig.theme?.density || 'comfortable',
    contrast: completeConfig.theme?.contrast || 'normal',
    headerStyle: completeConfig.theme?.headerStyle || 'bordered',
    sidebarStyle: (completeConfig.theme?.sidebarStyle || 'dark') as SidebarStyleOption,
    animationsEnabled: completeConfig.theme?.animationsEnabled ?? true,
  });

  const [loginScreenForm, setLoginScreenForm] = useState({
    showLogo: completeConfig.branding?.loginScreen?.showLogo ?? true,
    showSchoolName: completeConfig.branding?.loginScreen?.showSchoolName ?? true,
    showMotto: completeConfig.branding?.loginScreen?.showMotto ?? true,
    showSchoolSeal: completeConfig.branding?.loginScreen?.showSchoolSeal ?? true,
    backgroundType: completeConfig.branding?.loginScreen?.backgroundType || 'image',
    backgroundImageUrl: completeConfig.branding?.loginScreen?.backgroundImageUrl || '/assets/images/krr_hero_campus_1797348959985.jpg',
    backgroundVideoUrl: completeConfig.branding?.loginScreen?.backgroundVideoUrl || 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    backgroundOverlayOpacity: completeConfig.branding?.loginScreen?.backgroundOverlayOpacity ?? 0.65,
    welcomeMessage: completeConfig.branding?.loginScreen?.welcomeMessage || 'Welcome to the Official Academic Portal',
    loginMessage: completeConfig.branding?.loginScreen?.loginMessage || 'Please sign in with your verified institutional credentials.',
    footerText: completeConfig.branding?.loginScreen?.footerText || `© ${new Date().getFullYear()} ${currentSchool.name}. All rights reserved.`,
    showContactInfo: completeConfig.branding?.loginScreen?.showContactInfo ?? true,
    supportEmail: completeConfig.branding?.loginScreen?.supportEmail || currentSchool.email,
    supportPhone: completeConfig.branding?.loginScreen?.supportPhone || currentSchool.phone,
    cardPosition: completeConfig.branding?.loginScreen?.cardPosition || 'center',
    cardGlassmorphism: completeConfig.branding?.loginScreen?.cardGlassmorphism ?? true,
  });

  // Sync on tenant switch
  useEffect(() => {
    setProfileForm({
      name: completeConfig.profile?.name || currentSchool.name,
      shortName: completeConfig.profile?.shortName || currentSchool.shortName,
      tenantCode: completeConfig.profile?.tenantCode || currentSchool.tenantCode,
      motto: completeConfig.profile?.motto || currentSchool.motto,
      establishedYear: completeConfig.profile?.establishedYear || currentSchool.establishedYear,
      accreditationNumber: completeConfig.profile?.accreditationNumber || currentSchool.accreditationNumber || '',
      taxId: completeConfig.profile?.taxId || currentSchool.taxId || '',
      email: completeConfig.profile?.email || currentSchool.email,
      phone: completeConfig.profile?.phone || currentSchool.phone,
      website: completeConfig.profile?.website || currentSchool.website || '',
      street: completeConfig.profile?.address?.street || currentSchool.address.street,
      city: completeConfig.profile?.address?.city || currentSchool.address.city,
      stateProvince: completeConfig.profile?.address?.stateProvince || currentSchool.address.stateProvince,
      postalCode: completeConfig.profile?.address?.postalCode || currentSchool.address.postalCode,
      country: completeConfig.profile?.address?.country || currentSchool.address.country,
      twitter: completeConfig.profile?.socialLinks?.twitter || currentSchool.socialLinks?.twitter || '',
      facebook: completeConfig.profile?.socialLinks?.facebook || currentSchool.socialLinks?.facebook || '',
      instagram: completeConfig.profile?.socialLinks?.instagram || currentSchool.socialLinks?.instagram || '',
      linkedin: completeConfig.profile?.socialLinks?.linkedin || currentSchool.socialLinks?.linkedin || '',
      youtube: completeConfig.profile?.socialLinks?.youtube || currentSchool.socialLinks?.youtube || '',
    });

    setBrandingForm({
      logoUrl: completeConfig.branding?.logoUrl || currentSchool.logoUrl,
      darkLogoUrl: completeConfig.branding?.darkLogoUrl || currentSchool.darkLogoUrl || '',
      faviconUrl: completeConfig.branding?.faviconUrl || currentSchool.faviconUrl || '',
      schoolSealUrl: completeConfig.branding?.schoolSealUrl || currentSchool.schoolSealUrl || '',
      primaryColor: completeConfig.branding?.primaryColor || currentSchool.theme.primaryColor,
      secondaryColor: completeConfig.branding?.secondaryColor || currentSchool.theme.secondaryColor,
      accentColor: completeConfig.branding?.accentColor || currentSchool.theme.accentColor,
      backgroundColor: completeConfig.branding?.backgroundColor || currentSchool.theme.backgroundColor,
      surfaceColor: completeConfig.branding?.surfaceColor || currentSchool.theme.surfaceColor,
      textColor: completeConfig.branding?.textColor || currentSchool.theme.textColor,
      borderRadius: (completeConfig.branding?.borderRadius || currentSchool.theme.borderRadius || 'md') as BorderRadiusOption,
      buttonStyle: (completeConfig.branding?.buttonStyle || currentSchool.theme.buttonStyle || 'solid') as ButtonStyleOption,
      cardStyle: (completeConfig.branding?.cardStyle || currentSchool.theme.cardStyle || 'outlined') as CardStyleOption,
      sidebarStyle: (completeConfig.branding?.sidebarStyle || currentSchool.theme.sidebarStyle || 'dark') as SidebarStyleOption,
      fontHeadings: completeConfig.branding?.fontHeadings || currentSchool.theme.fontHeadings || 'Plus Jakarta Sans, sans-serif',
      fontBody: completeConfig.branding?.fontBody || currentSchool.theme.fontBody || 'Inter, sans-serif',
      fontScale: (completeConfig.branding?.fontScale || currentSchool.theme.fontScale || 'normal') as 'compact' | 'normal' | 'large',
      activePreset: (completeConfig.branding?.activePreset || 'Classic') as ThemePresetName,
      customCss: completeConfig.branding?.customCss || '',
    });

    setThemeForm({
      colorScheme: (completeConfig.theme?.colorScheme || 'light') as ColorSchemeOption,
      density: completeConfig.theme?.density || 'comfortable',
      contrast: completeConfig.theme?.contrast || 'normal',
      headerStyle: completeConfig.theme?.headerStyle || 'bordered',
      sidebarStyle: (completeConfig.theme?.sidebarStyle || 'dark') as SidebarStyleOption,
      animationsEnabled: completeConfig.theme?.animationsEnabled ?? true,
    });

    if (completeConfig.branding?.loginScreen) {
      setLoginScreenForm((prev) => ({
        ...prev,
        ...completeConfig.branding.loginScreen,
      }));
    }
  }, [currentSchool.id, completeConfig]);

  // Live apply theme CSS variables on change
  const handleLiveColorChange = (key: string, value: string) => {
    const updated = { ...brandingForm, [key]: value };
    setBrandingForm(updated);
    ConfigEngine.applySchoolTheme(updated, { name: profileForm.name, logoUrl: updated.logoUrl, faviconUrl: updated.faviconUrl });
  };

  const handleApplyPreset = (presetKey: ThemePresetName) => {
    const preset = THEME_PRESETS[presetKey];
    if (!preset) return;

    const updatedBranding = {
      ...brandingForm,
      primaryColor: preset.primaryColor,
      secondaryColor: preset.secondaryColor,
      accentColor: preset.accentColor,
      backgroundColor: preset.backgroundColor,
      surfaceColor: preset.surfaceColor,
      textColor: preset.textColor,
      fontHeadings: preset.fontHeadings,
      fontBody: preset.fontBody,
      borderRadius: preset.borderRadius,
      buttonStyle: preset.buttonStyle,
      cardStyle: preset.cardStyle,
      sidebarStyle: preset.sidebarStyle,
      activePreset: presetKey,
    };

    const updatedTheme = {
      ...themeForm,
      colorScheme: preset.colorScheme,
      sidebarStyle: preset.sidebarStyle,
      buttonStyle: preset.buttonStyle,
      cardStyle: preset.cardStyle,
    };

    setBrandingForm(updatedBranding);
    setThemeForm(updatedTheme);

    ConfigEngine.applySchoolTheme(updatedBranding, {
      name: profileForm.name,
      logoUrl: updatedBranding.logoUrl,
      faviconUrl: updatedBranding.faviconUrl,
    });
  };

  const [saveError, setSaveError] = useState<string | null>(null);
  const [isPublishingBrand, setIsPublishingBrand] = useState(false);

  const handleSaveAll = async () => {
    setSaveError(null);
    setIsPublishingBrand(true);
    try {
      // 1. Save Profile Draft
      await saveDraftCategory('profile', {
        name: profileForm.name,
        shortName: profileForm.shortName,
        tenantCode: profileForm.tenantCode,
        motto: profileForm.motto,
        establishedYear: Number(profileForm.establishedYear),
        accreditationNumber: profileForm.accreditationNumber,
        taxId: profileForm.taxId,
        email: profileForm.email,
        phone: profileForm.phone,
        website: profileForm.website,
        socialLinks: {
          twitter: profileForm.twitter,
          facebook: profileForm.facebook,
          instagram: profileForm.instagram,
          linkedin: profileForm.linkedin,
          youtube: profileForm.youtube,
        },
        address: {
          street: profileForm.street,
          city: profileForm.city,
          stateProvince: profileForm.stateProvince,
          postalCode: profileForm.postalCode,
          country: profileForm.country,
        },
      });

      // 2. Save Branding & Login Screen Draft
      await saveDraftCategory('branding', {
        ...brandingForm,
        loginScreen: loginScreenForm as any,
      });

      // 3. Save Theme Draft
      await saveDraftCategory('theme', {
        ...themeForm,
        sidebarStyle: brandingForm.sidebarStyle,
        buttonStyle: brandingForm.buttonStyle,
        cardStyle: brandingForm.cardStyle,
      });

      // 4. Publish Version for Live Application
      await publishConfiguration(`Updated White-Label Branding & Theme: ${profileForm.name} (${brandingForm.activePreset} Preset)`);

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setSaveError(err?.message || 'Failed to save and publish branding changes to the live database.');
    } finally {
      setIsPublishingBrand(false);
    }
  };

  const fontOptions = [
    { label: 'Plus Jakarta Sans (Modern Geometric)', value: 'Plus Jakarta Sans, sans-serif' },
    { label: 'Inter (Clean Neutral Standard)', value: 'Inter, system-ui, sans-serif' },
    { label: 'Outfit (Tech & Forward-Looking)', value: 'Outfit, sans-serif' },
    { label: 'Cinzel (Regal Classical Ivy)', value: 'Cinzel, Georgia, serif' },
    { label: 'Playfair Display (Editorial Heritage)', value: 'Playfair Display, Georgia, serif' },
    { label: 'Merriweather (Literary Academic)', value: 'Merriweather, Georgia, serif' },
    { label: 'Montserrat (Bold Clean Sans)', value: 'Montserrat, sans-serif' },
    { label: 'JetBrains Mono (STEM Code & Logic)', value: 'JetBrains Mono, monospace' },
  ];

  return (
    <div id="white-label-branding-studio" className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Studio Header */}
      <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-600 font-semibold text-xs uppercase tracking-wider mb-1">
            <Palette className="w-4 h-4" />
            Phase 04 — White-Label Engine
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            White-Label Branding & Theme Studio
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Completely customize identity, heraldic seals, colors, typography, login portals, and official document layouts for <strong className="text-slate-800">{profileForm.name}</strong>.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {onOpenLoginPreview && (
            <button
              onClick={onOpenLoginPreview}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-lg border border-slate-300 transition-all flex items-center gap-2"
            >
              <Maximize2 className="w-4 h-4 text-slate-600" />
              Full Login View
            </button>
          )}

          <button
            onClick={handleSaveAll}
            disabled={isPublishingBrand}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg shadow-sm transition-all flex items-center gap-2 hover:shadow-md cursor-pointer"
          >
            {saveSuccess ? (
              <>
                <Check className="w-4 h-4 text-emerald-300" />
                Published Live!
              </>
            ) : isPublishingBrand ? (
              <>
                <Save className="w-4 h-4" />
                Saving to Database...
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                Publish Brand Changes
              </>
            )}
          </button>
        </div>
      </div>

      {saveError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium px-4 py-3 rounded-lg">
          {saveError}
        </div>
      )}

      {/* Studio Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto pb-1">
        {[
          { id: 'presets', label: '1. Brand Presets', icon: Sparkles },
          { id: 'identity', label: '2. Identity & Seals', icon: Building },
          { id: 'theme', label: '3. Theme & Colors', icon: Palette },
          { id: 'typography', label: '4. Typography & Fonts', icon: Type },
          { id: 'login', label: '5. Login Screen Designer', icon: Layout },
          { id: 'documents', label: '6. Document & Email Branding', icon: FileText },
          { id: 'pwa', label: '7. PWA & Browser Meta', icon: Smartphone },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id as any)}
              className={`flex items-center gap-2 px-4 py-2.5 font-medium text-xs rounded-t-lg transition-colors whitespace-nowrap border-b-2 ${
                isActive
                  ? 'border-blue-600 text-blue-600 bg-blue-50/50'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PRESETS */}
      {activeSubTab === 'presets' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <h3 className="text-base font-bold text-slate-900 mb-1">One-Click Institutional Presets</h3>
            <p className="text-xs text-slate-500 mb-6">
              Select an archetype to instantly configure harmonious color schemes, typography, card elevation, and border radii.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(Object.keys(THEME_PRESETS) as ThemePresetName[]).map((key) => {
                const preset = THEME_PRESETS[key];
                const isSelected = brandingForm.activePreset === key;
                return (
                  <div
                    key={key}
                    onClick={() => handleApplyPreset(key)}
                    className={`p-5 rounded-xl border-2 transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/30 shadow-md ring-2 ring-blue-600/20'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          {preset.previewBadge}
                        </span>
                        {isSelected && (
                          <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center gap-1">
                            <Check className="w-3 h-3" /> Active
                          </span>
                        )}
                      </div>

                      <h4 className="text-base font-bold text-slate-900 mb-1">{preset.name}</h4>
                      <p className="text-xs font-medium text-slate-600 mb-2">{preset.tagline}</p>
                      <p className="text-xs text-slate-500 leading-relaxed mb-4">{preset.description}</p>
                    </div>

                    <div>
                      {/* Color Swatch Strip */}
                      <div className="flex items-center gap-1.5 mb-3">
                        <div className="w-7 h-7 rounded-md shadow-sm border border-black/10" style={{ backgroundColor: preset.primaryColor }} title="Primary" />
                        <div className="w-7 h-7 rounded-md shadow-sm border border-black/10" style={{ backgroundColor: preset.secondaryColor }} title="Secondary" />
                        <div className="w-7 h-7 rounded-md shadow-sm border border-black/10" style={{ backgroundColor: preset.accentColor }} title="Accent" />
                        <div className="w-7 h-7 rounded-md shadow-sm border border-black/10" style={{ backgroundColor: preset.backgroundColor }} title="Background" />
                        <div className="w-7 h-7 rounded-md shadow-sm border border-black/10" style={{ backgroundColor: preset.textColor }} title="Text" />
                      </div>

                      <div className="text-[11px] text-slate-500 flex items-center justify-between pt-2 border-t border-slate-100">
                        <span>Headings: {preset.fontHeadings.split(',')[0]}</span>
                        <span className="font-semibold capitalize">Radius: {preset.borderRadius}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: IDENTITY & SEALS */}
      {activeSubTab === 'identity' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-slate-900">Institutional Profile & Nomenclature</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Official School Name</label>
                  <input
                    type="text"
                    value={profileForm.name}
                    onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Short Name / Display Acronym</label>
                  <input
                    type="text"
                    value={profileForm.shortName}
                    onChange={(e) => setProfileForm({ ...profileForm, shortName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tenant Code</label>
                  <input
                    type="text"
                    value={profileForm.tenantCode}
                    onChange={(e) => setProfileForm({ ...profileForm, tenantCode: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm uppercase focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Established Year</label>
                  <input
                    type="number"
                    value={profileForm.establishedYear}
                    onChange={(e) => setProfileForm({ ...profileForm, establishedYear: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Official Institutional Motto</label>
                  <input
                    type="text"
                    value={profileForm.motto}
                    onChange={(e) => setProfileForm({ ...profileForm, motto: e.target.value })}
                    placeholder="e.g. Veritas, Virtus et Sapientia"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Accreditation Registry Number</label>
                  <input
                    type="text"
                    value={profileForm.accreditationNumber}
                    onChange={(e) => setProfileForm({ ...profileForm, accreditationNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tax / Institutional ID</label>
                  <input
                    type="text"
                    value={profileForm.taxId}
                    onChange={(e) => setProfileForm({ ...profileForm, taxId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Contact Details */}
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-slate-900">Official Contact & Address</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Email</label>
                  <input
                    type="email"
                    value={profileForm.email}
                    onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Official Website</label>
                  <input
                    type="url"
                    value={profileForm.website}
                    onChange={(e) => setProfileForm({ ...profileForm, website: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Campus Street Address</label>
                  <input
                    type="text"
                    value={profileForm.street}
                    onChange={(e) => setProfileForm({ ...profileForm, street: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                  <input
                    type="text"
                    value={profileForm.city}
                    onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Country</label>
                  <input
                    type="text"
                    value={profileForm.country}
                    onChange={(e) => setProfileForm({ ...profileForm, country: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Social Links */}
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-slate-900">Official Social & Digital Channels</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Twitter / X Handle / URL</label>
                  <input
                    type="text"
                    value={profileForm.twitter}
                    onChange={(e) => setProfileForm({ ...profileForm, twitter: e.target.value })}
                    placeholder="https://x.com/school"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">LinkedIn Page URL</label>
                  <input
                    type="text"
                    value={profileForm.linkedin}
                    onChange={(e) => setProfileForm({ ...profileForm, linkedin: e.target.value })}
                    placeholder="https://linkedin.com/school/school"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Facebook Page URL</label>
                  <input
                    type="text"
                    value={profileForm.facebook}
                    onChange={(e) => setProfileForm({ ...profileForm, facebook: e.target.value })}
                    placeholder="https://facebook.com/school"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Instagram Page URL</label>
                  <input
                    type="text"
                    value={profileForm.instagram}
                    onChange={(e) => setProfileForm({ ...profileForm, instagram: e.target.value })}
                    placeholder="https://instagram.com/school"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Visual Assets (Logos & Seals) */}
          <div className="space-y-6">
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-slate-900">Brand Graphics & Heraldry</h3>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Primary School Logo URL</label>
                <input
                  type="text"
                  value={brandingForm.logoUrl}
                  onChange={(e) => setBrandingForm({ ...brandingForm, logoUrl: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none mb-2"
                />
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex items-center gap-3">
                  <img
                    src={brandingForm.logoUrl}
                    alt="Logo Preview"
                    className="w-12 h-12 object-cover rounded-md border border-slate-200 bg-white shadow-sm"
                    referrerPolicy="no-referrer"
                  />
                  <div className="text-xs text-slate-500">
                    <p className="font-semibold text-slate-800">Primary Header Logo</p>
                    <p>Displayed in navbars, login, and headers</p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Official School Seal / Crest URL</label>
                <input
                  type="text"
                  value={brandingForm.schoolSealUrl}
                  onChange={(e) => setBrandingForm({ ...brandingForm, schoolSealUrl: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none mb-2"
                />
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex items-center gap-3">
                  <img
                    src={brandingForm.schoolSealUrl}
                    alt="Seal Preview"
                    className="w-12 h-12 object-cover rounded-full border border-amber-300 bg-slate-900 shadow-sm"
                    referrerPolicy="no-referrer"
                  />
                  <div className="text-xs text-slate-500">
                    <p className="font-semibold text-slate-800">Heraldic Crest / Seal</p>
                    <p>Watermarked on transcripts and diplomas</p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Favicon URL (32x32)</label>
                <input
                  type="text"
                  value={brandingForm.faviconUrl}
                  onChange={(e) => setBrandingForm({ ...brandingForm, faviconUrl: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none mb-2"
                />
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex items-center gap-3">
                  <img
                    src={brandingForm.faviconUrl}
                    alt="Favicon"
                    className="w-8 h-8 object-cover rounded shadow-sm border border-slate-200"
                    referrerPolicy="no-referrer"
                  />
                  <div className="text-xs text-slate-500">
                    <p className="font-semibold text-slate-800">Browser Tab Icon</p>
                    <p>Dynamically injected into DOM head</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: THEME & COLORS */}
      {activeSubTab === 'theme' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <h3 className="text-base font-bold text-slate-900 mb-1">Color Palette Customization</h3>
            <p className="text-xs text-slate-500 mb-6">
              Modify individual color tokens with instant live DOM reflection.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[
                { label: 'Primary Brand Color', key: 'primaryColor', desc: 'Main navigation, primary CTA buttons, active state accents' },
                { label: 'Secondary Brand Color', key: 'secondaryColor', desc: 'Badges, secondary highlights, subtle accents' },
                { label: 'Accent Color', key: 'accentColor', desc: 'Star ratings, notifications, urgent callouts, crest trims' },
                { label: 'App Canvas Background', key: 'backgroundColor', desc: 'Main screen background canvas' },
                { label: 'Card Surface Color', key: 'surfaceColor', desc: 'Elevated containers, table cards, modal surfaces' },
                { label: 'Base Text Color', key: 'textColor', desc: 'Headlines, paragraphs, and high-contrast labels' },
              ].map((item) => {
                const val = (brandingForm as any)[item.key];
                return (
                  <div key={item.key} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">{item.label}</label>
                      <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                        {val}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <input
                        type="color"
                        value={val}
                        onChange={(e) => handleLiveColorChange(item.key, e.target.value)}
                        className="w-12 h-10 rounded-lg cursor-pointer border border-slate-300 p-0.5 bg-white"
                      />
                      <input
                        type="text"
                        value={val}
                        onChange={(e) => handleLiveColorChange(item.key, e.target.value)}
                        className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white"
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 leading-tight">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Component Styles & Layout Modes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm space-y-3">
              <label className="block text-xs font-bold text-slate-800">Border Radius Curvature</label>
              <select
                value={brandingForm.borderRadius}
                onChange={(e) => {
                  const updated = { ...brandingForm, borderRadius: e.target.value as any };
                  setBrandingForm(updated);
                  ConfigEngine.applySchoolTheme(updated);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="none">None (0px - Sharp Minimal)</option>
                <option value="sm">Small (4px - Crisp Formal)</option>
                <option value="md">Medium (8px - Balanced Standard)</option>
                <option value="lg">Large (16px - Soft Modern)</option>
                <option value="xl">Extra Large (24px - Pill Contour)</option>
                <option value="full">Full (9999px - Maximum Rounded)</option>
              </select>
              <p className="text-[11px] text-slate-500">Controls roundness on buttons, inputs, tags, and cards.</p>
            </div>

            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm space-y-3">
              <label className="block text-xs font-bold text-slate-800">Button Style Archetype</label>
              <select
                value={brandingForm.buttonStyle}
                onChange={(e) => setBrandingForm({ ...brandingForm, buttonStyle: e.target.value as any })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="solid">Solid (High-contrast bold)</option>
                <option value="flat">Flat (Clean minimal)</option>
                <option value="gradient">Gradient (Vibrant multi-tone)</option>
                <option value="outline">Outline (Geometric border)</option>
                <option value="soft">Soft (Subtle pastel tint)</option>
              </select>
              <p className="text-[11px] text-slate-500">Default button elevation and gradient treatments.</p>
            </div>

            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm space-y-3">
              <label className="block text-xs font-bold text-slate-800">Card & Container Style</label>
              <select
                value={brandingForm.cardStyle}
                onChange={(e) => {
                  const updated = { ...brandingForm, cardStyle: e.target.value as any };
                  setBrandingForm(updated);
                  ConfigEngine.applySchoolTheme(updated);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="outlined">Outlined (Crisp 1px hairline border)</option>
                <option value="elevated">Elevated (Soft ambient drop shadow)</option>
                <option value="flat">Flat (Seamless solid background)</option>
                <option value="glass">Glassmorphism (Frosted blur backdrop)</option>
              </select>
              <p className="text-[11px] text-slate-500">Shadow and border styling for data modules and cards.</p>
            </div>

            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm space-y-3">
              <label className="block text-xs font-bold text-slate-800">Sidebar Aesthetic Theme</label>
              <select
                value={brandingForm.sidebarStyle}
                onChange={(e) => {
                  const updated = { ...brandingForm, sidebarStyle: e.target.value as any };
                  setBrandingForm(updated);
                  ConfigEngine.applySchoolTheme(updated);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="dark">Dark Slate (Deep Contrast - Standard)</option>
                <option value="light">Light Crisp (Modern White / Gray)</option>
                <option value="brand">Brand Vibrant (Primary School Color)</option>
                <option value="glass">Frosted Glass (Subtle Translucency)</option>
              </select>
              <p className="text-[11px] text-slate-500">Main application navigation drawer styling.</p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: TYPOGRAPHY & FONTS */}
      {activeSubTab === 'typography' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm space-y-6">
            <div>
              <h3 className="text-base font-bold text-slate-900">Institutional Typography Pairings</h3>
              <p className="text-xs text-slate-500 mt-1">
                Google Webfonts are loaded and injected dynamically without requiring code modifications.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-800">Display & Heading Font Family</label>
                <select
                  value={brandingForm.fontHeadings}
                  onChange={(e) => {
                    const updated = { ...brandingForm, fontHeadings: e.target.value };
                    setBrandingForm(updated);
                    ConfigEngine.applySchoolTheme(updated);
                  }}
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  {fontOptions.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-800">Body & Reading Font Family</label>
                <select
                  value={brandingForm.fontBody}
                  onChange={(e) => {
                    const updated = { ...brandingForm, fontBody: e.target.value };
                    setBrandingForm(updated);
                    ConfigEngine.applySchoolTheme(updated);
                  }}
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  {fontOptions.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Typography Live Preview Sample */}
            <div className="p-6 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4">
              <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                Live Typography Hierarchy Preview
              </span>

              <div>
                <h1
                  className="text-2xl font-bold text-slate-900 tracking-tight"
                  style={{ fontFamily: brandingForm.fontHeadings }}
                >
                  {profileForm.name} Academic Catalog
                </h1>
                <p
                  className="text-sm text-slate-600 mt-1 italic"
                  style={{ fontFamily: brandingForm.fontHeadings }}
                >
                  "{profileForm.motto}"
                </p>
              </div>

              <p
                className="text-sm text-slate-700 leading-relaxed max-w-3xl"
                style={{ fontFamily: brandingForm.fontBody }}
              >
                Education is the passport to the future, for tomorrow belongs to those who prepare for it today. This live typographical rendering demonstrates how grades, continuous assessments, faculty remarks, and parent notifications appear throughout the platform.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: LOGIN SCREEN DESIGNER */}
      {activeSubTab === 'login' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-slate-900">Login Portal Customization</h3>
              <p className="text-xs text-slate-500">
                Configure the public-facing authentication portal for students, faculty, and parents.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Background Media Type</label>
                  <select
                    value={loginScreenForm.backgroundType}
                    onChange={(e) => setLoginScreenForm({ ...loginScreenForm, backgroundType: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="image">Campus Photography Image</option>
                    <option value="video">Ambient Video Loop (High Impact)</option>
                    <option value="gradient">Radiant Brand Gradient</option>
                    <option value="solid">Minimal Solid Surface</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Background Tint Overlay: {Math.round(loginScreenForm.backgroundOverlayOpacity * 100)}%
                  </label>
                  <input
                    type="range"
                    min="0.2"
                    max="0.95"
                    step="0.05"
                    value={loginScreenForm.backgroundOverlayOpacity}
                    onChange={(e) => setLoginScreenForm({ ...loginScreenForm, backgroundOverlayOpacity: parseFloat(e.target.value) })}
                    className="w-full mt-2"
                  />
                </div>

                {loginScreenForm.backgroundType === 'image' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Background Image URL</label>
                    <input
                      type="text"
                      value={loginScreenForm.backgroundImageUrl}
                      onChange={(e) => setLoginScreenForm({ ...loginScreenForm, backgroundImageUrl: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
                    />
                  </div>
                )}

                {loginScreenForm.backgroundType === 'video' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Background MP4 Video URL</label>
                    <input
                      type="text"
                      value={loginScreenForm.backgroundVideoUrl}
                      onChange={(e) => setLoginScreenForm({ ...loginScreenForm, backgroundVideoUrl: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Welcome Headline</label>
                  <input
                    type="text"
                    value={loginScreenForm.welcomeMessage}
                    onChange={(e) => setLoginScreenForm({ ...loginScreenForm, welcomeMessage: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Login Instructions Message</label>
                  <textarea
                    rows={2}
                    value={loginScreenForm.loginMessage}
                    onChange={(e) => setLoginScreenForm({ ...loginScreenForm, loginMessage: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Footer Copyright & Charter Text</label>
                  <input
                    type="text"
                    value={loginScreenForm.footerText}
                    onChange={(e) => setLoginScreenForm({ ...loginScreenForm, footerText: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Toggles */}
              <div className="pt-3 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={loginScreenForm.showLogo}
                    onChange={(e) => setLoginScreenForm({ ...loginScreenForm, showLogo: e.target.checked })}
                    className="rounded text-blue-600"
                  />
                  Show Logo
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={loginScreenForm.showSchoolSeal}
                    onChange={(e) => setLoginScreenForm({ ...loginScreenForm, showSchoolSeal: e.target.checked })}
                    className="rounded text-blue-600"
                  />
                  Show School Seal
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={loginScreenForm.showMotto}
                    onChange={(e) => setLoginScreenForm({ ...loginScreenForm, showMotto: e.target.checked })}
                    className="rounded text-blue-600"
                  />
                  Show Motto
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={loginScreenForm.cardGlassmorphism}
                    onChange={(e) => setLoginScreenForm({ ...loginScreenForm, cardGlassmorphism: e.target.checked })}
                    className="rounded text-blue-600"
                  />
                  Frosted Glass
                </label>
              </div>
            </div>
          </div>

          {/* Mini Interactive Preview Card */}
          <div className="space-y-4">
            <div className="bg-slate-900 rounded-xl p-5 border border-slate-800 text-white shadow-xl relative overflow-hidden flex flex-col justify-between min-h-[380px]">
              <div
                className="absolute inset-0 opacity-40 bg-cover bg-center"
                style={{ backgroundImage: `url(${loginScreenForm.backgroundImageUrl})` }}
              />
              <div className="absolute inset-0 bg-slate-950/70" />

              <div className="relative z-10 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded border border-amber-400/20">
                    Live Login Preview
                  </span>
                  {onOpenLoginPreview && (
                    <button
                      onClick={onOpenLoginPreview}
                      className="text-xs text-white hover:text-blue-300 flex items-center gap-1 underline"
                    >
                      Open Full Screen
                    </button>
                  )}
                </div>

                <div className="text-center pt-4">
                  {loginScreenForm.showSchoolSeal && brandingForm.schoolSealUrl ? (
                    <img
                      src={brandingForm.schoolSealUrl}
                      alt="Seal"
                      className="w-12 h-12 mx-auto rounded-full border border-amber-400/60 mb-2 shadow"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <img
                      src={brandingForm.logoUrl}
                      alt="Logo"
                      className="w-10 h-10 mx-auto rounded-lg mb-2 shadow"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <h4 className="font-bold text-sm text-white" style={{ fontFamily: brandingForm.fontHeadings }}>
                    {loginScreenForm.welcomeMessage}
                  </h4>
                  <p className="text-[11px] text-slate-300 mt-1 line-clamp-2">{loginScreenForm.loginMessage}</p>
                </div>

                <div className="p-3 bg-slate-900/90 rounded-lg border border-white/10 space-y-2">
                  <div className="h-6 bg-slate-800 rounded text-[10px] flex items-center px-2 text-slate-400">
                    student@oakridge.edu
                  </div>
                  <div className="h-6 bg-slate-800 rounded text-[10px] flex items-center px-2 text-slate-400">
                    ••••••••••••
                  </div>
                  <div
                    className="h-7 rounded text-[11px] font-semibold text-white flex items-center justify-center shadow"
                    style={{ backgroundColor: brandingForm.primaryColor }}
                  >
                    Sign In
                  </div>
                </div>
              </div>

              <div className="relative z-10 text-[9px] text-slate-400 text-center pt-2 border-t border-white/10">
                {loginScreenForm.footerText}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: DOCUMENT & EMAIL BRANDING */}
      {activeSubTab === 'documents' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Official Document & Email Branding Simulator</h3>
                <p className="text-xs text-slate-500">
                  Verify how logos, seals, header crests, and school colors apply across official institutional documents.
                </p>
              </div>

              <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-lg border border-slate-200">
                {[
                  { id: 'report_card', label: 'Report Card' },
                  { id: 'invoice', label: 'Tuition Invoice' },
                  { id: 'receipt', label: 'Payment Receipt' },
                  { id: 'email', label: 'Guardian Email' },
                ].map((doc) => (
                  <button
                    key={doc.id}
                    onClick={() => setPreviewDocumentType(doc.id as any)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                      previewDocumentType === doc.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {doc.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Document Preview Frame */}
            <div className="p-8 rounded-xl border border-slate-300 bg-white shadow-md max-w-3xl mx-auto space-y-6">
              {/* Document Header with School Seal & Colors */}
              <div className="flex items-center justify-between border-b-2 pb-5" style={{ borderColor: brandingForm.primaryColor }}>
                <div className="flex items-center gap-4">
                  {brandingForm.schoolSealUrl ? (
                    <img
                      src={brandingForm.schoolSealUrl}
                      alt="Official Seal"
                      className="w-16 h-16 object-cover rounded-full border-2 border-amber-400 shadow-sm"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <img
                      src={brandingForm.logoUrl}
                      alt="Logo"
                      className="w-14 h-14 object-cover rounded-lg shadow-sm"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div>
                    <h2
                      className="text-xl font-bold text-slate-900"
                      style={{ fontFamily: brandingForm.fontHeadings }}
                    >
                      {profileForm.name}
                    </h2>
                    <p className="text-xs text-slate-500 italic">"{profileForm.motto}"</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {profileForm.street}, {profileForm.city}, {profileForm.country} • {profileForm.email}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <span
                    className="px-3 py-1 text-xs font-bold uppercase tracking-wider rounded text-white shadow-sm inline-block"
                    style={{ backgroundColor: brandingForm.primaryColor }}
                  >
                    {previewDocumentType.replace('_', ' ')}
                  </span>
                  <p className="text-[10px] text-slate-400 mt-1">ACCREDITATION: {profileForm.accreditationNumber || 'ACC-2024'}</p>
                </div>
              </div>

              {/* Document Content Dependent on Type */}
              {previewDocumentType === 'report_card' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
                    <div>
                      <span className="text-slate-500">Student:</span> <strong className="text-slate-800">Alexander Vance</strong> (ID: STU-2026-081)
                    </div>
                    <div>
                      <span className="text-slate-500">Term:</span> <strong className="text-slate-800">First Semester 2026–2027</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Grade Level:</span> <strong className="text-slate-800">Grade 11 - STEM Stream</strong>
                    </div>
                  </div>

                  <table className="w-full text-xs border border-slate-200">
                    <thead className="bg-slate-100 text-slate-700 font-bold">
                      <tr>
                        <th className="p-2 text-left border-b">Subject</th>
                        <th className="p-2 text-center border-b">Assessment (40%)</th>
                        <th className="p-2 text-center border-b">Exam (60%)</th>
                        <th className="p-2 text-center border-b">Total</th>
                        <th className="p-2 text-center border-b">Grade</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b">
                        <td className="p-2 font-medium">Advanced Mathematics</td>
                        <td className="p-2 text-center">38 / 40</td>
                        <td className="p-2 text-center">57 / 60</td>
                        <td className="p-2 text-center font-bold">95%</td>
                        <td className="p-2 text-center"><span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">A+</span></td>
                      </tr>
                      <tr className="border-b">
                        <td className="p-2 font-medium">Physics & Mechanics</td>
                        <td className="p-2 text-center">36 / 40</td>
                        <td className="p-2 text-center">54 / 60</td>
                        <td className="p-2 text-center font-bold">90%</td>
                        <td className="p-2 text-center"><span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">A</span></td>
                      </tr>
                    </tbody>
                  </table>

                  <div className="pt-8 flex items-center justify-between border-t border-slate-200 text-xs text-slate-500">
                    <div>
                      <div className="w-32 border-b border-slate-400 mb-1" />
                      <p>Headmaster Signature</p>
                    </div>
                    <div className="text-center">
                      <div className="w-16 h-16 rounded-full border-2 border-dashed border-amber-400/80 mx-auto flex items-center justify-center text-[10px] text-amber-700 font-bold">
                        SEAL
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="w-32 border-b border-slate-400 mb-1 ml-auto" />
                      <p>Academic Registrar</p>
                    </div>
                  </div>
                </div>
              )}

              {previewDocumentType === 'invoice' && (
                <div className="space-y-4">
                  <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 flex justify-between text-xs">
                    <div>
                      <p className="text-slate-500">Billed To:</p>
                      <p className="font-bold text-slate-800">Mr. & Mrs. Vance</p>
                      <p className="text-slate-600">Re: Alexander Vance</p>
                    </div>
                    <div className="text-right">
                      <p className="text-slate-500">Invoice Number:</p>
                      <p className="font-bold font-mono text-slate-800">INV-2026-00481</p>
                      <p className="text-slate-500">Due Date: Sept 15, 2026</p>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-2 border-b">
                      <span>Term 1 Tuition Fee</span>
                      <span className="font-bold tabular-nums">{formatSchoolMoney(governancePolicy?.defaultCurrency === 'XAF' ? 150000 : 4500)}</span>
                    </div>
                    <div className="flex justify-between py-2 border-b">
                      <span>Science &amp; Robotics Lab Fee</span>
                      <span className="font-bold tabular-nums">{formatSchoolMoney(governancePolicy?.defaultCurrency === 'XAF' ? 25000 : 450)}</span>
                    </div>
                    <div className="flex justify-between py-2 font-bold text-sm text-slate-900 border-t-2" style={{ borderColor: brandingForm.primaryColor }}>
                      <span>Total Amount Payable</span>
                      <span className="tabular-nums" style={{ color: brandingForm.primaryColor }}>
                        {formatSchoolMoney(governancePolicy?.defaultCurrency === 'XAF' ? 175000 : 4950)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {previewDocumentType === 'receipt' && (
                <div className="space-y-4">
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-900 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      <div>
                        <p className="font-bold">Official Payment Confirmation</p>
                        <p className="text-emerald-700">Receipt Ref: REC-2026-98124</p>
                      </div>
                    </div>
                    <span className="text-base font-bold tabular-nums">
                      {formatSchoolMoney(governancePolicy?.defaultCurrency === 'XAF' ? 175000 : 4950)} PAID
                    </span>
                  </div>
                </div>
              )}

              {previewDocumentType === 'email' && (
                <div className="space-y-4 text-xs text-slate-700">
                  <div className="p-3 bg-slate-100 rounded text-slate-500 border border-slate-200">
                    <p><strong>From:</strong> {profileForm.name} &lt;{profileForm.email}&gt;</p>
                    <p><strong>Subject:</strong> Official Academic Progress Notice - Alexander Vance</p>
                  </div>
                  <p>Dear Parent / Guardian,</p>
                  <p>
                    The official term performance record for Alexander Vance is now published to the parent portal. Please sign in with your institutional credentials to review the complete transcript.
                  </p>
                  <div className="py-2">
                    <span
                      className="px-4 py-2 rounded text-white font-semibold inline-block shadow"
                      style={{ backgroundColor: brandingForm.primaryColor }}
                    >
                      View Student Portal
                    </span>
                  </div>
                  <div className="pt-4 border-t border-slate-200 text-slate-400 text-[11px]">
                    <p>{profileForm.name} • {profileForm.street}, {profileForm.city}</p>
                    <p>{profileForm.website}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: PWA & BROWSER META */}
      {activeSubTab === 'pwa' && (
        <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm space-y-6">
          <div>
            <h3 className="text-base font-bold text-slate-900">PWA Manifest & Mobile Metadata</h3>
            <p className="text-xs text-slate-500 mt-1">
              Controls installable Progressive Web App metadata, mobile splash screens, and browser title synchronization.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">PWA Application Title</label>
                <input
                  type="text"
                  value={profileForm.name}
                  onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Short Name</label>
                <input
                  type="text"
                  value={profileForm.shortName}
                  onChange={(e) => setProfileForm({ ...profileForm, shortName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Status Bar Theme Color</label>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded border" style={{ backgroundColor: brandingForm.primaryColor }} />
                  <input
                    type="text"
                    value={brandingForm.primaryColor}
                    readOnly
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono bg-slate-50"
                  />
                </div>
              </div>
            </div>

            {/* Simulated Mobile Home Screen Icon */}
            <div className="p-6 bg-slate-900 rounded-2xl text-white flex flex-col items-center justify-center space-y-4 border border-slate-800">
              <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                Installable Mobile App Icon
              </span>
              <div className="relative">
                <img
                  src={brandingForm.logoUrl}
                  alt="App Icon"
                  className="w-20 h-20 rounded-2xl shadow-2xl border-2 border-white/20 object-cover"
                  referrerPolicy="no-referrer"
                />
                <div
                  className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full flex items-center justify-center border border-white/40 shadow"
                  style={{ backgroundColor: brandingForm.accentColor }}
                >
                  <Sparkles className="w-3.5 h-3.5 text-slate-950" />
                </div>
              </div>
              <div className="text-center">
                <p className="font-bold text-sm text-white">{profileForm.shortName || profileForm.name}</p>
                <p className="text-[11px] text-slate-400">Institutional Portal App</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
