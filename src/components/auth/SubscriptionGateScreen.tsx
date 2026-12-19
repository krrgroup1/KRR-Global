import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  Lock,
  RefreshCw,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Database,
  CreditCard,
  Smartphone,
  Clock,
} from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';

export const SubscriptionGateScreen: React.FC = () => {
  const { currentUser, subscriptionState, refreshSubscriptionState, refreshSession, logout } = useAuth();
  const { currentSchool } = useTenant();

  const [lang, setLang] = useState<'en' | 'fr'>('en');
  const [loading, setLoading] = useState(true);
  const [plans, setPlans] = useState<any[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [liveSub, setLiveSub] = useState<any>(null);
  const [liveState, setLiveState] = useState(subscriptionState);

  const [planId, setPlanId] = useState<string>('');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'quarterly' | 'annual'>('annual');
  const [paymentMethodCode, setPaymentMethodCode] = useState<string>('momo');
  const [payerPhone, setPayerPhone] = useState<string>('');
  const [payerName, setPayerName] = useState<string>(currentUser?.displayName || '');
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [proofNotes, setProofNotes] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const loadSubscriptionDetails = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/saas/my-subscription');
      setLiveSub(res.subscription || null);
      setLiveState(res.subscriptionState || subscriptionState);
      const nextPlans = res.plans || [];
      setPlans(nextPlans);
      const nextMethods = res.paymentMethods || [];
      setPaymentMethods(nextMethods);
      if (nextPlans.length > 0 && !planId) {
        setPlanId(res.subscription?.plan_id || nextPlans[0].id);
      }
      if (nextMethods.length > 0) {
        setPaymentMethodCode((prev) => prev || nextMethods[0].code);
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err.message || 'Unable to load subscription renewal options.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSubscriptionDetails();
  }, []);

  const state = liveState || subscriptionState;
  const isSuspended = Boolean(state?.isSuspended || state?.status === 'suspended');
  const isPendingRenewal = state?.status === 'pending_verification' || liveSub?.status === 'pending_verification';

  const selectedPlan = plans.find((p) => p.id === planId) || plans[0];
  const selectedMethod = paymentMethods.find((m) => m.code === paymentMethodCode) || paymentMethods[0];
  const selectedAmount = selectedPlan
    ? billingCycle === 'monthly'
      ? Number(selectedPlan.monthly_price || 0)
      : billingCycle === 'quarterly'
      ? Number(selectedPlan.quarterly_price || Number(selectedPlan.monthly_price || 0) * 3)
      : Number(selectedPlan.annual_price || 0)
    : 0;

  const canSubmitRenewal = ['school_admin', 'principal', 'bursar', 'super_admin'].includes(currentUser.role);

  const handleRenewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiClient.post('/saas/my-subscription/renew', {
        planId: selectedPlan.id,
        billingCycle,
        paymentMethodCode,
        payerPhone,
        payerName,
        transactionRef,
        proofNotes,
      });
      setFeedback({
        ok: true,
        msg:
          res.message ||
          (lang === 'fr'
            ? 'Paiement soumis. Le Super Admin activera votre acces des verification.'
            : 'Renewal payment submitted. Super Admin will restore full school access once verified.'),
      });
      setTransactionRef('');
      await loadSubscriptionDetails();
      await refreshSubscriptionState();
    } catch (err: any) {
      setFeedback({ ok: false, msg: err.message || 'Failed to submit renewal payment.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckStatus = async () => {
    setRefreshing(true);
    setFeedback(null);
    try {
      await loadSubscriptionDetails();
      await refreshSubscriptionState();
      await refreshSession();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900/90 text-white px-4 sm:px-8 py-4">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-rose-600/20 border border-rose-500/40 flex items-center justify-center">
              <Lock className="w-4 h-4 text-rose-400" />
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-rose-300">
                KRR Global · {lang === 'fr' ? 'Gouvernance d’Abonnement' : 'Subscription Lifecycle Gate'}
              </div>
              <div className="text-sm font-semibold text-white">
                {currentSchool?.name || currentUser?.schoolId} · {currentUser?.displayName} ({currentUser?.role})
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-800 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  lang === 'en' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLang('fr')}
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  lang === 'fr' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Français
              </button>
            </div>

            <button
              type="button"
              onClick={handleCheckStatus}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{lang === 'fr' ? 'Actualiser' : 'Refresh Status'}</span>
            </button>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-700 border border-slate-700 text-xs font-semibold text-slate-200 hover:text-white"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{lang === 'fr' ? 'Déconnexion' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Status & Data Preservation Guarantee */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xl p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6 text-rose-600" />
            </div>
            <div>
              <span className="inline-block text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700">
                {isSuspended
                  ? lang === 'fr'
                    ? 'Accès Suspendu'
                    : 'Subscription Suspended'
                  : lang === 'fr'
                  ? 'Abonnement Expiré'
                  : 'Subscription Expired'}
              </span>
              <h1 className="text-xl font-extrabold text-slate-950 mt-1.5">
                {lang === 'fr'
                  ? 'Accès institutionnel temporairement restreint'
                  : 'School Workspace Access Temporarily Locked'}
              </h1>
            </div>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">
            {lang === 'fr'
              ? state?.messageFr ||
                "L'abonnement de votre établissement a expiré. Veuillez soumettre un renouvellement MTN MoMo ou Orange Money pour restaurer l'accès."
              : state?.messageEn ||
                'Your school SaaS subscription has expired or been suspended. Submit a MoMo or Orange Money renewal below so the Platform Super Admin can restore full access.'}
          </p>

          <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div>
              <div className="text-slate-500">{lang === 'fr' ? 'Forfait actuel' : 'Current Plan'}</div>
              <div className="font-bold text-slate-900 mt-0.5">{state?.planName || liveSub?.plan_name || 'Standard'}</div>
            </div>
            <div>
              <div className="text-slate-500">{lang === 'fr' ? 'Date d’expiration' : 'Expired On'}</div>
              <div className="font-mono font-bold text-rose-700 tabular-nums mt-0.5">
                {(state?.expiresAt || liveSub?.expires_at || '—').slice(0, 10)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{lang === 'fr' ? 'Statut facturation' : 'Billing Status'}</div>
              <div className="font-bold uppercase text-slate-800 mt-0.5">
                {(liveSub?.status || state?.status || 'expired').replace(/_/g, ' ')}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{lang === 'fr' ? 'Code École' : 'Tenant ID'}</div>
              <div className="font-mono text-slate-800 mt-0.5">{currentUser.schoolId}</div>
            </div>
          </div>

          {isPendingRenewal && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">
                  {lang === 'fr' ? 'Renouvellement en attente de validation' : 'Renewal Payment Pending Verification'}
                </div>
                <div className="mt-0.5 text-amber-800">
                  {lang === 'fr'
                    ? 'Votre référence de paiement est en cours de vérification par le Super Admin. Cliquez sur Actualiser dès approbation.'
                    : 'Your payment reference is queued for Super Admin approval. Click Refresh Status once approved to enter the portal immediately.'}
                </div>
              </div>
            </div>
          )}

          {/* Zero Data Loss Guarantee */}
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex items-start gap-2.5">
            <Database className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                {lang === 'fr'
                  ? 'Intégrité des données garantie (Zéro perte)'
                  : '100% Data Preservation Guarantee'}
              </div>
              <div className="mt-0.5 text-emerald-800 leading-relaxed">
                {lang === 'fr'
                  ? 'Tous les dossiers élèves, notes, bulletins, reçus financiers et fichiers cloud restent intacts pendant la restriction. L’accès complet revient instantanément après renouvellement.'
                  : 'All student records, grades, report cards, financial receipts, and cloud documents remain safely preserved. Full portal access resumes immediately upon renewal approval.'}
              </div>
            </div>
          </div>
        </section>

        {/* Right Renewal & Upgrade Form */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-950 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-blue-700" />
                <span>
                  {lang === 'fr'
                    ? 'Renouveler ou Mettre à Niveau l’Abonnement'
                    : 'Renew or Upgrade School Subscription'}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'fr'
                  ? 'Paiement sécurisé via MTN MoMo, Orange Money ou canal configuré.'
                  : 'Submit manual MTN MoMo, Orange Money, or configured payment channel confirmation.'}
              </p>
            </div>
          </div>

          {!canSubmitRenewal ? (
            <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 space-y-2">
              <div className="font-bold text-slate-900">
                {lang === 'fr'
                  ? 'Action réservée à la Direction / Économat'
                  : 'Administrator / Bursar Action Required'}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {lang === 'fr'
                  ? 'Veuillez informer votre Principal, Administrateur Scolaire ou Économe afin de soumettre le renouvellement d’abonnement pour votre établissement.'
                  : 'Please notify your Principal, School Administrator, or Bursar to complete the subscription renewal. Once approved by the Platform Super Admin, click Refresh Status above.'}
              </p>
            </div>
          ) : loading ? (
            <div className="py-10 text-center text-xs text-slate-500">
              {lang === 'fr' ? 'Chargement des forfaits...' : 'Loading available SaaS plans and payment channels...'}
            </div>
          ) : (
            <form onSubmit={handleRenewSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'fr' ? 'Choisir le Forfait' : 'Select Subscription Plan'}
                  </label>
                  <select
                    value={planId}
                    onChange={(e) => setPlanId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.currency} {Number(p.annual_price || 0).toLocaleString()}/yr)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'fr' ? 'Cycle de Facturation' : 'Billing Cycle'}
                  </label>
                  <select
                    value={billingCycle}
                    onChange={(e) => setBillingCycle(e.target.value as 'monthly' | 'quarterly' | 'annual')}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
                  >
                    <option value="monthly">
                      {lang === 'fr' ? 'Mensuel' : 'Monthly'} ({selectedPlan?.currency || 'XAF'}{' '}
                      {Number(selectedPlan?.monthly_price || 0).toLocaleString()})
                    </option>
                    <option value="quarterly">
                      {lang === 'fr' ? 'Trimestriel' : 'Quarterly'} ({selectedPlan?.currency || 'XAF'}{' '}
                      {Number(selectedPlan?.quarterly_price || Number(selectedPlan?.monthly_price || 0) * 3).toLocaleString()})
                    </option>
                    <option value="annual">
                      {lang === 'fr' ? 'Annuel' : 'Annual'} ({selectedPlan?.currency || 'XAF'}{' '}
                      {Number(selectedPlan?.annual_price || 0).toLocaleString()})
                    </option>
                  </select>
                </div>
              </div>

              {/* Payment Channel Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  {lang === 'fr' ? 'Canal de Paiement Mobile / Banque' : 'Select Payment Channel'}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {paymentMethods.map((pm) => {
                    const active = paymentMethodCode === pm.code;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethodCode(pm.code)}
                        className={`p-3 rounded-xl border text-left transition-colors ${
                          active ? 'border-blue-600 bg-blue-50/70' : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                            <Smartphone className="w-3.5 h-3.5 text-blue-700" />
                            {pm.name}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">{pm.ussd_code || pm.code.toUpperCase()}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-1 font-mono">{pm.account_number}</div>
                        <div className="text-[10px] text-slate-500">{pm.account_name}</div>
                      </button>
                    );
                  })}
                </div>
                {selectedMethod && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong>{selectedMethod.name}:</strong> {selectedMethod.instructions}
                    </div>
                    <div className="font-extrabold text-blue-800 tabular-nums">
                      {selectedPlan?.currency || 'XAF'} {selectedAmount.toLocaleString()}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'fr' ? 'Nom du Payeur *' : 'Payer Full Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={payerName}
                    onChange={(e) => setPayerName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'fr' ? 'Téléphone Payeur *' : 'Payer Phone Number *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={payerPhone}
                    onChange={(e) => setPayerPhone(e.target.value)}
                    placeholder="+237 6XX XXX XXX"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'fr' ? 'Référence de Transaction *' : 'Transaction Reference ID *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    placeholder="e.g. MOMO-84920145"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'fr' ? 'Notes de Preuve (Optionnel)' : 'Proof Notes (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={proofNotes}
                    onChange={(e) => setProofNotes(e.target.value)}
                    placeholder="SMS confirmation timestamp"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {feedback && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
                    feedback.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  {feedback.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{feedback.msg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-sm disabled:opacity-60"
              >
                {submitting
                  ? lang === 'fr'
                    ? 'Envoi en cours...'
                    : 'Submitting Renewal...'
                  : lang === 'fr'
                  ? 'Soumettre le Paiement de Renouvellement'
                  : 'Submit Renewal Payment for Verification'}
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
};
