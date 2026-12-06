import { useEffect, useRef, useState } from 'react';
import { AlertsProvider, useAlerts } from './lib/alerts';
import { clearCache } from './lib/api';
import { API_DOC, SERVERS } from './lib/constants';
import { loadItems } from './lib/items';
import { SettingsProvider, useSettings } from './lib/settings';
import Ajustes from './pages/Ajustes';
import Aprimoramento from './pages/Aprimoramento';
import Compras from './pages/Compras';
import Craft from './pages/Craft';
import Flip from './pages/Flip';
import Gold from './pages/Gold';
import Home from './pages/Home';
import Item from './pages/Item';
import Refino from './pages/Refino';
import RefinoVenda from './pages/RefinoVenda';
import TopItems from './pages/TopItems';
import Transmutacao from './pages/Transmutacao';
import Cliente from './pages/Cliente';
import Cozinha from './pages/Cozinha';
import Fazenda from './pages/Fazenda';
import Ledger from './pages/Ledger';
import MercadoNegro from './pages/MercadoNegro';
import Utilitarios from './pages/Utilitarios';
import Trabalhadores from './pages/Trabalhadores';

function I({ children }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const NAV_ICONS = {
  flip:         <I><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></I>,
  craft:        <I><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></I>,
  refino:       <I><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></I>,
  refinovenda:  <I><path d="M6 3h12l4 6-10 13L2 9Z"/><path d="M11 3 8 9l4 13 4-13-3-6"/><path d="M2 9h20"/></I>,
  transmutacao: <I><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></I>,
  aprimoramento:<I><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/></I>,
  topitems:     <I><path d="M22 7 13.5 15.5 8.5 10.5 2 17"/><path d="M16 7h6v6"/></I>,
  compras:      <I><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></I>,
  mercadonegro: <I><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/></I>,
  cozinha:      <I><path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2"/><path d="M8.5 2h7"/><path d="M7 16h10"/></I>,
  fazenda:      <I><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></I>,
  ledger:       <I><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></I>,
  gold:         <I><circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 18V6"/></I>,
  utilitarios:  <I><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></I>,
  item:         <I><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></I>,
  cliente:      <I><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></I>,
  trabalhadores:<I><circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 1 0-16 0"/></I>,
};

const NAV = [
  ['flip', 'Flip'], ['craft', 'Craft'], ['refino', 'Refino'], ['refinovenda', 'Refino a Venda'], ['transmutacao', 'Transmutação'],
  ['aprimoramento', 'Encantar'], ['topitems', 'Top Items'], ['compras', 'Compras'],
  ['mercadonegro', 'Mercado Negro'], ['cozinha', 'Cozinha'], ['fazenda', 'Fazenda'],
  ['ledger', 'Trades'], ['trabalhadores', 'Trabalhadores'], ['gold', 'Gold'], ['utilitarios', 'Utilitários'], ['item', 'Itens'], ['cliente', 'Cliente'],
];

function useRoute() {
  const parse = () => (window.location.hash.replace(/^#\/?/, '') || '').split('/');
  const [r, setR] = useState(parse);
  useEffect(() => {
    const on = () => { setR(parse()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}

function Sidebar({ page, open, onClose }) {
  const a = useAlerts();
  const hot = a.watch.filter((w) => a.result[w.id + '|' + w.q]?.buy).length + (a.gold?.signal?.buy ? 1 : 0);
  return (
    <>
      {open && <div className="sidebar-overlay" onClick={onClose} aria-hidden="true" />}
      <aside className={'sidebar' + (open ? ' open' : '')} aria-label="Navegação lateral">
        <nav className="sidebar-nav">
          {NAV.map(([id, label]) => (
            <a key={id} href={'#/' + id} className={page === id ? 'on' : ''} aria-current={page === id ? 'page' : undefined} onClick={onClose}>
              <span className="nav-label">
                {label}
                {id === 'compras' && hot > 0 && <span className="dot-count">{hot}</span>}
              </span>
              <span className="nav-icon">{NAV_ICONS[id]}</span>
            </a>
          ))}
        </nav>
      </aside>
    </>
  );
}

function TopBar({ page, onMenuToggle, menuOpen }) {
  const { s, set } = useSettings();
  const [refreshed, setRefreshed] = useState(false);
  const timerRef = useRef(null);

  function handleRefresh() {
    clearCache();
    window.dispatchEvent(new CustomEvent('albion-refresh'));
    setRefreshed(true);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setRefreshed(false), 2000);
  }

  return (
    <header className="top">
      <button type="button" className={'hamburger' + (menuOpen ? ' is-open' : '')} aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'} aria-expanded={menuOpen} onClick={onMenuToggle}>
        <span /><span /><span />
      </button>
      <a className="logo" href="#/">
        <span className="coin small" aria-hidden="true" />
        <span>RTH Albion Market Analyses</span>
      </a>
      <div className="top-controls">
        <button type="button" className={'icon-link refresh-btn' + (refreshed ? ' on' : '')} onClick={handleRefresh}
          title={refreshed ? 'Cache limpo!' : 'Limpar cache de preços'} aria-label="Atualizar preços">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M1 4v6h6"/><path d="M23 20v-6h-6"/>
            <path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4-4.64 4.36A9 9 0 0 1 3.51 15"/>
          </svg>
        </button>
        <select value={s.server} onChange={(e) => set({ server: e.target.value })} aria-label="Servidor">
          {SERVERS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
        <button type="button" className={'premium-toggle' + (s.premium ? ' on' : '')} onClick={() => set({ premium: !s.premium })} aria-pressed={s.premium}
          title="Premium muda o imposto de venda">
          {s.premium ? 'Premium' : 'Sem premium'}
        </button>
        <a href="#/ajustes" className={'icon-link' + (page === 'ajustes' ? ' on' : '')} aria-label="Ajustes" title="Ajustes">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="3.2" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
        </a>
      </div>
    </header>
  );
}

function Shell() {
  const [page, arg] = useRoute();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  useEffect(() => { loadItems().catch(() => {}); }, []);
  useEffect(() => { setSidebarOpen(false); }, [page]);

  const view = {
    '': <Home />, flip: <Flip />, craft: <Craft />, refino: <Refino />, refinovenda: <RefinoVenda />, compras: <Compras />, gold: <Gold />,
    transmutacao: <Transmutacao />, aprimoramento: <Aprimoramento />, topitems: <TopItems />, utilitarios: <Utilitarios />, cliente: <Cliente />,
    mercadonegro: <MercadoNegro />, cozinha: <Cozinha />, fazenda: <Fazenda />, ledger: <Ledger />, trabalhadores: <Trabalhadores />,
    item: <Item id={arg ? decodeURIComponent(arg) : null} />, ajustes: <Ajustes />,
  }[page] || <Home />;

  return (
    <div className="layout">
      <TopBar page={page} menuOpen={sidebarOpen} onMenuToggle={() => setSidebarOpen((v) => !v)} />
      <div className="layout-row">
        <Sidebar page={page} open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <div className="layout-body">
          <main>{view}</main>
          <footer className="foot">
            <p>Preços do <a href={API_DOC} target="_blank" rel="noreferrer">Albion Online Data Project</a>, enviados por jogadores com o Albion Data Client. Receitas e nomes: ao-data/ao-bin-dumps.</p>
            <p>Site de fã, sem ligação com a Sandbox Interactive. Ícones dos itens: render.albiononline.com.</p>
          </footer>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <SettingsProvider>
      <AlertsProvider>
        <Shell />
      </AlertsProvider>
    </SettingsProvider>
  );
}
