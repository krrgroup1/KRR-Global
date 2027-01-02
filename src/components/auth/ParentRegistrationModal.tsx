import React, { useEffect, useState } from 'react';
import { X, Users, ShieldCheck, AlertCircle, CheckCircle2, RefreshCw, MailCheck, Clock, KeyRound } from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import { MathChallengeWidget, MathChallengeValue } from '../common/MathChallengeWidget.tsx';

interface ParentRegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSchoolId?: string;
  onOpenVerifyEmail?: (token?: string) => void;
}

export const ParentRegistrationModal: React.FC<ParentRegistrationModalProps> = ({
  isOpen,
  onClose,
  initialSchoolId,
  onOpenVerifyEmail,
}) => {
  const { allSchools, currentSchool } = useTenant();
  const { establishSession } = useAuth();

  const [schoolId, setSchoolId] = useState(initialSchoolId || currentSchool?.id || '');
  const [policy, setPolicy] = useState<any>(null);
  const [policyLoading, setPolicyLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [mathChallenge, setMathChallenge] = useState<MathChallengeValue>({ challengeId: '', answer: '' });
  const [mathRefreshSignal, setMathRefreshSignal] = useState(0);

  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [pendingState, setPendingState] = useState<{
    requiresEmailVerification: boolean;
    requiresManualApproval: boolean;
    emailVerified: boolean;
    smtpConfigured: boolean;
    emailDelivered: boolean;
    smsConfigured: boolean;
    smsDelivered: boolean;
    message: string;
    email: string;
  } | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    relationship: 'guardian',
    occupation: '',
    address: '',
    password: '',
    confirmPassword: '',
    admissionNumber: '',
    dateOfBirth: '',
  });

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [resendCooldown]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setPolicyLoading(true);
    setErrorMsg(null);
    setPendingState(null);
    setOtpCode('');
    setOtpError(null);
    setOtpNotice(null);
    setResendCooldown(0);
    apiClient
      .get(`/public/parent-portal/policy?schoolId=${encodeURIComponent(schoolId)}`)
      .then((res) => {
        if (active) setPolicy(res);
      })
      .catch((err) => {
        if (active) setErrorMsg(err.message || 'Unable to verify school parent registration policy.');
      })
      .finally(() => {
        if (active) setPolicyLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, schoolId]);

  if (!isOpen) return null;

  const reqFields = new Set<string>(policy?.parentRequiredFields || ['fullName', 'email', 'phone']);
  const minPwdLen = Number(policy?.passwordPolicy?.minPasswordLength || 8);
  const reqMixed = policy?.passwordPolicy?.requireMixedCaseAndDigit !== false;
  const reqSpecial = Boolean(policy?.passwordPolicy?.requireSpecialChar);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (form.password !== form.confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    if (!acceptedTerms) {
      setErrorMsg('Please confirm acceptance of the school Parent Portal terms and data privacy policy.');
      return;
    }
    if (form.admissionNumber.trim() && !form.dateOfBirth.trim()) {
      setErrorMsg('To request immediate child linking, both Admission Number and Child Date of Birth are required.');
      return;
    }
    if (!mathChallenge.challengeId || !mathChallenge.answer.trim()) {
      setErrorMsg('Please solve the mathematical anti-bot verification question.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post('/public/parent/register', {
        schoolId,
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
        relationship: form.relationship,
        occupation: form.occupation.trim(),
        address: form.address.trim(),
        admissionNumber: form.admissionNumber.trim(),
        dateOfBirth: form.dateOfBirth.trim(),
        mathChallengeId: mathChallenge.challengeId,
        mathChallengeAnswer: mathChallenge.answer.trim(),
      });

      if (res.token && res.user) {
        establishSession({
          token: res.token,
          user: res.user,
          permissions: res.permissions,
          portalResolution: res.portalResolution,
          mustChangePassword: false,
        });
        onClose();
        return;
      }

      setPendingState({
        requiresEmailVerification: Boolean(res.requiresEmailVerification),
        requiresManualApproval: Boolean(res.requiresManualApproval),
        emailVerified: false,
        smtpConfigured: Boolean(res.smtpConfigured),
        emailDelivered: Boolean(res.emailDelivered),
        smsConfigured: Boolean(res.smsConfigured),
        smsDelivered: Boolean(res.smsDelivered),
        message:
          res.message ||
          (res.requiresEmailVerification
            ? 'Please enter the 6-digit verification code sent to your email address.'
            : 'Your registration was submitted and awaits manual administrator approval.'),
        email: form.email.trim(),
      });
      setResendCooldown(60);
    } catch (err: any) {
      setErrorMsg(err.message || 'Registration failed.');
      // Refresh math challenge after a failed attempt so consumed/expired challenges recover smoothly
      setMathRefreshSignal((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingState) return;
    const cleanCode = otpCode.trim().replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      setOtpError('Enter the exact 6-digit verification code.');
      return;
    }
    setOtpBusy(true);
    setOtpError(null);
    setOtpNotice(null);
    try {
      const res = await apiClient.post('/public/parent/verify-otp', {
        email: pendingState.email,
        otpCode: cleanCode,
      });
      setPendingState((prev) =>
        prev
          ? {
              ...prev,
              emailVerified: true,
              requiresEmailVerification: false,
              message:
                res.message ||
                'Email verified! Your account is now pending school administrator approval. You will be notified once approved.',
            }
          : prev
      );
      setOtpNotice('Email address verified successfully. School administrator approval is now required before sign-in.');
    } catch (err: any) {
      setOtpError(err.message || 'Invalid or expired verification code.');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (!pendingState || resendCooldown > 0) return;
    setOtpBusy(true);
    setOtpError(null);
    setOtpNotice(null);
    try {
      const res = await apiClient.post('/public/parent/resend-otp', {
        email: pendingState.email,
      });
      setOtpNotice(
        res.message || 'If this email has a pending verification request, a new 6-digit code has been sent.'
      );
      setResendCooldown(60);
    } catch (err: any) {
      setOtpError(err.message || 'Unable to resend verification code.');
      if (typeof err?.retryAfterSec === 'number') {
        setResendCooldown(err.retryAfterSec);
      }
    } finally {
      setOtpBusy(false);
    }
  };

  const isInit = policy?.isInstitutionInitialized !== false;
  const registrationAllowed = isInit && policy?.isEnabled !== false && policy?.allowSelfRegistration !== false;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white text-slate-900 rounded-2xl max-w-2xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 my-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                Parent & Guardian Self-Service
              </p>
              <h2 className="text-lg font-bold text-slate-950">Create Family Portal Account</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {pendingState ? (
          <div className="space-y-4">
            {/* Separate Verification vs Approval Status Strip */}
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div
                className={`p-3 rounded-xl border ${
                  pendingState.emailVerified
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="font-bold flex items-center gap-1.5">
                  {pendingState.emailVerified ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <MailCheck className="w-4 h-4 text-amber-700" />
                  )}
                  Step 1: Email Verification
                </div>
                <div className="mt-0.5 text-[11px]">
                  {pendingState.emailVerified ? 'VERIFIED' : 'PENDING VERIFICATION'}
                </div>
              </div>
              <div className="p-3 rounded-xl border bg-slate-50 border-slate-200 text-slate-800">
                <div className="font-bold flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-slate-600" />
                  Step 2: School Admin Approval
                </div>
                <div className="mt-0.5 text-[11px]">PENDING APPROVAL (required separately)</div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-slate-900 space-y-2">
              <p className="text-xs text-slate-800 leading-relaxed">{pendingState.message}</p>
              <p className="text-xs text-slate-600">
                Registered Email: <span className="font-mono font-semibold text-slate-900">{pendingState.email}</span>
              </p>
              {!pendingState.emailDelivered && !pendingState.emailVerified && (
                <div className="p-2.5 rounded-lg bg-amber-100/80 border border-amber-300 text-[11px] text-amber-950">
                  <strong>Delivery Notice:</strong> Email delivery (SMTP) is not configured on this server yet, so the verification email was not dispatched. Ask your school administrator to configure SMTP or assist with verification.
                </div>
              )}
              {!pendingState.smsConfigured && !pendingState.emailVerified && (
                <div className="text-[11px] text-slate-600">
                  Note: Phone SMS verification is not configured on this server. Only email verification is active.
                </div>
              )}
            </div>

            {!pendingState.emailVerified && pendingState.requiresEmailVerification && (
              <form onSubmit={handleVerifyOtp} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                <label className="block text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-blue-700" />
                  Enter 6-Digit Email Verification Code
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="flex-1 px-3 py-2 text-sm font-mono tracking-widest border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={otpBusy || otpCode.length !== 6}
                    className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg disabled:opacity-50"
                  >
                    {otpBusy ? 'Verifying...' : 'Verify Code'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>Codes expire after 15 minutes (max 5 attempts).</span>
                  <button
                    type="button"
                    disabled={otpBusy || resendCooldown > 0}
                    onClick={handleResendOtp}
                    className="font-semibold text-blue-700 hover:underline disabled:text-slate-400 disabled:no-underline"
                  >
                    {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend verification code'}
                  </button>
                </div>
              </form>
            )}

            {otpNotice && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{otpNotice}</span>
              </div>
            )}
            {otpError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{otpError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              {!pendingState.emailVerified && pendingState.requiresEmailVerification && onOpenVerifyEmail && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenVerifyEmail();
                  }}
                  className="px-4 py-2 text-xs font-semibold border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 rounded-lg"
                >
                  Use Verification Link Token
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
              >
                Return to Sign In
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Select Campus / School</label>
                <select
                  value={schoolId}
                  onChange={(e) => setSchoolId(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium"
                >
                  {allSchools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col justify-center">
                <div className="font-semibold text-slate-700">Identity Policy</div>
                <div className="text-slate-600 mt-0.5 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>
                    {policyLoading
                      ? 'Checking policy...'
                      : policy?.requireEmailVerification
                        ? 'Email verification required before portal access.'
                        : policy?.requireManualParentApproval
                          ? 'Administrator approval required before sign-in.'
                          : policy?.requireManualLinkApproval
                            ? 'Child linking verified by Admission # + DOB & admin review.'
                            : 'Auto-linking active when Admission # & DOB match.'}
                  </span>
                </div>
              </div>
            </div>

            {!policyLoading && !registrationAllowed ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2">
                <p className="font-bold">
                  {!isInit ? 'Institutional Portal Initialization Pending' : 'Self-Registration Disabled'}
                </p>
                <p>
                  {!isInit
                    ? 'Institutional setup is currently pending initialization by the Platform Super Administrator.'
                    : `Parent self-registration is currently disabled for ${policy?.schoolName || 'this school'}. Please contact the School Secretary or administrator to provision your guardian account.`}
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Parent / Guardian Full Name *</label>
                    <input
                      type="text"
                      required
                      value={form.fullName}
                      onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                      placeholder="e.g. Samuel Nkem"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address *</label>
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="parent@example.com"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Mobile / MoMo Phone {reqFields.has('phone') ? '*' : '(Optional)'}
                    </label>
                    <input
                      type="text"
                      required={reqFields.has('phone')}
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="+237 6XX XXX XXX"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Relationship</label>
                    <select
                      value={form.relationship}
                      onChange={(e) => setForm({ ...form, relationship: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="guardian">Legal Guardian</option>
                      <option value="mother">Mother</option>
                      <option value="father">Father</option>
                      <option value="sponsor">Sponsor</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Occupation {reqFields.has('occupation') ? '*' : '(Optional)'}
                    </label>
                    <input
                      type="text"
                      required={reqFields.has('occupation')}
                      value={form.occupation}
                      onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                {reqFields.has('address') && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Residential Address *</label>
                    <input
                      type="text"
                      required
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                      placeholder="Neighborhood, City"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Password *{' '}
                      <span className="text-slate-400 font-normal">
                        (min {minPwdLen} chars{reqMixed ? ', upper, lower, number' : ''}
                        {reqSpecial ? ', special char' : ''})
                      </span>
                    </label>
                    <input
                      type="password"
                      required
                      minLength={minPwdLen}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password *</label>
                    <input
                      type="password"
                      required
                      minLength={minPwdLen}
                      value={form.confirmPassword}
                      onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Link Enrolled Child{' '}
                      {reqFields.has('admissionNumber') ? '(Required by Policy)' : '(Optional at Registration)'}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      For student privacy, children are never matched by name alone. Provide both the official Admission Number and Student Date of Birth.
                    </p>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Student Admission Number {reqFields.has('admissionNumber') ? '*' : ''}
                      </label>
                      <input
                        type="text"
                        required={reqFields.has('admissionNumber')}
                        value={form.admissionNumber}
                        onChange={(e) => setForm({ ...form, admissionNumber: e.target.value })}
                        placeholder="e.g. OAK-2026-001"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Student Date of Birth {reqFields.has('dateOfBirth') ? '*' : ''}
                      </label>
                      <input
                        type="date"
                        required={reqFields.has('dateOfBirth')}
                        value={form.dateOfBirth}
                        onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>

                {(policy?.termsText || policy?.privacyText) && (
                  <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                    {policy.termsText && (
                      <p>
                        <strong>Terms:</strong> {policy.termsText}
                      </p>
                    )}
                    {policy.privacyText && (
                      <p>
                        <strong>Privacy:</strong> {policy.privacyText}
                      </p>
                    )}
                  </div>
                )}

                <MathChallengeWidget
                  purpose="parent_register"
                  value={mathChallenge}
                  onChange={setMathChallenge}
                  refreshSignal={mathRefreshSignal}
                />

                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    I confirm I am an authorized parent/guardian and agree to submit authentic payment references and student records under school policy.
                  </span>
                </label>

                {errorMsg && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        Submitting Registration...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Create Guardian Account
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
};
