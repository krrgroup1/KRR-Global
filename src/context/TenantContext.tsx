import React, { createContext, useContext, useState, useEffect } from 'react';
import { SchoolProfile, SchoolConfiguration, CompleteSchoolConfiguration, ConfigurationCategoryKey, ConfigVersionSnapshot } from '../types/index.ts';
import { CoreDataEngine } from '../engine/core/CoreDataEngine.ts';
import { ConfigEngine } from '../engine/config/ConfigEngine.ts';
import { configurationService } from '../services/config/ConfigurationService.ts';
import { logger } from '../services/logging/LoggerService.ts';
import { useAuth } from './AuthContext.tsx';
import { apiClient, getApiAuthToken } from '../services/api/apiClient.ts';
import { formatMoney, getCurrencyDefaults } from '../utils/currency.ts';

export interface TenantGovernancePolicy {
  country: string;
  defaultCurrency: string;
  currencyDisplayFormat: string;
  allowedCurrencies: string[];
  multiCurrencyEnabled: boolean;
  decimalPrecision: number;
  locale: string;
  defaultLanguage: 'en' | 'fr';
  allowedLanguages: string[];
  reportCardLanguageMode: 'en' | 'fr' | 'bilingual' | 'section_based';
  ministryLabels: Record<string, string>;
}

interface TenantContextType {
  currentSchool: SchoolProfile;
  currentConfig: SchoolConfiguration;
  completeConfig: CompleteSchoolConfiguration;
  allSchools: SchoolProfile[];
  hasPendingDraftChanges: boolean;
  switchSchool: (schoolId: string) => void;
  updateBranding: (brandingUpdate: Partial<SchoolProfile>) => void;
  updateConfiguration: (configUpdate: Partial<SchoolConfiguration>) => void;
  saveDraftCategory: <K extends ConfigurationCategoryKey>(
    categoryKey: K,
    update: Partial<CompleteSchoolConfiguration[K]>
  ) => Promise<void>;
  publishConfiguration: (changeSummary?: string) => Promise<void>;
  revertDraft: () => Promise<void>;
  resetCategoryToDefault: <K extends ConfigurationCategoryKey>(categoryKey: K) => Promise<void>;
  rollbackToVersion: (versionNumber: number) => Promise<void>;
  getVersionHistory: () => ConfigVersionSnapshot[];
  createNewSchool: (newSchool: SchoolProfile) => void;
  refreshData: () => void;
  configurationService: typeof configurationService;
  governancePolicy: TenantGovernancePolicy;
  refreshGovernancePolicy: () => Promise<void>;
  formatSchoolMoney: (amount: number | string | null | undefined, currencyOverride?: string | null) => string;
  configSyncError: string | null;
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const dataEngine = CoreDataEngine.getInstance();
  const { currentUser } = useAuth();

  const [allSchools, setAllSchools] = useState<SchoolProfile[]>(() => dataEngine.getSchools());
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('sch_oakridge');
  const [refreshCounter, setRefreshCounter] = useState(0);

  const [completeConfig, setCompleteConfig] = useState<CompleteSchoolConfiguration>(() =>
    configurationService.getWorkingDraft(selectedSchoolId)
  );
  const [configSyncError, setConfigSyncError] = useState<string | null>(null);

  const currentSchool =
    dataEngine.getSchool(selectedSchoolId) ||
    allSchools[0] ||
    ({} as SchoolProfile);

  const currentConfig =
    dataEngine.getConfiguration(selectedSchoolId) ||
    ({
      schoolId: selectedSchoolId,
      version: 1,
      modules: {} as any,
      academicRules: {} as any,
      customFields: [],
      updatedAt: new Date().toISOString(),
    } as SchoolConfiguration);

  // Subscribe to reactive configuration updates from ConfigurationService
  useEffect(() => {
    const unsubscribe = configurationService.subscribe(selectedSchoolId, (newConfig) => {
      setCompleteConfig(newConfig);
      setRefreshCounter((c) => c + 1);
    });

    return () => {
      unsubscribe();
    };
  }, [selectedSchoolId]);

