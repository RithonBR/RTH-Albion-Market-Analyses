import { useEffect, useMemo, useState } from 'react';
import { evaluateWatch, useAlerts } from '../lib/alerts';
import { getHistory, getPrices } from '../lib/api';
import { BUY_CITIES, GROUPS, QUALITIES, SUB_LABELS } from '../lib/constants';
import { expandEnchants, idsOfGroup, subsOfGroup, useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, Chips, CityTag, Field, ItemCell, ItemSearch, Money, Notice, Pct, Progress, Segmented, SortTable } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

export default function Compras() {
  const { s } = useSettings();
  const a = useAlerts();
  const { db } = useItems();
  const [tab, setTab] = usePersisted('compras-tab', 'lista');
  const [open, setOpen] = useState(null);
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
  const setCfg = (p) => a.setCfg((c) => ({ ...c, ...p }));
  const upd = (i, p) => a.setWatch((w) => w.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const baseId = (id) => id.split('@')[0];
  const enchOf = (id) => id.includes('@') ? +id.split('@')[1] : 0;
  const withEnch = (id, e) => e > 0 ? `${baseId(id)}@${e}` : baseId(id);

  useEffect(() => { if (!a.lastCheck && a.watch.length) a.check(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const askPerm = async () => {
    if (!('Notification' in window)) return;
    setPerm(await Notification.requestPermission());
  };

  // ── Explorar ──────────────────────────────────────────────────────────────
  const [exf, setExf] = usePersisted('compras-exf', { group: 'armas', sub: '', tiers: [4, 5, 6], enchants: [0] });
  const setEx = (p) => setExf((o) => ({ ...o, ...p }));
  const [exData, setExData] = useState(null);
  const [exBusy, setExBusy] = useState(false);
  const [exErr, setExErr] = useState(null);
  const [exProg, setExProg] = useState(null);
  const exSubs = db ? subsOfGroup(exf.group) : [];

  const exRows = useMemo(() => {
    if (!exData) return [];
    return exData.ids
      .map((id) => ({ id, ...evaluateWatch({ id, q: 1, target: 0 }, exData.prices, exData.hist, s, 15) }))
      .filter((r) => r.price > 0)
      .sort((a, b) => (a.vs ?? 1) - (b.vs ?? 1));
  }, [exData, s]);

  async function runExplorer() {
    setExErr(null); setExBusy(true); setExData(null);
    try {
      let ids = expandEnchants(idsOfGroup(exf.group, { tiers: exf.tiers, sub: exf.sub }), exf.enchants);
      if (!ids.length) throw new Error('Nenhum item com esses filtros. Marque mais tiers ou encantamentos.');
      if (ids.length > 500) ids = ids.slice(0, 500);
      setExProg({ d: 0, t: 2 });
      const [prices, hist] = await Promise.all([
        getPrices(s.server, ids, BUY_CITIES, [1], { onProgress: (d, t) => setExProg({ d, t: t + 1 }) }),
        getHistory(s.server, ids, BUY_CITIES, 1, 8, 24),
      ]);
      setExData({ ids, prices, hist });
    } catch (e) {
      setExErr(e.message);
    } finally {
      setExBusy(false); setExProg(null);
    }
  }

  const exColumns = [
    { key: 'item', label: 'Item', value: (r) => r.id, render: (r) => <ItemCell id={r.id} q={1} onClick={() => setOpen({ id: r.id, q: 1 })} /> },
    { key: 'city', label: 'Mais barato em', value: (r) => r.city || '', render: (r) => r.city ? <CityTag city={r.city} small /> : <span className="muted">—</span> },
    { key: 'price', label: 'Preço', num: true, value: (r) => r.price, render: (r) => <><Money v={r.price} /><Age h={r.h} /></> },
    { key: 'avg', label: 'Média 7d', num: true, value: (r) => r.avg, render: (r) => <Money v={r.avg} /> },
    { key: 'vs', label: 'vs. média', num: true, value: (r) => r.vs, render: (r) => <Pct v={r.vs} /> },
    {
      key: 'add', label: '', value: () => 0,
      render: (r) => {
        const inWatch = a.watch.some((w) => w.id === r.id && w.q === 1);
        return (
          <button type="button" className="icon-btn" title={inWatch ? 'Já na lista' : 'Adicionar à lista'} disabled={inWatch}
            onClick={() => a.setWatch((w) => [...w, { id: r.id, q: 1, target: 0 }])}>
            {inWatch ? '✓' : '+'}
          </button>
        );
      },
    },
  ];

  return (
    <section className="page">
      <header className="page-head">
        <h1>Compras e alertas</h1>
        <p>Itens que você quer comprar. Aparece <b>COMPRAR</b> quando o preço chega no seu alvo ou cai {a.cfg.disc}% abaixo da média de 7 dias.</p>
      </header>

      <Segmented value={tab} onChange={setTab} options={[['lista', 'Lista de compras'], ['explorar', 'Explorar por categoria']]} />

      {tab === 'lista' && (
        <>
          <div className="panel">
            <div className="row wrap gap end">
              <div className="grow"><ItemSearch onSelect={(id) => a.setWatch((w) => (w.some((x) => x.id === id) ? w : [...w, { id, q: 1, target: 0 }]))} placeholder="Adicionar item à lista (ex.: boi de carga, bolsa t8)" /></div>
              <button type="button" className="btn primary" onClick={a.check} disabled={a.checking || !a.watch.length}>{a.checking ? 'Verificando…' : 'Verificar agora'}</button>
            </div>
            <div className="row wrap gap end alert-cfg">
              <Field label="Verificar sozinho">
                <Segmented value={String(a.cfg.every)} onChange={(v) => setCfg({ every: +v })} options={[['0', 'Desligado'], ['5', '5 min'], ['15', '15 min'], ['30', '30 min']]} />
              </Field>
              <Field label="Desconto vs. média (%)">
                <input type="number" min="0" max="90" value={a.cfg.disc} onChange={(e) => setCfg({ disc: +e.target.value || 0 })} />
              </Field>
              <label className="check"><input type="checkbox" checked={a.cfg.sound} onChange={(e) => setCfg({ sound: e.target.checked })} /> Tocar som</label>
              {perm === 'granted' ? <span className="pos small">Notificações ligadas</span>
                : perm === 'denied' ? <span className="neg small">Notificações bloqueadas no navegador</span>
                  : perm !== 'unsupported' && <button type="button" className="btn ghost" onClick={askPerm}>Ligar notificações do navegador</button>}
            </div>
            <p className="muted small">Os alertas funcionam enquanto este site estiver aberto em alguma aba. {a.lastCheck && `Última verificação: ${a.lastCheck.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`}</p>
          </div>
          {a.err && <Notice kind="error">{a.err}</Notice>}

          {a.watch.length === 0 ? <p className="empty-state">Sua lista está vazia. Busque um item acima ou explore por categoria para começar.</p> : (
            <div className="table-wrap">
              <table className="data">
                <thead><tr>
                  <th>Item</th><th>Enc.</th><th>Qualidade</th><th className="num">Alvo</th><th>Mais barato em</th><th className="num">Preço</th>
                  <th className="num">Média 7 dias</th><th className="num">vs. média</th><th>Status</th><th className="num">Ordem de compra → venda</th><th />
                </tr></thead>
                <tbody>
                  {a.watch.map((w, i) => {
                    const r = a.result[w.id + '|' + w.q];
                    const flipOrder = r?.bMax > 0 && r?.price ? r.price * (1 - (s.premium ? s.taxPremium : s.taxFree) - s.setup) - r.bMax * (1 + s.setup) : null;
                    return (
                      <tr key={w.id + i} className={r?.buy ? 'hot' : ''}>
                        <td><ItemCell id={w.id} q={w.q} onClick={() => setOpen(w)} /></td>
                        <td>
                          <select value={enchOf(w.id)} onChange={(e) => upd(i, { id: withEnch(w.id, +e.target.value) })} aria-label="Encantamento">
                            <option value={0}>.0</option>
                            <option value={1}>.1</option>
                            <option value={2}>.2</option>
                            <option value={3}>.3</option>
                            <option value={4}>.4</option>
                          </select>
                        </td>
                        <td>
                          <select value={w.q} onChange={(e) => upd(i, { q: +e.target.value })} aria-label="Qualidade">
                            {QUALITIES.map((l, k) => <option key={l} value={k + 1}>{l}</option>)}
                          </select>
                        </td>
                        <td className="num"><input className="price-in" type="number" min="0" value={w.target || ''} placeholder="opcional" onChange={(e) => upd(i, { target: +e.target.value || 0 })} aria-label="Preço alvo" /></td>
                        <td>{r?.city ? <CityTag city={r.city} small /> : <span className="muted">{r?.status || '—'}</span>}</td>
                        <td className="num">{r?.price ? <><Money v={r.price} /><Age h={r.h} /></> : '—'}</td>
                        <td className="num"><Money v={r?.avg} /></td>
                        <td className="num"><Pct v={r?.vs} /></td>
                        <td>{r?.buy ? <span className="badge buy" title={r.reason}>COMPRAR</span> : r?.price ? <span className="badge">aguardar</span> : ''}</td>
                        <td className="num"><Money v={flipOrder} sign /></td>
                        <td><button type="button" className="icon-btn" aria-label="Remover" onClick={() => a.setWatch((x) => x.filter((_, j) => j !== i))}>×</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted small">Cidades consideradas: {BUY_CITIES.join(', ')}. Preços com mais de {s.maxAge} h são ignorados (mude em Ajustes).</p>

          <div className="panel">
            <div className="row between"><h3>Histórico de alertas</h3>{a.log.length > 0 && <button type="button" className="btn ghost" onClick={() => a.setLog([])}>Limpar</button>}</div>
            {a.log.length === 0 ? <p className="muted">Nenhum alerta ainda.</p> : (
              <ul className="alert-log">
                {a.log.map((l, i) => <li key={i}><time>{new Date(l.t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</time><b>{l.kind}</b>{l.text}</li>)}
              </ul>
            )}
          </div>
        </>
      )}

      {tab === 'explorar' && (
        <>
          <div className="panel filters">
            <div className="filters-grid">
              <Field label="Categoria">
                <select value={exf.group} onChange={(e) => setEx({ group: e.target.value, sub: '' })}>
                  {GROUPS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                </select>
              </Field>
              <Field label="Tipo">
                <select value={exf.sub} onChange={(e) => setEx({ sub: e.target.value })}>
                  <option value="">Todos</option>
                  {exSubs.map((x) => <option key={x} value={x}>{SUB_LABELS[x] || x}</option>)}
                </select>
              </Field>
            </div>
            <div className="filters-grid two">
              <Field label="Tiers"><Chips options={[2, 3, 4, 5, 6, 7, 8]} value={exf.tiers} onChange={(v) => setEx({ tiers: v })} render={(t) => 'T' + t} /></Field>
              <Field label="Encantamento"><Chips options={[0, 1, 2, 3, 4]} value={exf.enchants} onChange={(v) => setEx({ enchants: v })} render={(e) => '.' + e} /></Field>
            </div>
            <div className="row end">
              <button type="button" className="btn primary" onClick={runExplorer} disabled={exBusy || !db || !exf.tiers.length || !exf.enchants.length}>
                {exBusy ? 'Buscando…' : 'Buscar oportunidades'}
              </button>
            </div>
          </div>

          {exProg && <Progress done={exProg.d} total={exProg.t} />}
          {exErr && <Notice kind="error">{exErr}</Notice>}

          {exData && (
            <>
              <p className="result-meta">
                {exRows.length} itens com preço · ordenados por desconto vs. média · clique em <b>+</b> para adicionar à lista
              </p>
              <SortTable columns={exColumns} rows={exRows} initialSort={{ key: 'vs', dir: 1 }} rowKey={(r) => r.id}
                empty="Nenhum item com preço nessa categoria. Tente outras cidades nos Ajustes ou aumente a idade máxima." />
            </>
          )}
          {!exData && !exBusy && (
            <p className="empty-state">Escolha uma categoria e clique em <b>Buscar oportunidades</b> para ver o que está mais barato que o normal.</p>
          )}
        </>
      )}

      {open && <ItemModal id={open.id} q={open.q} onClose={() => setOpen(null)} />}
    </section>
  );
}
