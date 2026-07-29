import { formatQuote } from '../../domain/pricing/format';
import {
  currencyTone,
  normalizeDisplayCurrencies,
  type DisplayCurrency,
  type QuoteRow
} from './quoteDisplay';

interface ChannelQuoteCardsProps {
  rows: QuoteRow[];
  currencies: DisplayCurrency[];
}

export function ChannelQuoteCards({ rows, currencies }: ChannelQuoteCardsProps) {
  const enabledCurrencies = normalizeDisplayCurrencies(currencies);
  if (rows.length === 0) return <p className="result-empty" role="status">暂无启用的平台</p>;

  return (
    <div className="channel-quote-grid">
      {rows.map((row) => {
        const cnyPrice = row.prices.CNY;
        return (
          <article className="channel-quote-card" aria-label={`${row.name}渠道报价`} key={row.id ?? row.name}>
            <header>
              <h3>{row.name}</h3>
              <span>{Number.isFinite(row.feeRate) ? `费率${(row.feeRate * 100).toFixed(2)}%` : '费率不可用'}</span>
            </header>
            <strong className="channel-cny-price">
              {typeof cnyPrice === 'number' && Number.isFinite(cnyPrice) ? `CNY ${formatQuote(cnyPrice, 'CNY', '¥')}` : 'CNY 报价不可用'}
            </strong>
            <div className="channel-currency-list">
              {enabledCurrencies.filter(({ code }) => code !== 'CNY').map(({ code, symbol }) => {
                const value = row.prices[code];
                const text = typeof value === 'number' && Number.isFinite(value)
                  ? `${code} ${formatQuote(value, code, symbol)}`
                  : `${code} 报价不可用`;
                return <span className={`currency-chip is-${currencyTone(code)}`} key={code}>{text}</span>;
              })}
            </div>
          </article>
        );
      })}
    </div>
  );
}
