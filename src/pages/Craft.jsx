import { useEffect, useMemo, useState } from 'react';
import { getHistory, getPrices, priceKey, useAutoRefresh } from '../lib/api';
import { ALL_CITIES, BUY_CITIES, GROUPS, SUB_LABELS } from '../lib/constants';
import { netInstant, netOrder, returnRate, stationCost, taxOf } from '../lib/calc';
import { idsOfGroup, itemValueOf, subsOfGroup, useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, Chips, CityTag, Field, ItemCell, ItemSearch, Money, Notice, Pct, Progress, Segmented, SortTable } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';


const REFINE_CATS = ['wood', 'ore', 'hide', 'fiber', 'rock'];

// ID de mercado: recursos "_LEVELn" sem @ ganham "@n"
export const marketId = (x) => { const m = /_LEVEL(\d)$/.exec(x); return m ? `${x}@${m[1]}` : x; };
export const productId = (base, e) => marketId(e > 0 ? `${base}@${e}` : base);

/** contas de um craft (por 1 craft) */
export function craftMath({ recipe, ench, priceOf, sellPrice, s, cityBonus, focus, sellMode, collected = {} }) {
  const step = recipe.e[ench];
  const refine = REFINE_CATS.includes(recipe.c);
  const bonus = typeof cityBonus === 'number' ? cityBonus : (cityBonus ? (refine ? s.rrRefine : s.rrCraft) : 0);
  const rrNo = returnRate(s, { cityBonus: bonus, focus: false });
  const rrFo = returnRate(s, { cityBonus: bonus, focus: true });
  let ret = 0, noRet = 0, missing = [];
  const mats = step.r.map(([rid, n, nr]) => {
    const id = marketId(rid);
    const p = priceOf(id);
    const isCollected = !!collected[id];
    if (!(p > 0) && !isCollected) missing.push(id);
    const ep = isCollected ? 0 : (p || 0);
    if (nr) noRet += ep * n; else ret += ep * n;
    return { id, n, noReturn: !!nr, price: p, isCollected };
  });
  const fee = stationCost(itemValueOf(step.r.map(([rid, n]) => [marketId(rid), n])), s);
  const net = sellPrice > 0 ? (sellMode === 'instant' ? netInstant(sellPrice, s) : netOrder(sellPrice, s)) * recipe.a : null;
  const costNo = ret * (1 - rrNo) + noRet + fee;
  const costFo = ret * (1 - rrFo) + noRet + fee;
  const cost = focus ? costFo : costNo;
  const profit = net != null && !missing.length ? net - cost : null;
  const perFocus = net != null && !missing.length && step.f ? (costNo - costFo) / step.f : null;
  return { mats, rr: focus ? rrFo : rrNo, ret, noRet, fee, net, cost, profit, margin: profit != null ? profit / cost : null, focus: step.f, perFocus, missing, amount: recipe.a };
}

export default function Craft() {
  const [tab, setTab] = usePersisted('craft-aba', 'rank');
  const [pick, setPick] = usePersisted('craft-item', { id: 'T4_MAIN_SWORD', e: 0 });
  return (
    <section className="page">
      <header className="page-head">
        <h1>Craft</h1>
        <p>Receitas de todos os itens do jogo, com retorno de recursos, foco e taxa da estação.</p>
      </header>
      <Segmented value={tab} onChange={setTab} options={[['rank', 'Ranking por categoria'], ['calc', 'Calculadora']]} />
      {tab === 'rank' && <Ranking onOpen={(id, e) => { setPick({ id, e }); setTab('calc'); }} />}
      {tab === 'calc' && <Calculator pick={pick} setPick={setPick} />}
    </section>
  );
}

const CALC_DEF = { n: 10, matCity: 'auto', sellCity: 'auto', bonus: 0, focus: false };

