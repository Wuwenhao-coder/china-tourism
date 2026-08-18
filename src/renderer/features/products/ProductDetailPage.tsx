import { useCallback, useEffect, useState } from 'react';
import { db } from '../../db/database';
import { versionRepository } from '../../db/versionRepository';
import type { PricingVersionRecord, ProductRecord } from '../../domain/library/types';
import { reservedSeatsFor, resolveStaffingMaxSellable } from '../../domain/pricing/staffing';
import { ExportActions, type ExportAction } from '../export/ExportActions';
import { PlatformCurrencyTable } from '../results/PlatformCurrencyTable';
import { TierResultsTable } from '../results/TierResultsTable';

interface DetailRepository {
  getProduct(id: string): PromiseLike<ProductRecord | undefined>;
  listVersions(productId: string): PromiseLike<PricingVersionRecord[]>;
}

const defaultRepository: DetailRepository = {
  getProduct: (id) => db.products.get(id),
  listVersions: (productId) => versionRepository.list(productId)
};

interface ProductDetailPageProps {
  productId: string;
  repository?: DetailRepository;
  onBack?(): void;
  onOpenDraftFromVersion(versionId: string): void;
  openingVersionId?: string;
  onExportPlan?(versionId: string): Promise<void>;
  onExportExcel?(versionId: string): Promise<void>;
  getExportActions?(version: PricingVersionRecord): ExportAction[];
}

