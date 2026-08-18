export interface QuoteRow {
  id?: string;
  name: string;
  feeRate: number;
  prices: Record<string, number>;
}

export interface DisplayCurrency {
  code: string;
}

export type CurrencyTone = 'cny' | 'usd' | 'jpy' | 'krw' | 'neutral';

export const defaultCurrencies: DisplayCurrency[] = [
  { code: 'CNY' },
  { code: 'USD' },
  { code: 'JPY' },
  { code: 'KRW' }
];

export function normalizeDisplayCurrencies(currencies: DisplayCurrency[]): DisplayCurrency[] {
  const normalized = currencies
    .map(({ code }) => ({ code: code.trim().toUpperCase() }))
    .filter(({ code }, index, all) => code && all.findIndex((item) => item.code === code) === index);
  return [{ code: 'CNY' }, ...normalized.filter(({ code }) => code !== 'CNY')];
}

export function currencyTone(code: string): CurrencyTone {
  const canonical = code.trim().toUpperCase();
  if (canonical === 'CNY' || canonical === 'USD' || canonical === 'JPY' || canonical === 'KRW') {
    return canonical.toLowerCase() as CurrencyTone;
  }
  return 'neutral';
}