  // Set tenant context in logger and follow authenticated user's schoolId
  useEffect(() => {
    if (currentUser?.id && currentUser.id !== 'guest' && currentUser.schoolId && currentUser.schoolId !== selectedSchoolId) {
      setSelectedSchoolId(currentUser.schoolId);
      setCompleteConfig(configurationService.getWorkingDraft(currentUser.schoolId));
    }
    logger.setContext(selectedSchoolId, currentUser?.id);
  }, [selectedSchoolId, currentUser]);

  const defaultFallbackCurrency = selectedSchoolId === 'sch_oakridge' ? 'USD' : (completeConfig?.fees?.currency || 'XAF');
  const defaultCurInfo = getCurrencyDefaults(defaultFallbackCurrency);
  const [governancePolicy, setGovernancePolicy] = useState<TenantGovernancePolicy>({
    country: selectedSchoolId === 'sch_oakridge' ? 'CM' : 'CM',
    defaultCurrency: defaultCurInfo.code,
    currencyDisplayFormat: defaultCurInfo.displayFormat,
    allowedCurrencies: ['XAF', 'USD', 'EUR'],
    multiCurrencyEnabled: true,
    decimalPrecision: defaultCurInfo.precision,
    locale: defaultCurInfo.locale,
    defaultLanguage: 'en',
    allowedLanguages: ['en', 'fr'],
    reportCardLanguageMode: 'bilingual',
    ministryLabels: {},
  });

  const refreshGovernancePolicy = async () => {
    if (!getApiAuthToken()) return;
    try {
      const res = await apiClient.get(`/report-cards/governance/config?schoolId=${encodeURIComponent(selectedSchoolId)}`);
      if (res?.school) {
        const s = res.school;
        setGovernancePolicy({
          country: s.country || 'CM',
          defaultCurrency: s.defaultCurrency || 'XAF',
          currencyDisplayFormat: s.currencyDisplayFormat || (s.defaultCurrency === 'XAF' ? 'FCFA' : 'symbol'),
          allowedCurrencies: Array.isArray(s.allowedCurrencies) ? s.allowedCurrencies : ['XAF'],
          multiCurrencyEnabled: Boolean(s.multiCurrencyEnabled),
          decimalPrecision: Number.isFinite(Number(s.decimalPrecision)) ? Number(s.decimalPrecision) : (s.defaultCurrency === 'XAF' ? 0 : 2),
          locale: s.locale || 'fr-CM',
          defaultLanguage: s.defaultLanguage === 'fr' ? 'fr' : 'en',
          allowedLanguages: Array.isArray(s.allowedLanguages) ? s.allowedLanguages : ['en', 'fr'],
          reportCardLanguageMode: s.reportCardLanguageMode || 'bilingual',
          ministryLabels: s.ministryLabels || {},
        });
      }
    } catch {
      // keep safe default if offline or unauthorized
    }
  };

