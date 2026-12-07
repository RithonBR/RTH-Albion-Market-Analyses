import { useEffect, useMemo, useState } from 'react';
import { getHistory, getPrices, priceKey, useAutoRefresh } from '../lib/api';
import { ALL_CITIES, BUY_CITIES, RESOURCES } from '../lib/constants';
import { netInstant, netOrder, resId, returnRate, stationCost, taxOf } from '../lib/calc';
import { useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, Chips, CityTag, Field, ItemCell, Money, Notice, Pct, Progress, Segmented, SortTable } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

const RAW_QTY = { 2: 1, 3: 2, 4: 2, 5: 3, 6: 4, 7: 5, 8: 5 };

export default function Refino() {
  const [tab, setTab] = usePersisted('refino-aba', 'ranking');
  const [pick, setPick] = usePersisted('refino-pick', { res: 'wood', t: 5, e: 0 });
  return (
    <section className="page">
      <header className="page-head">
        <h1>Refino</h1>
        <p>Bruto + refinado do tier abaixo, comprados na cidade de refino.</p>
      </header>
      <Segmented value={tab} onChange={setTab} options={[['ranking', 'Ranking de Refino'], ['calc', 'Calculadora']]} />
      {tab === 'ranking' && <RefinoRanking onOpen={(res, t, e) => { setPick({ res, t, e }); setTab('calc'); }} />}
      {tab === 'calc' && <RefinoCalc pick={pick} setPick={setPick} />}
    </section>
  );
}

