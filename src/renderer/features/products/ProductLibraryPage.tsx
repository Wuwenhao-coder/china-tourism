import { useCallback, useEffect, useMemo, useState } from 'react';
import { productRepository } from '../../db/productRepository';
import type { ProductRecord } from '../../domain/library/types';

type ProductRepository = typeof productRepository;
type LibraryTab = 'active' | 'archived';

interface ProductLibraryPageProps {
  repository?: ProductRepository;
  onOpenProduct?(productId: string): void;
  onUseProduct?(productId: string): void;
}

interface ProductFormState {
  source?: ProductRecord;
  code: string;
  name: string;
  tags: string;
}

const emptyForm: ProductFormState = { code: '', name: '', tags: '' };

export function ProductLibraryPage({ repository = productRepository, onOpenProduct, onUseProduct }: ProductLibraryPageProps) {
  const [tab, setTab] = useState<LibraryTab>('active');
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState<{ message: string; label: string; retry: () => Promise<void> } | null>(null);
  const [form, setForm] = useState<ProductFormState | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const rows = await repository.list(tab === 'archived');
      setProducts([...rows].reverse());
    } catch (caught) {
      setLoadError(`产品列表加载失败：${messageOf(caught)}`);
    } finally {
      setLoading(false);
    }
  }, [repository, tab]);

  useEffect(() => { void load(); }, [load]);

  const visibleProducts = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return products;
    return products.filter((product) => [product.code, product.name, ...product.tags].some((value) => value.toLocaleLowerCase().includes(normalized)));
  }, [products, query]);

  const runProductAction = async (product: ProductRecord, kind: 'archive' | 'restore') => {
    const label = kind === 'archive' ? '归档' : '恢复';
    const operation = async () => {
      try {
        await repository[kind](product.id);
        setActionError(null);
        await load();
      } catch (caught) {
        setActionError({ message: `${label}失败：${messageOf(caught)}`, label: `重试${label}`, retry: operation });
      }
    };
    await operation();
  };

  const saveProduct = async () => {
    if (!form) return;
    if (!form.code.trim() || !form.name.trim()) {
      setFormError('请输入产品编号和产品名称');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const created = await repository.create({
        code: form.code.trim(),
        name: form.name.trim(),
        tags: form.tags.split(/[，,]/).map((tag) => tag.trim()).filter(Boolean)
      });
      setForm(null);
      await load();
      onUseProduct?.(created.id);
    } catch (caught) {
      setFormError(`保存产品失败：${messageOf(caught)}`);
    } finally {
      setSaving(false);
    }
  };

  const emptyMessage = tab === 'active' ? '暂无使用中的产品' : '暂无已归档产品';

  return (
    <section className="page product-library-page">
      <header className="page-header">
        <div><p className="eyebrow">产品管理</p><h1>产品库</h1><p>集中管理产品和历史核价版本，旧版本始终保留。</p></div>
        <button className="primary-button" type="button" onClick={() => { setForm(emptyForm); setFormError(''); }}>新建产品</button>
      </header>

      <div className="library-toolbar card">
        <div className="settings-tabs" role="tablist" aria-label="产品状态">
          <button role="tab" aria-selected={tab === 'active'} className={tab === 'active' ? 'active' : ''} onClick={() => setTab('active')}>使用中</button>
          <button role="tab" aria-selected={tab === 'archived'} className={tab === 'archived' ? 'active' : ''} onClick={() => setTab('archived')}>已归档</button>
        </div>
        <label className="library-search">搜索产品<input type="search" aria-label="搜索产品" placeholder="输入产品编号、名称或标签" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      </div>

      {loadError && <div className="load-error" role="alert"><span>{loadError}</span><button type="button" onClick={() => void load()}>重试加载</button></div>}
      {actionError && <div className="load-error" role="alert"><span>{actionError.message}</span><button type="button" onClick={() => void actionError.retry()}>{actionError.label}</button></div>}
      {loading ? <p className="loading-notice" role="status">正在加载产品…</p> : visibleProducts.length === 0 ? <p className="result-empty">{emptyMessage}</p> : (
        <div className="product-grid">
          {visibleProducts.map((product) => (
            <article className="card product-card" key={product.id}>
              <div><span className="status-badge">{product.code}</span><h2>{product.name}</h2><p>{product.tags.length ? product.tags.join(' · ') : '暂无标签'}</p></div>
              <div className="row-actions">
                <button type="button" onClick={() => onOpenProduct?.(product.id)}>查看版本</button>
                {tab === 'active' && <button type="button" onClick={() => onUseProduct?.(product.id)}>继续核价</button>}
                {tab === 'active' && <button className="text-button" type="button" onClick={() => setForm({ source: product, code: `${product.code}-COPY`, name: `${product.name}（副本）`, tags: product.tags.join('，') })}>复制产品</button>}
                <button className={tab === 'active' ? 'danger' : 'text-button'} type="button" aria-label={`${tab === 'active' ? '归档' : '恢复'} ${product.name}`} onClick={() => void runProductAction(product, tab === 'active' ? 'archive' : 'restore')}>{tab === 'active' ? '归档' : '恢复'}</button>
              </div>
            </article>
          ))}
        </div>
      )}

      {form && (
        <form className="card product-form" onSubmit={(event) => { event.preventDefault(); void saveProduct(); }}>
          <div className="section-heading"><div><h2>{form.source ? '复制产品' : '新建产品'}</h2><p>{form.source ? '填写新编号后创建独立产品，原产品不会改变。' : '创建后可将当前草稿保存为第一个版本。'}</p></div></div>
          <div className="form-grid">
            <label>产品编号<input aria-label="产品编号" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} /></label>
            <label>产品名称<input aria-label="产品名称" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
            <label>标签<input aria-label="产品标签" value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} /></label>
          </div>
          {formError && <p className="field-error" role="alert">{formError}</p>}
          <div className="row-actions"><button type="submit" disabled={saving}>{saving ? '正在保存…' : '保存产品'}</button><button className="text-button" type="button" onClick={() => setForm(null)}>取消</button></div>
        </form>
      )}
    </section>
  );
}

function messageOf(caught: unknown) {
  return caught instanceof Error ? caught.message : '请稍后重试';
}
