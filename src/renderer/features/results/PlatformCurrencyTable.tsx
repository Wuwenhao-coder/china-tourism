import { formatQuote } from '../../domain/pricing/format';

export interface QuoteRow {
  id?: string;
  name: string;
  feeRate: number;
  prices: Record<string, number>;
}

export interface DisplayCurrency {
  code: string;
  symbol: string;
}

const defaultCurrencies: DisplayCurrency[] = [
  { code: 'CNY', symbol: '¥' },
  { code: 'USD', symbol: '$' },
  { code: 'JPY', symbol: '¥' },
  { code: 'KRW', symbol: '₩' }
];

interface PlatformCurrencyTableProps {
  rows: QuoteRow[];
  codes?: string[];
  currencies?: DisplayCurrency[];
}

export function PlatformCurrencyTable({ rows, codes, currencies }: PlatformCurrencyTableProps) {
  const configuredCurrencies = currencies ?? (codes === undefined
    ? defaultCurrencies
    : codes.map((code) => ({ code, symbol: defaultCurrencies.find((currency) => currency.code === code)?.symbol ?? code })));
  const enabledCurrencies = [
    { code: 'CNY', symbol: '¥' },
    ...configuredCurrencies.filter(({ code }) => code !== 'CNY')
  ];

  if (rows.length === 0) return <p className="result-empty" role="status">暂无启用的平台</p>;

  return (
    <div className="table-scroll">
      <table className="platform-currency-table">
        <thead><tr><th>平台</th><th>费率</th>{enabledCurrencies.map(({ code }) => <th key={code}>{code}</th>)}</tr></thead>
        <tbody>{rows.map((row) => (
          <tr key={row.id ?? row.name}>
            <td>{row.name}</td>
            <td>{Number.isFinite(row.feeRate) ? `${(row.feeRate * 100).toFixed(2)}%` : '费率不可用'}</td>
            {enabledCurrencies.map(({ code, symbol }) => {
              const price = row.prices[code];
              return <td key={code}>{price === undefined || !Number.isFinite(price) ? '报价不可用' : formatQuote(price, code, symbol)}</td>;
            })}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
