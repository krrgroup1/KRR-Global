import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, CheckCircle2, AlertTriangle, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';

interface ResetPasswordPageProps {
  token: string;
  onProceedToLogin: () => void;
}

export const ResetPasswordPage: React.FC<ResetPasswordPageProps> = ({ token: initialToken, onProceedToLogin }) => {
  const [tokenInput, setTokenInput] = useState(initialToken || '');
  const [activeToken, setActiveToken] = useState(initialToken || '');
  const [validating, setValidating] = useState(Boolean(initialToken));
  const [validationError, setValidationError] = useState<string | null>(null);
  const [accountInfo, setAccountInfo] = useState<{
    email: string;
    displayName: string;
    schoolName: string;
    expiresAt: string;
  } | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [completedMessage, setCompletedMessage] = useState<string | null>(null);

  const runValidate = async (tok: string) => {
    const clean = tok.trim();
    if (clean.length < 16) {
      setValidationError('Please enter or open a valid password reset token (at least 16 characters).');
      setValidating(false);
      return;
    }
    setValidating(true);
    setValidationError(null);
    try {
      const res = await apiClient.post('/auth/password-reset/validate', { token: clean });
      if (!res.valid) {
        setValidationError(res.error || 'This password reset link is invalid, already used, or expired.');
        setAccountInfo(null);
      } else {
        setActiveToken(clean);
        setAccountInfo({
          email: res.email,
          displayName: res.displayName,
          schoolName: res.schoolName,
          expiresAt: res.expiresAt,
        });
      }
    } catch (err: any) {
      setValidationError(err?.message || 'This password reset link is invalid, already used, or expired.');
      setAccountInfo(null);
    } finally {
      setValidating(false);
    }
  };

  useEffect(() => {
    if (initialToken && initialToken.trim().length > 0) {
      runValidate(initialToken);
    } else {
      setValidating(false);
    }
  }, [initialToken]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (newPassword !== confirmPassword) {
      setSubmitError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiClient.post('/auth/password-reset/confirm', {
        token: activeToken,
        newPassword,
      });
      setCompletedMessage(
        res.message || 'Your password has been updated and all prior sessions have been signed out.'
      );
    } catch (err: any) {
      setSubmitError(err?.message || 'Unable to reset password with this token.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
          <div className="h-10 w-10 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-white">Institutional Password Reset</h1>
            <p className="text-xs text-slate-400">Single-use cryptographic recovery verification</p>
          </div>
        </div>

        {validating ? (
          <div className="py-8 text-center text-xs text-slate-400">Verifying single-use reset token...</div>
        ) : completedMessage ? (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-emerald-950/60 border border-emerald-700/50 text-emerald-200 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-emerald-100">Password Updated</div>
                <p>{completedMessage}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onProceedToLogin}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              Proceed to Sign In
            </button>
          </div>
        ) : !accountInfo ? (
          <div className="space-y-4">
            {validationError && (
              <div className="p-3.5 rounded-lg bg-rose-950/60 border border-rose-700/50 text-rose-200 text-xs flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold text-rose-100">Reset Token Unavailable</div>
                  <p>{validationError}</p>
                </div>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runValidate(tokenInput);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Paste Reset Token
                </label>
                <input
                  type="text"
                  required
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Enter single-use token from your email"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                Verify Reset Token
              </button>
            </form>
            <button
              type="button"
              onClick={onProceedToLogin}
              className="w-full py-2 px-4 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleConfirm} className="space-y-4">
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800 text-xs space-y-1">
              <div className="text-slate-400">
                School: <span className="text-white font-semibold">{accountInfo.schoolName}</span>
              </div>
              <div className="text-slate-400">
                Account Holder: <span className="text-white font-semibold">{accountInfo.displayName}</span>
              </div>
              <div className="text-slate-400">
                Email: <span className="font-mono text-blue-300">{accountInfo.email}</span>
              </div>
            </div>

            {submitError && (
              <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-700/50 text-rose-200 text-xs">
                {submitError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">New Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter strong new password"
                  className="w-full pl-9 pr-9 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Confirm New Password</label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your new password"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
            >
              {submitting ? 'Updating Password...' : 'Reset Password & Sign Out Old Sessions'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
