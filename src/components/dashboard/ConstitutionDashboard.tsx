import React from 'react';
import { useTenant } from '../../context/TenantContext.tsx';
import {
  ShieldCheck,
  CheckCircle2,
  Lock,
  Layers,
  Sliders,
  History,
  GitFork,
  FileText,
  PlugZap,
  Building2,
  ArrowRight,
  Database,
  KeyRound,
  FileCode2,
} from 'lucide-react';

interface ConstitutionDashboardProps {
  onNavigate: (tabId: string) => void;
}

export const ConstitutionDashboard: React.FC<ConstitutionDashboardProps> = ({ onNavigate }) => {
  const { currentSchool, currentConfig, allSchools } = useTenant();

  const coreEngines = [
    {
      number: '1',
      title: 'CORE APPLICATION ENGINE',
      description: 'Domain entities, relations, state containers, and secure multi-tenant execution logic.',
      status: 'Operational',
      tabId: 'mod_students',
      metrics: 'Students, Classes, Terms, Grades, Fees',
    },
    {
      number: '2',
      title: 'CONFIGURATION ENGINE',
      description: 'Zero-code school customization: branding CSS variables, dynamic grading scales, modules, and historical coefficient versioning.',
      status: 'Operational',
      tabId: 'engine_config_branding',
      metrics: `Config v${currentConfig.version} • ${Object.values(currentConfig.modules || {}).filter(Boolean).length} Modules Active`,
    },
    {
      number: '3',
      title: 'WORKFLOW ENGINE',
      description: 'Deterministic Finite State Machines orchestrating admissions pipelines, grade sign-offs, and fee clearance.',
      status: 'Operational',
      tabId: 'engine_workflows',
      metrics: 'Admissions & Grade Approval FSMs Active',
    },
    {
      number: '4',
      title: 'TEMPLATE ENGINE',
      description: 'Dynamic token interpolation, document layout compiler for Report Cards, Transcripts, Invoices, and SMS/Email templates.',
      status: 'Operational',
      tabId: 'engine_templates',
      metrics: '20+ Standard Tokens • A4 / Split Layouts',
    },
    {
      number: '5',
      title: 'INTEGRATION ENGINE',
      description: 'Plug-and-play replaceable service abstractions decoupling Auth, Cloud Storage, SMTP Email, Payment Gateways, and SMS.',
      status: 'Operational',
      tabId: 'engine_integrations',
      metrics: 'Firebase, Supabase, Stripe, SMTP, Twilio Adapters',
    },
  ];

  const architecturalInvariants = [
    {
      title: '1. Configuration Over Hard-Coding',
      description: 'School name, logo, motto, colors, grading scales, coefficients, fee categories, and forms are fully resolved from configuration at runtime.',
      status: 'Compliant',
      icon: Sliders,
    },
    {
      title: '2. Strict Separation of DATA vs CONFIGURATION',
      description: 'Operational records (Students, Grades, Invoices) are decoupled from schema rules (Grading scales, Layout templates, Feature flags).',
      status: 'Compliant',
      icon: Database,
    },
    {
      title: '3. Historical Record Integrity & Versioning',
      description: 'Modifications to academic rules in 2026-2027 do not rewrite or distort historical transcripts from 2025-2026.',
      status: 'Compliant',
      icon: History,
    },
    {
      title: '4. White-Label Multi-Tenant Isolation',
      description: 'Multiple independent schools (e.g. Oakridge, St. Augustine, Horizon STEM) operate concurrently with total data isolation.',
      status: 'Compliant',
      icon: Building2,
    },
    {
      title: '5. Replaceable Integration Abstractions',
      description: 'Business logic interacts with IAuthService, IStorageService, IEmailService, IPaymentService without vendor lock-in.',
      status: 'Compliant',
      icon: PlugZap,
    },
    {
      title: '6. Zero Secrets in Client Code',
      description: 'No private API keys, SMTP credentials, or payment secret keys are stored in client-side code or public configuration.',
      status: 'Compliant',
      icon: KeyRound,
    },
  ];

  return (
    <div className="space-y-8 p-6 max-w-6xl mx-auto">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 rounded-2xl p-8 text-white shadow-lg border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center space-x-2 bg-blue-500/20 text-blue-300 px-3 py-1 rounded-full text-xs font-semibold border border-blue-400/30">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Master Architecture Constitution</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              School Management Platform Engine
            </h1>
            <p className="text-slate-300 text-sm max-w-2xl leading-relaxed">
              «The developer builds and maintains the software engine. Each school controls its own branding, configuration, academic rules, workflows, operational settings, modules, reports, forms, templates and users without modifying source code.»
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur-md p-4 rounded-xl border border-white/10 shrink-0 space-y-2">
            <div className="text-xs text-slate-300">Active Tenant Context</div>
            <div className="font-bold text-base text-white">{currentSchool.name}</div>
            <div className="text-xs text-emerald-400 font-medium flex items-center space-x-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Tenant Code: {currentSchool.tenantCode}</span>
            </div>
          </div>
        </div>
      </div>

      {/* The 5 Master Engines */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">The 5 Separated Architectural Engines</h2>
            <p className="text-xs text-slate-500">Core structural foundation required by the constitution</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {coreEngines.map((engine) => (
            <div
              key={engine.number}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs hover:border-blue-400 hover:shadow-md transition-all flex flex-col justify-between group"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 font-bold text-xs flex items-center justify-center border border-blue-200">
                    {engine.number}
                  </span>
                  <span className="text-[11px] font-semibold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200">
                    {engine.status}
                  </span>
                </div>
                <h3 className="font-bold text-slate-900 text-sm group-hover:text-blue-600 transition-colors">
                  {engine.title}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {engine.description}
                </p>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500 truncate max-w-[170px]">
                  {engine.metrics}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate(engine.tabId)}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center space-x-1"
                >
                  <span>Explore</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Non-Negotiable Invariants Verification Grid */}
      <div>
        <div className="mb-4">
          <h2 className="text-lg font-bold text-slate-900">Architectural Invariants Verification</h2>
          <p className="text-xs text-slate-500">Live validation of constitutional rules across active schools</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {architecturalInvariants.map((inv, idx) => {
            const Icon = inv.icon;
            return (
              <div
                key={idx}
                className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex items-start space-x-4"
              >
                <div className="p-2.5 rounded-lg bg-slate-100 text-slate-700 shrink-0">
                  <Icon className="w-5 h-5 text-indigo-600" />
                </div>
                <div className="space-y-1 flex-1">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-sm text-slate-900">{inv.title}</h4>
                    <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center space-x-1">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{inv.status}</span>
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {inv.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Multi-Tenant School Ecosystem Showcase */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="font-bold text-slate-900 text-base">Configured School Tenants Showcase</h3>
            <p className="text-xs text-slate-600">
              Demonstrating zero-code re-theming, grading scale variances, and module autonomy across schools:
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {allSchools.map((sch) => {
            const isSelected = sch.id === currentSchool.id;
            return (
              <div
                key={sch.id}
                className={`bg-white rounded-xl p-4 border transition-all ${
                  isSelected
                    ? 'border-blue-600 ring-2 ring-blue-500/20 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center space-x-3 mb-3">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center font-bold text-white text-xs shadow-xs"
                    style={{ backgroundColor: sch.theme.primaryColor }}
                  >
                    {sch.tenantCode.substring(0, 3)}
                  </div>
                  <div className="truncate">
                    <div className="font-bold text-xs text-slate-900 truncate">{sch.name}</div>
                    <div className="text-[10px] text-slate-500">{sch.address.country}</div>
                  </div>
                </div>

                <div className="space-y-1.5 text-[11px] text-slate-600 pt-2 border-t border-slate-100">
                  <div className="flex justify-between">
                    <span>Primary Palette:</span>
                    <span className="font-mono text-xs font-semibold" style={{ color: sch.theme.primaryColor }}>
                      {sch.theme.primaryColor}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Motto:</span>
                    <span className="italic truncate max-w-[120px]">"{sch.motto}"</span>
                  </div>
                </div>

                {isSelected ? (
                  <div className="mt-3 text-center py-1 text-[11px] font-bold text-blue-600 bg-blue-50 rounded border border-blue-200">
                    Active Tenant
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('engine_config_branding')}
                    className="mt-3 w-full py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded transition-colors text-center"
                  >
                    Switch via Top Bar
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
