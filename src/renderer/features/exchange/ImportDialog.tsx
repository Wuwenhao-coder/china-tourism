import { useId, useState } from 'react';
import { importPlanPackage, type ImportedPlanPackage } from '../../domain/exchange/planPackage';
import { assertPlanPackageTextSize, isPlanPackageFileByteLengthAllowed } from '../../domain/exchange/planPackageSize';
import type { AppApi } from '../../../shared/contracts';

interface ImportDialogProps {
  onImport?(text: string): Promise<ImportedPlanPackage>;
  onImported(result: ImportedPlanPackage): void;
  onCancel(): void;
  fileApi?: Pick<AppApi, 'openTextFile'>;
}

const planFileFilters = [
  { name: '旅游方案文件', extensions: ['tourplan'] },
  { name: '兼容旧版 JSON 方案', extensions: ['json'] }
];

function defaultFileApi(): Pick<AppApi, 'openTextFile'> | undefined {
  return typeof window === 'undefined' ? undefined : window.appApi;
}

export function ImportDialog({ onImport = importPlanPackage, onImported, onCancel, fileApi = defaultFileApi() }: ImportDialogProps) {
  const titleId = useId();
  const [file, setFile] = useState<File>();
  const [nativeText, setNativeText] = useState<string>();
  const [selectedName, setSelectedName] = useState('');
  const [selectionNotice, setSelectionNotice] = useState('');
  const [pickerError, setPickerError] = useState('');
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState(false);

  const submit = async () => {
    if ((!file && nativeText === undefined) || importing || imported) {
      if (!file && nativeText === undefined) setError('请选择要导入的方案文件');
      return;
    }
    if (file && !isPlanPackageFileByteLengthAllowed(file.size)) {
      setError('文件过大或内容异常');
      return;
    }
    setImporting(true);
    setError('');
    try {
      const text = nativeText ?? await readFile(file!);
      assertPlanPackageTextSize(text);
      const result = await onImport(text);
      setImported(true);
      onImported(result);
    } catch (caught) {
      setError(`导入失败：${caught instanceof Error ? caught.message : '请检查文件后重试'}`);
    } finally {
      setImporting(false);
    }
  };

  const chooseNativeFile = async () => {
    if (!fileApi || importing || imported) return;
    setPickerError('');
    setSelectionNotice('');
    try {
      const selected = await fileApi.openTextFile({ filters: planFileFilters });
      if (selected.canceled) {
        setSelectionNotice('已取消选择方案文件');
        return;
      }
      if (!selected.text || !selected.filePath) throw new Error('无法读取方案文件');
      assertPlanPackageTextSize(selected.text);
      setFile(undefined);
      setNativeText(selected.text);
      setSelectedName(selected.filePath.split(/[\\/]/).at(-1) ?? '方案文件');
    } catch (caught) {
      setPickerError(`读取方案文件失败：${caught instanceof Error ? caught.message : '请检查文件后重试'}`);
    }
  };

  return (
    <div className="dialog-backdrop">
      <form className="card dialog-card" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <div className="section-heading">
          <div><p className="eyebrow">本机文件交换</p><h2 id={titleId}>导入方案文件</h2></div>
        </div>
        <p>导入会创建新产品和新版本记录，不会覆盖本机已有数据。编号冲突时会自动创建导入副本。</p>
        {fileApi && <button type="button" disabled={importing || imported} onClick={() => void chooseNativeFile()}>选择方案文件</button>}
        <label style={fileApi ? { display: 'none' } : undefined}>
          选择方案文件
          <input
            type="file"
            accept=".tourplan,.json,application/json"
            aria-label="选择方案文件"
            disabled={importing || imported}
            onChange={(event) => { const nextFile = event.target.files?.[0]; setFile(nextFile); setNativeText(undefined); setSelectedName(nextFile?.name ?? ''); setError(''); setPickerError(''); setSelectionNotice(''); }}
          />
        </label>
        {selectedName && <p className="field-hint">已选择：{selectedName}</p>}
        {selectionNotice && <p className="notice" role="status">{selectionNotice}</p>}
        {pickerError && <p className="field-error" role="alert">{pickerError}<button className="text-button" type="button" disabled={importing || imported} onClick={() => void chooseNativeFile()}>重新选择方案文件</button></p>}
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