function RefinoRanking({ onOpen }) {
  const { s, set: setS } = useSettings();
  const { db } = useItems();
  const [f, setF] = usePersisted('refino', { res: RESOURCES.map((r) => r.id), tiers: [4, 5, 6, 7, 8], enchants: [0, 1], cityMode: 'auto', city: 'Martlock', sellCity: '', focus: false, n: 1000 });
  const set = (p) => setF((o) => ({ ...o, ...p }));
  const [data, setData] = useState(null);
  const [prog, setProg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  useAutoRefresh(run, !!data);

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
      const sellBaseCities = [...new Set(rows.map((r) => r.sellCity).filter(Boolean))];
      const sellCities = f.sellCity === 'best' ? BUY_CITIES : sellBaseCities;
      // Sempre busca materiais em todas as cidades para encontrar a mais barata
      const cities = [...new Set([...BUY_CITIES, ...sellCities])];
      const prodIds = [...new Set(rows.map((r) => r.prod))];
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
      const bonus = r.city === r.R.city ? s.rrRefine : 0;
      const rrNo = returnRate(s, { cityBonus: bonus }), rrFo = returnRate(s, { cityBonus: bonus, focus: true });
      const rr = f.focus ? rrFo : rrNo;
      // Encontra a cidade mais barata para cada material
      let cheapRawCity = null, cheapRawPrice = null;
      for (const c of BUY_CITIES) {
        const p = data.map.get(priceKey(r.raw, c, 1))?.sMin;
        if (p > 0 && (cheapRawPrice == null || p < cheapRawPrice)) { cheapRawPrice = p; cheapRawCity = c; }
      }
      let cheapLowCity = null, cheapLowPrice = null;
      if (r.lower) {
        for (const c of BUY_CITIES) {
          const p = data.map.get(priceKey(r.lower, c, 1))?.sMin;
          if (p > 0 && (cheapLowPrice == null || p < cheapLowPrice)) { cheapLowPrice = p; cheapLowCity = c; }
        }
      }
      const pr = g(r.raw, r.city), pl = r.lower ? g(r.lower, r.city) : null;
      const ok = cheapRawPrice > 0 && (!r.lower || cheapLowPrice > 0);
      const gross = ok ? cheapRawPrice * r.qRaw + (r.lower ? cheapLowPrice : 0) : null;
      const fee = stationCost(db?.values[r.prod] ?? 2 ** (r.t + r.e), s);
      let sell, sellH, bestSellCity;
      if (r.sellBest) {
        for (const c of BUY_CITIES) {
          const pc = g(r.prod, c);
          const sv = s.sellMode === 'instant' ? pc?.bMax : pc?.sMin;
          if (sv > 0 && (sell == null || sv > sell)) { sell = sv; sellH = s.sellMode === 'instant' ? pc?.bMaxH : pc?.sMinH; bestSellCity = c; }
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
      const rawLive = g(r.raw, cheapRawCity || r.city);
      const lowLive = r.lower ? g(r.lower, cheapLowCity || r.city) : null;
      const ages = [rawLive?.sMinH, lowLive?.sMinH, sellH].filter((h) => h != null);
      const sc = bestSellCity || r.sellCity;
      const vol = sc ? (volMap.get(r.prod + '|' + sc) || 0) : 0;
      return { ...r, pr, pl, cheapRawPrice, cheapRawCity, cheapLowPrice, cheapLowCity, rawLive, lowLive, sell, sellH, bestSellCity, cost, net, profit, margin: profit != null ? profit / cost : null, rr, perFocus, maxAge: ages.length ? Math.max(...ages) : null, bonus: bonus > 0, vol };
    });
  }, [data, s, f.focus, db]);

  const columns = [
    { key: 'item', label: 'Refinado', value: (r) => r.prod, render: (r) => <ItemCell id={r.prod} onClick={() => onOpen(r.R.id, r.t, r.e)} /> },
    { key: 'city', label: 'Refinar em', value: (r) => r.city, render: (r) => <span className="stack"><CityTag city={r.city} small />{r.bonus && <small className="pos">+bônus</small>}</span> },
    { key: 'raw', label: 'Bruto', num: true, value: (r) => r.cheapRawPrice,
      render: (r) => <span className="stack">{r.cheapRawCity && <CityTag city={r.cheapRawCity} small />}<span>{r.qRaw} × <Money v={r.cheapRawPrice || null} /></span></span> },
    { key: 'lower', label: 'Tier abaixo', num: true, value: (r) => r.cheapLowPrice,
      render: (r) => r.lower ? <span className="stack">{r.cheapLowCity && <CityTag city={r.cheapLowCity} small />}<span>1 × <Money v={r.cheapLowPrice || null} /></span></span> : <span className="muted">—</span> },
    { key: 'cost', label: 'Custo por unid.', num: true, value: (r) => r.cost, render: (r) => <Money v={r.cost} /> },
    { key: 'sell', label: 'Venda', num: true, value: (r) => r.sell, render: (r) => <span className="stack">{r.bestSellCity && <CityTag city={r.bestSellCity} small />}<span><Money v={r.sell || null} />{r.sell > 0 && <Age h={r.sellH} />}</span></span> },
    { key: 'profit', label: 'Lucro por unid.', num: true, value: (r) => r.profit, render: (r) => <Money v={r.profit} sign /> },
    { key: 'margin', label: 'Margem', num: true, value: (r) => r.margin, render: (r) => <Pct v={r.margin} /> },
    { key: 'vol', label: 'Vol/dia', num: true, value: (r) => r.vol, render: (r) => r.vol > 0 ? (r.vol >= 1000 ? (r.vol / 1000).toFixed(1) + 'k' : String(r.vol)) : '—' },
    { key: 'total', label: `Lucro em ${Number(f.n).toLocaleString('pt-BR')} un.`, num: true, value: (r) => (r.profit != null ? r.profit * f.n : null), render: (r) => <Money v={r.profit != null ? r.profit * f.n : null} sign /> },
    { key: 'pf', label: 'Silver por foco', num: true, value: (r) => r.perFocus, render: (r) => (r.perFocus != null ? r.perFocus.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—') },
  ];

  return (
    <>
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
      {data && <p className="result-meta">Retorno: {(returnRate(s, { cityBonus: s.rrRefine, focus: f.focus }) * 100).toFixed(1)}% na cidade especialista, {(returnRate(s, { focus: f.focus }) * 100).toFixed(1)}% nas outras · {data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}
      {data && <SortTable columns={columns} rows={rows} initialSort={{ key: 'margin', dir: -1 }} rowKey={(r) => r.prod + r.city} />}
      {data && <p className="result-meta muted small">Clique num item para abrir na calculadora.</p>}
      {!data && !busy && <p className="empty-state">Clique em <b>Calcular refino</b> para comparar todos os recursos de uma vez.</p>}
    </>
  );
}

const RCALC_DEF = { matCity: 'auto', sellCity: 'auto', focus: false, n: 10, bonus: 0 };

function RefinoCalc({ pick, setPick }) {
  const { s, set: setS } = useSettings();
  const { db } = useItems();
  const [_o, setO] = usePersisted('refino-calc', RCALC_DEF);
  const o = { ...RCALC_DEF, ..._o };
  const set = (p) => setO((x) => ({ ...RCALC_DEF, ...x, ...p }));
  const [prices, setPrices] = useState(null);
  const [override, setOverride] = useState({});
  const [collected, setCollected] = useState({});
  const [err, setErr] = useState(null);
  const [modal, setModal] = useState(null);

  const R = RESOURCES.find((r) => r.id === pick.res) || RESOURCES[0];
  const t = Math.max(2, Math.min(8, pick.t));
  const canEnchant = t >= 4 && R.id !== 'rock';
  const e = canEnchant ? pick.e : 0;
  const prodId = resId(R.ref, t, e);
  const rawId = resId(R.raw, t, e);
  const lowerId = t >= 3 ? resId(R.ref, t - 1, t - 1 >= 4 ? e : 0) : null;
  const recipeKey = e > 0 ? `T${t}_${R.ref}_LEVEL${e}` : `T${t}_${R.ref}`;
  const rec = db?.recipes[recipeKey]?.e?.[0];
  const qRaw = rec?.r?.find(([id]) => id.includes(R.raw))?.[1] ?? RAW_QTY[t];
  const focusPerCraft = rec?.f ?? 0;

  useEffect(() => {
    let off = false;
    setErr(null); setPrices(null); setOverride({}); setCollected({});
    const matIds = [rawId, lowerId].filter(Boolean);
    Promise.all([getPrices(s.server, matIds, BUY_CITIES, [1]), getPrices(s.server, [prodId], ALL_CITIES, [1])])
      .then(([m, p]) => !off && setPrices({ m, p }))
      .catch((ex) => !off && setErr(ex.message));
    return () => { off = true; };
  }, [rawId, lowerId, prodId, s.server]); // eslint-disable-line react-hooks/exhaustive-deps
  useAutoRefresh(() => {
    setErr(null); setPrices(null);
    const matIds = [rawId, lowerId].filter(Boolean);
    Promise.all([getPrices(s.server, matIds, BUY_CITIES, [1]), getPrices(s.server, [prodId], ALL_CITIES, [1])])
      .then(([m, p]) => setPrices({ m, p }))
      .catch((ex) => setErr(ex.message));
  }, !!prices);

  const autoMatCity = useMemo(() => {
    if (!prices) return null;
    let best = null, bestCost = Infinity;
    for (const c of BUY_CITIES) {
      const rawP = prices.m.get(priceKey(rawId, c, 1))?.sMin;
      const lowP = lowerId ? prices.m.get(priceKey(lowerId, c, 1))?.sMin : 0;
      if (rawP > 0 && (!lowerId || lowP > 0)) { const g = rawP * qRaw + (lowerId ? lowP : 0); if (g < bestCost) { bestCost = g; best = c; } }
    }
    return best;
  }, [prices, rawId, lowerId, qRaw]);

  const autoSellCity = useMemo(() => {
    if (!prices) return null;
    let best = null, bestNet = -Infinity;
    for (const c of ALL_CITIES) {
      const p = prices.p.get(priceKey(prodId, c, 1));
      const sp = s.sellMode === 'instant' ? p?.bMax : p?.sMin;
      if (sp > 0) { const n2 = s.sellMode === 'instant' ? netInstant(sp, s) : netOrder(sp, s); if (n2 > bestNet) { bestNet = n2; best = c; } }
    }
    return best;
  }, [prices, prodId, s]);

  const isMulti = o.matCity === 'multi';
  const matCity = isMulti ? null : (o.matCity === 'auto' ? (autoMatCity || BUY_CITIES[0]) : o.matCity);
  const sellCity = o.sellCity === 'auto' ? (autoSellCity || ALL_CITIES[0]) : o.sellCity;

  // Em modo multi: encontra a cidade mais barata por material
  const cheapOf = useMemo(() => {
    if (!prices) return () => ({ city: null, price: null, live: null });
    return (id) => {
      let bestCity = null, bestPrice = null;
      for (const c of BUY_CITIES) {
        const p = prices.m.get(priceKey(id, c, 1))?.sMin;
        if (p > 0 && (bestPrice == null || p < bestPrice)) { bestPrice = p; bestCity = c; }
      }
      return { city: bestCity, price: bestPrice, live: bestCity ? prices.m.get(priceKey(id, bestCity, 1)) : null };
    };
  }, [prices]);

  const rawBest = isMulti ? cheapOf(rawId) : null;
  const lowBest = isMulti && lowerId ? cheapOf(lowerId) : null;
  const cityBonus = o.bonus > 0 ? o.bonus / 100 : (!isMulti && matCity === R.city ? s.rrRefine : 0);
  const rrNo = returnRate(s, { cityBonus, focus: false });
  const rrFo = returnRate(s, { cityBonus, focus: true });
  const rr = o.focus ? rrFo : rrNo;

  const rawLive = isMulti ? rawBest?.live : prices?.m.get(priceKey(rawId, matCity, 1));
  const lowLive = lowerId ? (isMulti ? lowBest?.live : prices?.m.get(priceKey(lowerId, matCity, 1))) : null;
  const sellLive = prices?.p.get(priceKey(prodId, sellCity, 1));
  const rawPrice = override[rawId] ?? (isMulti ? rawBest?.price : rawLive?.sMin);
  const lowPrice = lowerId ? (override[lowerId] ?? (isMulti ? lowBest?.price : lowLive?.sMin)) : null;
  const sellPrice = override[prodId] ?? (s.sellMode === 'instant' ? sellLive?.bMax : sellLive?.sMin);
  const toggleCollected = (id) => setCollected((c) => { if (c[id]) { const { [id]: _, ...rest } = c; return rest; } return { ...c, [id]: true }; });
  const rawCalcP = collected[rawId] ? 0 : rawPrice;
  const lowCalcP = lowerId ? (collected[lowerId] ? 0 : lowPrice) : null;
  const gross = (rawPrice > 0 || collected[rawId]) && (!lowerId || lowPrice > 0 || collected[lowerId])
    ? rawCalcP * qRaw + (lowerId ? lowCalcP : 0) : null;
  const itemValue = db?.values?.[prodId] ?? db?.values?.[prodId.split('@')[0]] ?? 2 ** (t + e);
  const fee = stationCost(itemValue, s);
  const cost = gross != null ? gross * (1 - rr) + fee : null;
  const net = sellPrice > 0 ? (s.sellMode === 'instant' ? netInstant(sellPrice, s) : netOrder(sellPrice, s)) : null;
  const profit = cost != null && net != null ? net - cost : null;
  const margin = profit != null && cost > 0 ? profit / cost : null;
  const perFocus = gross != null && focusPerCraft > 0 ? (gross * (rrFo - rrNo)) / focusPerCraft : null;
  const n = Math.max(1, o.n || 1);
  const mats = [
    { id: rawId, qty: qRaw, price: rawPrice, live: rawLive, cheapCity: rawBest?.city },
    ...(lowerId ? [{ id: lowerId, qty: 1, price: lowPrice, live: lowLive, cheapCity: lowBest?.city }] : []),
  ];
  const missing = mats.filter((m) => !(m.price > 0) && !collected[m.id]).map((m) => m.id);

  return (
    <div className="craft-calc refino-calc">
      <div className="panel">
        <div className="calc-top">
          <ItemCell id={prodId} onClick={() => setModal(prodId)} />
          <div className="calc-controls grow">
            <Field label="Recurso">
              <select value={pick.res} onChange={(ev) => setPick({ res: ev.target.value, t: pick.t, e: 0 })}>
                {RESOURCES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </Field>
            <Field label="Tier">
              <Segmented value={String(t)} onChange={(v) => setPick({ ...pick, t: +v })} options={[2,3,4,5,6,7,8].map((x) => [String(x), 'T'+x])} />
            </Field>
            {canEnchant && (
              <Field label="Encantamento">
                <Segmented value={String(e)} onChange={(v) => setPick({ ...pick, e: +v })} options={[['0','.0'],['1','.1'],['2','.2'],['3','.3'],['4','.4']]} />
              </Field>
            )}
          </div>
        </div>
        <div className="calc-route">
          <div className="route-leg">
            <span className="muted small">Comprar materiais em</span>
            <select value={o.matCity} onChange={(ev) => set({ matCity: ev.target.value })}>
              <option value="auto">Automático{autoMatCity ? ` — ${autoMatCity}` : ''}</option>
              <option value="multi">Multi-Cidades (menor preço por material)</option>
              {BUY_CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <span className="route-arr" aria-hidden="true">→</span>
          <div className="route-leg">
            <span className="muted small">Vender em</span>
            <select value={o.sellCity} onChange={(ev) => set({ sellCity: ev.target.value })}>
              <option value="auto">Automático{autoSellCity ? ` — ${autoSellCity}` : ''}</option>
              {ALL_CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div className="calc-controls">
          <Field label="Quantidade"><input type="number" min="1" className="n-input" value={o.n} onChange={(ev) => set({ n: +ev.target.value || 1 })} /></Field>
          <Field label="Como vender">
            <Segmented value={s.sellMode} onChange={(v) => setS({ sellMode: v })} options={[['order','Ordem'],['instant','Direto']]} />
          </Field>
          <Field label="Bônus (%)">
            <input type="number" min="0" max="300" step="0.1" className="n-input" value={o.bonus}
              onChange={(ev) => set({ bonus: +ev.target.value || 0 })}
              title="Bônus de retorno da cidade ou evento (ex.: 47.9 para bônus padrão da cidade especialista)" />
          </Field>
          <label className="check"><input type="checkbox" checked={o.focus} onChange={(ev) => set({ focus: ev.target.checked })} /> Foco</label>
          {!isMulti && matCity === R.city && o.bonus === 0 && <span className="tag-ok small">+bônus {R.city} (auto)</span>}
          {isMulti && o.bonus === 0 && <span className="muted small">Multi: bônus não detectado — use o campo Bônus</span>}
        </div>
      </div>

      {err && <Notice kind="error">{err}</Notice>}

      <div className="calc-grid">
        <div className="panel">
          <h3>Materiais por refinamento</h3>
          <div className="table-wrap">
            <table className="data compact">
              <thead><tr><th>Material</th><th className="num">Qtd/refino</th><th className="num">Preço{isMulti ? ' (melhor cidade)' : ` em ${matCity}`}</th><th className="num">Subtotal/refino</th><th className="num">Comprar ({n}×)</th><th className="num">Custo ({n}×)</th><th className="col-collect" title="Marcar como já coletado">Coletou</th></tr></thead>
              <tbody>
                {mats.map((x) => {
                  const isCol = !!collected[x.id];
                  const buyQty = x.qty * n;
                  const buyCost = isCol ? 0 : (x.price > 0 ? buyQty * x.price : null);
                  return (
                    <tr key={x.id} className={isCol ? 'row-collected' : ''}>
                      <td><ItemCell id={x.id} onClick={() => setModal(x.id)} /></td>
                      <td className="num">{x.qty}</td>
                      <td className="num">
                        <span className="stack" style={{ alignItems: 'flex-end' }}>
                          {isMulti && x.cheapCity && <CityTag city={x.cheapCity} small />}
                          <span>
                            <input className="price-in" type="number" min="0" value={override[x.id] ?? x.live?.sMin ?? ''} placeholder="sem preço"
                              onChange={(ev) => setOverride((v) => ({ ...v, [x.id]: ev.target.value === '' ? undefined : +ev.target.value }))} aria-label={'Preço de ' + x.id} />
                            {x.live?.sMin > 0 && override[x.id] == null && <Age h={x.live.sMinH} />}
                          </span>
                        </span>
                      </td>
                      <td className="num"><Money v={isCol ? 0 : (x.price > 0 ? x.price * x.qty : null)} /></td>
                      <td className="num">{buyQty.toLocaleString('pt-BR')}</td>
                      <td className="num"><Money v={buyCost} /></td>
                      <td className="col-collect"><input type="checkbox" checked={isCol} onChange={() => toggleCollected(x.id)} /></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="total-row">
                  <td colSpan="3"><strong>Total por refinamento</strong></td>
                  <td className="num"><strong><Money v={gross} /></strong></td>
                  <td />
                  <td className="num"><strong><Money v={cost != null ? cost * n : null} /></strong></td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="muted small">"Comprar (N×)" é a quantidade bruta; o retorno de {(rr * 100).toFixed(1)}% já está descontado no Custo efetivo à direita.</p>
        </div>

        <div className="panel result-card">
          <div className="big-result">
            <span>Lucro por refinamento</span>
            <strong className={profit > 0 ? 'pos' : profit < 0 ? 'neg' : ''}><Money v={profit} sign /></strong>
            <div className="result-sub">
              <span className="muted">Margem <Pct v={margin} /></span>
              <span className="muted">{n} refinamentos = <Money v={profit != null ? profit * n : null} sign /></span>
            </div>
          </div>
          <dl className="kv">
            <dt>Custo dos materiais</dt><dd><Money v={gross} /></dd>
            <dt>Retorno de recursos</dt><dd>{(rr * 100).toFixed(1)}%</dd>
            <dt>Taxa da estação</dt><dd><Money v={fee} /></dd>
            <dt>Custo efetivo</dt><dd><Money v={cost} /></dd>
            <dt>Preço de venda em {sellCity}</dt>
            <dd>
              <input className="price-in" type="number" min="0" value={override[prodId] ?? sellPrice ?? ''} placeholder="sem preço"
                onChange={(ev) => setOverride((v) => ({ ...v, [prodId]: ev.target.value === '' ? undefined : +ev.target.value }))} aria-label="Preço de venda" />
            </dd>
            <dt>Receita líquida</dt><dd><Money v={net} /></dd>
          </dl>
          <dl className="kv small kv-sep">
            <dt>Foco por refinamento</dt><dd>{focusPerCraft.toLocaleString('pt-BR')}</dd>
            <dt>Foco para {n} refinamentos</dt><dd>{(focusPerCraft * n).toLocaleString('pt-BR')}</dd>
            <dt>Silver por ponto de foco</dt><dd>{perFocus != null ? perFocus.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—'}</dd>
          </dl>
          {missing.length > 0 && <Notice>Sem preço em {matCity} para: {missing.join(', ')}. Digite manualmente.</Notice>}
          <p className="muted small">Imposto {(taxOf(s) * 100).toLocaleString('pt-BR')}% {s.premium ? '(premium)' : '(sem premium)'}{s.sellMode === 'order' ? ` + setup ${(s.setup * 100).toLocaleString('pt-BR')}%` : ''}.</p>
        </div>
      </div>

      <div className="panel">
        <h3>Onde vender</h3>
        <div className="city-prices">
          {ALL_CITIES.map((c) => {
            const p = prices?.p.get(priceKey(prodId, c, 1));
            return (
              <button type="button" key={c} className={'city-price' + (c === sellCity ? ' on' : '')} onClick={() => set({ sellCity: c })}>
                <CityTag city={c} />
                <span><small>venda</small> <Money v={p?.sMin || null} /></span>
                <span><small>compra</small> <Money v={p?.bMax || null} /></span>
                {p && (p.sMin > 0 || p.bMax > 0) && <Age h={Math.min(p.sMin ? p.sMinH : Infinity, p.bMax ? p.bMaxH : Infinity)} />}
              </button>
            );
          })}
        </div>
      </div>
      {modal && <ItemModal id={modal} onClose={() => setModal(null)} />}
    </div>
  );
}
