import { useEffect, useId, useRef, useState } from 'react';

interface SaveVersionDialogProps {
  nextVersion: number;
  onSave(name: string, description: string): Promise<void>;
  onCancel?(): void;
}

export function SaveVersionDialog({ nextVersion, onSave, onCancel }: SaveVersionDialogProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const titleId = useId();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    nameInputRef.current?.focus();
    return () => { previousFocusRef.current?.focus(); };
  }, []);

  const save = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError('请输入版本名称');
      return;
    }
    if (savingRef.current || status === 'saved') return;

    savingRef.current = true;
    setStatus('saving');
    setError('');
    try {
      await onSave(cleanName, description.trim());
      setStatus('saved');
    } catch (caught) {
      savingRef.current = false;
      setStatus('idle');
      setError(`保存失败：${caught instanceof Error ? caught.message : '请稍后重试'}`);
    }
  };

  return (
    <form className="save-version-dialog card" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={(event) => { if (event.key === 'Escape' && !savingRef.current) onCancel?.(); }} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="section-heading">
        <div><p className="eyebrow">版本快照</p><h2 id={titleId}>保存为 V{nextVersion}</h2></div>
        {onCancel && <button className="text-button" type="button" disabled={status === 'saving'} onClick={onCancel}>取消</button>}
      </div>
      <label>版本名称<input ref={nameInputRef} aria-label="版本名称" value={name} onChange={(event) => { setName(event.target.value); if (error === '请输入版本名称') setError(''); }} disabled={status !== 'idle'} /></label>
      <label>版本说明<textarea aria-label="版本说明" value={description} onChange={(event) => setDescription(event.target.value)} disabled={status !== 'idle'} /></label>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="primary-button" type="submit" disabled={status !== 'idle'}>
        {status === 'saving' ? '正在保存…' : status === 'saved' ? '已保存' : error.startsWith('保存失败') ? '重新保存' : '确认保存'}
      </button>
    </form>
  );
}
