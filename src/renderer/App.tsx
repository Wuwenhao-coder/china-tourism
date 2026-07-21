import { useState } from 'react';
import './styles/app.css';

type Page = 'workbench' | 'settings';

export function App() {
  const [page, setPage] = useState<Page>('workbench');

  return (
    <div className="app-shell">
      <aside>
        <button onClick={() => setPage('workbench')}>核价工作台</button>
        <button onClick={() => setPage('settings')}>基础资料</button>
      </aside>
      <main>
        <h1>{page === 'workbench' ? '核价工作台' : '基础资料'}</h1>
      </main>
    </div>
  );
}
