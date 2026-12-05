import { useMemo, useState } from 'react';
import { getHistory, useAutoRefresh } from '../lib/api';
import { BUY_CITIES, GROUPS, QUALITIES, SUB_LABELS } from '../lib/constants';
import { expandEnchants, idsOfGroup, subsOfGroup, useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Chips, CityTag, Field, ItemCell, Money, Notice, SortTable } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

const TOP_DEF = { group: 'armas', sub: '', tiers: [4, 5, 6], enchants: [0], quals: [1], cities: [] };

export default function TopItems() {
  const { s } = useSettings();
  const { db } = useItems();
  const [_f, setF] = usePersisted('topitems', TOP_DEF);
  const f = { ...TOP_DEF, ..._f };
  const set = (p) => setF((o) => ({ ...TOP_DEF, ...o, ...p }));
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  useAutoRefresh(run, !!data);
  const [err, setErr] = useState(null);
  const [open, setOpen] = useState(null);

  const subs = db ? subsOfGroup(f.group) : [];

  async function run() {
    setErr(null); setBusy(true); setData(null);
    try {
      const baseIds = f.group === 'todos'
        ? GROUPS.flatMap((g) => idsOfGroup(g.id, { tiers: f.tiers, sub: '' }))
        : idsOfGroup(f.group, { tiers: f.tiers, sub: f.sub });
      let ids = expandEnchants(baseIds, f.enchants);
      if (!ids.length) throw new Error('Nenhum item com esses filtros. Marque mais tiers ou encantamentos.');
      if (ids.length > 2000) ids = ids.slice(0, 2000);
      // Busca cada qualidade selecionada em paralelo e junta
      const results = await Promise.all(
        f.quals.map((q) => getHistory(s.server, ids, BUY_CITIES, q, 7, 24))
      );
      const hist = results.flat();
      setData({ hist, ids, when: new Date() });
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  const rows = useMemo(() => {
    if (!data) return [];
    const activeCities = f.cities.length ? f.cities : BUY_CITIES;
    const lim = Date.now() - 7 * 864e5;
    const byId = new Map();
    for (const h of data.hist) {
      if (!activeCities.includes(h.city)) continue;
      if (!byId.has(h.id)) byId.set(h.id, { vol: 0, silver: 0, n: 0, cityVol: new Map() });
      const d = byId.get(h.id);
      let cVol = 0;
      for (const p of h.points) {
        if (p.t.getTime() >= lim) { d.vol += p.count; d.silver += p.price * p.count; d.n += p.count; cVol += p.count; }
      }
      d.cityVol.set(h.city, (d.cityVol.get(h.city) || 0) + cVol);
    }
    return [...byId.entries()].map(([id, d]) => {
      const vol7 = Math.round(d.vol / 7);
      const avgPrice = d.n > 0 ? Math.round(d.silver / d.n) : null;
      let topCity = null, topVol = 0;
      for (const [c, v] of d.cityVol) if (v > topVol) { topVol = v; topCity = c; }
      return { id, vol7, avgPrice, topCity };
    }).filter((r) => r.vol7 > 0).sort((a, b) => b.vol7 - a.vol7);
  }, [data, f.cities]); // eslint-disable-line react-hooks/exhaustive-deps

  const fmtVol = (v) => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v);

  const columns = [
    { key: 'item', label: 'Item', value: (r) => r.id, render: (r) => <ItemCell id={r.id} onClick={() => setOpen(r.id)} /> },
    { key: 'vol', label: 'Volume/dia', num: true, value: (r) => r.vol7, render: (r) => <strong>{fmtVol(r.vol7)}</strong> },
    { key: 'city', label: 'Cidade + ativa', value: (r) => r.topCity || '', render: (r) => r.topCity ? <CityTag city={r.topCity} small /> : <span className="muted">—</span> },
    { key: 'price', label: 'Preço médio 7d', num: true, value: (r) => r.avgPrice, render: (r) => <Money v={r.avgPrice} /> },
  ];

  return (
    <section className="page">
      <header className="page-head">
        <h1>Itens mais negociados</h1>
        <p>Volume médio de trades por dia nos últimos 7 dias, somado em todas as cidades principais. Útil para saber o que tem liquidez antes de comprar estoque.</p>
      </header>
      <div className="panel filters">
        <div className="filters-grid">
          <Field label="Categoria">
            <select value={f.group} onChange={(e) => set({ group: e.target.value, sub: '' })}>
              <option value="todos">Todos</option>
              {GROUPS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </Field>
          <Field label="Tipo">
            <select value={f.sub} onChange={(e) => set({ sub: e.target.value })} disabled={f.group === 'todos' || !subs.length}>
              <option value="">Todos</option>
              {subs.map((x) => <option key={x} value={x}>{SUB_LABELS[x] || x}</option>)}
            </select>
          </Field>
        </div>
        <div className="filters-grid two">
          <Field label="Tiers"><Chips options={[2, 3, 4, 5, 6, 7, 8]} value={f.tiers} onChange={(v) => set({ tiers: v })} render={(t) => 'T' + t} /></Field>
          <Field label="Encantamento"><Chips options={[0, 1, 2, 3, 4]} value={f.enchants} onChange={(v) => set({ enchants: v })} render={(e) => '.' + e} /></Field>
        </div>
        <div className="filters-grid two">
          <Field label="Qualidade">
            <Chips options={[1, 2, 3, 4, 5]} value={f.quals} onChange={(v) => set({ quals: v.length ? v : [1] })} render={(q) => QUALITIES[q - 1]} />
          </Field>
          <Field label="Cidades (vazio = todas)">
            <Chips options={BUY_CITIES} value={f.cities} onChange={(v) => set({ cities: v })} render={(c) => c} />
          </Field>
        </div>
        <div className="row end">
          <button type="button" className="btn primary" onClick={run} disabled={busy || !db || !f.tiers.length || !f.enchants.length}>
            {busy ? 'Buscando…' : 'Buscar volume'}
          </button>
        </div>
      </div>
      {err && <Notice kind="error">{err}</Notice>}
      {data && (
        <p className="result-meta">
          {rows.length} itens com volume
          {f.quals.length > 1 ? ` · qualidades: ${f.quals.map((q) => QUALITIES[q - 1]).join(', ')}` : ''}
          {' · '}{data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </p>
      )}
      {data && <SortTable columns={columns} rows={rows} initialSort={{ key: 'vol', dir: -1 }} rowKey={(r) => r.id}
        searchable pageSize={100} rowSearch={(r) => r.id}
        empty="Nenhum item com volume nessa seleção. Tente outros tiers ou categorias." />}
      {!data && !busy && <p className="empty-state">Escolha uma categoria e clique em <b>Buscar volume</b>.</p>}
      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