export function ProductDetailPage({ productId, repository = defaultRepository, onBack, onOpenDraftFromVersion, openingVersionId, onExportPlan, onExportExcel, getExportActions }: ProductDetailPageProps) {
  const [product, setProduct] = useState<ProductRecord>();
  const [versions, setVersions] = useState<PricingVersionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [readonlyVersion, setReadonlyVersion] = useState<PricingVersionRecord>();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [foundProduct, foundVersions] = await Promise.all([repository.getProduct(productId), repository.listVersions(productId)]);
      if (!foundProduct) throw new Error('产品不存在或已删除');
      setProduct(foundProduct);
      setVersions([...foundVersions].sort((a, b) => b.versionNumber - a.versionNumber));
    } catch (caught) {
      setError(`版本记录加载失败：${caught instanceof Error ? caught.message : '请稍后重试'}`);
    } finally {
      setLoading(false);
    }
  }, [productId, repository]);

  useEffect(() => { void load(); }, [load]);

  return (
    <section className="page product-detail-page">
      <header className="page-header">
        <div><p className="eyebrow">产品版本</p><h1>{product?.name ?? '产品详情'}</h1><p>{product ? `${product.code} · 历史版本只读保留，复制后再继续修改。` : '正在读取完整版本记录。'}</p></div>
        {onBack && <button className="secondary-button" type="button" onClick={onBack}>返回产品库</button>}
      </header>
      {error && <div className="load-error" role="alert"><span>{error}</span><button type="button" onClick={() => void load()}>重试加载</button></div>}
      {loading ? <p className="loading-notice" role="status">正在加载版本记录…</p> : versions.length === 0 ? <p className="result-empty">尚未保存版本，可从核价工作台保存当前草稿。</p> : (
        <div className="version-timeline">
          {versions.map((version) => (
            <article className="card version-card" key={version.id}>
              <div className="version-marker" aria-hidden="true" />
              <div className="section-heading">
                <div><h3>V{version.versionNumber} · {version.name}</h3><p>{formatDate(version.createdAt)}{version.description ? ` · ${version.description}` : ''}</p></div>
                <span className="disabled-badge">只读查看</span>
              </div>
              <dl className="version-summary"><div><dt>车型</dt><dd>{vehicleName(version)}</dd></div><div><dt>核价人数</dt><dd>{version.inputs.benchmarkPax} 人</dd></div><div><dt>核载人数</dt><dd>{version.inputs.capacity} 人</dd></div><div><dt>成本项目</dt><dd>{version.inputs.costs.length} 项</dd></div></dl>
              <div className="row-actions">
                <button className="text-button" type="button" onClick={() => setReadonlyVersion(version)}>只读查看</button>
                <button type="button" disabled={openingVersionId === version.id} onClick={() => onOpenDraftFromVersion(version.id)}>{openingVersionId === version.id ? '正在打开…' : '复制为新版本'}</button>
                {getExportActions
                  ? <ExportActions actions={getExportActions(version)} />
                  : <>
                    <button className="text-button" type="button" disabled={!onExportPlan} onClick={() => { if (onExportPlan) void onExportPlan(version.id); }}>{onExportPlan ? '导出方案' : '导出方案（后续开放）'}</button>
                    <button className="text-button" type="button" disabled={!onExportExcel} onClick={() => { if (onExportExcel) void onExportExcel(version.id); }}>{onExportExcel ? '导出 Excel' : '导出 Excel（后续开放）'}</button>
                  </>}
              </div>
            </article>
          ))}
        </div>
      )}
      {readonlyVersion && (
        <section className="card readonly-version" aria-label={`V${readonlyVersion.versionNumber} 完整方案`}>
          <div className="section-heading"><div><p className="eyebrow">只读方案</p><h2>V{readonlyVersion.versionNumber} 完整方案</h2></div><button className="text-button" type="button" onClick={() => setReadonlyVersion(undefined)}>关闭</button></div>
          <p>车型：{vehicleName(readonlyVersion)}</p>
          <dl className="version-summary"><div><dt>核价季节</dt><dd>{seasonLabel(readonlyVersion.inputs.season)}</dd></div><div><dt>随车人员</dt><dd>{staffingModeLabel(readonlyVersion)}</dd></div><div><dt>预留座位</dt><dd>预留 {reservedSeatsFor(readonlyVersion.inputs.staffingMode)} 座</dd></div><div><dt>核载人数</dt><dd>{readonlyVersion.inputs.capacity} 人</dd></div><div><dt>核价人数</dt><dd>{readonlyVersion.inputs.benchmarkPax} 人</dd></div><div><dt>最大可售</dt><dd>{readonlyVersion.inputs.customMaxSellable ?? resolveStaffingMaxSellable(readonlyVersion.inputs.capacity, readonlyVersion.inputs.staffingMode)} 人</dd></div></dl>
          {readonlyVersion.inputs.vehicleSnapshot && (
            <>
              <h3>不可变车型快照</h3>
              <div className="version-summary">
                <p>车型名称 {readonlyVersion.inputs.vehicleSnapshot.name}</p>
                <p>车型 ID {readonlyVersion.inputs.vehicleSnapshot.id}</p>
                <p>核载人数 {readonlyVersion.inputs.vehicleSnapshot.capacity} 人</p>
                <p>默认最大可售 {readonlyVersion.inputs.vehicleSnapshot.defaultMaxSellable} 人</p>
              </div>
              <div className="table-scroll"><table><thead><tr><th>快照项目</th><th>淡季</th><th>旺季</th><th>极旺季</th></tr></thead><tbody><tr><th scope="row">原始车辆主数据价格</th><td>{readonlyVersion.inputs.vehicleSnapshot.prices.low}</td><td>{readonlyVersion.inputs.vehicleSnapshot.prices.peak}</td><td>{readonlyVersion.inputs.vehicleSnapshot.prices.superPeak}</td></tr></tbody></table></div>
            </>
          )}
          <div className="readonly-pricing-mode"><h3>定价方式</h3><p>{pricingModeLabel(readonlyVersion)}</p></div>
          <h3>成本输入</h3>
          <div className="table-scroll"><table><thead><tr><th>成本项目</th><th>分类</th><th>备注</th><th>计费方式</th><th>数量</th><th>淡季单价</th><th>旺季单价</th><th>超旺季单价</th></tr></thead><tbody>{readonlyVersion.inputs.costs.map((cost) => <tr key={cost.id}><td>{cost.name}</td><td>{cost.category || '—'}</td><td>{cost.note || '—'}</td><td>{cost.billingRule === 'fixed' ? '固定费用' : '按游客人数'}</td><td>{cost.quantity}</td><td>{cost.prices.low}</td><td>{cost.prices.peak}</td><td>{cost.prices.superPeak}</td></tr>)}</tbody></table></div>
          <h3>平台费率输入</h3>
          <div className="table-scroll"><table><thead><tr><th>平台</th><th>费率</th></tr></thead><tbody>{readonlyVersion.inputs.platforms.map((platform) => <tr key={platform.id}><td>{platform.name}</td><td>{(platform.feeRate * 100).toFixed(2)}%</td></tr>)}</tbody></table></div>
          <h3>币种汇率输入</h3>
          <div className="table-scroll"><table><thead><tr><th>币种</th><th>每单位折合人民币</th></tr></thead><tbody>{readonlyVersion.inputs.currencies.map((currency) => <tr key={currency.code}><td>{currency.code}</td><td>{currency.cnyPerUnit} CNY</td></tr>)}</tbody></table></div>
          <h3>保存时逐档盈亏</h3>
          <TierResultsTable result={readonlyVersion.results} benchmarkPax={readonlyVersion.inputs.benchmarkPax} />
          <h3>保存时平台币种报价</h3>
          <PlatformCurrencyTable rows={readonlyVersion.results.platforms.map((platform) => ({ id: platform.id, name: platform.name, feeRate: platform.feeRate, prices: { ...platform.currencyPrices, CNY: platform.cnyPrice } }))} currencies={readonlyVersion.inputs.currencies.filter(({ code }) => code.trim().toUpperCase() !== 'CNY').map(({ code }) => ({ code: code.trim().toUpperCase() }))} />
        </section>
      )}
    </section>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function seasonLabel(season: PricingVersionRecord['inputs']['season']) {
  return { low: '淡季', peak: '旺季', superPeak: '超旺季' }[season];
}

function pricingModeLabel(version: PricingVersionRecord) {
  return version.inputs.pricingMode.kind === 'fixed'
    ? `固定平台前净价：¥${version.inputs.pricingMode.netUnitQuote} / 人`
    : `按成本加价：${(version.inputs.pricingMode.rate * 100).toFixed(2)}%`;
}

function staffingModeLabel(version: PricingVersionRecord): string {
  return version.inputs.staffingMode === 'driverOnly' ? '仅司机' : '司机＋导游';
}

function vehicleName(version: PricingVersionRecord): string {
  return version.inputs.vehicleSnapshot?.name ?? '手动输入';
}
