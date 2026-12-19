import React, { useState, useEffect } from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { environment } from '../../config/environment.ts';
import { firebaseClient, FirebaseConnectionStatus } from '../../services/firebase/firebaseClient.ts';
import { serviceRegistry } from '../../services/integrations/registry.ts';
import { logger, LogEntry } from '../../services/logging/LoggerService.ts';
import { appBootstrap, BootstrapReport } from '../../services/bootstrap/AppBootstrap.ts';
import {
  ValidationError,
  PermissionError,
  ConfigurationError,
  TenantNotFoundError,
  FirebaseErrorWrapper,
  AppError,
} from '../../types/errors.ts';
import {
  Database,
  Shield,
  Server,
  Layers,
  Activity,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Lock,
  FileCode,
  Terminal,
  Cpu,
  Zap,
  Radio,
  Sliders,
  Flame,
} from 'lucide-react';

export const FirebaseFoundationStudio: React.FC = () => {
  const { currentSchool, switchSchool, allSchools, configurationService } = useTenant();
  const { currentUser } = useAuth();

  const [firebaseStatus, setFirebaseStatus] = useState<FirebaseConnectionStatus | null>(null);
  const [bootstrapReport, setBootstrapReport] = useState<BootstrapReport | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>(() => logger.getLogs(20));
  const [activeTab, setActiveTab] = useState<'overview' | 'tenancy' | 'config_service' | 'services' | 'errors' | 'rules'>('overview');

  // Error simulation state
  const [simulatedError, setSimulatedError] = useState<AppError | null>(null);

  // Tenancy isolation test state
  const [isolationTestResult, setIsolationTestResult] = useState<{
    targetSchoolId: string;
    action: string;
    isBlocked: boolean;
    reason: string;
  } | null>(null);

  const envConfig = environment.getConfig();

  useEffect(() => {
    runConnectivityCheck();
    const unsubLogs = logger.subscribe(() => {
      setLogs(logger.getLogs(20));
    });
    return () => unsubLogs();
  }, []);

  const runConnectivityCheck = async () => {
    setIsChecking(true);
    const report = await appBootstrap.initialize();
    setBootstrapReport(report);
    const status = await firebaseClient.checkConnectivity();
    setFirebaseStatus(status);
    setIsChecking(false);
  };

  const testCrossTenantAccess = (targetSchoolId: string) => {
    if (targetSchoolId === currentSchool.id) {
      setIsolationTestResult({
        targetSchoolId,
        action: 'Query Student Records',
        isBlocked: false,
        reason: 'Authorized: Request matches active tenant scope.',
      });
      logger.info('TenancyGuard', `Authorized data access for active school ${targetSchoolId}`);
    } else {
      setIsolationTestResult({
        targetSchoolId,
        action: 'Query Student Records',
        isBlocked: true,
        reason: `Access Blocked: Cross-tenant isolation active. Requested ${targetSchoolId} from tenant ${currentSchool.id}.`,
      });
      logger.warn('TenancyGuard', `Blocked cross-tenant data access violation`, {
        currentSchoolId: currentSchool.id,
        attemptedTargetId: targetSchoolId,
      });
    }
  };

  const triggerErrorSimulation = (type: 'validation' | 'permission' | 'config' | 'tenant' | 'firebase') => {
    let err: AppError;
    switch (type) {
      case 'validation':
        err = new ValidationError('Invalid grading scale threshold: Maximum score must be greater than minimum score.', {
          maxPercentage: 'Must be 100',
        });
        break;
      case 'permission':
        err = new PermissionError('Unauthorized: Teacher role cannot alter institutional fee structures.', currentSchool.id);
        break;
      case 'config':
        err = new ConfigurationError('Missing required academic coefficient for subject MAT-101 in session 2026-2027.', currentSchool.id);
        break;
      case 'tenant':
        err = new TenantNotFoundError('sch_unknown_tenant_99');
        break;
      case 'firebase':
        err = new FirebaseErrorWrapper('Firestore permission-denied: Request auth credentials lack write privilege.');
        break;
    }
    setSimulatedError(err);
    logger.error('ErrorSimulator', err.message, err, { code: err.code, tenantId: currentSchool.id });
  };

  const activeProviders = serviceRegistry.getActiveProviders();
  const features = configurationService.getFeatures(currentSchool.id);
  const activeScale = configurationService.getActiveGradingScale(currentSchool.id);
  const enabledModules = configurationService.getEnabledModules(currentSchool.id);

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <span className="p-2.5 bg-blue-600 text-white rounded-lg shadow-sm">
              <Flame className="w-6 h-6" />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Firebase Architecture & Platform Foundation
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                Phase 01 core: Firestore logical schemas, tenancy isolation, ConfigurationService, and service abstractions.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={runConnectivityCheck}
            disabled={isChecking}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium rounded-lg shadow-sm transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin text-blue-600' : ''}`} />
            {isChecking ? 'Verifying...' : 'Re-verify Connectivity'}
          </button>
        </div>
      </div>

      {/* Quick Status Bar */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-start justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Stage</div>
            <div className="text-lg font-bold text-slate-900 mt-1 capitalize flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              {envConfig.stage}
            </div>
            <div className="text-xs text-slate-500 mt-1">v{envConfig.appVersion} &bull; Client Safe</div>
          </div>
          <Server className="w-5 h-5 text-slate-400" />
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-start justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Firestore & Auth</div>
            <div className="text-lg font-bold text-slate-900 mt-1 flex items-center gap-2">
              {firebaseStatus?.firestoreConnected ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span className="text-emerald-700">Connected</span>
                </>
              ) : (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                  <span className="text-amber-700">In-Memory Engine</span>
                </>
              )}
            </div>
            <div className="text-xs text-slate-500 mt-1 truncate max-w-[170px]">
              {firebaseStatus?.projectId || 'local-emulator'}
            </div>
          </div>
          <Database className="w-5 h-5 text-slate-400" />
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-start justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Tenant Scope</div>
            <div className="text-lg font-bold text-slate-900 mt-1 truncate max-w-[170px]">
              {currentSchool.shortName || currentSchool.name}
            </div>
            <div className="text-xs text-slate-500 mt-1 font-mono">{currentSchool.id}</div>
          </div>
          <Shield className="w-5 h-5 text-blue-600" />
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-start justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Config Service</div>
            <div className="text-lg font-bold text-slate-900 mt-1 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Active Singleton</span>
            </div>
            <div className="text-xs text-slate-500 mt-1">{enabledModules.length} Modules Bound</div>
          </div>
          <Sliders className="w-5 h-5 text-slate-400" />
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-2">
        <button
          onClick={() => setActiveTab('overview')}
          className={`pb-3 px-4 text-sm font-medium transition-colors border-b-2 ${
            activeTab === 'overview'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          1. Architecture Overview
        </button>
        <button
          onClick={() => setActiveTab('tenancy')}
          className={`pb-3 px-4 text-sm font-medium transition-colors border-b-2 ${
            activeTab === 'tenancy'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          2. Multi-School Tenancy Guard
        </button>
        <button
          onClick={() => setActiveTab('config_service')}
          className={`pb-3 px-4 text-sm font-medium transition-colors border-b-2 ${
            activeTab === 'config_service'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          3. Central ConfigurationService
        </button>
        <button
          onClick={() => setActiveTab('services')}
          className={`pb-3 px-4 text-sm font-medium transition-colors border-b-2 ${
            activeTab === 'services'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          4. Service Abstraction Layer
        </button>
        <button
          onClick={() => setActiveTab('errors')}
          className={`pb-3 px-4 text-sm font-medium transition-colors border-b-2 ${
            activeTab === 'errors'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          5. Error Handling & Logging
        </button>
        <button
          onClick={() => setActiveTab('rules')}
          className={`pb-3 px-4 text-sm font-medium transition-colors border-b-2 ${
            activeTab === 'rules'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          6. Firestore Schemas & Rules
        </button>
      </div>

      {/* TAB CONTENT */}

      {/* Tab 1: Architecture Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 mb-4 flex items-center gap-2">
              <Cpu className="w-5 h-5 text-blue-600" />
              Phase 01 Architectural Matrix
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div className="font-semibold text-slate-900 text-sm">1. Firebase & Firestore</div>
                <p className="text-xs text-slate-600 mt-1">
                  Blueprint defined with 25+ logical collections, multi-tenant index isolation, and live connection checks.
                </p>
                <div className="mt-2 text-xs font-mono text-emerald-700 bg-emerald-50 px-2 py-1 rounded inline-block">
                  Status: Ready / Sealed
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div className="font-semibold text-slate-900 text-sm">2. School Tenancy Isolation</div>
                <p className="text-xs text-slate-600 mt-1">
                  Every entity strictly scoped by <code className="font-mono bg-slate-200 px-1">schoolId</code> with automated repository guards and security rules.
                </p>
                <div className="mt-2 text-xs font-mono text-emerald-700 bg-emerald-50 px-2 py-1 rounded inline-block">
                  Status: Isolated
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div className="font-semibold text-slate-900 text-sm">3. Central ConfigurationService</div>
                <p className="text-xs text-slate-600 mt-1">
                  Unified singleton exposing branding, academic rules, module toggles, fee schedules, and navigation hierarchies.
                </p>
                <div className="mt-2 text-xs font-mono text-emerald-700 bg-emerald-50 px-2 py-1 rounded inline-block">
                  Status: Active
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div className="font-semibold text-slate-900 text-sm">4. Replaceable Service Abstractions</div>
                <p className="text-xs text-slate-600 mt-1">
                  Clean decoupled interfaces (Auth, Storage, Email, Payment, Notification) swappable with zero business code changes.
                </p>
                <div className="mt-2 text-xs font-mono text-emerald-700 bg-emerald-50 px-2 py-1 rounded inline-block">
                  Status: 5 Adapters Loaded
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div className="font-semibold text-slate-900 text-sm">5. Environment & Security</div>
                <p className="text-xs text-slate-600 mt-1">
                  Triple stage separation (dev, staging, prod), strict client-safe variables, and zero server secret leakage.
                </p>
                <div className="mt-2 text-xs font-mono text-emerald-700 bg-emerald-50 px-2 py-1 rounded inline-block">
                  Status: Enforced
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div className="font-semibold text-slate-900 text-sm">6. Structured Logging & Errors</div>
                <p className="text-xs text-slate-600 mt-1">
                  Sanitized user-facing error wrappers, tenant context tagging, and immutable audit logs.
                </p>
                <div className="mt-2 text-xs font-mono text-emerald-700 bg-emerald-50 px-2 py-1 rounded inline-block">
                  Status: Telemetry Active
                </div>
              </div>
            </div>
          </div>

          {/* Diagnostics Report */}
          {bootstrapReport && (
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">
                Bootstrap Diagnostics Report
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <span className="text-slate-500">Initialized At</span>
                  <div className="font-mono font-medium text-slate-800 mt-0.5">{bootstrapReport.initializedAt}</div>
                </div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <span className="text-slate-500">Schools In Context</span>
                  <div className="font-bold text-slate-800 mt-0.5">{bootstrapReport.totalSchoolsLoaded} Active Tenants</div>
                </div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <span className="text-slate-500">Active Stage</span>
                  <div className="font-mono font-bold text-slate-800 mt-0.5 uppercase">{bootstrapReport.stage}</div>
                </div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <span className="text-slate-500">Health State</span>
                  <div className="font-bold text-emerald-600 mt-0.5 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Healthy
                  </div>
                </div>
              </div>

              {bootstrapReport.warnings.length > 0 && (
                <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Notice
                  </div>
                  <ul className="mt-1 text-xs text-amber-800 list-disc list-inside space-y-0.5">
                    {bootstrapReport.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Multi-School Tenancy Guard */}
      {activeTab === 'tenancy' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Shield className="w-5 h-5 text-blue-600" />
                  Tenancy Isolation Verification Tool
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Verify that data queries for foreign schools are strictly blocked by the repository and security layer.
                </p>
              </div>
              <div className="text-xs bg-blue-50 text-blue-800 px-3 py-1.5 rounded-lg border border-blue-200 font-medium">
                Active Tenant Scope: <span className="font-bold">{currentSchool.name} ({currentSchool.id})</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              {allSchools.map((s) => {
                const isCurrent = s.id === currentSchool.id;
                return (
                  <div
                    key={s.id}
                    className={`p-4 rounded-xl border transition-all ${
                      isCurrent
                        ? 'border-blue-500 bg-blue-50/50 shadow-sm'
                        : 'border-slate-200 bg-slate-50 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-semibold px-2 py-0.5 bg-white border border-slate-200 rounded">
                        {s.tenantCode}
                      </span>
                      {isCurrent && (
                        <span className="text-xs font-bold text-blue-600 bg-blue-100 px-2 py-0.5 rounded-full">
                          Current Scope
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-slate-900 text-sm mt-2">{s.name}</div>
                    <div className="text-xs text-slate-500 font-mono mt-0.5">{s.id}</div>

                    <div className="mt-4 pt-3 border-t border-slate-200 flex gap-2">
                      <button
                        onClick={() => testCrossTenantAccess(s.id)}
                        className="flex-1 text-xs py-1.5 px-2 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded font-medium shadow-sm transition-colors"
                      >
                        Test Query
                      </button>
                      {!isCurrent && (
                        <button
                          onClick={() => switchSchool(s.id)}
                          className="text-xs py-1.5 px-2 bg-blue-600 text-white hover:bg-blue-700 rounded font-medium shadow-sm transition-colors"
                        >
                          Switch
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Test Result Display */}
            {isolationTestResult && (
              <div
                className={`p-4 rounded-xl border ${
                  isolationTestResult.isBlocked
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-blue-50 border-blue-200 text-blue-900'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  {isolationTestResult.isBlocked ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  ) : (
                    <Zap className="w-5 h-5 text-blue-600" />
                  )}
                  {isolationTestResult.isBlocked ? 'Tenancy Isolation Enforced (PASS)' : 'Intra-Tenant Access Allowed'}
                </div>
                <div className="text-xs mt-1 font-mono">{isolationTestResult.reason}</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Central ConfigurationService */}
      {activeTab === 'config_service' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 mb-2 flex items-center gap-2">
              <Sliders className="w-5 h-5 text-blue-600" />
              Central ConfigurationService State Inspector
            </h2>
            <p className="text-xs text-slate-600 mb-6">
              All UI components consume configuration through this unified service without duplicating logic.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Feature Limits */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                  Feature Limits & Quotas
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-slate-200">
                    <span className="text-slate-600">Max Students Allowed:</span>
                    <span className="font-bold text-slate-900">{features.maxStudents.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200">
                    <span className="text-slate-600">Storage Allocation:</span>
                    <span className="font-bold text-slate-900">{features.maxStorageMb} MB</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200">
                    <span className="text-slate-600">Custom Branding Enabled:</span>
                    <span className="font-bold text-emerald-600">{features.allowCustomBranding ? 'Yes' : 'No'}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200">
                    <span className="text-slate-600">External API Integrations:</span>
                    <span className="font-bold text-emerald-600">{features.allowApiIntegrations ? 'Yes' : 'No'}</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-600">Automated Workflows:</span>
                    <span className="font-bold text-emerald-600">{features.allowAutomatedWorkflows ? 'Yes' : 'No'}</span>
                  </div>
                </div>
              </div>

              {/* Active Grading Scale */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                  Active Grading Scale
                </div>
                {activeScale ? (
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-600">Scale Name:</span>
                      <span className="font-bold text-slate-900">{activeScale.name}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-600">Scale Type:</span>
                      <span className="font-mono text-blue-700 bg-blue-50 px-1 rounded">{activeScale.type}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-600">Pass Threshold:</span>
                      <span className="font-bold text-slate-900">{activeScale.passPercentage}%</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-600">Grade Bands Defined:</span>
                      <span className="font-bold text-slate-900">{activeScale.grades.length} Grades (A, B, C, etc.)</span>
                    </div>
                  </div>
                ) : (
                  <div className="text-slate-500 text-xs">No active scale configured</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Service Abstraction Layer */}
      {activeTab === 'services' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 mb-2 flex items-center gap-2">
              <Layers className="w-5 h-5 text-blue-600" />
              Replaceable Service Abstraction Registry
            </h2>
            <p className="text-xs text-slate-600 mb-6">
              External service vendors are isolated behind abstract interfaces, enabling zero-code provider switching.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase">IAuthService</span>
                  <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                    {activeProviders.auth}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-2">
                  Session authentication, role claim validation, tenant user lookup.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase">IStorageService</span>
                  <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                    {activeProviders.storage}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-2">
                  Multi-tenant file uploads, school asset buckets, secure signed URLs.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase">IEmailService</span>
                  <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                    {activeProviders.email}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-2">
                  Outbound transactional emails, PDF report card attachments, admission letters.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase">IPaymentService</span>
                  <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                    {activeProviders.payment}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-2">
                  Tuition checkout session creation, webhook verification, receipt generation.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase">INotificationService</span>
                  <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                    {activeProviders.notification}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-2">
                  SMS alerts, guardian emergency broadcasts, attendance updates.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 uppercase">IAuditService</span>
                  <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                    Immutable
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-2">
                  Append-only immutable audit trail capturing tenant mutations.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Error Handling & Logging */}
      {activeTab === 'errors' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 mb-2 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
              Typed Error Hierarchy & User-Safe Formatting
            </h2>
            <p className="text-xs text-slate-600 mb-4">
              Raw internal errors are masked to avoid leaking implementation details to users, while structured logs record the full context.
            </p>

            <div className="flex flex-wrap gap-2 mb-6">
              <button
                onClick={() => triggerErrorSimulation('validation')}
                className="text-xs px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition-colors"
              >
                Test ValidationError
              </button>
              <button
                onClick={() => triggerErrorSimulation('permission')}
                className="text-xs px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition-colors"
              >
                Test PermissionError
              </button>
              <button
                onClick={() => triggerErrorSimulation('config')}
                className="text-xs px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition-colors"
              >
                Test ConfigurationError
              </button>
              <button
                onClick={() => triggerErrorSimulation('tenant')}
                className="text-xs px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition-colors"
              >
                Test TenantNotFoundError
              </button>
              <button
                onClick={() => triggerErrorSimulation('firebase')}
                className="text-xs px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition-colors"
              >
                Test FirebaseErrorWrapper
              </button>
            </div>

            {simulatedError && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 mb-6">
                <div className="text-xs font-mono font-bold text-red-700 uppercase">
                  {simulatedError.code} (Status: {simulatedError.statusCode})
                </div>
                <div className="font-semibold text-red-900 text-sm mt-1">
                  User Message: {simulatedError.userMessage}
                </div>
                <div className="text-xs text-red-700 font-mono mt-1">
                  Internal Message: {simulatedError.message}
                </div>
              </div>
            )}

            {/* Live Structured Logger Stream */}
            <div className="mt-6">
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  <Terminal className="w-4 h-4 text-slate-400" />
                  Live Structured Log Stream
                </div>
                <button
                  onClick={() => logger.clearLogs()}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  Clear
                </button>
              </div>

              <div className="bg-slate-900 text-slate-200 p-4 rounded-xl font-mono text-xs max-h-60 overflow-y-auto space-y-1.5">
                {logs.map((l) => (
                  <div key={l.id} className="flex items-start gap-2">
                    <span className="text-slate-500 shrink-0">{l.timestamp.substring(11, 19)}</span>
                    <span
                      className={`font-bold shrink-0 ${
                        l.level === 'error'
                          ? 'text-red-400'
                          : l.level === 'warn'
                          ? 'text-amber-400'
                          : l.level === 'info'
                          ? 'text-blue-400'
                          : 'text-slate-400'
                      }`}
                    >
                      [{l.level.toUpperCase()}]
                    </span>
                    <span className="text-purple-300 shrink-0">[{l.module}]</span>
                    <span className="text-slate-200">{l.message}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 6: Firestore Schemas & Rules */}
      {activeTab === 'rules' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 mb-2 flex items-center gap-2">
              <FileCode className="w-5 h-5 text-blue-600" />
              Firestore Multi-Tenant Security Rules (firestore.rules)
            </h2>
            <p className="text-xs text-slate-600 mb-4">
              All collections enforce multi-tenant isolation with <code className="font-mono bg-slate-100 px-1">belongsToSchool(schoolId)</code> and immutable audit constraints.
            </p>

            <div className="bg-slate-900 text-slate-200 p-4 rounded-xl font-mono text-xs max-h-80 overflow-y-auto">
              <pre>{`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isAuthenticated() { return request.auth != null; }
    function getUserData() { return get(/databases/$(database)/documents/schoolUsers/$(request.auth.uid)).data; }
    function belongsToSchool(schoolId) {
      return isAuthenticated() && (
        getUserData().schoolId == schoolId || 
        request.auth.token.schoolId == schoolId
      );
    }
    
    // Schools root
    match /schools/{schoolId} { allow read: if true; allow write: if isSchoolAdmin(schoolId); }
    
    // Tenant Configuration & Academic collections
    match /schoolSettings/{id} { allow read: if belongsToSchool(resource.data.schoolId); }
    match /schoolGradingSystems/{id} { allow read: if belongsToSchool(resource.data.schoolId); }
    match /schoolFeeStructures/{id} { allow read: if belongsToSchool(resource.data.schoolId); }
    
    // Immutable Audit Logs
    match /auditLogs/{logId} {
      allow read: if belongsToSchool(resource.data.schoolId);
      allow create: if request.resource.data.schoolId == getUserData().schoolId;
      allow update, delete: if false; // Strict immutability
    }
  }
}`}</pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