function Calculator({ pick, setPick }) {
  const { s, set: setS } = useSettings();
  const { db } = useItems();
  const [_o, setO] = usePersisted('craft-calc', CALC_DEF);
  // migra bonus boolean legado → número
  const o = { ...CALC_DEF, ..._o, bonus: typeof _o?.bonus === 'boolean' ? (_o.bonus ? Math.round(s.rrCraft * 100) : 0) : (_o?.bonus ?? 0) };
  const set = (p) => setO((x) => ({ ...CALC_DEF, ...x, ...p }));
  const [prices, setPrices] = useState(null);
  const [override, setOverride] = useState({});
  const [collected, setCollected] = useState({});
  const [err, setErr] = useState(null);
  const [modal, setModal] = useState(null);
  const recipe = db?.recipes[pick.id];
  const ench = recipe?.e[pick.e] ? pick.e : 0;
  const prod = productId(pick.id, ench);

  useEffect(() => {
    if (!recipe) return;
    let off = false;
    setErr(null); setPrices(null); setOverride({}); setCollected({});
    const mats = recipe.e[ench].r.map(([rid]) => marketId(rid));
    Promise.all([getPrices(s.server, mats, BUY_CITIES, [1]), getPrices(s.server, [prod], ALL_CITIES, [1])])
      .then(([m, p]) => !off && setPrices({ m, p }))
      .catch((e) => !off && setErr(e.message));
    return () => { off = true; };
  }, [pick.id, ench, s.server, recipe]); // eslint-disable-line react-hooks/exhaustive-deps
  useAutoRefresh(() => {
    if (!recipe) return;
    setErr(null); setPrices(null);
    const mats = recipe.e[ench].r.map(([rid]) => marketId(rid));
    Promise.all([getPrices(s.server, mats, BUY_CITIES, [1]), getPrices(s.server, [prod], ALL_CITIES, [1])])
      .then(([m, p]) => setPrices({ m, p }))
      .catch((e) => setErr(e.message));
  }, !!prices);

  // cidade de compra ótima: mínimo custo total de materiais entre todas as cidades
  const autoMatCity = useMemo(() => {
    if (!prices || !recipe) return null;
    let best = null, bestCost = Infinity;
    for (const c of BUY_CITIES) {
      const pOf = (id) => prices.m.get(priceKey(id, c, 1))?.sMin;
      const { cost, missing } = craftMath({ recipe, ench, priceOf: pOf, sellPrice: 0, s, cityBonus: o.bonus / 100, focus: o.focus, sellMode: 'instant' });
      if (!missing.length && cost < bestCost) { bestCost = cost; best = c; }
    }
    return best;
  }, [prices, recipe, ench, s, o.bonus, o.focus]);

  // cidade de venda ótima: máxima receita líquida
  const autoSellCity = useMemo(() => {
    if (!prices) return null;
    let best = null, bestNet = -Infinity;
    for (const c of ALL_CITIES) {
      const p = prices.p.get(priceKey(prod, c, 1));
      const sp2 = s.sellMode === 'instant' ? p?.bMax : p?.sMin;
      if (sp2 > 0) {
        const net = s.sellMode === 'instant' ? netInstant(sp2, s) : netOrder(sp2, s);
        if (net > bestNet) { bestNet = net; best = c; }
      }
    }
    return best;
  }, [prices, prod, s]);

  const isMulti = o.matCity === 'multi';
  const matCity = isMulti ? null : (o.matCity === 'auto' ? (autoMatCity || BUY_CITIES[0]) : o.matCity);
  const sellCity = o.sellCity === 'auto' ? (autoSellCity || ALL_CITIES[0]) : o.sellCity;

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

  if (!db) return <p className="empty-state">Carregando receitas…</p>;
  if (!recipe) return <Notice>Esse item não tem receita de craft. Escolha outro.</Notice>;

  const priceOf = (id) => override[id] ?? (isMulti ? cheapOf(id).price : prices?.m.get(priceKey(id, matCity, 1))?.sMin);
  const sp = prices?.p.get(priceKey(prod, sellCity, 1));
  const sellPrice = override[prod] ?? (s.sellMode === 'instant' ? sp?.bMax : sp?.sMin);
  const toggleCollected = (id) => setCollected((c) => { if (c[id]) { const { [id]: _, ...rest } = c; return rest; } return { ...c, [id]: true }; });
  const m = craftMath({ recipe, ench, priceOf, sellPrice, s, cityBonus: o.bonus / 100, focus: o.focus, sellMode: s.sellMode, collected });
  const n = Math.max(1, o.n || 1);

  return (
    <div className="craft-calc">
      {/* ── Cabeçalho: item + rota + controles ── */}
      <div className="panel">
        <div className="calc-top">
          <ItemCell id={prod} onClick={() => setModal(prod)} sub={<span>{recipe.a > 1 ? `faz ${recipe.a} por craft` : ''}</span>} />
          <div className="grow"><ItemSearch onlyRecipes onSelect={(id) => setPick({ id, e: 0 })} placeholder="Trocar item (ex.: claymore, poção de cura, bolsa)" /></div>
        </div>

        {/* Rota compacta */}
        <div className="calc-route">
          <div className="route-leg">
            <span className="muted small">Comprar materiais em</span>
            <select value={o.matCity} onChange={(e) => set({ matCity: e.target.value })}>
              <option value="auto">Automático{autoMatCity ? ` — ${autoMatCity}` : ''}</option>
              <option value="multi">Multi-Cidades (menor preço por material)</option>
              {BUY_CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <span className="route-arr" aria-hidden="true">→</span>
          <div className="route-leg">
            <span className="muted small">Vender em</span>
            <select value={o.sellCity} onChange={(e) => set({ sellCity: e.target.value })}>
              <option value="auto">Automático{autoSellCity ? ` — ${autoSellCity}` : ''}</option>
              {ALL_CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>

        {/* Controles compactos */}
        <div className="calc-controls">
          <Field label="Encantamento">
            <Segmented value={String(ench)} onChange={(v) => setPick({ id: pick.id, e: +v })} options={Object.keys(recipe.e).map((k) => [k, '.' + k])} />
          </Field>
          <Field label="Crafts">
            <input type="number" min="1" className="n-input" value={o.n} onChange={(e) => set({ n: +e.target.value || 1 })} />
          </Field>
          <Field label="Como vender">
            <Segmented value={s.sellMode} onChange={(v) => setS({ sellMode: v })} options={[['order', 'Ordem'], ['instant', 'Direto']]} />
          </Field>
          <Field label="Bônus (%)">
            <input type="number" min="0" max="300" step="0.1" className="n-input" value={o.bonus}
              onChange={(e) => set({ bonus: +e.target.value || 0 })}
              title="Bônus de retorno da cidade ou evento (ex.: 47.9 para bônus padrão de Bridgewatch)" />
          </Field>
          <label className="check"><input type="checkbox" checked={o.focus} onChange={(e) => set({ focus: e.target.checked })} /> Foco</label>
        </div>
      </div>

      {err && <Notice kind="error">{err}</Notice>}

      {/* ── Grade principal ── */}
      <div className="calc-grid">
        {/* Materiais */}
        <div className="panel">
          <h3>Materiais por craft</h3>
          <div className="table-wrap">
            <table className="data compact">
              <thead><tr><th>Material</th><th className="num">Qtd/craft</th><th className="num">Preço{isMulti ? ' (melhor cidade)' : ` em ${matCity}`}</th><th className="num">Subtotal/craft</th><th className="num">Comprar ({n}×)</th><th className="num">Custo ({n}×)</th><th className="col-collect" title="Marcar como já coletado">Coletou</th></tr></thead>
              <tbody>
                {m.mats.map((x) => {
                  const best = isMulti ? cheapOf(x.id) : null;
                  const live = isMulti ? best.live : prices?.m.get(priceKey(x.id, matCity, 1));
                  const buyQty = x.n * n;
                  const buyCost = x.isCollected ? 0 : (x.price > 0 ? buyQty * x.price : null);
                  return (
                    <tr key={x.id} className={x.isCollected ? 'row-collected' : ''}>
                      <td><ItemCell id={x.id} onClick={() => setModal(x.id)} sub={x.noReturn ? <span className="tag-warn">sem retorno</span> : null} /></td>
                      <td className="num">{x.n}</td>
                      <td className="num">
                        <span className="stack" style={{ alignItems: 'flex-end' }}>
                          {isMulti && best.city && <CityTag city={best.city} small />}
                          <span>
                            <input className="price-in" type="number" min="0" value={override[x.id] ?? live?.sMin ?? ''} placeholder="sem preço"
                              onChange={(e) => setOverride((v) => ({ ...v, [x.id]: e.target.value === '' ? undefined : +e.target.value }))} aria-label={'Preço de ' + x.id} />
                            {live?.sMin > 0 && override[x.id] == null && <Age h={live.sMinH} />}
                          </span>
                        </span>
                      </td>
                      <td className="num"><Money v={x.isCollected ? 0 : (x.price > 0 ? x.price * x.n : null)} /></td>
                      <td className="num">{buyQty.toLocaleString('pt-BR')}</td>
                      <td className="num"><Money v={buyCost} /></td>
                      <td className="col-collect"><input type="checkbox" checked={!!collected[x.id]} onChange={() => toggleCollected(x.id)} /></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="total-row">
                  <td colSpan="3"><strong>Total por craft</strong></td>
                  <td className="num"><strong><Money v={m.ret + m.noRet} /></strong></td>
                  <td />
                  <td className="num"><strong><Money v={m.cost * n} /></strong></td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="muted small">Você pode editar qualquer preço. "Comprar (N×)" é a quantidade bruta; o retorno de {(m.rr * 100).toFixed(1)}% já está descontado no Custo efetivo à direita.</p>
        </div>

        {/* Resultado */}
        <div className="panel result-card">
          {/* Destaque: lucro */}
          <div className="big-result">
            <span>Lucro por craft</span>
            <strong className={m.profit > 0 ? 'pos' : m.profit < 0 ? 'neg' : ''}><Money v={m.profit} sign /></strong>
            <div className="result-sub">
              <span className="muted">Margem <Pct v={m.margin} /></span>
              <span className="muted">{n} crafts = <Money v={m.profit != null ? m.profit * n : null} sign /></span>
            </div>
          </div>

          {/* Detalhes */}
          <dl className="kv">
            <dt>Custo dos materiais</dt><dd><Money v={m.ret + m.noRet} /></dd>
            <dt>Retorno de recursos</dt><dd>{(m.rr * 100).toFixed(1)}%</dd>
            <dt>Taxa da estação</dt><dd><Money v={m.fee} /></dd>
            <dt>Custo efetivo</dt><dd><Money v={m.cost} /></dd>
            <dt>Preço de venda em {sellCity}</dt>
            <dd>
              <input className="price-in" type="number" min="0" value={override[prod] ?? sellPrice ?? ''} placeholder="sem preço"
                onChange={(e) => setOverride((v) => ({ ...v, [prod]: e.target.value === '' ? undefined : +e.target.value }))} aria-label="Preço de venda" />
            </dd>
            <dt>Receita líquida{recipe.a > 1 ? ` (${recipe.a} un.)` : ''}</dt><dd><Money v={m.net} /></dd>
          </dl>

          {/* Foco */}
          <dl className="kv small kv-sep">
            <dt>Foco por craft</dt><dd>{m.focus.toLocaleString('pt-BR')}</dd>
            <dt>Foco para {n} crafts</dt><dd>{(m.focus * n).toLocaleString('pt-BR')}</dd>
            <dt>Silver por ponto de foco</dt><dd>{m.perFocus != null ? m.perFocus.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—'}</dd>
          </dl>

          {m.missing.length > 0 && <Notice>Sem preço em {matCity} para: {m.missing.join(', ')}. Digite o preço manualmente.</Notice>}
          <p className="muted small">Imposto {(taxOf(s) * 100).toLocaleString('pt-BR')}% {s.premium ? '(premium)' : '(sem premium)'}{s.sellMode === 'order' ? ` + setup ${(s.setup * 100).toLocaleString('pt-BR')}%` : ''}.</p>
        </div>
      </div>

      {/* ── Onde vender ── */}
      <div className="panel">
        <h3>Onde vender</h3>
        <div className="city-prices">
          {ALL_CITIES.map((c) => {
            const p = prices?.p.get(priceKey(prod, c, 1));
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

function Ranking({ onOpen }) {
  const { s } = useSettings();
  const { db } = useItems();
  const [f, setF] = usePersisted('craft-rank', { group: 'armas', sub: 'sword', tiers: [4, 5, 6], enchants: [0], matCity: 'auto', sellCity: 'auto', bonus: false, focus: false });
  const set = (p) => setF((o) => ({ ...o, ...p }));
  const [data, setData] = useState(null);
  const [prog, setProg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setErr(null); setBusy(true); setData(null);
    try {
      const bases = idsOfGroup(f.group, { tiers: f.tiers, sub: f.sub, onlyRecipes: true });
      const jobs = [];
      for (const b of bases) for (const e of f.enchants) if (db.recipes[b].e[e]) jobs.push({ base: b, e, prod: productId(b, e) });
      if (!jobs.length) throw new Error('Nenhuma receita com esses filtros.');
      const mats = new Set();
      jobs.forEach((j) => db.recipes[j.base].e[j.e].r.forEach(([rid]) => mats.add(marketId(rid))));
      const matCities = (f.matCity === 'auto' || f.matCity === 'multi') ? BUY_CITIES : [f.matCity];
      const sellCities = f.sellCity === 'auto' ? ALL_CITIES : [f.sellCity];
      let a = 0, b = 0, ta = 1, tb = 1;
      const upd = () => setProg({ d: a + b, t: ta + tb });
      const prodIds = jobs.map((j) => j.prod);
      const [pm, pp, hist] = await Promise.all([
        getPrices(s.server, [...mats], matCities, [1], { onProgress: (d, t) => { a = d; ta = t; upd(); } }),
        getPrices(s.server, prodIds, sellCities, [1], { onProgress: (d, t) => { b = d; tb = t; upd(); } }),
        getHistory(s.server, prodIds, sellCities, 1, 7, 24),
      ]);
      setData({ jobs, pm, pp, hist, f: { ...f } });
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
    return data.jobs.map((j) => {
      // cidade de venda ótima
      let sellPrice, sellH, bestSellCity;
      if (data.f.sellCity === 'auto') {
        let bestNet = -Infinity;
        for (const c of ALL_CITIES) {
          const sp = data.pp.get(priceKey(j.prod, c, 1));
          const sv = s.sellMode === 'instant' ? sp?.bMax : sp?.sMin;
          if (sv > 0) {
            const net = s.sellMode === 'instant' ? netInstant(sv, s) : netOrder(sv, s);
            if (net > bestNet) { bestNet = net; sellPrice = sv; sellH = s.sellMode === 'instant' ? sp?.bMaxH : sp?.sMinH; bestSellCity = c; }
          }
        }
      } else {
        const sp = data.pp.get(priceKey(j.prod, data.f.sellCity, 1));
        sellPrice = s.sellMode === 'instant' ? sp?.bMax : sp?.sMin;
        sellH = s.sellMode === 'instant' ? sp?.bMaxH : sp?.sMinH;
      }

      // função de preço de materiais
      let priceOf, bestMatCity;
      if (data.f.matCity === 'multi') {
        // cada material no seu mínimo entre todas as cidades
        priceOf = (id) => {
          let best = null;
          for (const c of BUY_CITIES) { const p = data.pm.get(priceKey(id, c, 1))?.sMin; if (p > 0 && (best == null || p < best)) best = p; }
          return best;
        };
      } else if (data.f.matCity === 'auto') {
        // cidade única que minimiza o custo total dos materiais deste item
        let bestCost = Infinity;
        for (const c of BUY_CITIES) {
          const pOf = (id) => data.pm.get(priceKey(id, c, 1))?.sMin;
          const { cost, missing } = craftMath({ recipe: db.recipes[j.base], ench: j.e, priceOf: pOf, sellPrice: 0, s, cityBonus: data.f.bonus, focus: data.f.focus, sellMode: 'instant' });
          if (!missing.length && cost < bestCost) { bestCost = cost; bestMatCity = c; }
        }
        priceOf = (id) => data.pm.get(priceKey(id, bestMatCity || BUY_CITIES[0], 1))?.sMin;
      } else {
        priceOf = (id) => data.pm.get(priceKey(id, data.f.matCity, 1))?.sMin;
      }

      const m = craftMath({ recipe: db.recipes[j.base], ench: j.e, priceOf, sellPrice, s, cityBonus: data.f.bonus, focus: data.f.focus, sellMode: s.sellMode });
      const sc = bestSellCity || data.f.sellCity;
      const vol = sc ? (volMap.get(j.prod + '|' + sc) || 0) : 0;
      return { ...j, m, sellPrice, sellH, bestSellCity, bestMatCity, vol };
    }).filter((r) => r.m.profit != null);
  }, [data, s, db]);

  const columns = [
    { key: 'item', label: 'Item', value: (r) => r.prod, render: (r) => <ItemCell id={r.prod} onClick={() => onOpen(r.base, r.e)} /> },
    {
      key: 'cost', label: 'Custo efetivo', num: true, value: (r) => r.m.cost,
      render: (r) => (
        <span className="stack">
          {r.bestMatCity && <CityTag city={r.bestMatCity} small />}
          {data?.f.matCity === 'multi' && <small className="muted">multi</small>}
          <Money v={r.m.cost} />
        </span>
      ),
    },
    {
      key: 'sell', label: 'Venda', num: true, value: (r) => r.sellPrice,
      render: (r) => (
        <span className="stack">
          {r.bestSellCity && <CityTag city={r.bestSellCity} small />}
          <span><Money v={r.sellPrice} /><Age h={r.sellH} /></span>
        </span>
      ),
    },
    { key: 'profit', label: 'Lucro por craft', num: true, value: (r) => r.m.profit, render: (r) => <Money v={r.m.profit} sign /> },
    { key: 'margin', label: 'Margem', num: true, value: (r) => r.m.margin, render: (r) => <Pct v={r.m.margin} /> },
    { key: 'vol', label: 'Vol/dia', num: true, value: (r) => r.vol, render: (r) => r.vol > 0 ? (r.vol >= 1000 ? (r.vol / 1000).toFixed(1) + 'k' : String(r.vol)) : '—' },
    { key: 'focus', label: 'Silver por foco', num: true, value: (r) => r.m.perFocus, render: (r) => (r.m.perFocus != null ? r.m.perFocus.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—') },
  ];
  const subs = db ? subsOfGroup(f.group) : [];

  return (
    <>
      <div className="panel filters">
        <div className="filters-grid">
          <Field label="Categoria">
            <select value={f.group} onChange={(e) => set({ group: e.target.value, sub: '' })}>
              {GROUPS.filter((g) => !['brutos', 'artefatos'].includes(g.id)).map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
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
              <option value="auto">Automático (cidade mais barata por item)</option>
              <option value="multi">Multi-Cidades (cada material no menor preço)</option>
              {BUY_CITIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Vender em">
            <select value={f.sellCity} onChange={(e) => set({ sellCity: e.target.value })}>
              <option value="auto">Automático (melhor cidade por item)</option>
              {ALL_CITIES.map((c) => <option key={c}>{c}</option>)}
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
          <button type="button" className="btn primary" onClick={run} disabled={busy || !db || !f.tiers.length || !f.enchants.length}>{busy ? 'Calculando…' : 'Calcular ranking'}</button>
        </div>
      </div>
      {prog && <Progress done={prog.d} total={prog.t} />}
      {err && <Notice kind="error">{err}</Notice>}
      {data && <p className="result-meta">{rows.length} de {data.jobs.length} receitas com todos os preços · clique num item para abrir na calculadora</p>}
      {data && <SortTable columns={columns} rows={rows} initialSort={{ key: 'profit', dir: -1 }} rowKey={(r) => r.prod}
        empty="Nenhuma receita com preço de todos os materiais nessas cidades. Tente Caerleon ou outra cidade com mais movimento." />}
      {!data && !busy && <p className="empty-state">Escolha uma categoria e clique em <b>Calcular ranking</b> para ver o que dá mais lucro.</p>}
    </>
  );
}