  useEffect(() => {
    let cancelled = false;
    const isAuthed = Boolean(currentUser?.id && currentUser.id !== 'guest' && getApiAuthToken());
    if (!isAuthed) {
      setConfigSyncError(null);
      return;
    }

    refreshGovernancePolicy();

    // Hydrate published config, working draft, version history, and school branding from live PostgreSQL
    apiClient
      .get(`/config/current?schoolId=${encodeURIComponent(selectedSchoolId)}`)
      .then((res) => {
        if (cancelled || !res) return;
        const hydrated = configurationService.hydrateFromServer(selectedSchoolId, res);
        setCompleteConfig(hydrated);
        setAllSchools(dataEngine.getSchools());
        setRefreshCounter((c) => c + 1);
        setConfigSyncError(null);
      })
      .catch((err: any) => {
        if (cancelled) return;
        console.warn('Live config sync error:', err?.message || err);
        setConfigSyncError(err?.message || 'Unable to load saved school configuration from the live database.');
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSchoolId, currentUser?.id]);

  // Apply school's dynamic white-label theme when authenticated as a school member
  useEffect(() => {
    if (currentUser?.id && currentUser.id !== 'guest' && completeConfig?.branding) {
      ConfigEngine.applySchoolTheme(completeConfig.branding, {
        name: completeConfig.profile?.name,
        shortName: completeConfig.profile?.shortName,
        faviconUrl: completeConfig.branding?.faviconUrl,
        logoUrl: completeConfig.branding?.logoUrl,
      });
    }
  }, [completeConfig, refreshCounter, currentUser?.id]);

  const switchSchool = (schoolId: string) => {
    setSelectedSchoolId(schoolId);
    const draft = configurationService.getWorkingDraft(schoolId);
    setCompleteConfig(draft);
    if (draft?.branding) {
      ConfigEngine.applySchoolTheme(draft.branding, {
        name: draft.profile?.name,
        shortName: draft.profile?.shortName,
        faviconUrl: draft.branding?.faviconUrl,
        logoUrl: draft.branding?.logoUrl,
      });
    }
    logger.info('TenantContext', `Switched active school tenant to ${draft?.profile?.name || schoolId}`, {
      schoolId,
    });
  };

  const hasPendingDraftChanges = configurationService.hasPendingDraftChanges(selectedSchoolId);

  const saveDraftCategory = async <K extends ConfigurationCategoryKey>(
    categoryKey: K,
    update: Partial<CompleteSchoolConfiguration[K]>
  ) => {
    const actor = currentUser?.name || 'School Administrator';
    await configurationService.saveDraftCategory(selectedSchoolId, categoryKey, update, actor);
    setRefreshCounter((c) => c + 1);
  };

  const publishConfiguration = async (changeSummary?: string) => {
    const actor = currentUser?.name || 'School Administrator';
    await configurationService.publishConfiguration(selectedSchoolId, actor, changeSummary);
    setAllSchools(dataEngine.getSchools());
    setRefreshCounter((c) => c + 1);
  };

  const revertDraft = async () => {
    await configurationService.revertDraft(selectedSchoolId);
    setRefreshCounter((c) => c + 1);
  };

  const resetCategoryToDefault = async <K extends ConfigurationCategoryKey>(categoryKey: K) => {
    const actor = currentUser?.name || 'School Administrator';
    await configurationService.resetCategoryToDefault(selectedSchoolId, categoryKey, actor);
    setRefreshCounter((c) => c + 1);
  };

  const rollbackToVersion = async (versionNumber: number) => {
    const actor = currentUser?.name || 'School Administrator';
    await configurationService.rollbackToVersion(selectedSchoolId, versionNumber, actor);
    setAllSchools(dataEngine.getSchools());
    setRefreshCounter((c) => c + 1);
  };

  const getVersionHistory = () => {
    return configurationService.getVersionHistory(selectedSchoolId);
  };

  const updateBranding = (brandingUpdate: Partial<SchoolProfile>) => {
    if (!currentSchool) return;
    const updated = dataEngine.updateSchoolBranding(currentSchool.id, brandingUpdate, currentUser);
    setAllSchools(dataEngine.getSchools());
    ConfigEngine.applySchoolTheme(updated.theme);
    setRefreshCounter((c) => c + 1);

    if (getApiAuthToken()) {
      const actor = currentUser?.name || 'School Administrator';
      (async () => {
        if (brandingUpdate.name || brandingUpdate.shortName || brandingUpdate.motto !== undefined || brandingUpdate.email || brandingUpdate.phone || brandingUpdate.website || brandingUpdate.address) {
          await configurationService.saveDraftCategory(
            currentSchool.id,
            'profile',
            {
              ...(brandingUpdate.name ? { name: brandingUpdate.name } : {}),
              ...(brandingUpdate.shortName ? { shortName: brandingUpdate.shortName } : {}),
              ...(brandingUpdate.motto !== undefined ? { motto: brandingUpdate.motto } : {}),
              ...(brandingUpdate.email ? { email: brandingUpdate.email } : {}),
              ...(brandingUpdate.phone ? { phone: brandingUpdate.phone } : {}),
              ...(brandingUpdate.website ? { website: brandingUpdate.website } : {}),
              ...(brandingUpdate.address ? { address: brandingUpdate.address } : {}),
            },
            actor
          );
        }
        if (brandingUpdate.logoUrl || brandingUpdate.faviconUrl || brandingUpdate.theme) {
          await configurationService.saveDraftCategory(
            currentSchool.id,
            'branding',
            {
              ...(brandingUpdate.logoUrl ? { logoUrl: brandingUpdate.logoUrl } : {}),
              ...(brandingUpdate.faviconUrl ? { faviconUrl: brandingUpdate.faviconUrl } : {}),
              ...(brandingUpdate.theme?.primaryColor ? { primaryColor: brandingUpdate.theme.primaryColor } : {}),
              ...(brandingUpdate.theme?.secondaryColor ? { secondaryColor: brandingUpdate.theme.secondaryColor } : {}),
              ...(brandingUpdate.theme?.accentColor ? { accentColor: brandingUpdate.theme.accentColor } : {}),
              ...(brandingUpdate.theme?.backgroundColor ? { backgroundColor: brandingUpdate.theme.backgroundColor } : {}),
              ...(brandingUpdate.theme?.surfaceColor ? { surfaceColor: brandingUpdate.theme.surfaceColor } : {}),
              ...(brandingUpdate.theme?.textColor ? { textColor: brandingUpdate.theme.textColor } : {}),
              ...(brandingUpdate.theme?.fontFamily ? { fontBody: brandingUpdate.theme.fontFamily } : {}),
              ...(brandingUpdate.theme?.borderRadius ? { borderRadius: brandingUpdate.theme.borderRadius } : {}),
            },
            actor
          );
        }
        await configurationService.publishConfiguration(currentSchool.id, actor, 'Updated school branding & identity');
        setConfigSyncError(null);
      })().catch((err: any) => {
        console.error('Branding persistence failed:', err?.message || err);
        setConfigSyncError(err?.message || 'Failed to save branding changes to live database.');
      });
    }
  };

  const updateConfiguration = (configUpdate: Partial<SchoolConfiguration>) => {
    if (!currentSchool) return;
    dataEngine.updateConfiguration(currentSchool.id, configUpdate, currentUser);
    if (configUpdate.modules && getApiAuthToken()) {
      apiClient
        .put('/config/modules', { schoolId: currentSchool.id, modules: configUpdate.modules })
        .then(() => {
          setConfigSyncError(null);
        })
        .catch((err: any) => {
          console.error('Module sync failed:', err?.message || err);
          setConfigSyncError(err?.message || 'Failed to persist module settings to live database.');
        });
    }
    setRefreshCounter((c) => c + 1);
  };

  const createNewSchool = (newSchool: SchoolProfile) => {
    dataEngine.createSchool(newSchool, currentUser);
    setAllSchools(dataEngine.getSchools());
    switchSchool(newSchool.id);
  };

  const refreshData = () => {
    setAllSchools(dataEngine.getSchools());
    setCompleteConfig(configurationService.getWorkingDraft(selectedSchoolId));
    setRefreshCounter((c) => c + 1);
  };

  const formatSchoolMoney = (amount: number | string | null | undefined, currencyOverride?: string | null) => {
    const targetCode = currencyOverride || governancePolicy.defaultCurrency || 'XAF';
    const isSchoolDefault = targetCode.toUpperCase() === governancePolicy.defaultCurrency.toUpperCase();
    return formatMoney(amount, {
      currencyCode: targetCode,
      displayFormat: isSchoolDefault ? governancePolicy.currencyDisplayFormat : undefined,
      decimalPrecision: isSchoolDefault ? governancePolicy.decimalPrecision : undefined,
      locale: isSchoolDefault ? governancePolicy.locale : undefined,
    });
  };

  return (
    <TenantContext.Provider
      value={{
        currentSchool,
        currentConfig,
        completeConfig,
        allSchools,
        hasPendingDraftChanges,
        switchSchool,
        updateBranding,
        updateConfiguration,
        saveDraftCategory,
        publishConfiguration,
        revertDraft,
        resetCategoryToDefault,
        rollbackToVersion,
        getVersionHistory,
        createNewSchool,
        refreshData,
        configurationService,
        governancePolicy,
        refreshGovernancePolicy,
        formatSchoolMoney,
        configSyncError,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
};

export const useTenant = () => {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error('useTenant must be used within a TenantProvider');
  }
  return context;
};
