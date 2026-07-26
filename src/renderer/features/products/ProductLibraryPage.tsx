import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APP_VERSION } from '../../appVersion';
import { productRepository } from '../../db/productRepository';
import { createFullBackup, restoreFullBackup, type RestoreSummary } from '../../domain/exchange/fullBackup';
import type { ProductListRecord, ProductRecord } from '../../domain/library/types';
import { PLAN_PACKAGE_V1_LIMITS } from '../../domain/library/schemas';
import { assertFullBackupTextSize, isFullBackupFileByteLengthAllowed } from '../../domain/exchange/planPackageSize';
import type { AppApi } from '../../../shared/contracts';

interface ProductRepository {
  create(input: Pick<ProductRecord, 'code' | 'name' | 'tags'>): PromiseLike<ProductRecord>;
  list(archived: boolean): PromiseLike<ProductListRecord[]>;
  archive(id: string): PromiseLike<void>;
  restore(id: string): PromiseLike<void>;
  deletePermanent(id: string): PromiseLike<void>;
}
type LibraryTab = 'active' | 'archived';

interface ProductLibraryPageProps {
  repository?: ProductRepository;
  onOpenProduct?(productId: string): void;
  onUseProduct?(productId: string): void;
  onImportPlan?(): void;
  backupActions?: BackupActions;
  fileApi?: Pick<AppApi, 'saveFile' | 'openTextFile'>;
}

interface BackupActions {
  create(appVersion: string): Promise<string>;
  restore(text: string, mode: 'merge'): Promise<RestoreSummary>;
  download(text: string, filename: string): void;
}

interface RetryableBackupError {
  message: string;
  retryLabel: string;
  retry(): Promise<void>;
}

interface ProductFormState {
  source?: ProductRecord;
  code: string;
  name: string;
  tags: string;
}

const emptyForm: ProductFormState = { code: '', name: '', tags: '' };
const defaultBackupActions: BackupActions = {
  create: createFullBackup,
  restore: (text, mode) => restoreFullBackup(text, mode),
  download: downloadTextFile
};

const backupFileFilters = [
  { name: '旅游核价全量备份', extensions: ['tourbackup'] },
  { name: '兼容旧版 JSON 备份', extensions: ['json'] }
];

function defaultFileApi(): Pick<AppApi, 'saveFile' | 'openTextFile'> | undefined {
  return typeof window === 'undefined' ? undefined : window.appApi;
}

