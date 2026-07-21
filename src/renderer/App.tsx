import { useRef, useState } from 'react';
import { versionRepository } from './db/versionRepository';
import { calculatePricing, type PricingInput, type PricingResult } from './domain/pricing/calculator';
import type { PricingVersionRecord } from './domain/library/types';
import { ProductDetailPage } from './features/products/ProductDetailPage';
import { ProductLibraryPage } from './features/products/ProductLibraryPage';
import { SaveVersionDialog } from './features/products/SaveVersionDialog';
import { SettingsPage } from './features/settings/SettingsPage';
import { WorkbenchPage } from './features/workbench/WorkbenchPage';
import { createDefaultDraft, type PricingDraft } from './features/workbench/usePricingDraft';
import './styles/app.css';

type Page = 'workbench' | 'products' | 'product-detail' | 'settings';

interface VersionStore {
  get(id: string): PromiseLike<PricingVersionRecord | undefined>;
  list(productId: string): PromiseLike<PricingVersionRecord[]>;
  saveSnapshot(productId: string, name: string, inputs: PricingInput, results: PricingResult, description?: string): PromiseLike<PricingVersionRecord>;
}

export function App({ versionStore = versionRepository }: { versionStore?: VersionStore }) {
  const [page, setPage] = useState<Page>('workbench');
  const [draft, setDraft] = useState<PricingDraft>(() => createDefaultDraft());
  const [draftRevision, setDraftRevision] = useState(0);
  const [preserveLoadedDraft, setPreserveLoadedDraft] = useState(false);
  const [activeProductId, setActiveProductId] = useState<string>();
  const [detailProductId, setDetailProductId] = useState<string>();
  const [nextVersion, setNextVersion] = useState<number>();
  const [notice, setNotice] = useState('');
  const [operationError, setOperationError] = useState<{ message: string; retry: () => Promise<void> }>();
  const [openingVersionId, setOpeningVersionId] = useState<string>();
  const openRequestId = useRef(0);

  const openDraftFromVersion = async (versionId: string) => {
    const requestId = ++openRequestId.current;
    setOpeningVersionId(versionId);
    try {
      const version = await versionStore.get(versionId);
      if (requestId !== openRequestId.current) return;
      if (!version) throw new Error('核价版本不存在');
      setDraft(structuredClone(version.inputs));
      setActiveProductId(version.productId);
      setPreserveLoadedDraft(true);
      setDraftRevision((current) => current + 1);
      setOperationError(undefined);
      setNotice(`已从 V${version.versionNumber} 创建可编辑草稿，原版本保持只读`);
      setPage('workbench');
    } catch (caught) {
      if (requestId !== openRequestId.current) return;
      setOperationError({ message: `打开版本失败：${messageOf(caught)}`, retry: () => openDraftFromVersion(versionId) });
    } finally {
      if (requestId === openRequestId.current) setOpeningVersionId(undefined);
    }
  };

  const navigate = (nextPage: Page) => {
    openRequestId.current += 1;
    setOpeningVersionId(undefined);
    setPage(nextPage);
  };

  const prepareSave = async () => {
    if (!activeProductId) {
      setNotice('请先在产品库新建或选择产品，当前草稿会保留。');
      setPage('products');
      return;
    }
    try {
      const versions = await versionStore.list(activeProductId);
      setNextVersion((versions.at(-1)?.versionNumber ?? 0) + 1);
      setOperationError(undefined);
    } catch (caught) {
      setOperationError({ message: `读取下一版本号失败：${messageOf(caught)}`, retry: prepareSave });
    }
  };

  const saveCurrentDraftAsVersion = async (productId: string, name: string, description: string) => {
    const result = calculatePricing(draft);
    const saved = await versionStore.saveSnapshot(productId, name, draft, result, description);
    setNextVersion(undefined);
    setNotice(`V${saved.versionNumber} 已保存`);
  };

  const useProduct = (productId: string) => {
    setActiveProductId(productId);
    setPreserveLoadedDraft(true);
    setDraftRevision((current) => current + 1);
    setNotice('已选择产品，可将当前草稿保存为新版本。');
    setPage('workbench');
  };

  return (
    <div className="app-shell">
      <aside className="side-nav" inert={nextVersion !== undefined} aria-hidden={nextVersion !== undefined ? true : undefined}>
        <div className="brand"><span>乐达</span><strong>入境游核价</strong></div>
        <nav aria-label="主导航">
          <button className={page === 'workbench' ? 'active' : ''} aria-current={page === 'workbench' ? 'page' : undefined} onClick={() => navigate('workbench')}>核价工作台</button>
          <button className={page === 'products' || page === 'product-detail' ? 'active' : ''} aria-current={page === 'products' || page === 'product-detail' ? 'page' : undefined} onClick={() => navigate('products')}>产品库</button>
          <button className={page === 'settings' ? 'active' : ''} aria-current={page === 'settings' ? 'page' : undefined} onClick={() => navigate('settings')}>基础资料</button>
        </nav>
        <p className="side-note">报价数据保存在本机，适合日常快速核价。</p>
      </aside>
      <main>
        <div className="app-content" inert={nextVersion !== undefined} aria-hidden={nextVersion !== undefined ? true : undefined}>
          {notice && <div className="notice app-notice" role="status">{notice}<button type="button" aria-label="关闭提示" onClick={() => setNotice('')}>×</button></div>}
          {operationError && <div className="load-error" role="alert"><span>{operationError.message}</span><button type="button" onClick={() => void operationError.retry()}>重试</button></div>}
          {page === 'workbench' && (
            <WorkbenchPage
              key={draftRevision}
              draft={draft}
              setDraft={setDraft}
              preserveLoadedDraft={preserveLoadedDraft}
              headerActions={<button className="primary-button" type="button" onClick={() => void prepareSave()}>保存当前草稿</button>}
            />
          )}
          {page === 'products' && <ProductLibraryPage onOpenProduct={(productId) => { setDetailProductId(productId); navigate('product-detail'); }} onUseProduct={useProduct} />}
          {page === 'product-detail' && detailProductId && <ProductDetailPage productId={detailProductId} openingVersionId={openingVersionId} onBack={() => navigate('products')} onOpenDraftFromVersion={(versionId) => void openDraftFromVersion(versionId)} />}
          {page === 'settings' && <SettingsPage />}
        </div>
        {nextVersion !== undefined && activeProductId && <SaveVersionDialog nextVersion={nextVersion} onCancel={() => setNextVersion(undefined)} onSave={(name, description) => saveCurrentDraftAsVersion(activeProductId, name, description)} />}
      </main>
    </div>
  );
}

function messageOf(caught: unknown) {
  return caught instanceof Error ? caught.message : '请稍后重试';
}
