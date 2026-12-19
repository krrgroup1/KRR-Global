import React, { useState } from 'react';
import { useEngine } from '../../context/EngineContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import { PlugZap, ShieldCheck, CheckCircle2, Server, Key, Send, CreditCard, HardDrive, Mail, Play } from 'lucide-react';

export const IntegrationStudio: React.FC = () => {
  const { currentSchool, governancePolicy } = useTenant();
  const { integrationRegistry } = useEngine();

  const [testEmailTo, setTestEmailTo] = useState('parent@oakridge.edu');
  const [testAmount, setTestAmount] = useState(25000);
  const [testCurrency, setTestCurrency] = useState(governancePolicy?.defaultCurrency || 'XAF');
  const [actionLog, setActionLog] = useState<{ provider: string; message: string; timestamp: string }[]>([]);

  const authService = integrationRegistry.getAuthService();
  const storageService = integrationRegistry.getStorageService();
  const emailService = integrationRegistry.getEmailService();
  const paymentService = integrationRegistry.getPaymentService();

  const handleTestEmail = async () => {
    try {
      const result = await emailService.sendEmail({
        schoolId: currentSchool.id,
        to: testEmailTo,
        subject: `[${currentSchool.name}] Official Notification Dispatch`,
        bodyHtml: `<p>Dear Parent,</p><p>This is a verified test dispatch from the ${currentSchool.name} integration engine.</p>`,
      });
      setActionLog((prev) => [
        {
          provider: `${emailService.getProviderName().toUpperCase()} Email Adapter`,
          message: `Email dispatched successfully to ${testEmailTo} (MessageId: ${result.messageId})`,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } catch (e: any) {
      setActionLog((prev) => [
        {
          provider: 'Email Adapter',
          message: `Error: ${e.message}`,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    }
  };

  const handleTestPayment = async () => {
    try {
      const result = await paymentService.createPaymentIntent({
        schoolId: currentSchool.id,
        amount: testAmount,
        currency: testCurrency,
        invoiceId: 'inv_term1_001',
        customerEmail: testEmailTo,
      });
      setActionLog((prev) => [
        {
          provider: `${paymentService.getProviderName().toUpperCase()} Payment Gateway`,
          message: `Payment intent created successfully! Transaction Ref: ${result.transactionReference}`,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    } catch (e: any) {
      setActionLog((prev) => [
        {
          provider: 'Payment Gateway',
          message: `Error: ${e.message}`,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
    }
  };

  const adapters = [
    {
      domain: 'Authentication & RBAC',
      interface: 'IAuthService',
      activeProvider: authService.getProviderName().toUpperCase(),
      icon: Key,
      description: 'Zero-lockin authentication contract managing tokens, identity claims, and session security.',
      alternatives: ['Firebase Auth', 'Supabase Auth', 'Custom OpenID / OAuth2'],
    },
    {
      domain: 'Cloud Asset Storage',
      interface: 'IStorageService',
      activeProvider: storageService.getProviderName().toUpperCase(),
      icon: HardDrive,
      description: 'Presigned upload URLs and CDN asset management for student photos, report PDFs, and certificates.',
      alternatives: ['Supabase Storage', 'Cloudinary CDN', 'AWS S3 / Google Cloud Storage'],
    },
    {
      domain: 'Transactional Email',
      interface: 'IEmailService',
      activeProvider: emailService.getProviderName().toUpperCase(),
      icon: Mail,
      description: 'Unified email dispatcher handling school-customized SMTP hosts or cloud email APIs.',
      alternatives: ['Configurable SMTP', 'SendGrid', 'Postmark', 'Amazon SES'],
    },
    {
      domain: 'Tuition Payment Gateways',
      interface: 'IPaymentService',
      activeProvider: paymentService.getProviderName().toUpperCase(),
      icon: CreditCard,
      description: 'Fee collection, webhook listener, and reconciliation contract decoupled from specific payment vendors.',
      alternatives: ['Stripe', 'Flutterwave', 'Paystack', 'PayPal Checkout'],
    },
  ];

  return (
    <div className="space-y-6 p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-blue-600 mb-1">
            <PlugZap className="w-4 h-4" />
            <span>Integration Engine • Engine 5</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Replaceable Service Adapter Registry</h2>
          <p className="text-xs text-slate-500">
            Plug-and-play architectural adapters ensuring zero vendor lock-in and total provider interchangeability.
          </p>
        </div>
      </div>

      {/* Constitutional Mandate Banner */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start space-x-3.5 text-blue-900">
        <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs">
          <strong className="font-bold text-blue-950">
            Constitutional Mandate #5: Zero Hardcoded Vendor Dependencies
          </strong>
          <p className="text-blue-800 leading-relaxed">
            Core business logic (grading, enrollment, invoicing) MUST NEVER import concrete vendor SDKs directly. All operations pass through abstracted interfaces (`IAuthService`, `IStorageService`, `IEmailService`, `IPaymentService`). Switching from Stripe to Flutterwave or Supabase to Cloudinary requires zero modifications to business code.
          </p>
        </div>
      </div>

      {/* Active Service Adapters Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {adapters.map((ad, idx) => {
          const Icon = ad.icon;
          return (
            <div
              key={idx}
              className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className="p-2 rounded-lg bg-slate-100 text-slate-700">
                      <Icon className="w-4 h-4 text-blue-600" />
                    </div>
                    <div>
                      <h3 className="font-bold text-xs text-slate-900">{ad.domain}</h3>
                      <span className="font-mono text-[10px] text-slate-400">{ad.interface}</span>
                    </div>
                  </div>

                  <span className="text-[11px] font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center space-x-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{ad.activeProvider}</span>
                  </span>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{ad.description}</p>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-1">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Supported Pluggable Providers:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {ad.alternatives.map((alt, i) => (
                    <span
                      key={i}
                      className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200"
                    >
                      {alt}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Adapter Testing Console */}
      <div className="bg-slate-900 text-white rounded-xl p-6 shadow-lg border border-slate-800 space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center space-x-2">
          <Play className="w-4 h-4 text-emerald-400" />
          <span>Live Service Adapter Testing Console</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Email dispatch test */}
          <div className="bg-slate-950/70 p-4 rounded-lg border border-slate-800 space-y-3">
            <span className="text-xs font-bold text-slate-300 block">
              Test IEmailService Dispatch
            </span>
            <input
              type="email"
              value={testEmailTo}
              onChange={(e) => setTestEmailTo(e.target.value)}
              className="w-full text-xs px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white focus:outline-hidden"
              placeholder="Recipient email address"
            />
            <button
              type="button"
              onClick={handleTestEmail}
              className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded transition-colors flex items-center justify-center space-x-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Simulate Dispatch via IEmailService</span>
            </button>
          </div>

          {/* Payment Intent test */}
          <div className="bg-slate-950/70 p-4 rounded-lg border border-slate-800 space-y-3">
            <span className="text-xs font-bold text-slate-300 block">
              Test IPaymentService Checkout
            </span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={testAmount}
                onChange={(e) => setTestAmount(Number(e.target.value))}
                className="w-full text-xs px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white focus:outline-hidden"
                placeholder="Amount"
              />
              <select
                value={testCurrency}
                onChange={(e) => setTestCurrency(e.target.value)}
                className="w-full text-xs px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white focus:outline-hidden cursor-pointer"
              >
                <option value="XAF">XAF (FCFA)</option>
                <option value="USD">USD ($)</option>
                <option value="GBP">GBP (£)</option>
                <option value="EUR">EUR (€)</option>
                <option value="CAD">CAD ($)</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleTestPayment}
              className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded transition-colors flex items-center justify-center space-x-1.5"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Generate Intent via IPaymentService</span>
            </button>
          </div>
        </div>

        {/* Action Logs */}
        {actionLog.length > 0 && (
          <div className="space-y-1.5 pt-3 border-t border-slate-800">
            <span className="text-xs font-bold text-slate-400">Adapter Execution Log:</span>
            <div className="space-y-1 max-h-36 overflow-y-auto">
              {actionLog.map((log, idx) => (
                <div
                  key={idx}
                  className="text-xs bg-slate-950 p-2.5 rounded border border-slate-800 flex items-center justify-between text-slate-300"
                >
                  <div>
                    <span className="font-bold text-emerald-400">[{log.provider}]</span> {log.message}
                  </div>
                  <span className="text-[10px] font-mono text-slate-500">{log.timestamp}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
