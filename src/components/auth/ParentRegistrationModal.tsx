import React, { useEffect, useState } from 'react';
import { X, Users, ShieldCheck, AlertCircle, CheckCircle2, RefreshCw, MailCheck, Clock } from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';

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

  const [schoolId, setSchoolId] = useState(initialSchoolId || currentSchool?.id || 'sch_oakridge');
  const [policy, setPolicy] = useState<any>(null);
  const [policyLoading, setPolicyLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [pendingState, setPendingState] = useState<{
    requiresEmailVerification: boolean;
    requiresManualApproval: boolean;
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
    if (!isOpen) return;
    let active = true;
    setPolicyLoading(true);
    setErrorMsg(null);
    setPendingState(null);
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
        message:
          res.message ||
          (res.requiresEmailVerification
            ? 'Please check your email inbox to verify your email address before signing in.'
            : 'Your registration was submitted and awaits manual administrator approval.'),
        email: form.email.trim(),
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Registration failed.');
    } finally {
      setSubmitting(false);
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
            <div className="p-5 rounded-xl bg-blue-50 border border-blue-200 text-slate-900 space-y-2.5">
              <div className="flex items-center gap-2 text-blue-800 font-bold text-sm">
                {pendingState.requiresEmailVerification ? (
                  <MailCheck className="w-5 h-5" />
                ) : (
                  <Clock className="w-5 h-5" />
                )}
                <span>
                  {pendingState.requiresEmailVerification
                    ? 'Email Verification Required'
                    : 'Administrator Approval Pending'}
                </span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{pendingState.message}</p>
              <p className="text-xs text-slate-600">
                Registered Email: <span className="font-mono font-semibold text-slate-900">{pendingState.email}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {pendingState.requiresEmailVerification && onOpenVerifyEmail && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenVerifyEmail();
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg"
                >
                  Enter Verification Token
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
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
                  {(allSchools.length > 0 ? allSchools : [{ id: 'sch_oakridge', name: 'Oakridge International Academy' }]).map((s) => (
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
