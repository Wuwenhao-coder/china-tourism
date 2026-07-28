import { useMemo, useRef, useState } from 'react';
import { versionRepository } from './db/versionRepository';
import { db } from './db/database';
import { calculatePricing, type PricingInput, type PricingResult } from './domain/pricing/calculator';
import { exportPlanPackage } from './domain/exchange/planPackage';
import type { PricingVersionRecord } from './domain/library/types';
import { buildPricingWorkbook } from './export/excel/buildPricingWorkbook';
import { deriveSeasonResultsFromImmutableVersion } from './export/excel/seasonProjection';
import type { ExportAction } from './features/export/ExportActions';
import { ImportDialog } from './features/exchange/ImportDialog';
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
  const [saveDialog, setSaveDialog] = useState<{ productId: string; nextVersion: number }>();
  const [preparingSave, setPreparingSave] = useState(false);
  const [notice, setNotice] = useState('');
  const [operationError, setOperationError] = useState<{ message: string; retry: () => Promise<void> }>();
  const [openingVersionId, setOpeningVersionId] = useState<string>();
  const [showImportDialog, setShowImportDialog] = useState(false);
  const openRequestId = useRef(0);
  const savePrepareRequestId = useRef(0);
  const pageRef = useRef(page);
  const activeProductIdRef = useRef(activeProductId);
  pageRef.current = page;
  activeProductIdRef.current = activeProductId;
  const draftIsValid = useMemo(() => {
    try {
      calculatePricing(draft);
      return true;
    } catch {
      return false;
    }
  }, [draft]);

  const invalidateSavePreparation = () => {
    savePrepareRequestId.current += 1;
    setPreparingSave(false);
    setSaveDialog(undefined);
  };

  const openDraftFromVersion = async (versionId: string) => {
    invalidateSavePreparation();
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
    invalidateSavePreparation();
    openRequestId.current += 1;
    setOpeningVersionId(undefined);
    setPage(nextPage);
  };

  const prepareSave = async () => {
    const productId = activeProductId;
    const requestId = ++savePrepareRequestId.current;
    setSaveDialog(undefined);
    if (!isValidDraft(draft)) {
      setPreparingSave(false);
      setNotice('请先修正当前工作台中的无效字段，计算结果恢复后才能保存。');
      return;
    }
    if (!productId) {
      setPreparingSave(false);
      setNotice('请先在产品库新建或选择产品，当前草稿会保留。');
      navigate('products');
      return;
    }
    setPreparingSave(true);
    try {
      const versions = await versionStore.list(productId);
      if (requestId !== savePrepareRequestId.current || pageRef.current !== 'workbench' || activeProductIdRef.current !== productId) return;
      setSaveDialog({ productId, nextVersion: (versions.at(-1)?.versionNumber ?? 0) + 1 });
      setOperationError(undefined);
    } catch (caught) {
      if (requestId !== savePrepareRequestId.current) return;
      setOperationError({ message: `读取下一版本号失败：${messageOf(caught)}`, retry: prepareSave });
    } finally {
      if (requestId === savePrepareRequestId.current) setPreparingSave(false);
    }
  };

  const saveCurrentDraftAsVersion = async (productId: string, name: string, description: string) => {
    const result = calculatePricing(draft);
    const saved = await versionStore.saveSnapshot(productId, name, draft, result, description);
    setSaveDialog(undefined);
    setNotice(`V${saved.versionNumber} 已保存`);
  };

  const useProduct = (productId: string) => {
    invalidateSavePreparation();
    setActiveProductId(productId);
    setPreserveLoadedDraft(true);
    setDraftRevision((current) => current + 1);
    setNotice('已选择产品，可将当前草稿保存为新版本。');
    setPage('workbench');
  };

  const exportActionsForVersion = (productId: string, version: PricingVersionRecord): ExportAction[] => [
    {
      id: `plan-${version.id}`,
      label: '导出方案',
      defaultName: planPackageFilename(version.id),
      filters: [{ name: '旅游方案文件', extensions: ['tourplan'] }],
      createData: async () => new TextEncoder().encode(await exportPlanPackage(productId, [version.id])),
      savedMessage: '方案文件已保存，可复制到另一台电脑导入。'
    },
    {
      id: `excel-${version.id}`,
      label: '导出 Excel',
      defaultName: excelFilename(version),
      filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }],
      createData: async () => {
        const product = await db.products.get(productId);
        if (!product) throw new Error('产品不存在或已删除');
        return buildPricingWorkbook({
          product,
          version: structuredClone(version),
          seasonResults: deriveSeasonResultsFromImmutableVersion(version)
        });
      },
      savedMessage: 'Excel 核价表已保存。'
    }
  ];

  return (
    <div className="app-shell">
      <aside className="side-nav" inert={saveDialog !== undefined} aria-hidden={saveDialog !== undefined ? true : undefined}>
        <div className="brand"><span>Gala</span><strong>入境游核价</strong></div>
        <nav aria-label="主导航">
          <button className={page === 'workbench' ? 'active' : ''} aria-current={page === 'workbench' ? 'page' : undefined} onClick={() => navigate('workbench')}>核价工作台</button>
          <button className={page === 'products' || page === 'product-detail' ? 'active' : ''} aria-current={page === 'products' || page === 'product-detail' ? 'page' : undefined} onClick={() => navigate('products')}>产品库</button>
          <button className={page === 'settings' ? 'active' : ''} aria-current={page === 'settings' ? 'page' : undefined} onClick={() => navigate('settings')}>基础资料</button>
        </nav>
        <p className="side-note">报价数据保存在本机，适合日常快速核价。</p>
      </aside>
      <main>
        <div className="app-content" inert={saveDialog !== undefined} aria-hidden={saveDialog !== undefined ? true : undefined}>
          {notice && <div className="notice app-notice" role="status">{notice}<button type="button" aria-label="关闭提示" onClick={() => setNotice('')}>×</button></div>}
          {operationError && <div className="load-error" role="alert"><span>{operationError.message}</span><button type="button" onClick={() => void operationError.retry()}>重试</button></div>}
          {page === 'workbench' && (
            <WorkbenchPage
              key={draftRevision}
              draft={draft}
              setDraft={setDraft}
              preserveLoadedDraft={preserveLoadedDraft}
              headerActions={<button className="primary-button" type="button" disabled={preparingSave || !draftIsValid} onClick={() => void prepareSave()}>{preparingSave ? '正在准备保存…' : '保存当前草稿'}</button>}
            />
          )}
          {page === 'products' && <ProductLibraryPage onOpenProduct={(productId) => { setDetailProductId(productId); navigate('product-detail'); }} onUseProduct={useProduct} onImportPlan={() => setShowImportDialog(true)} />}
          {page === 'product-detail' && detailProductId && <ProductDetailPage productId={detailProductId} openingVersionId={openingVersionId} onBack={() => navigate('products')} onOpenDraftFromVersion={(versionId) => void openDraftFromVersion(versionId)} getExportActions={(version) => exportActionsForVersion(detailProductId, version)} />}
          {page === 'settings' && <SettingsPage />}
        </div>
        {saveDialog && <SaveVersionDialog nextVersion={saveDialog.nextVersion} onCancel={() => setSaveDialog(undefined)} onSave={(name, description) => saveCurrentDraftAsVersion(saveDialog.productId, name, description)} />}
        {showImportDialog && <ImportDialog onCancel={() => setShowImportDialog(false)} onImported={({ product, versions }) => { setShowImportDialog(false); setDetailProductId(product.id); setNotice(`已导入 ${product.name}，包含 ${versions.length} 个版本`); setPage('product-detail'); }} />}
      </main>
    </div>
  );
}

function messageOf(caught: unknown) {
  return caught instanceof Error ? caught.message : '请稍后重试';
}

function isValidDraft(draft: PricingDraft): boolean {
  try {
    calculatePricing(draft);
    return true;
  } catch {
    return false;
  }
}

function planPackageFilename(versionId: string) {
  const safeId = versionId.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 100) || 'version';
  return `tour-plan-${safeId}.tourplan`;
}

function excelFilename(version: PricingVersionRecord) {
  const safeName = version.name.replace(/[\\/:*?"<>|]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || `V${version.versionNumber}`;
  return `tour-pricing-${safeName}-V${version.versionNumber}.xlsx`;
}
