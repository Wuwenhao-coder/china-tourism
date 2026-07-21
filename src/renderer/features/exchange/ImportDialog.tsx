import { useId, useState } from 'react';
import { importPlanPackage, type ImportedPlanPackage } from '../../domain/exchange/planPackage';
import { isPlanPackageFileByteLengthAllowed } from '../../domain/exchange/planPackageSize';

interface ImportDialogProps {
  onImport?(text: string): Promise<ImportedPlanPackage>;
  onImported(result: ImportedPlanPackage): void;
  onCancel(): void;
}

export function ImportDialog({ onImport = importPlanPackage, onImported, onCancel }: ImportDialogProps) {
  const titleId = useId();
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState(false);

  const submit = async () => {
    if (!file || importing || imported) {
      if (!file) setError('请选择要导入的 JSON 方案文件');
      return;
    }
    if (!isPlanPackageFileByteLengthAllowed(file.size)) {
      setError('文件过大或内容异常');
      return;
    }
    setImporting(true);
    setError('');
    try {
      const result = await onImport(await readFile(file));
      setImported(true);
      onImported(result);
    } catch (caught) {
      setError(`导入失败：${caught instanceof Error ? caught.message : '请检查文件后重试'}`);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="dialog-backdrop">
      <form className="card dialog-card" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <div className="section-heading">
          <div><p className="eyebrow">本机文件交换</p><h2 id={titleId}>导入方案文件</h2></div>
        </div>
        <p>导入会创建新产品和新版本记录，不会覆盖本机已有数据。编号冲突时会自动创建导入副本。</p>
        <label>
          选择方案文件
          <input
            type="file"
            accept=".json,application/json"
            aria-label="选择方案文件"
            disabled={importing || imported}
            onChange={(event) => { setFile(event.target.files?.[0]); setError(''); }}
          />
        </label>
        {file && <p className="field-hint">已选择：{file.name}</p>}
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="row-actions">
          <button type="submit" disabled={importing || imported}>
            {imported ? '已导入' : importing ? '正在导入…' : error ? '重新导入' : '开始导入'}
          </button>
          <button className="text-button" type="button" disabled={importing} onClick={onCancel}>取消</button>
        </div>
      </form>
    </div>
  );
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result ?? '')));
    reader.addEventListener('error', () => reject(new Error('无法读取方案文件')));
    reader.readAsText(file);
  });
}
