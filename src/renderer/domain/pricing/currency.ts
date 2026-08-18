import type { CurrencyInput } from './calculator';

export const CANONICAL_CNY = Object.freeze({
  code: 'CNY',
  name: '人民币',
  symbol: '¥',
  cnyPerUnit: 1,
  enabled: true
});

export function normalizeCurrencyCode(code: string): string {
  return code.trim().toUpperCase();
}

export function normalizePricingCurrencies(currencies: CurrencyInput[]): CurrencyInput[] {
  const normalized: CurrencyInput[] = [];
  const seen = new Set<string>();

  for (const currency of currencies) {
    const code = normalizeCurrencyCode(currency.code);
    if (!code || seen.has(code)) {
      throw new Error('Currency codes must be unique ignoring case');
    }
    seen.add(code);
    if (code === CANONICAL_CNY.code) {
      if (currency.cnyPerUnit !== CANONICAL_CNY.cnyPerUnit) {
        throw new Error('CNY must use the canonical exchange rate');
      }
      normalized.push({
        code: CANONICAL_CNY.code,
        symbol: CANONICAL_CNY.symbol,
        cnyPerUnit: CANONICAL_CNY.cnyPerUnit
      });
    } else {
      normalized.push({ ...currency, code });
    }
  }

  if (!seen.has(CANONICAL_CNY.code)) {
    normalized.unshift({
      code: CANONICAL_CNY.code,
      symbol: CANONICAL_CNY.symbol,
      cnyPerUnit: CANONICAL_CNY.cnyPerUnit
    });
  }
  return normalized;
}

export function migrateLegacyPricingCurrencies(currencies: CurrencyInput[]): CurrencyInput[] {
  const byCode = new Map<string, CurrencyInput>();
  for (const currency of currencies) {
    const code = normalizeCurrencyCode(currency.code);
    if (!code || byCode.has(code)) continue;
    byCode.set(code, code === CANONICAL_CNY.code
      ? { code: CANONICAL_CNY.code, symbol: CANONICAL_CNY.symbol, cnyPerUnit: 1 }
      : { ...currency, code });
  }
  if (!byCode.has(CANONICAL_CNY.code)) {
    byCode.set(CANONICAL_CNY.code, {
      code: CANONICAL_CNY.code,
      symbol: CANONICAL_CNY.symbol,
      cnyPerUnit: 1
    });
  }
  return [...byCode.values()];
}
