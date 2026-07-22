import { useState } from 'react';
import type { AppApi, FileFilter } from '../../../shared/contracts';

export interface ExportAction {
  id: string;
  label: string;
  defaultName: string;
  filters: FileFilter[];
  createData(): Promise<Uint8Array>;
  savedMessage: string;
}

interface ExportActionsProps {
  actions: readonly ExportAction[];
  fileApi?: Pick<AppApi, 'saveFile'>;
}

function defaultFileApi(): Pick<AppApi, 'saveFile'> | undefined {
  return typeof window === 'undefined' ? undefined : window.appApi;
}

/** Browser fallback is used only outside Electron, including component tests. */
async function saveBrowserFile(request: { defaultName: string; data: Uint8Array }): Promise<{ canceled: false }> {
  const url = URL.createObjectURL(new Blob([new Uint8Array(request.data).buffer]));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = request.defaultName;
  try {
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(url);
  }
  return { canceled: false };
}

export function ExportActions({ actions, fileApi = defaultFileApi() }: ExportActionsProps) {
  const [busyActionId, setBusyActionId] = useState<string>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<{ action: ExportAction; message: string }>();

  const run = async (action: ExportAction) => {
    if (busyActionId) return;
    setBusyActionId(action.id);
    setNotice('');
    setError(undefined);
    try {
      const data = await action.createData();
      const request = {
        defaultName: action.defaultName,
        filters: action.filters,
        data
      };
      const result = fileApi ? await fileApi.saveFile(request) : await saveBrowserFile(request);
      setNotice(result.canceled ? `已取消保存${action.label.replace(/^导出/, '')}文件` : action.savedMessage);
    } catch (caught) {
      setError({ action, message: caught instanceof Error ? caught.message : '请稍后重试' });
    } finally {
      setBusyActionId(undefined);
    }
  };

  return (
    <div className="export-actions">
      {actions.map((action) => (
        <button
          className="text-button"
          key={action.id}
          type="button"
          disabled={Boolean(busyActionId)}
          onClick={() => void run(action)}
        >
          {busyActionId === action.id ? '正在准备文件…' : action.label}
        </button>
      ))}
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="field-error" role="alert">{error.action.label}失败：{error.message}<button className="text-button" type="button" onClick={() => void run(error.action)}>重试{error.action.label}</button></p>}
    </div>
  );
}
