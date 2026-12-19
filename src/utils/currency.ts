export interface CurrencyFormatOptions {
  currencyCode?: string | null;
  displayFormat?: string | null;
  decimalPrecision?: number | null;
  locale?: string | null;
}

export function getCurrencyDefaults(code?: string | null): {
  code: string;
  symbol: string;
  displayFormat: string;
  precision: number;
  locale: string;
} {
  const c = String(code || 'XAF').toUpperCase();
  if (c === 'XAF') {
    return { code: 'XAF', symbol: 'FCFA', displayFormat: 'FCFA', precision: 0, locale: 'fr-CM' };
  }
  if (c === 'USD') {
    return { code: 'USD', symbol: '$', displayFormat: 'symbol', precision: 2, locale: 'en-US' };
  }
  if (c === 'EUR') {
    return { code: 'EUR', symbol: '€', displayFormat: 'symbol', precision: 2, locale: 'fr-FR' };
  }
  if (c === 'GBP') {
    return { code: 'GBP', symbol: '£', displayFormat: 'symbol', precision: 2, locale: 'en-GB' };
  }
  if (c === 'CAD') {
    return { code: 'CAD', symbol: 'CA$', displayFormat: 'symbol', precision: 2, locale: 'en-CA' };
  }
  return { code: c, symbol: c, displayFormat: c, precision: 2, locale: 'en-US' };
}

export function formatMoney(
  amount: number | string | null | undefined,
  optsOrCode?: string | CurrencyFormatOptions | null
): string {
  const opts: CurrencyFormatOptions =
    typeof optsOrCode === 'string' ? { currencyCode: optsOrCode } : optsOrCode || {};
  const defaults = getCurrencyDefaults(opts.currencyCode);
  const precision =
    typeof opts.decimalPrecision === 'number' && Number.isFinite(opts.decimalPrecision)
      ? opts.decimalPrecision
      : defaults.precision;

  const num = Number(amount || 0);
  const safeNum = Number.isFinite(num) ? num : 0;
  const formatted = Math.abs(safeNum).toLocaleString(opts.locale || defaults.locale, {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  });

  const sign = safeNum < 0 ? '-' : '';
  if (defaults.code === 'XAF') {
    const unit = opts.displayFormat === 'XAF' ? 'XAF' : 'FCFA';
    return `${sign}${formatted} ${unit}`;
  }
  if (opts.displayFormat === 'code') {
    return `${sign}${formatted} ${defaults.code}`;
  }
  return `${sign}${defaults.symbol}${formatted}`;
}
