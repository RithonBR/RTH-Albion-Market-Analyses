import { useMemo, useState } from 'react';
import { getHistory, getPrices, priceKey, useAutoRefresh } from '../lib/api';
import { ALL_CITIES, BM, BUY_CITIES, GROUPS, QUALITIES, SUB_LABELS } from '../lib/constants';
import { costBuyOrder, netInstant, netOrder, taxOf } from '../lib/calc';
import { expandEnchants, idsOfGroup, itemName, subsOfGroup, useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, Chips, CityChips, Field, ItemCell, Money, Notice, Pct, Progress, Route, Segmented, SortTable } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

const MAX_IDS = 1500;

export default function Flip() {
  const { s } = useSettings();
  const { db } = useItems();
  const FLIP_DEF = {
    group: 'acess', sub: '', tiers: [4, 5, 6], enchants: [0], q: 1,
    buy: BUY_CITIES, sell: ALL_CITIES, minProfit: 1000, minRoi: 5, buyMode: 'instant', sellMode: 'best', all: false,
    maxBuy: 0, minVol: 0,
  };
  const [_f, setF] = usePersisted('flip', FLIP_DEF);
  // Mescla com defaults para garantir que novos campos existam mesmo em saves antigos
  const f = { ...FLIP_DEF, ..._f };
  const set = (p) => setF((o) => ({ ...FLIP_DEF, ...o, ...p }));
  const [data, setData] = useState(null);
  const [prog, setProg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  useAutoRefresh(run, !!data);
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
      let cut = false;
      if (ids.length > MAX_IDS) { ids = ids.slice(0, MAX_IDS); cut = true; }
      const cities = [...new Set([...f.buy, ...f.sell])];
      const quals = f.q === 0 ? [1, 2, 3, 4, 5] : [f.q];
      const [map, hist] = await Promise.all([
        getPrices(s.server, ids, cities, quals, { onProgress: (d, t) => setProg({ d, t }) }),
        getHistory(s.server, ids, f.sell, 1, 7, 24),
      ]);
      setData({ ids, map, hist, cut, when: new Date(), quals, buy: f.buy, sell: f.sell });
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false); setProg(null);
    }
  }

  // recalcula sem buscar de novo quando muda premium, taxas ou filtros de lucro
  const rows = useMemo(() => {
    if (!data) return [];
    const lim = Date.now() - 7 * 864e5;
    const volMap = new Map();
    for (const h of data.hist || []) {
      const key = h.id + '|' + h.city;
      let n = 0;
      for (const p of h.points) if (p.t.getTime() >= lim) n += p.count;
      volMap.set(key, (volMap.get(key) || 0) + Math.round(n / 7));
    }
    const out = [];
    for (const id of data.ids) {
      const routes = [];
      for (const q of data.quals) {
        const buys = [];
        for (const c of data.buy) {
          const p = data.map.get(priceKey(id, c, q));
          if (!p) continue;
          if (f.buyMode === 'instant' && p.sMin > 0 && p.sMinH <= s.maxAge) buys.push({ c, price: p.sMin, paid: p.sMin, h: p.sMinH, q });
          if (f.buyMode === 'order' && p.bMax > 0 && p.bMaxH <= s.maxAge) buys.push({ c, price: p.bMax + 1, paid: costBuyOrder(p.bMax + 1, s), h: p.bMaxH, q });
        }
        if (!buys.length) continue;
        const sells = [];
        for (const c of data.sell) {
          const p = data.map.get(priceKey(id, c, q));
          if (!p) continue;
          if (f.sellMode !== 'order' && p.bMax > 0 && p.bMaxH <= s.maxAge) sells.push({ c, price: p.bMax, net: netInstant(p.bMax, s), h: p.bMaxH, how: 'direta', q });
          if (f.sellMode !== 'instant' && c !== BM && p.sMin > 0 && p.sMinH <= s.maxAge) sells.push({ c, price: p.sMin - 1, net: netOrder(p.sMin - 1, s), h: p.sMinH, how: 'ordem', q });
        }
        for (const b of buys) for (const v of sells) {
          if (v.c === b.c && f.buyMode === 'instant') continue;
          const profit = v.net - b.paid;
          const roi = profit / b.paid;
          const vol = volMap.get(id + '|' + v.c) || 0;
          if (profit >= f.minProfit && roi * 100 >= f.minRoi
            && (f.maxBuy <= 0 || b.paid <= f.maxBuy)
            && (f.minVol <= 0 || vol >= f.minVol)
          ) routes.push({ id, q, b, v, profit, roi, vol });
        }
      }
      if (!routes.length) continue;
      routes.sort((x, y) => y.profit - x.profit);
      out.push(...(f.all ? routes : [routes[0]]));
    }
    return out;
  }, [data, s, f.minProfit, f.minRoi, f.buyMode, f.sellMode, f.all, f.maxBuy, f.minVol]);

  const columns = [
    { key: 'item', label: 'Item', value: (r) => r.id, render: (r) => <ItemCell id={r.id} q={r.q} onClick={() => setOpen({ id: r.id, q: r.q })} /> },
    ...(data?.quals.length > 1 ? [{ key: 'qual', label: 'Qualidade', value: (r) => r.q, render: (r) => <span>{QUALITIES[r.q - 1]}</span> }] : []),
    { key: 'route', label: 'Rota', value: (r) => r.b.c + r.v.c, render: (r) => <Route from={r.b.c} to={r.v.c} /> },
    { key: 'buy', label: f.buyMode === 'order' ? 'Ordem de compra' : 'Compra', num: true, value: (r) => r.b.price, render: (r) => <><Money v={r.b.price} /><Age h={r.b.h} /></> },
    { key: 'sell', label: 'Venda', num: true, value: (r) => r.v.price, render: (r) => <><Money v={r.v.price} /><span className="how">{r.v.how === 'direta' ? 'direta' : 'ordem'}</span><Age h={r.v.h} /></> },
    { key: 'profit', label: 'Lucro por item', num: true, value: (r) => r.profit, render: (r) => <Money v={r.profit} sign /> },
    { key: 'roi', label: 'ROI', num: true, value: (r) => r.roi, render: (r) => <Pct v={r.roi} /> },
    { key: 'vol', label: 'Vol/dia', num: true, value: (r) => r.vol, render: (r) => r.vol > 0 ? (r.vol >= 1000 ? (r.vol / 1000).toFixed(1) + 'k' : String(r.vol)) : '—' },
  ];

  return (
    <section className="page">
      <header className="page-head">
        <h1>Flip de mercado</h1>
        <p>Compre numa cidade, venda em outra ou no Black Market. O lucro já desconta o imposto de {(taxOf(s) * 100).toLocaleString('pt-BR')}%{f.sellMode !== 'instant' ? ' e o setup da ordem' : ''}.</p>
      </header>

      <div className="panel filters">
        <div className="filters-grid flip-top">
          <Field label="Categoria">
            <select value={f.group} onChange={(e) => set({ group: e.target.value, sub: '' })}>
              <option value="todos">Todos</option>
              {GROUPS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </Field>
          <Field label="Tipo">
            <select value={f.sub} onChange={(e) => set({ sub: e.target.value })} disabled={f.group === 'todos'}>
              <option value="">Todos</option>
              {subs.map((x) => <option key={x} value={x}>{SUB_LABELS[x] || x}</option>)}
            </select>
          </Field>
          <Field label="Qualidade">
            <select value={f.q} onChange={(e) => set({ q: +e.target.value })}>
              <option value={0}>Todas</option>
              {QUALITIES.map((l, i) => <option key={l} value={i + 1}>{l}</option>)}
            </select>
          </Field>
          <Field label="Lucro mín. (0 = s/ limite)">
            <input type="number" min="0" step="500" value={f.minProfit} onChange={(e) => set({ minProfit: +e.target.value || 0 })} />
          </Field>
          <Field label="ROI mín. % (0 = s/ limite)">
            <input type="number" min="0" step="1" value={f.minRoi} onChange={(e) => set({ minRoi: +e.target.value || 0 })} />
          </Field>
          <Field label="Budget máx. compra (0 = s/ lim.)">
            <input type="number" min="0" step="10000" value={f.maxBuy} onChange={(e) => set({ maxBuy: +e.target.value || 0 })} />
          </Field>
          <Field label="Volume mín./dia (0 = s/ limite)">
            <input type="number" min="0" step="1" value={f.minVol} onChange={(e) => set({ minVol: +e.target.value || 0 })} />
          </Field>
        </div>
        <div className="filters-grid two">
          <Field label="Tiers"><Chips options={[2, 3, 4, 5, 6, 7, 8]} value={f.tiers} onChange={(v) => set({ tiers: v })} render={(t) => 'T' + t} /></Field>
          <Field label="Encantamento"><Chips options={[0, 1, 2, 3, 4]} value={f.enchants} onChange={(v) => set({ enchants: v })} render={(e) => '.' + e} /></Field>
        </div>
        <div className="filters-grid two">
          <Field label="Comprar em"><CityChips options={BUY_CITIES} value={f.buy} onChange={(v) => set({ buy: v })} /></Field>
          <Field label="Vender em"><CityChips options={ALL_CITIES} value={f.sell} onChange={(v) => set({ sell: v })} /></Field>
        </div>
        <div className="row wrap gap end">
          <Field label="Como comprar">
            <Segmented value={f.buyMode} onChange={(v) => set({ buyMode: v })} options={[['instant', 'Direto (menor venda)'], ['order', 'Ordem de compra']]} />
          </Field>
          <Field label="Como vender">
            <Segmented value={f.sellMode} onChange={(v) => set({ sellMode: v })} options={[['best', 'O que der mais'], ['instant', 'Venda direta'], ['order', 'Ordem de venda']]} />
          </Field>
          <label className="check"><input type="checkbox" checked={f.all} onChange={(e) => set({ all: e.target.checked })} /> Mostrar todas as rotas de cada item</label>
          <button type="button" className="btn primary" onClick={run} disabled={busy || !db || !f.buy.length || !f.sell.length || !f.tiers.length || !f.enchants.length}>
            {busy ? 'Buscando…' : 'Buscar oportunidades'}
          </button>
        </div>
      </div>

      {prog && <Progress done={prog.d} total={prog.t} />}
      {err && <Notice kind="error">{err}</Notice>}
      {data?.cut && <Notice>Muitos itens: busquei só os primeiros {MAX_IDS}. Escolha um tipo ou menos tiers para ver o resto.</Notice>}
      {data && (
        <>
          <p className="result-meta">
            {rows.length} {rows.length === 1 ? 'oportunidade' : 'oportunidades'} em {data.ids.length} itens · preços com até {s.maxAge} h · {data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          </p>
          <SortTable columns={columns} rows={rows} initialSort={{ key: 'profit', dir: -1 }} rowKey={(r) => r.id + r.q + r.b.c + r.v.c}
            searchable pageSize={50} rowSearch={(r) => itemName(r.id)}
            empty="Nenhuma rota com esse lucro mínimo. Baixe o lucro/ROI mínimo, aumente a idade máxima nos Ajustes ou marque mais cidades." />
        </>
      )}
      {!data && !busy && !err && <p className="empty-state">Escolha a categoria e as cidades e clique em <b>Buscar oportunidades</b>.</p>}
      {open && <ItemModal id={open.id} q={open.q} onClose={() => setOpen(null)} />}
    </section>
  );
}
