import { dbQueryAll, dbQueryOne } from '../db.ts';

export interface SchoolCurrencyPolicy {
  schoolId: string;
  country: string;
  defaultCurrency: string;
  displayFormat: string;
  allowedCurrencies: string[];
  multiCurrencyEnabled: boolean;
  decimalPrecision: number;
  locale: string;
}

export async function getSchoolCurrencyPolicy(schoolId: string): Promise<SchoolCurrencyPolicy> {
  const row = await dbQueryOne<any>(
    `SELECT id, country, default_currency, currency_display_format, allowed_currencies_json, multi_currency_enabled, decimal_precision, locale
     FROM schools WHERE id = ?`,
    [schoolId]
  );

  if (!row) {
    return {
      schoolId,
      country: 'CM',
      defaultCurrency: 'XAF',
      displayFormat: 'FCFA',
      allowedCurrencies: ['XAF'],
      multiCurrencyEnabled: false,
      decimalPrecision: 0,
      locale: 'fr-CM',
    };
  }

  let allowed: string[] = ['XAF'];
  try {
    const parsed = JSON.parse(row.allowed_currencies_json || '["XAF"]');
    if (Array.isArray(parsed) && parsed.length > 0) allowed = parsed;
  } catch {
    allowed = ['XAF'];
  }

  const country = String(row.country || 'CM').toUpperCase();
  const defaultCurrency = row.default_currency || (country === 'CM' ? 'XAF' : 'USD');
  return {
    schoolId: row.id,
    country,
    defaultCurrency,
    displayFormat: row.currency_display_format || (defaultCurrency === 'XAF' ? 'FCFA' : defaultCurrency),
    allowedCurrencies: allowed,
    multiCurrencyEnabled: Boolean(row.multi_currency_enabled),
    decimalPrecision: Number.isFinite(Number(row.decimal_precision))
      ? Number(row.decimal_precision)
      : defaultCurrency === 'XAF'
      ? 0
      : 2,
    locale: row.locale || (country === 'CM' ? 'fr-CM' : 'en-US'),
  };
}

export async function getSupportedCurrenciesList() {
  return dbQueryAll<any>(`SELECT * FROM supported_currencies WHERE is_active = 1 ORDER BY sort_order ASC`);
}

export async function getExchangeRate(baseCurrency: string, targetCurrency: string): Promise<number> {
  const base = String(baseCurrency || 'XAF').toUpperCase();
  const target = String(targetCurrency || 'XAF').toUpperCase();
  if (base === target) return 1;

  const direct = await dbQueryOne<{ rate: number }>(
    `SELECT rate FROM exchange_rates WHERE base_currency = ? AND target_currency = ?`,
    [base, target]
  );
  if (direct && Number(direct.rate) > 0) return Number(direct.rate);

  const inverse = await dbQueryOne<{ rate: number }>(
    `SELECT rate FROM exchange_rates WHERE base_currency = ? AND target_currency = ?`,
    [target, base]
  );
  if (inverse && Number(inverse.rate) > 0) return 1 / Number(inverse.rate);

  return 1;
}

export function formatServerMoney(
  amount: number,
  currencyCode = 'XAF',
  displayFormat?: string,
  decimalPrecision?: number
): string {
  const code = String(currencyCode || 'XAF').toUpperCase();
  const precision =
    typeof decimalPrecision === 'number'
      ? decimalPrecision
      : code === 'XAF'
      ? 0
      : 2;
  const num = Number(amount || 0);
  const formatted = num.toLocaleString('en-US', {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  });

  if (code === 'XAF') {
    const label = displayFormat === 'XAF' ? 'XAF' : 'FCFA';
    return `${formatted} ${label}`;
  }
  if (code === 'USD') return `$${formatted}`;
  if (code === 'EUR') return `€${formatted}`;
  if (code === 'GBP') return `£${formatted}`;
  return `${formatted} ${code}`;
}
