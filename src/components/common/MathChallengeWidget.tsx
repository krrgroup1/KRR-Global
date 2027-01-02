import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { apiClient } from '../../services/api/apiClient.ts';

export interface MathChallengeValue {
  challengeId: string;
  answer: string;
}

interface MathChallengeWidgetProps {
  purpose: string;
  lang?: 'en' | 'fr';
  value: MathChallengeValue;
  onChange: (next: MathChallengeValue) => void;
  refreshSignal?: number;
}

/**
 * Reusable accessible mathematical anti-bot verification widget.
 * Challenge prompts are generated server-side; expected answers are never sent to the browser.
 */
export const MathChallengeWidget: React.FC<MathChallengeWidgetProps> = ({
  purpose,
  lang = 'en',
  value,
  onChange,
  refreshSignal = 0,
}) => {
  const [prompt, setPrompt] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>('');

  const fetchChallenge = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await apiClient.get(
        `/public/security/math-challenge?purpose=${encodeURIComponent(purpose)}&lang=${lang}`
      );
      setPrompt(lang === 'fr' ? res.promptFr || res.prompt : res.promptEn || res.prompt);
      onChange({ challengeId: res.challengeId, answer: '' });
    } catch (err: any) {
      setLoadError(
        err?.message ||
          (lang === 'fr'
            ? 'Impossible de charger la question de sécurité.'
            : 'Unable to load security question.')
      );
    } finally {
      setLoading(false);
    }
  }, [purpose, lang]);

  useEffect(() => {
    void fetchChallenge();
  }, [fetchChallenge, refreshSignal]);

  const inputId = `math-challenge-input-${purpose}`;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800"
        >
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{lang === 'fr' ? 'Vérification anti-bot *' : 'Anti-Bot Verification *'}</span>
        </label>
        <button
          type="button"
          onClick={() => void fetchChallenge()}
          disabled={loading}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
          aria-label={lang === 'fr' ? 'Nouvelle question mathématique' : 'Refresh math question'}
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>{lang === 'fr' ? 'Changer' : 'New Question'}</span>
        </button>
      </div>

      {loadError ? (
        <p className="text-xs text-rose-700">{loadError}</p>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div
            className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 font-mono text-sm font-bold text-slate-900 select-none shrink-0"
            aria-live="polite"
          >
            {loading ? (lang === 'fr' ? 'Chargement...' : 'Loading...') : prompt}
          </div>
          <input
            id={inputId}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            required
            value={value.answer}
            onChange={(e) => onChange({ ...value, answer: e.target.value })}
            placeholder={lang === 'fr' ? 'Votre réponse (ex: 4)' : 'Enter answer (e.g. 4)'}
            className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600"
          />
        </div>
      )}

      <p className="text-[10px] text-slate-500">
        {lang === 'fr'
          ? 'Résolvez cette équation simple pour prouver que vous êtes humain. Pour x, entrez uniquement le nombre.'
          : 'Solve this quick math check to verify you are human. For algebra questions, enter only the number for x.'}
      </p>
    </div>
  );
};
