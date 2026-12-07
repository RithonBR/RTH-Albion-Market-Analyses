import { useEffect, useMemo, useState } from 'react';
import { getPrices, priceKey, useAutoRefresh } from '../lib/api';
import { ALL_CITIES, BUY_CITIES, RESOURCES } from '../lib/constants';
import { netInstant, netOrder, resId, returnRate, stationCost, taxOf } from '../lib/calc';
import { itemValueOf, useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, CityTag, Field, ItemCell, ItemSearch, Money, Notice, Pct, Segmented } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

// igual ao Craft
const marketId = (x) => { const m = /_LEVEL(\d)$/.exec(x); return m ? `${x}@${m[1]}` : x; };
const productId = (base, e) => marketId(e > 0 ? `${base}@${e}` : base);
const RAW_QTY = { 2: 1, 3: 2, 4: 2, 5: 3, 6: 4, 7: 5, 8: 5 };

// Verifica se um ID de mercado é recurso refinável e devolve o RESOURCE
function getRefinable(id) {
  const withoutTier = id.replace(/^T\d_/, '');
  return RESOURCES.find((R) => withoutTier === R.ref || withoutTier.startsWith(R.ref + '_') || withoutTier.startsWith(R.ref + '@')) ?? null;
}

// Dados de refino para um material refinável (id = market ID como T5_PLANKS ou T5_PLANKS_LEVEL1@1)
function refineInfo(id, db) {
  const R = getRefinable(id);
  if (!R) return null;
  const tMatch = /^T(\d)_/.exec(id);
  if (!tMatch) return null;
  const t = +tMatch[1];
  const e = +(/@(\d)$/.exec(id)?.[1] ?? 0);
  const recKey = e > 0 ? `T${t}_${R.ref}_LEVEL${e}` : `T${t}_${R.ref}`;
  const rec = db?.recipes[recKey]?.e?.[0];
  const rawId = resId(R.raw, t, e);
  const lowerId = t >= 3 ? resId(R.ref, t - 1, t - 1 >= 4 ? e : 0) : null;
  const qRaw = rec?.r?.find(([rid]) => rid.includes(R.raw))?.[1] ?? RAW_QTY[t];
  return { R, t, e, rawId, lowerId, qRaw, focusPerUnit: rec?.f ?? 0, itemValue: db?.values?.[id] ?? db?.values?.[id.split('@')[0]] ?? 2 ** (t + e) };
}


const CHAIN_DEF = { matCity: 'auto', sellCity: 'auto', focus: false, n: 1, bonus: 0 };

export default function RefinoVenda() {
  const [pick, setPick] = usePersisted('chain-pick', { id: null, e: 0 });
  return (
    <section className="page">
      <header className="page-head">
        <h1>Refino a Venda</h1>
        <p>Craft com refino do zero: calcule se vale mais refinar os materiais ou comprar já refinados.</p>
      </header>
      <Calculator pick={pick} setPick={setPick} />
    </section>
  );
}

