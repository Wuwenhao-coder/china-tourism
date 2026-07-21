import { useState } from 'react';
import { SettingsPage } from './features/settings/SettingsPage';
import { WorkbenchPage } from './features/workbench/WorkbenchPage';
import './styles/app.css';

type Page = 'workbench' | 'settings';

export function App() {
  const [page, setPage] = useState<Page>('workbench');

  return (
    <div className="app-shell">
      <aside className="side-nav">
        <div className="brand"><span>乐达</span><strong>入境游核价</strong></div>
        <nav aria-label="主导航">
          <button className={page === 'workbench' ? 'active' : ''} aria-current={page === 'workbench' ? 'page' : undefined} onClick={() => setPage('workbench')}>核价工作台</button>
          <button className={page === 'settings' ? 'active' : ''} aria-current={page === 'settings' ? 'page' : undefined} onClick={() => setPage('settings')}>基础资料</button>
        </nav>
        <p className="side-note">报价数据保存在本机，适合日常快速核价。</p>
      </aside>
      <main>{page === 'workbench' ? <WorkbenchPage /> : <SettingsPage />}</main>
    </div>
  );
}