export function ProductLibraryPage({ repository = productRepository, onOpenProduct, onUseProduct, onImportPlan, backupActions = defaultBackupActions, fileApi = defaultFileApi() }: ProductLibraryPageProps) {
  const [tab, setTab] = useState<LibraryTab>('active');
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<ProductListRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState<{ message: string; label: string; retry: () => Promise<void> } | null>(null);
  const [form, setForm] = useState<ProductFormState | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [codeError, setCodeError] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState<RetryableBackupError>();
  const [restoreNotice, setRestoreNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ProductListRecord | null>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const tabRef = useRef(tab);
  const loadRequestId = useRef(0);
  tabRef.current = tab;

  const load = useCallback(async (archived = tabRef.current === 'archived') => {
    const requestId = ++loadRequestId.current;
    setLoading(true);
    setLoadError('');
    try {
      const rows = await repository.list(archived);
      if (requestId !== loadRequestId.current || archived !== (tabRef.current === 'archived')) return;
      setProducts([...rows].reverse());
    } catch (caught) {
      if (requestId !== loadRequestId.current) return;
      setLoadError(`产品列表加载失败：${messageOf(caught)}`);
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, [repository]);

  useEffect(() => { void load(tab === 'archived'); }, [load, tab]);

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
        await load(tabRef.current === 'archived');
      } catch (caught) {
        setActionError({ message: `${label}失败：${messageOf(caught)}`, label: `重试${label}`, retry: operation });
      }
    };
    await operation();
  };

  const permanentlyDelete = async (product: ProductListRecord) => {
    try {
      await repository.deletePermanent(product.id);
      setDeleteTarget(null);
      setActionError(null);
      await load(true);
    } catch (caught) {
      const retry = async () => permanentlyDelete(product);
      setActionError({ message: `永久删除失败：${messageOf(caught)}`, label: '重试永久删除', retry });
    }
  };

  const saveProduct = async () => {
    if (!form) return;
    if (!form.code.trim() || !form.name.trim()) {
      setFormError('请输入产品编号和产品名称');
      return;
    }
    const cleanCode = form.code.trim();
    const cleanName = form.name.trim();
    if (cleanCode.length > PLAN_PACKAGE_V1_LIMITS.maxStringLength) {
      setCodeError(`产品编号不能超过${PLAN_PACKAGE_V1_LIMITS.maxStringLength}个字符`);
      queueMicrotask(() => codeInputRef.current?.focus());
      return;
    }
    if (cleanName.length > PLAN_PACKAGE_V1_LIMITS.maxStringLength) {
      setFormError(`产品名称不能超过${PLAN_PACKAGE_V1_LIMITS.maxStringLength}个字符`);
      return;
    }
    const tags = form.tags.split(/[，,]/).map((tag) => tag.trim()).filter(Boolean);
    if (tags.length > PLAN_PACKAGE_V1_LIMITS.maxProductTags || tags.some((tag) => tag.length > PLAN_PACKAGE_V1_LIMITS.maxStringLength)) {
      setFormError('产品标签数量或长度超过方案文件限制');
      return;
    }
    setSaving(true);
    setFormError('');
    setCodeError('');
    try {
      const created = await repository.create({
        code: cleanCode,
        name: cleanName,
        tags
      });
      setForm(null);
      await load();
      onUseProduct?.(created.id);
    } catch (caught) {
      if (isConstraintError(caught)) {
        setCodeError('产品编号已存在，请更换编号');
        queueMicrotask(() => codeInputRef.current?.focus());
      } else {
        setFormError(`保存产品失败：${messageOf(caught)}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const exportBackup = async () => {
    if (backupBusy) return;
    setBackupBusy(true);
    setBackupError(undefined);
    setRestoreNotice('');
    try {
      const text = await backupActions.create(APP_VERSION);
      const filename = `china-tourism-backup-${new Date().toISOString().slice(0, 10)}.tourbackup`;
      if (!fileApi) {
        backupActions.download(text, filename);
        return;
      }
      const saved = await fileApi.saveFile({
        defaultName: filename,
        filters: backupFileFilters,
        data: new TextEncoder().encode(text)
      });
      setRestoreNotice(saved.canceled ? '已取消保存全量备份文件' : '全量备份已保存');
    } catch (caught) {
      setBackupError({ message: `备份失败：${messageOf(caught)}`, retryLabel: '重试导出全量备份', retry: exportBackup });
    } finally {
      setBackupBusy(false);
    }
  };

  const restoreBackupText = async (text: string) => {
    if (backupBusy) return;
    setBackupBusy(true);
    setBackupError(undefined);
    setRestoreNotice('');
    try {
      assertFullBackupTextSize(text);
      const summary = await backupActions.restore(text, 'merge');
      setRestoreNotice(`恢复完成：新增 ${summary.added} 条，创建副本 ${summary.copied} 条，跳过相同记录 ${summary.skipped} 条。现有数据未被清空或覆盖。`);
      await load(tabRef.current === 'archived');
    } catch (caught) {
      setBackupError({ message: `恢复失败：${messageOf(caught)}`, retryLabel: '重试恢复全量备份', retry: () => restoreBackupText(text) });
    } finally {
      setBackupBusy(false);
    }
  };

  const restoreBackup = async (file: File | undefined) => {
    if (!file || backupBusy) return;
    if (!isFullBackupFileByteLengthAllowed(file.size)) {
      setRestoreNotice('');
      setBackupError({ message: '文件过大或内容异常', retryLabel: '重试恢复全量备份', retry: () => restoreBackup(file) });
      return;
    }
    try {
      await restoreBackupText(await readFile(file));
    } catch (caught) {
      setBackupError({ message: `恢复失败：${messageOf(caught)}`, retryLabel: '重试恢复全量备份', retry: () => restoreBackup(file) });
    }
  };

  const chooseNativeBackup = async () => {
    if (!fileApi || backupBusy) return;
    setBackupError(undefined);
    setRestoreNotice('');
    try {
      const selected = await fileApi.openTextFile({ kind: 'backup' });
      if (selected.canceled) {
        setRestoreNotice('已取消选择全量备份文件');
        return;
      }
      if (!selected.text) throw new Error('无法读取全量备份文件');
      await restoreBackupText(selected.text);
    } catch (caught) {
      setBackupError({ message: `恢复失败：${messageOf(caught)}`, retryLabel: '重新选择并恢复', retry: chooseNativeBackup });
    }
  };

  const emptyMessage = tab === 'active' ? '暂无使用中的产品' : '暂无已归档产品';

  return (
    <section className="page product-library-page">
      <header className="page-header">
        <div><p className="eyebrow">产品管理</p><h1>产品库</h1><p>集中管理产品和历史核价版本，旧版本始终保留。</p></div>
        <div className="row-actions">
          <button className="secondary-button" type="button" disabled={backupBusy} onClick={() => void exportBackup()}>{backupBusy ? '处理中…' : '导出全量备份'}</button>
          {onImportPlan && <button className="secondary-button" type="button" onClick={onImportPlan}>导入方案</button>}
          <button className="primary-button" type="button" onClick={() => { setForm(emptyForm); setFormError(''); setCodeError(''); }}>新建产品</button>
        </div>
      </header>

      <div className="card library-backup-panel">
        <div className="section-heading"><div><h2>全量备份与恢复</h2><p>恢复只会安全合并，不会清空现有数据，也不会覆盖本机记录。</p></div></div>
        {fileApi && <button type="button" disabled={backupBusy} onClick={() => void chooseNativeBackup()}>选择全量备份文件</button>}
        <label style={fileApi ? { display: 'none' } : undefined}>选择全量备份文件<input type="file" accept=".tourbackup,.json,application/json" aria-label="选择全量备份文件" disabled={backupBusy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void restoreBackup(file); }} /></label>
        {backupError && <p className="field-error" role="alert">{backupError.message}<button className="text-button" type="button" disabled={backupBusy} onClick={() => void backupError.retry()}>{backupError.retryLabel}</button></p>}
        {restoreNotice && <p className="notice" role="status">{restoreNotice}</p>}
      </div>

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
              <div>
                <div className="row-actions"><span className="status-badge">{product.code}</span><span className="status-badge">{product.archivedAt ? '已归档' : '使用中'}</span></div>
                <h2>{product.name}</h2>
                <p>{product.tags.length ? product.tags.join(' · ') : '暂无标签'}</p>
                <p>{product.latestVersion ? `V${product.latestVersion.versionNumber} · ${product.latestVersion.name}` : '尚无版本'}</p>
                <p>车型：{product.latestVersion?.vehicleName ?? '尚未选择'}</p>
                <p>最近修改：{formatDate(product.updatedAt)}</p>
              </div>
              <div className="row-actions">
                <button type="button" onClick={() => onOpenProduct?.(product.id)}>查看版本</button>
                {tab === 'active' && <button type="button" onClick={() => onUseProduct?.(product.id)}>继续核价</button>}
                {tab === 'active' && <button className="text-button" type="button" onClick={() => { setCodeError(''); setFormError(''); setForm({ source: product, code: `${product.code}-COPY`, name: `${product.name}（副本）`, tags: product.tags.join('，') }); }}>复制产品</button>}
                <button className={tab === 'active' ? 'danger' : 'text-button'} type="button" aria-label={`${tab === 'active' ? '归档' : '恢复'} ${product.name}`} onClick={() => void runProductAction(product, tab === 'active' ? 'archive' : 'restore')}>{tab === 'active' ? '归档' : '恢复'}</button>
                {tab === 'archived' && <button className="danger" type="button" aria-label={`永久删除 ${product.name}`} onClick={() => setDeleteTarget(product)}>永久删除</button>}
              </div>
            </article>
          ))}
        </div>
      )}

      {form && (
        <form className="card product-form" onSubmit={(event) => { event.preventDefault(); void saveProduct(); }}>
          <div className="section-heading"><div><h2>{form.source ? '复制产品' : '新建产品'}</h2><p>{form.source ? '填写新编号后创建独立产品，原产品不会改变。' : '创建后可将当前草稿保存为第一个版本。'}</p></div></div>
          <div className="form-grid">
            <label>产品编号<input ref={codeInputRef} aria-label="产品编号" maxLength={PLAN_PACKAGE_V1_LIMITS.maxStringLength + 1} aria-invalid={codeError ? true : undefined} aria-describedby={codeError ? 'product-code-error' : undefined} value={form.code} onChange={(event) => { setCodeError(''); setForm({ ...form, code: event.target.value }); }} />{codeError && <span id="product-code-error" className="field-error" role="alert">{codeError}</span>}</label>
            <label>产品名称<input aria-label="产品名称" maxLength={PLAN_PACKAGE_V1_LIMITS.maxStringLength + 1} value={form.name} onChange={(event) => { setFormError(''); setForm({ ...form, name: event.target.value }); }} /></label>
            <label>标签<input aria-label="产品标签" value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} /></label>
          </div>
          {formError && <p className="field-error" role="alert">{formError}</p>}
          <div className="row-actions"><button type="submit" disabled={saving}>{saving ? '正在保存…' : '保存产品'}</button><button className="text-button" type="button" onClick={() => setForm(null)}>取消</button></div>
        </form>
      )}
      {deleteTarget && (
        <div className="dialog-backdrop">
          <section className="dialog-card" role="alertdialog" aria-modal="true" aria-label={`确认永久删除 ${deleteTarget.name}`}>
            <h2>确认永久删除</h2>
            <p>将永久删除“{deleteTarget.name}”及其全部核价版本，此操作无法撤销。</p>
            <div className="row-actions">
              <button className="danger" type="button" onClick={() => void permanentlyDelete(deleteTarget)}>确认永久删除</button>
              <button className="text-button" type="button" onClick={() => setDeleteTarget(null)}>取消</button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

function messageOf(caught: unknown) {
  return caught instanceof Error ? caught.message : '请稍后重试';
}

function isConstraintError(caught: unknown) {
  return typeof caught === 'object' && caught !== null && ('name' in caught && caught.name === 'ConstraintError' || 'message' in caught && String(caught.message).includes('ConstraintError'));
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result ?? '')));
    reader.addEventListener('error', () => reject(new Error('无法读取备份文件')));
    reader.readAsText(file);
  });
}

function downloadTextFile(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  try {
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(url);
  }
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }).format(date);
}