function Calculator({ pick, setPick }) {
  const { s, set: setS } = useSettings();
  const { db } = useItems();
  const [_f, setF] = usePersisted('chain-calc', CHAIN_DEF);
  const f = { ...CHAIN_DEF, ..._f };
  const set = (p) => setF((x) => ({ ...CHAIN_DEF, ...x, ...p }));

  const [prices, setPrices] = useState(null);
  const [override, setOverride] = useState({});
  const [collected, setCollected] = useState({});
  const [err, setErr] = useState(null);
  const [modal, setModal] = useState(null);

  const recipe = db?.recipes[pick.id];
  const ench = recipe?.e[pick.e] ? pick.e : 0;
  const prod = productId(pick.id, ench);
  const step = recipe?.e[ench];

  // Monta lista de materiais com info de refino
  const mats = useMemo(() => {
    if (!step || !db) return [];
    return step.r.map(([rid, qty, noReturn]) => {
      const id = marketId(rid);
      const info = getRefinable(id) ? refineInfo(id, db) : null;
      return { id, qty, noReturn: !!noReturn, info };
    });
  }, [step, db]);

  // Coleta todos os IDs a buscar
  const fetchIds = useMemo(() => {
    const ids = new Set([prod]);
    for (const m of mats) {
      ids.add(m.id); // refined/direct market price
      if (m.info) {
        ids.add(m.info.rawId);
        if (m.info.lowerId) ids.add(m.info.lowerId);
      }
    }
    return [...ids];
  }, [mats, prod]);

  useEffect(() => {
    if (!step) return;
    let off = false;
    setErr(null); setPrices(null); setOverride({}); setCollected({});
    const matIds = fetchIds.filter((id) => id !== prod);
    Promise.all([getPrices(s.server, matIds, BUY_CITIES, [1]), getPrices(s.server, [prod], ALL_CITIES, [1])])
      .then(([m, p]) => !off && setPrices({ m, p }))
      .catch((ex) => !off && setErr(ex.message));
    return () => { off = true; };
  }, [fetchIds.join(','), s.server, prod]); // eslint-disable-line react-hooks/exhaustive-deps
  useAutoRefresh(() => {
    if (!step) return;
    setErr(null); setPrices(null);
    const matIds = fetchIds.filter((id) => id !== prod);
    Promise.all([getPrices(s.server, matIds, BUY_CITIES, [1]), getPrices(s.server, [prod], ALL_CITIES, [1])])
      .then(([m, p]) => setPrices({ m, p }))
      .catch((ex) => setErr(ex.message));
  }, !!prices);

  // cidades automáticas
  const autoMatCity = useMemo(() => {
    if (!prices || !mats.length) return null;
    let best = null, bestCost = Infinity;
    for (const c of BUY_CITIES) {
      let total = 0, ok = true;
      for (const m of mats) {
        const p = prices.m.get(priceKey(m.id, c, 1))?.sMin;
        if (!(p > 0)) { ok = false; break; }
        total += p * m.qty;
      }
      if (ok && total < bestCost) { bestCost = total; best = c; }
    }
    return best;
  }, [prices, mats]);

  const autoSellCity = useMemo(() => {
    if (!prices) return null;
    let best = null, bestNet = -Infinity;
    for (const c of ALL_CITIES) {
      const p = prices.p.get(priceKey(prod, c, 1));
      const sp = s.sellMode === 'instant' ? p?.bMax : p?.sMin;
      if (sp > 0) { const n = s.sellMode === 'instant' ? netInstant(sp, s) : netOrder(sp, s); if (n > bestNet) { bestNet = n; best = c; } }
    }
    return best;
  }, [prices, prod, s]);

  const isMulti = f.matCity === 'multi';
  const matCity = isMulti ? null : (f.matCity === 'auto' ? (autoMatCity || BUY_CITIES[0]) : f.matCity);
  const sellCity = f.sellCity === 'auto' ? (autoSellCity || ALL_CITIES[0]) : f.sellCity;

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

  const priceOf = (id) => override[id] ?? (isMulti ? cheapOf(id).price : prices?.m.get(priceKey(id, matCity, 1))?.sMin);
  const liveOf = (id) => isMulti ? cheapOf(id).live : prices?.m.get(priceKey(id, matCity, 1));
  const cheapCityOf = (id) => isMulti ? cheapOf(id).city : null;

  const toggleCollected = (id) => setCollected((c) => {
    if (c[id]) { const { [id]: _, ...rest } = c; return rest; }
    return { ...c, [id]: true };
  });

  // Para cada material: calcula custo de refinar/craftar artefato, respeita "coletou"
  const matRows = recipe ? mats.map((m) => {
    const buyPrice = priceOf(m.id);
    const buyCheapCity = cheapCityOf(m.id);
    let refineCost = null, rawRows = null, refineFee = 0;
    if (m.info) {
      const { R, rawId, lowerId, qRaw, itemValue } = m.info;
      const rawP = priceOf(rawId), lowP = lowerId ? priceOf(lowerId) : null;
      const rawCalcP = collected[rawId] ? 0 : rawP;
      const lowCalcP = lowerId ? (collected[lowerId] ? 0 : lowP) : null;
      const cityBonus = f.bonus > 0 ? f.bonus / 100 : (!isMulti && matCity === R.city ? s.rrRefine : 0);
      const rr = returnRate(s, { cityBonus, focus: f.focus });
      refineFee = stationCost(itemValue, s);
      if ((rawP > 0 || collected[rawId]) && (!lowerId || lowP > 0 || collected[lowerId])) {
        const gross = rawCalcP * qRaw + (lowerId ? lowCalcP : 0);
        refineCost = gross * (1 - rr) + refineFee;
      }
      rawRows = [
        { id: rawId, qty: qRaw, price: rawP, live: liveOf(rawId), cheapCity: cheapCityOf(rawId) },
        ...(lowerId ? [{ id: lowerId, qty: 1, price: lowP, live: liveOf(lowerId), cheapCity: cheapCityOf(lowerId) }] : []),
      ];
    }
    const mode = m.info && refineCost != null ? 'craft' : 'buy';
    const effectiveCostPer = collected[m.id] ? 0 : (refineCost ?? buyPrice ?? null);
    return { ...m, buyPrice, buyCheapCity, refineCost, rawRows, refineFee, mode, effectiveCostPer };
  }) : [];

  const n = Math.max(1, f.n || 1);
  const sellLive = recipe ? prices?.p.get(priceKey(prod, sellCity, 1)) : null;
  const sellPrice = recipe ? (override[prod] ?? (s.sellMode === 'instant' ? sellLive?.bMax : sellLive?.sMin)) : null;
  const craftFee = step ? stationCost(itemValueOf(step.r.map(([rid, qty]) => [marketId(rid), qty])), s) : 0;
  const totalRefineFee = matRows.reduce((acc, m) => acc + (collected[m.id] ? 0 : m.refineFee) * m.qty, 0);
  // cenário 1: refinar/craftar do zero (usa refineCost/artifactCost quando disponível)
  const totalCostRefine = matRows.length > 0 && matRows.every((m) => m.effectiveCostPer != null)
    ? matRows.reduce((acc, m) => acc + m.effectiveCostPer * m.qty, 0) + craftFee : null;
  // cenário 2: comprar refinado (usa buyPrice para todos; itens coletados = 0)
  const totalCostBuy = matRows.length > 0 && matRows.every((m) => m.buyPrice != null || collected[m.id])
    ? matRows.reduce((acc, m) => acc + (collected[m.id] ? 0 : m.buyPrice) * m.qty, 0) + craftFee : null;
  const net = sellPrice > 0 ? (s.sellMode === 'instant' ? netInstant(sellPrice, s) : netOrder(sellPrice, s)) * (step?.a ?? 1) : null;
  const profitRefine = totalCostRefine != null && net != null ? net - totalCostRefine : null;
  const marginRefine = profitRefine != null && totalCostRefine > 0 ? profitRefine / totalCostRefine : null;
  const profitBuy = totalCostBuy != null && net != null ? net - totalCostBuy : null;
  const marginBuy = profitBuy != null && totalCostBuy > 0 ? profitBuy / totalCostBuy : null;

  return (
    <div className="craft-calc">
      {/* cabeçalho — sempre visível */}
      <div className="panel">
        <div className="calc-top">
          {recipe && <ItemCell id={prod} onClick={() => setModal(prod)} sub={<span>{step?.a > 1 ? `faz ${step.a} por craft` : ''}</span>} />}
          <div className="grow"><ItemSearch onlyRecipes onSelect={(id) => { setPick({ id, e: 0 }); }} placeholder="Buscar item (ex.: arco longo, bolsa, armadura)" /></div>
        </div>
        {recipe && (
          <>
            <div className="calc-route">
              <div className="route-leg">
                <span className="muted small">Comprar materiais em</span>
                <select value={f.matCity} onChange={(ev) => set({ matCity: ev.target.value })}>
                  <option value="auto">Automático{autoMatCity ? ` — ${autoMatCity}` : ''}</option>
                  <option value="multi">Multi-Cidades (menor preço por material)</option>
                  {BUY_CITIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
              <span className="route-arr" aria-hidden="true">→</span>
              <div className="route-leg">
                <span className="muted small">Vender em</span>
                <select value={f.sellCity} onChange={(ev) => set({ sellCity: ev.target.value })}>
                  <option value="auto">Automático{autoSellCity ? ` — ${autoSellCity}` : ''}</option>
                  {ALL_CITIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <div className="calc-controls">
              <Field label="Encantamento">
                <Segmented value={String(ench)} onChange={(v) => setPick({ id: pick.id, e: +v })}
                  options={Object.keys(recipe.e).map((k) => [k, '.' + k])} />
              </Field>
              <Field label="Crafts">
                <input type="number" min="1" className="n-input" value={f.n} onChange={(ev) => set({ n: +ev.target.value || 1 })} />
              </Field>
              <Field label="Como vender">
                <Segmented value={s.sellMode} onChange={(v) => setS({ sellMode: v })} options={[['order','Ordem'],['instant','Direto']]} />
              </Field>
              <Field label="Bônus (%)">
                <input type="number" min="0" max="300" step="0.1" className="n-input" value={f.bonus}
                  onChange={(ev) => set({ bonus: +ev.target.value || 0 })}
                  title="Bônus de retorno da cidade ou evento" />
              </Field>
              <label className="check"><input type="checkbox" checked={f.focus} onChange={(ev) => set({ focus: ev.target.checked })} /> Foco</label>
            </div>
          </>
        )}
      </div>

      {/* estado vazio ou erro de item */}
      {!pick.id && <p className="empty-state">Busque um item acima para começar.</p>}
      {pick.id && !recipe && <Notice>Esse item não tem receita de craft. Escolha outro.</Notice>}
      {err && <Notice kind="error">{err}</Notice>}

      {recipe && (
        <>
          {/* tabela de materiais — largura total */}
          <div className="panel">
              <h3>Materiais</h3>
              <div className="table-wrap">
                <table className="data compact">
                  <thead>
                    <tr>
                      <th>Material</th>
                      <th className="num">Qtd</th>
                      <th className="num">Comprar refinado</th>
                      <th className="num">Refinar do zero</th>
                      <th className="num">Comprar ({n}×)</th>
                      <th className="num">Custo ({n}×)</th>
                      <th className="col-collect" title="Marcar como já coletado">Coletou</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matRows.map((m) => (
                      <>
                        <tr key={m.id} className={[
                          m.mode === 'craft' ? 'row-expanded' : '',
                          collected[m.id] ? 'row-collected' : '',
                        ].join(' ').trim()}>
                          <td><ItemCell id={m.id} onClick={() => setModal(m.id)} /></td>
                          <td className="num">{m.qty}</td>
                          <td className="num">
                            <span className="stack" style={{ alignItems: 'flex-end' }}>
                              {m.buyCheapCity && <CityTag city={m.buyCheapCity} small />}
                              <span>
                                <input className="price-in" type="number" min="0"
                                  value={override[m.id] ?? liveOf(m.id)?.sMin ?? ''} placeholder="sem preço"
                                  onChange={(ev) => setOverride((v) => ({ ...v, [m.id]: ev.target.value === '' ? undefined : +ev.target.value }))}
                                  aria-label={'Preço de ' + m.id} />
                                {liveOf(m.id)?.sMin > 0 && override[m.id] == null && <Age h={liveOf(m.id).sMinH} />}
                              </span>
                            </span>
                          </td>
                          <td className="num">
                            {m.refineCost != null ? <Money v={m.refineCost} /> : <span className="muted">—</span>}
                          </td>
                          <td className="num">{(m.qty * n).toLocaleString('pt-BR')}</td>
                          <td className="num"><Money v={m.effectiveCostPer != null ? m.effectiveCostPer * m.qty * n : null} /></td>
                          <td className="col-collect">
                            <input type="checkbox" checked={!!collected[m.id]} onChange={() => toggleCollected(m.id)} />
                          </td>
                        </tr>
                        {/* sub-linhas de refino */}
                        {m.rawRows?.map((x) => (
                          <tr key={x.id} className={['subrow', collected[x.id] ? 'row-collected' : ''].join(' ').trim()}>
                            <td style={{ paddingLeft: '28px' }}><ItemCell id={x.id} onClick={() => setModal(x.id)} /></td>
                            <td className="num muted">{m.qty} × {x.qty}</td>
                            <td className="num" colSpan="2">
                              <span className="stack" style={{ alignItems: 'flex-end' }}>
                                {x.cheapCity && <CityTag city={x.cheapCity} small />}
                                <span>
                                  <input className="price-in" type="number" min="0"
                                    value={override[x.id] ?? x.live?.sMin ?? ''} placeholder="sem preço"
                                    onChange={(ev) => setOverride((v) => ({ ...v, [x.id]: ev.target.value === '' ? undefined : +ev.target.value }))}
                                    aria-label={'Preço de ' + x.id} />
                                  {x.live?.sMin > 0 && override[x.id] == null && <Age h={x.live.sMinH} />}
                                </span>
                              </span>
                            </td>
                            <td className="num muted">{(m.qty * x.qty * n).toLocaleString('pt-BR')}</td>
                            <td className="num"><Money v={x.price > 0 ? m.qty * x.qty * n * x.price : null} /></td>
                            <td className="col-collect">
                              <input type="checkbox" checked={!!collected[x.id]} onChange={() => toggleCollected(x.id)} />
                            </td>
                          </tr>
                        ))}
                      </>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted small">Materiais refinados: sub-linhas mostram os insumos brutos necessários para refinar do zero.</p>
            </div>

          {/* dois cards lado a lado */}
          <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
              {/* card: Refinar do zero */}
              <div className="panel result-card" style={{ flex: 1 }}>
                <h4 style={{ margin: '0 0 8px', fontSize: '0.85rem', color: 'var(--muted)' }}>Refinar do zero</h4>
                <div className="big-result">
                  <span>Lucro por craft</span>
                  <strong className={profitRefine > 0 ? 'pos' : profitRefine < 0 ? 'neg' : ''}><Money v={profitRefine} sign /></strong>
                  <div className="result-sub">
                    <span className="muted">Margem <Pct v={marginRefine} /></span>
                    <span className="muted">{n} crafts = <Money v={profitRefine != null ? profitRefine * n : null} sign /></span>
                  </div>
                </div>
                <dl className="kv">
                  <dt>Custo dos materiais</dt><dd><Money v={totalCostRefine != null ? totalCostRefine - craftFee - totalRefineFee : null} /></dd>
                  <dt>Taxa de refino</dt><dd><Money v={totalRefineFee > 0 ? totalRefineFee : null} /></dd>
                  <dt>Taxa de craft</dt><dd><Money v={craftFee} /></dd>
                  <dt>Custo efetivo</dt><dd><Money v={totalCostRefine} /></dd>
                  <dt>Preço de venda em {sellCity}</dt>
                  <dd>
                    <input className="price-in" type="number" min="0"
                      value={override[prod] ?? sellPrice ?? ''} placeholder="sem preço"
                      onChange={(ev) => setOverride((v) => ({ ...v, [prod]: ev.target.value === '' ? undefined : +ev.target.value }))}
                      aria-label="Preço de venda" />
                    {sellLive && (s.sellMode === 'instant' ? sellLive.bMax : sellLive.sMin) > 0 && override[prod] == null &&
                      <Age h={s.sellMode === 'instant' ? sellLive.bMaxH : sellLive.sMinH} />}
                  </dd>
                  <dt>Receita líquida{step?.a > 1 ? ` (${step.a} un.)` : ''}</dt><dd><Money v={net} /></dd>
                </dl>
                <p className="muted small">Imposto {(taxOf(s) * 100).toLocaleString('pt-BR')}% {s.premium ? '(premium)' : '(sem premium)'}{s.sellMode === 'order' ? ` + setup ${(s.setup * 100).toLocaleString('pt-BR')}%` : ''}.</p>
              </div>

              {/* card: Comprar refinado */}
              <div className="panel result-card" style={{ flex: 1 }}>
                <h4 style={{ margin: '0 0 8px', fontSize: '0.85rem', color: 'var(--muted)' }}>Comprar refinado</h4>
                <div className="big-result">
                  <span>Lucro por craft</span>
                  <strong className={profitBuy > 0 ? 'pos' : profitBuy < 0 ? 'neg' : ''}><Money v={profitBuy} sign /></strong>
                  <div className="result-sub">
                    <span className="muted">Margem <Pct v={marginBuy} /></span>
                    <span className="muted">{n} crafts = <Money v={profitBuy != null ? profitBuy * n : null} sign /></span>
                  </div>
                </div>
                <dl className="kv">
                  <dt>Custo dos materiais</dt><dd><Money v={totalCostBuy != null ? totalCostBuy - craftFee : null} /></dd>
                  <dt>Taxa de craft</dt><dd><Money v={craftFee} /></dd>
                  <dt>Custo efetivo</dt><dd><Money v={totalCostBuy} /></dd>
                  <dt>Preço de venda em {sellCity}</dt>
                  <dd>
                    <input className="price-in" type="number" min="0"
                      value={override[prod] ?? sellPrice ?? ''} placeholder="sem preço"
                      onChange={(ev) => setOverride((v) => ({ ...v, [prod]: ev.target.value === '' ? undefined : +ev.target.value }))}
                      aria-label="Preço de venda" />
                    {sellLive && (s.sellMode === 'instant' ? sellLive.bMax : sellLive.sMin) > 0 && override[prod] == null &&
                      <Age h={s.sellMode === 'instant' ? sellLive.bMaxH : sellLive.sMinH} />}
                  </dd>
                  <dt>Receita líquida{step?.a > 1 ? ` (${step.a} un.)` : ''}</dt><dd><Money v={net} /></dd>
                </dl>
                <p className="muted small">Imposto {(taxOf(s) * 100).toLocaleString('pt-BR')}% {s.premium ? '(premium)' : '(sem premium)'}{s.sellMode === 'order' ? ` + setup ${(s.setup * 100).toLocaleString('pt-BR')}%` : ''}.</p>
              </div>
            </div>

          {/* onde vender */}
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
        </>
      )}
      {modal && <ItemModal id={modal} onClose={() => setModal(null)} />}
    </div>
  );
}
