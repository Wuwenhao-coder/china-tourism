import { useMemo, useState } from 'react';
import {
  calculatePricing,
  type PricingInput,
  type PricingResult
} from '../../domain/pricing/calculator';

export type PricingDraft = PricingInput;

export function createDefaultDraft(): PricingDraft {
  return {
    capacity: 22,
    staffingMode: 'driverGuide',
    customMaxSellable: 20,
    season: 'peak',
    benchmarkPax: 10,
    pricingMode: { kind: 'markup', rate: 0.2 },
    costs: [],
    platforms: [{ id: 'direct', name: '直销', feeRate: 0 }],
    currencies: [
      { code: 'CNY', symbol: '¥', cnyPerUnit: 1 },
      { code: 'USD', symbol: '$', cnyPerUnit: 7.3 },
      { code: 'JPY', symbol: '¥', cnyPerUnit: 0.049 },
      { code: 'KRW', symbol: '₩', cnyPerUnit: 0.0052 }
    ]
  };
}
interface PricingDraftState {
  draft: PricingDraft;
  setDraft: React.Dispatch<React.SetStateAction<PricingDraft>>;
  result: PricingResult | null;
  calculationError: string | null;
}

export function usePricingDraft(initial: PricingDraft = createDefaultDraft()): PricingDraftState {
  const [draft, setDraft] = useState(initial);
  const calculation = useMemo(() => {
    try {
      return { result: calculatePricing(draft), calculationError: null };
    } catch (error) {
      return {
        result: null,
        calculationError: error instanceof Error ? error.message : '输入内容有误'
      };
    }
  }, [draft]);

  return { draft, setDraft, ...calculation };
}
