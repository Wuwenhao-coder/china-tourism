import { useCallback, useEffect, useState } from 'react';
import { db } from '../../db/database';
import { versionRepository } from '../../db/versionRepository';
import type { PricingVersionRecord, ProductRecord } from '../../domain/library/types';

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
  onExportPlan?(versionId: string): void;
  onExportExcel?(versionId: string): void;
}

export function ProductDetailPage({ productId, repository = defaultRepository, onBack, onOpenDraftFromVersion, onExportPlan, onExportExcel }: ProductDetailPageProps) {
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
              <dl className="version-summary"><div><dt>核价人数</dt><dd>{version.inputs.benchmarkPax} 人</dd></div><div><dt>核载人数</dt><dd>{version.inputs.capacity} 人</dd></div><div><dt>成本项目</dt><dd>{version.inputs.costs.length} 项</dd></div></dl>
              <div className="row-actions">
                <button className="text-button" type="button" onClick={() => setReadonlyVersion(version)}>只读查看</button>
                <button type="button" onClick={() => onOpenDraftFromVersion(version.id)}>复制为新版本</button>
                <button className="text-button" type="button" onClick={() => onExportPlan?.(version.id)}>导出方案</button>
                <button className="text-button" type="button" onClick={() => onExportExcel?.(version.id)}>导出 Excel</button>
              </div>
            </article>
          ))}
        </div>
      )}
      {readonlyVersion && (
        <section className="card readonly-version" aria-label={`V${readonlyVersion.versionNumber} 完整方案`}>
          <div className="section-heading"><div><p className="eyebrow">只读方案</p><h2>V{readonlyVersion.versionNumber} 完整方案</h2></div><button className="text-button" type="button" onClick={() => setReadonlyVersion(undefined)}>关闭</button></div>
          <dl className="version-summary"><div><dt>核价季节</dt><dd>{seasonLabel(readonlyVersion.inputs.season)}</dd></div><div><dt>核价人数</dt><dd>{readonlyVersion.inputs.benchmarkPax} 人</dd></div><div><dt>最大可售</dt><dd>{readonlyVersion.inputs.customMaxSellable ?? readonlyVersion.inputs.capacity - 2} 人</dd></div></dl>
          <div className="table-scroll"><table><thead><tr><th>成本项目</th><th>计费方式</th><th>数量</th><th>淡季单价</th><th>旺季单价</th><th>超旺季单价</th></tr></thead><tbody>{readonlyVersion.inputs.costs.map((cost) => <tr key={cost.id}><td>{cost.name}</td><td>{cost.billingRule === 'fixed' ? '固定费用' : '按游客人数'}</td><td>{cost.quantity}</td><td>{cost.prices.low}</td><td>{cost.prices.peak}</td><td>{cost.prices.superPeak}</td></tr>)}</tbody></table></div>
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
