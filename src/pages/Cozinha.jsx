import { useMemo, useState } from 'react';
import { getHistory, getPrices, priceKey, useAutoRefresh } from '../lib/api';
import { ALL_CITIES, BM, BUY_CITIES, SUB_LABELS } from '../lib/constants';
import { craftMath, marketId, productId } from './Craft';
import { useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, Chips, CityTag, Field, ItemCell, Money, Notice, Pct, Progress, Segmented, SortTable } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

const COOK_SUBS = ['food', 'potions'];

export default function Cozinha() {
  const { s, set: setS } = useSettings();
  const { db } = useItems();
  const [f, setF] = usePersisted('cozinha', { sub: '', tiers: [4, 5, 6], matCity: 'auto', sellCity: 'auto', bonus: false, focus: false });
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
      if (!db) throw new Error('Aguarde o carregamento dos itens.');
      const bases = db.list.filter((it) =>
        it.cat === 'consumables' &&
        (f.sub ? it.sub === f.sub : COOK_SUBS.includes(it.sub)) &&
        f.tiers.includes(it.t) &&
        !it.id.includes('@') && !/_LEVEL\d/.test(it.id) &&
        !/UNIQUE|_ADC_|_EVENT_|TOKEN|_NONTRADABLE/.test(it.id) &&
        db.recipes[it.id]
      ).map((it) => it.id);

      if (!bases.length) throw new Error('Nenhuma receita com esses filtros.');
      const jobs = bases.map((b) => ({ base: b, e: 0, prod: b }));
      const mats = new Set();
      jobs.forEach((j) => db.recipes[j.base].e[0].r.forEach(([rid]) => mats.add(marketId(rid))));
      const matCities = f.matCity === 'auto' ? BUY_CITIES : [f.matCity];
      const sellCities = f.sellCity === 'auto' ? ALL_CITIES : [f.sellCity];
      const prodIds = jobs.map((j) => j.prod);
      let a = 0, b2 = 0, ta = 1, tb = 1;
      const upd = () => setProg({ d: a + b2, t: ta + tb });
      const [pm, pp, hist] = await Promise.all([
        getPrices(s.server, [...mats], matCities, [1], { onProgress: (d, t) => { a = d; ta = t; upd(); } }),
        getPrices(s.server, prodIds, sellCities, [1], { onProgress: (d, t) => { b2 = d; tb = t; upd(); } }),
        getHistory(s.server, prodIds, sellCities, 1, 7, 24),
      ]);
      setData({ jobs, pm, pp, hist, f: { ...f }, when: new Date() });
    } catch (e) { setErr(e.message); } finally { setBusy(false); setProg(null); }
  }

  const rows = useMemo(() => {
    if (!data || !db) return [];
    const lim = Date.now() - 7 * 864e5;
    const volMap = new Map();
    for (const h of data.hist || []) {
      const key = h.id + '|' + h.city;
      let n = 0;
      for (const p of h.points) if (p.t.getTime() >= lim) n += p.count;
      volMap.set(key, (volMap.get(key) || 0) + Math.round(n / 7));
    }
    return data.jobs.map((j) => {
      let sellPrice, sellH, bestSellCity;
      if (data.f.sellCity === 'auto') {
        let bestNet = -Infinity;
        for (const c of ALL_CITIES) {
          const sp = data.pp.get(priceKey(j.prod, c, 1));
          const sv = s.sellMode === 'instant' ? sp?.bMax : sp?.sMin;
          if (sv > 0) {
            const net = s.sellMode === 'instant'
              ? sv * (1 - (s.premium ? s.taxPremium : s.taxFree))
              : sv * (1 - (s.premium ? s.taxPremium : s.taxFree) - s.setup);
            if (net > bestNet) { bestNet = net; sellPrice = sv; sellH = s.sellMode === 'instant' ? sp?.bMaxH : sp?.sMinH; bestSellCity = c; }
          }
        }
      } else {
        const sp = data.pp.get(priceKey(j.prod, data.f.sellCity, 1));
        sellPrice = s.sellMode === 'instant' ? sp?.bMax : sp?.sMin;
        sellH = s.sellMode === 'instant' ? sp?.bMaxH : sp?.sMinH;
        bestSellCity = data.f.sellCity;
      }

      let priceOf, bestMatCity;
      if (data.f.matCity === 'auto') {
        let bestCost = Infinity;
        for (const c of BUY_CITIES) {
          const pOf = (id) => data.pm.get(priceKey(id, c, 1))?.sMin;
          const { cost, missing } = craftMath({ recipe: db.recipes[j.base], ench: 0, priceOf: pOf, sellPrice: 0, s, cityBonus: data.f.bonus, focus: data.f.focus, sellMode: 'instant' });
          if (!missing.length && cost < bestCost) { bestCost = cost; bestMatCity = c; }
        }
        priceOf = (id) => data.pm.get(priceKey(id, bestMatCity || BUY_CITIES[0], 1))?.sMin;
      } else {
        priceOf = (id) => data.pm.get(priceKey(id, data.f.matCity, 1))?.sMin;
        bestMatCity = data.f.matCity;
      }

      const m = craftMath({ recipe: db.recipes[j.base], ench: 0, priceOf, sellPrice, s, cityBonus: data.f.bonus, focus: data.f.focus, sellMode: s.sellMode });
      const sc = bestSellCity || data.f.sellCity;
      const vol = sc ? (volMap.get(j.prod + '|' + sc) || 0) : 0;
      return { ...j, m, sellPrice, sellH, bestSellCity, bestMatCity, vol };
    }).filter((r) => {
      if (r.m.profit == null) return false;
      // Outlier: margem > 5000% (50×) só é removida quando a cidade de venda NÃO é Black Market
      // (BM tem preços escaralhados pelo jogo mesmo — são válidos)
      if (r.bestSellCity !== BM && r.m.margin > 50) return false;
      return true;
    });
  }, [data, s, db]);

  const columns = [
    { key: 'item', label: 'Item', value: (r) => r.prod, render: (r) => <ItemCell id={r.prod} onClick={() => setOpen(r.base)} sub={r.m.amount > 1 ? <span>{r.m.amount}× por craft</span> : null} /> },
    {
      key: 'cost', label: 'Custo efetivo', num: true, value: (r) => r.m.cost,
      render: (r) => <span className="stack">{r.bestMatCity && <CityTag city={r.bestMatCity} small />}<Money v={r.m.cost} /></span>,
    },
    {
      // mostra receita líquida total (já inclui recipe.a e desconta imposto) para ser comparável ao custo
      key: 'sell', label: 'Receita total', num: true, value: (r) => r.m.net,
      render: (r) => (
        <span className="stack">
          {r.bestSellCity && <CityTag city={r.bestSellCity} small />}
          <span>
            <Money v={r.m.net} />
            {r.m.amount > 1 && <span className="muted small"> ({r.m.amount}× <Money v={r.sellPrice} />)</span>}
            <Age h={r.sellH} />
          </span>
        </span>
      ),
    },
    { key: 'profit', label: 'Lucro', num: true, value: (r) => r.m.profit, render: (r) => <Money v={r.m.profit} sign /> },
    { key: 'margin', label: 'Margem', num: true, value: (r) => r.m.margin, render: (r) => <Pct v={r.m.margin} /> },
    { key: 'vol', label: 'Vol/dia (un.)', num: true, value: (r) => r.vol, render: (r) => r.vol > 0 ? (r.vol >= 1000 ? (r.vol / 1000).toFixed(1) + 'k' : String(r.vol)) : '—' },
  ];

  return (
    <section className="page">
      <header className="page-head">
        <h1>Cozinha &amp; Alquimia</h1>
        <p>Lucro de craftar comidas e poções — ingredientes mais baratos, melhor cidade de venda, imposto já descontado.</p>
      </header>
      <div className="panel filters">
        <div className="filters-grid">
          <Field label="Tipo">
            <select value={f.sub} onChange={(e) => set({ sub: e.target.value })}>
              <option value="">Comida e poções</option>
              {COOK_SUBS.map((x) => <option key={x} value={x}>{SUB_LABELS[x] || x}</option>)}
            </select>
          </Field>
          <Field label="Comprar ingredientes em">
            <select value={f.matCity} onChange={(e) => set({ matCity: e.target.value })}>
              <option value="auto">Automático (cidade mais barata)</option>
              {BUY_CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Vender em">
            <select value={f.sellCity} onChange={(e) => set({ sellCity: e.target.value })}>
              <option value="auto">Automático (melhor cidade)</option>
              {ALL_CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <div className="filters-grid two">
          <Field label="Tiers"><Chips options={[1, 2, 3, 4, 5, 6, 7, 8]} value={f.tiers} onChange={(v) => set({ tiers: v })} render={(t) => 'T' + t} /></Field>
        </div>
        <div className="row wrap gap end">
          <label className="check"><input type="checkbox" checked={f.bonus} onChange={(e) => set({ bonus: e.target.checked })} /> Cidade com bônus</label>
          <label className="check"><input type="checkbox" checked={f.focus} onChange={(e) => set({ focus: e.target.checked })} /> Usar foco</label>
          <Field label="Como vender">
            <Segmented value={s.sellMode} onChange={(v) => setS({ sellMode: v })} options={[['order', 'Ordem de venda'], ['instant', 'Venda direta']]} />
          </Field>
          <button type="button" className="btn primary" onClick={run} disabled={busy || !db || !f.tiers.length}>
            {busy ? 'Calculando…' : 'Calcular cozinha'}
          </button>
        </div>
      </div>
      {prog && <Progress done={prog.d} total={prog.t} />}
      {err && <Notice kind="error">{err}</Notice>}
      {data && <p className="result-meta">{rows.length} receitas com lucro · {data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}
      {data && <SortTable columns={columns} rows={rows} initialSort={{ key: 'profit', dir: -1 }} rowKey={(r) => r.prod}
        empty="Nenhuma receita com preço de ingredientes e produto. Tente outros tiers ou cidades." />}
      {!data && !busy && <p className="empty-state">Clique em <b>Calcular cozinha</b> para ver as receitas mais lucrativas.</p>}
      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
