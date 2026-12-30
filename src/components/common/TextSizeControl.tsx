import React, { useEffect, useState } from 'react';
import {
  applyTextSize,
  getSavedTextSize,
  type TextSizeMode,
} from '../../utils/accessibilityPrefs.ts';

interface TextSizeControlProps {
  compact?: boolean;
  className?: string;
}

const OPTIONS: Array<{ id: TextSizeMode; label: string; title: string }> = [
  { id: 'normal', label: 'A', title: 'Normal text size' },
  { id: 'large', label: 'A+', title: 'Larger text size (easier to read)' },
  { id: 'xlarge', label: 'A++', title: 'Extra large text size' },
];

export const TextSizeControl: React.FC<TextSizeControlProps> = ({
  compact = false,
  className = '',
}) => {
  const [mode, setMode] = useState<TextSizeMode>(() => getSavedTextSize());

  useEffect(() => {
    const onChange = (ev: Event) => {
      const detail = (ev as CustomEvent<TextSizeMode>).detail;
      if (detail === 'normal' || detail === 'large' || detail === 'xlarge') {
        setMode(detail);
      }
    };
    window.addEventListener('krr:text-size-change', onChange);
    return () => window.removeEventListener('krr:text-size-change', onChange);
  }, []);

  const handleSelect = (next: TextSizeMode) => {
    setMode(next);
    applyTextSize(next);
  };

  return (
    <div
      role="group"
      aria-label="Text size"
      className={`inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-100 p-1 shrink-0 ${className}`}
    >
      {!compact && (
        <span className="px-2 text-xs font-semibold text-slate-700 whitespace-nowrap">
          Text Size
        </span>
      )}
      {OPTIONS.map((opt) => {
        const active = mode === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => handleSelect(opt.id)}
            title={opt.title}
            aria-label={opt.title}
            aria-pressed={active}
            className={`min-w-[36px] min-h-[34px] px-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-slate-800 hover:bg-white'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};
