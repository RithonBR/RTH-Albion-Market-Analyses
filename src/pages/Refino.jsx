import { useMemo, useState } from 'react';
import { getHistory, getPrices, priceKey, useAutoRefresh } from '../lib/api';
import { BUY_CITIES, RESOURCES } from '../lib/constants';
import { netInstant, netOrder, resId, returnRate, stationCost } from '../lib/calc';
import { useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, Chips, CityTag, Field, ItemCell, Money, Notice, Pct, Progress, Segmented, SortTable } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

const RAW_QTY = { 2: 1, 3: 2, 4: 2, 5: 3, 6: 4, 7: 5, 8: 5 };

export default function Refino() {
  const { s, set: setS } = useSettings();
  const { db } = useItems();
  const [f, setF] = usePersisted('refino', { res: RESOURCES.map((r) => r.id), tiers: [4, 5, 6, 7, 8], enchants: [0, 1], cityMode: 'auto', city: 'Martlock', sellCity: '', focus: false, n: 1000 });
  const set = (p) => setF((o) => ({ ...o, ...p }));
  const [data, setData] = useState(null);
  const [prog, setProg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  useAutoRefresh(run, !!data);
  const [open, setOpen] = useState(null);

  const plan = () => {
    const rows = [];
    for (const R of RESOURCES.filter((x) => f.res.includes(x.id))) {
      for (const t of f.tiers) for (const e of f.enchants) {
        if (e > 0 && (t < 4 || R.id === 'rock')) continue;
        const city = f.cityMode === 'auto' ? R.city : f.city;
        const recipeKey = e > 0 ? `T${t}_${R.ref}_LEVEL${e}` : `T${t}_${R.ref}`;
        const rec = db?.recipes[recipeKey]?.e?.[0];
        const lower = t >= 3 ? resId(R.ref, t - 1, t - 1 >= 4 ? e : 0) : null;
        rows.push({
          R, t, e, city, sellCity: f.sellCity === 'best' ? city : (f.sellCity || city), sellBest: f.sellCity === 'best',
          prod: resId(R.ref, t, e), raw: resId(R.raw, t, e), lower,
          qRaw: rec?.r?.find(([id]) => id.includes(R.raw))?.[1] ?? RAW_QTY[t], qLow: lower ? 1 : 0, focus: rec?.f ?? 0,
        });
      }
    }
    return rows;
  };

  async function run() {
    setErr(null); setBusy(true); setData(null);
    try {
      const rows = plan();
      if (!rows.length) throw new Error('Marque ao menos um recurso, tier e encantamento.');
      const ids = rows.flatMap((r) => [r.prod, r.raw, r.lower]);
      const baseCities = [...new Set(rows.flatMap((r) => [r.city, r.sellCity]))];
      const cities = f.sellCity === 'best' ? [...new Set([...baseCities, ...BUY_CITIES])] : baseCities;
      const prodIds = [...new Set(rows.map((r) => r.prod))];
      const sellCities = f.sellCity === 'best' ? BUY_CITIES : baseCities;
      const [map, hist] = await Promise.all([
        getPrices(s.server, ids, cities, [1], { onProgress: (d, t) => setProg({ d, t }) }),
        getHistory(s.server, prodIds, sellCities, 1, 7, 24),
      ]);
      setData({ rows, map, hist, when: new Date() });
    } catch (e) { setErr(e.message); } finally { setBusy(false); setProg(null); }
  }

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
    return data.rows.map((r) => {
      const g = (id, c) => data.map.get(priceKey(id, c, 1));
      const pr = g(r.raw, r.city), pl = r.lower ? g(r.lower, r.city) : null;
      const bonus = r.city === r.R.city ? s.rrRefine : 0;
      const rrNo = returnRate(s, { cityBonus: bonus }), rrFo = returnRate(s, { cityBonus: bonus, focus: true });
      const rr = f.focus ? rrFo : rrNo;
      const ok = pr?.sMin > 0 && (!r.lower || pl?.sMin > 0);
      const gross = ok ? pr.sMin * r.qRaw + (r.lower ? pl.sMin * r.qLow : 0) : null;
      const fee = stationCost(db?.values[r.prod] ?? 2 ** (r.t + r.e), s);
      let sell, sellH, bestSellCity;
      if (r.sellBest) {
        for (const c of BUY_CITIES) {
          const pc = g(r.prod, c);
          const sv = s.sellMode === 'instant' ? pc?.bMax : pc?.sMin;
          if (sv > 0 && (sell == null || sv > sell)) {
            sell = sv; sellH = s.sellMode === 'instant' ? pc?.bMaxH : pc?.sMinH; bestSellCity = c;
          }
        }
      } else {
        const ps = g(r.prod, r.sellCity);
        sell = s.sellMode === 'instant' ? ps?.bMax : ps?.sMin;
        sellH = s.sellMode === 'instant' ? ps?.bMaxH : ps?.sMinH;
      }
      const net = sell > 0 ? (s.sellMode === 'instant' ? netInstant(sell, s) : netOrder(sell, s)) : null;
      const cost = gross != null ? gross * (1 - rr) + fee : null;
      const profit = cost != null && net != null ? net - cost : null;
      const perFocus = gross != null && r.focus ? (gross * (rrFo - rrNo)) / r.focus : null;
      const ages = [pr?.sMinH, pl?.sMinH, sellH].filter((h) => h != null);
      const sc = bestSellCity || r.sellCity;
      const vol = sc ? (volMap.get(r.prod + '|' + sc) || 0) : 0;
      return { ...r, pr, pl, sell, sellH, bestSellCity, cost, net, profit, margin: profit != null ? profit / cost : null, rr, perFocus, maxAge: ages.length ? Math.max(...ages) : null, bonus: bonus > 0, vol };
    });
  }, [data, s, f.focus, db]);

  const columns = [
    { key: 'item', label: 'Refinado', value: (r) => r.prod, render: (r) => <ItemCell id={r.prod} onClick={() => setOpen(r.prod)} /> },
    { key: 'city', label: 'Refinar em', value: (r) => r.city, render: (r) => <span className="stack"><CityTag city={r.city} small />{r.bonus && <small className="pos">+bônus</small>}</span> },
    { key: 'raw', label: 'Bruto', num: true, value: (r) => r.pr?.sMin, render: (r) => <>{r.qRaw} × <Money v={r.pr?.sMin || null} /></> },
    { key: 'lower', label: 'Tier abaixo', num: true, value: (r) => r.pl?.sMin, render: (r) => (r.lower ? <>1 × <Money v={r.pl?.sMin || null} /></> : <span className="muted">—</span>) },
    { key: 'cost', label: 'Custo por unid.', num: true, value: (r) => r.cost, render: (r) => <Money v={r.cost} /> },
    { key: 'sell', label: 'Venda', num: true, value: (r) => r.sell, render: (r) => <span className="stack">{r.bestSellCity && <CityTag city={r.bestSellCity} small />}<span><Money v={r.sell || null} />{r.sell > 0 && <Age h={r.sellH} />}</span></span> },
    { key: 'profit', label: 'Lucro por unid.', num: true, value: (r) => r.profit, render: (r) => <Money v={r.profit} sign /> },
    { key: 'margin', label: 'Margem', num: true, value: (r) => r.margin, render: (r) => <Pct v={r.margin} /> },
    { key: 'vol', label: 'Vol/dia', num: true, value: (r) => r.vol, render: (r) => r.vol > 0 ? (r.vol >= 1000 ? (r.vol / 1000).toFixed(1) + 'k' : String(r.vol)) : '—' },
    { key: 'total', label: `Lucro em ${Number(f.n).toLocaleString('pt-BR')} un.`, num: true, value: (r) => (r.profit != null ? r.profit * f.n : null), render: (r) => <Money v={r.profit != null ? r.profit * f.n : null} sign /> },
    { key: 'pf', label: 'Silver por foco', num: true, value: (r) => r.perFocus, render: (r) => (r.perFocus != null ? r.perFocus.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—') },
  ];

  return (
    <section className="page">
      <header className="page-head">
        <h1>Refino</h1>
        <p>Bruto + refinado do tier abaixo, comprados na cidade de refino. A cidade especialista dá +{(s.rrRefine * 100).toFixed(0)}% de bônus de produção.</p>
      </header>
      <div className="panel filters">
        <div className="filters-grid two">
          <Field label="Recursos">
            <Chips options={RESOURCES.map((r) => r.id)} value={f.res} onChange={(v) => set({ res: v })} render={(id) => RESOURCES.find((r) => r.id === id).label} />
          </Field>
          <Field label="Tiers"><Chips options={[2, 3, 4, 5, 6, 7, 8]} value={f.tiers} onChange={(v) => set({ tiers: v })} render={(t) => 'T' + t} /></Field>
        </div>
        <div className="filters-grid">
          <Field label="Encantamento"><Chips options={[0, 1, 2, 3, 4]} value={f.enchants} onChange={(v) => set({ enchants: v })} render={(e) => '.' + e} /></Field>
          <Field label="Refinar em">
            <select value={f.cityMode === 'auto' ? 'auto' : f.city} onChange={(e) => (e.target.value === 'auto' ? set({ cityMode: 'auto' }) : set({ cityMode: 'fixed', city: e.target.value }))}>
              <option value="auto">Cidade especialista de cada recurso</option>
              {BUY_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Vender em">
            <select value={f.sellCity} onChange={(e) => set({ sellCity: e.target.value })}>
              <option value="">Mesma cidade do refino</option>
              <option value="best">Melhor preço de venda</option>
              {BUY_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Quantidade a refinar"><input type="number" min="1" step="100" value={f.n} onChange={(e) => set({ n: +e.target.value || 1 })} /></Field>
        </div>
        <div className="row wrap gap end">
          <Field label="Como vender">
            <Segmented value={s.sellMode} onChange={(v) => setS({ sellMode: v })} options={[['order', 'Ordem de venda'], ['instant', 'Venda direta']]} />
          </Field>
          <label className="check"><input type="checkbox" checked={f.focus} onChange={(e) => set({ focus: e.target.checked })} /> Usar foco</label>
          <button type="button" className="btn primary" onClick={run} disabled={busy || !db}>{busy ? 'Buscando…' : 'Calcular refino'}</button>
        </div>
      </div>
      {prog && <Progress done={prog.d} total={prog.t} />}
      {err && <Notice kind="error">{err}</Notice>}
      {data && <p className="result-meta">Retorno de recursos: {(returnRate(s, { cityBonus: s.rrRefine, focus: f.focus }) * 100).toFixed(1)}% na cidade especialista, {(returnRate(s, { focus: f.focus }) * 100).toFixed(1)}% nas outras · {data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}
      {data && <SortTable columns={columns} rows={rows} initialSort={{ key: 'margin', dir: -1 }} rowKey={(r) => r.prod + r.city} />}
      {!data && !busy && <p className="empty-state">Clique em <b>Calcular refino</b> para comparar todos os recursos de uma vez.</p>}
      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
