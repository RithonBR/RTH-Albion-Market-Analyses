import { useMemo, useState } from 'react';
import { getPrices, priceKey, useAutoRefresh } from '../lib/api';
import { BM, BUY_CITIES, GROUPS, SUB_LABELS } from '../lib/constants';
import { netInstant } from '../lib/calc';
import { craftMath, marketId, productId } from './Craft';
import { idsOfGroup, itemName, subsOfGroup, useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, Chips, CityTag, Field, ItemCell, Money, Notice, Pct, Progress, SortTable } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

// Categorias que o BM compra (equipamentos e acessórios — não compra consumíveis/recursos)
const BM_GROUPS = GROUPS.filter((g) => !['brutos', 'refinados', 'artefatos', 'montarias', 'tesouros', 'peixes', 'tomes'].includes(g.id));

export default function MercadoNegro() {
  const { s } = useSettings();
  const { db } = useItems();
  const [f, setF] = usePersisted('bm', { group: 'armas', sub: 'sword', tiers: [4, 5, 6], enchants: [0], matCity: 'auto', bonus: false, focus: false });
  const set = (p) => setF((o) => ({ ...o, ...p }));
  const [data, setData] = useState(null);
  const [prog, setProg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  useAutoRefresh(run, !!data);
  const [open, setOpen] = useState(null);

  async function run() {
    setErr(null); setBusy(true); setData(null);
    try {
      const bases = idsOfGroup(f.group, { tiers: f.tiers, sub: f.sub, onlyRecipes: true });
      const jobs = [];
      for (const b of bases) for (const e of f.enchants) if (db.recipes[b]?.e[e]) jobs.push({ base: b, e, prod: productId(b, e) });
      if (!jobs.length) throw new Error('Nenhuma receita com esses filtros.');
      const mats = new Set();
      jobs.forEach((j) => db.recipes[j.base].e[j.e].r.forEach(([rid]) => mats.add(marketId(rid))));
      const matCities = f.matCity === 'auto' ? BUY_CITIES : [f.matCity];
      const prodIds = jobs.map((j) => j.prod);
      let a = 0, b2 = 0, ta = 1, tb = 1;
      const upd = () => setProg({ d: a + b2, t: ta + tb });
      const [pm, pp] = await Promise.all([
        getPrices(s.server, [...mats], matCities, [1], { onProgress: (d, t) => { a = d; ta = t; upd(); } }),
        getPrices(s.server, prodIds, [BM], [1], { onProgress: (d, t) => { b2 = d; tb = t; upd(); } }),
      ]);
      setData({ jobs, pm, pp, f: { ...f }, when: new Date() });
    } catch (e) { setErr(e.message); } finally { setBusy(false); setProg(null); }
  }

  const rows = useMemo(() => {
    if (!data || !db) return [];
    return data.jobs.map((j) => {
      const bp = data.pp.get(priceKey(j.prod, BM, 1));
      const bmPrice = bp?.bMax || 0;
      const bmH = bp?.bMaxH;
      if (!bmPrice) return null;

      let priceOf, bestMatCity;
      if (data.f.matCity === 'auto') {
        let bestCost = Infinity;
        for (const c of BUY_CITIES) {
          const pOf = (id) => data.pm.get(priceKey(id, c, 1))?.sMin;
          const { cost, missing } = craftMath({ recipe: db.recipes[j.base], ench: j.e, priceOf: pOf, sellPrice: 0, s, cityBonus: data.f.bonus, focus: data.f.focus, sellMode: 'instant' });
          if (!missing.length && cost < bestCost) { bestCost = cost; bestMatCity = c; }
        }
        priceOf = (id) => data.pm.get(priceKey(id, bestMatCity || BUY_CITIES[0], 1))?.sMin;
      } else {
        priceOf = (id) => data.pm.get(priceKey(id, data.f.matCity, 1))?.sMin;
        bestMatCity = data.f.matCity;
      }

      const m = craftMath({ recipe: db.recipes[j.base], ench: j.e, priceOf, sellPrice: bmPrice, s, cityBonus: data.f.bonus, focus: data.f.focus, sellMode: 'instant' });
      return { ...j, m, bmPrice, bmH, bestMatCity };
    }).filter((r) => r?.m?.profit != null);
  }, [data, s, db]);

  const columns = [
    { key: 'item', label: 'Item', value: (r) => r.prod, render: (r) => <ItemCell id={r.prod} onClick={() => setOpen(r.base)} /> },
    {
      key: 'cost', label: 'Custo efetivo', num: true, value: (r) => r.m.cost,
      render: (r) => <span className="stack">{r.bestMatCity && <CityTag city={r.bestMatCity} small />}<Money v={r.m.cost} /></span>,
    },
    {
      key: 'bm', label: 'BM paga', num: true, value: (r) => r.bmPrice,
      render: (r) => <span><Money v={r.bmPrice} /><Age h={r.bmH} /></span>,
    },
    { key: 'net', label: 'Receita líquida', num: true, value: (r) => r.m.net, render: (r) => <Money v={r.m.net} /> },
    { key: 'profit', label: 'Lucro', num: true, value: (r) => r.m.profit, render: (r) => <Money v={r.m.profit} sign /> },
    { key: 'margin', label: 'Margem', num: true, value: (r) => r.m.margin, render: (r) => <Pct v={r.m.margin} /> },
  ];

  const subs = db ? subsOfGroup(f.group) : [];
  void netInstant;

  return (
    <section className="page">
      <header className="page-head">
        <h1>Mercado Negro</h1>
        <p>Craft e venda direto para o Mercado Negro em Caerleon. O BM compra quase tudo com ordens automáticas — sem precisar esperar comprador. O lucro já desconta o imposto.</p>
      </header>
      <div className="panel filters">
        <div className="filters-grid">
          <Field label="Categoria">
            <select value={f.group} onChange={(e) => set({ group: e.target.value, sub: '' })}>
              {BM_GROUPS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </Field>
          <Field label="Tipo">
            <select value={f.sub} onChange={(e) => set({ sub: e.target.value })}>
              <option value="">Todos</option>
              {subs.map((x) => <option key={x} value={x}>{SUB_LABELS[x] || x}</option>)}
            </select>
          </Field>
          <Field label="Comprar materiais em">
            <select value={f.matCity} onChange={(e) => set({ matCity: e.target.value })}>
              <option value="auto">Automático (cidade mais barata)</option>
              {BUY_CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <div className="filters-grid two">
          <Field label="Tiers"><Chips options={[4, 5, 6, 7, 8]} value={f.tiers} onChange={(v) => set({ tiers: v })} render={(t) => 'T' + t} /></Field>
          <Field label="Encantamento"><Chips options={[0, 1, 2, 3, 4]} value={f.enchants} onChange={(v) => set({ enchants: v })} render={(e) => '.' + e} /></Field>
        </div>
        <div className="row wrap gap end">
          <label className="check"><input type="checkbox" checked={f.bonus} onChange={(e) => set({ bonus: e.target.checked })} /> Cidade com bônus</label>
          <label className="check"><input type="checkbox" checked={f.focus} onChange={(e) => set({ focus: e.target.checked })} /> Usar foco</label>
          <button type="button" className="btn primary" onClick={run} disabled={busy || !db || !f.tiers.length || !f.enchants.length}>
            {busy ? 'Calculando…' : 'Calcular Mercado Negro'}
          </button>
        </div>
      </div>
      {prog && <Progress done={prog.d} total={prog.t} />}
      {err && <Notice kind="error">{err}</Notice>}
      {data && <p className="result-meta">{rows.length} itens com preço no BM · venda instantânea para as ordens do BM · {data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}
      {data && <SortTable columns={columns} rows={rows} initialSort={{ key: 'profit', dir: -1 }} rowKey={(r) => r.prod}
        searchable rowSearch={(r) => itemName(r.prod) + ' ' + r.prod}
        empty="Nenhum item com preço no BM para esses filtros. O BM pode estar sem ordens — tente outro tier ou categoria." />}
      {!data && !busy && <p className="empty-state">Escolha uma categoria e clique em <b>Calcular Mercado Negro</b>.</p>}
      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
