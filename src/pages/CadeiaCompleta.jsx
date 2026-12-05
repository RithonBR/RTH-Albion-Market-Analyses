import { useEffect, useMemo, useState } from 'react';
import { getPrices, priceKey } from '../lib/api';
import { ALL_CITIES, BUY_CITIES, RESOURCES } from '../lib/constants';
import { netInstant, netOrder, returnRate, stationCost } from '../lib/calc';
import { craftMath, marketId, productId } from './Craft';
import { itemValueOf, useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, CityTag, Field, ItemCell, ItemSearch, Money, Notice, Pct, Segmented } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

// Mapa: refined_code → raw_code (de RESOURCES)
const REF_TO_RAW = Object.fromEntries(RESOURCES.map((r) => [r.ref, r.raw]));
// Mapa: refined_id → { raw, refCode }  ex: T4_PLANKS → { raw: 'T4_WOOD', refCode: 'PLANKS' }
function rawForRefined(refinedId) {
  const m = /^T(\d)_([A-Z]+)$/.exec(refinedId);
  if (!m) return null;
  const [, tier, code] = m;
  const rawCode = REF_TO_RAW[code];
  if (!rawCode) return null;
  return { rawId: `T${tier}_${rawCode}`, lowerRef: tier > 2 ? `T${+tier - 1}_${code}` : null, tier: +tier, code };
}

// Custo estimado de auto-refinar T(n) refinado com RR (ignora dependência do T(n-1) refinado)
function selfRefineEstimate(rawPrice, lowerRefPrice, tier, s, cityBonus) {
  const raws = tier === 2 ? 1 : 2; // T2 usa 1 raw, T3+ usa 2 raws
  const rr = returnRate(s, { cityBonus: s.rrRefine, focus: false });
  const rawCost = rawPrice * raws * (1 - rr);
  const lowerCost = lowerRefPrice != null ? lowerRefPrice * (1 - rr) : 0;
  const feeDummy = stationCost(0, s); // fee real depende do valor do item, estimado como 0 para simplificar
  return rawCost + lowerCost + feeDummy;
  void cityBonus;
}

export default function CadeiaCompleta() {
  const { s, set: setS } = useSettings();
  const { db } = useItems();
  const [pick, setPick] = usePersisted('cadeia-item', { id: 'T4_MAIN_SWORD', e: 0 });
  const [o, setO] = usePersisted('cadeia-opt', { matCity: 'auto', sellCity: 'auto', bonus: false, focus: false });
  const set = (p) => setO((x) => ({ ...x, ...p }));
  // override de modo por material: 'buy' | 'refine'
  const [matMode, setMatMode] = useState({});
  const [prices, setPrices] = useState(null);
  const [err, setErr] = useState(null);
  const [modal, setModal] = useState(null);

  const recipe = db?.recipes[pick.id];
  const ench = recipe?.e[pick.e] ? pick.e : 0;
  const prod = productId(pick.id, ench);

  // Materiais do craft
  const matIds = useMemo(() => {
    if (!recipe) return [];
    return recipe.e[ench].r.map(([rid]) => marketId(rid));
  }, [recipe, ench]);

  // Detectar quais materiais são refinados e têm raw correspondente
  const refinedMats = useMemo(() => {
    const out = {};
    for (const id of matIds) {
      const info = rawForRefined(id);
      if (info) out[id] = info;
    }
    return out;
  }, [matIds]);

  // IDs extras a buscar: raw + lower refined para cada material refinado
  const extraIds = useMemo(() => {
    const ids = new Set();
    for (const info of Object.values(refinedMats)) {
      ids.add(info.rawId);
      if (info.lowerRef) ids.add(info.lowerRef);
    }
    return [...ids];
  }, [refinedMats]);

  useEffect(() => {
    if (!recipe) return;
    let off = false;
    setPrices(null); setErr(null); setMatMode({});
    const allMats = [...new Set([...matIds, ...extraIds])];
    Promise.all([
      getPrices(s.server, allMats, BUY_CITIES, [1]),
      getPrices(s.server, [prod], ALL_CITIES, [1]),
    ]).then(([m, p]) => !off && setPrices({ m, p }))
      .catch((e) => !off && setErr(e.message));
    return () => { off = true; };
  }, [pick.id, ench, s.server, recipe]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cidade de venda ótima
  const autoSellCity = useMemo(() => {
    if (!prices) return null;
    let best = null, bestNet = -Infinity;
    for (const c of ALL_CITIES) {
      const p = prices.p.get(priceKey(prod, c, 1));
      const sv = s.sellMode === 'instant' ? p?.bMax : p?.sMin;
      if (sv > 0) {
        const net = s.sellMode === 'instant' ? netInstant(sv, s) : netOrder(sv, s);
        if (net > bestNet) { bestNet = net; best = c; }
      }
    }
    return best;
  }, [prices, prod, s]);

  const matCity = o.matCity === 'auto' ? BUY_CITIES[0] : o.matCity;
  const sellCity = o.sellCity === 'auto' ? (autoSellCity || ALL_CITIES[0]) : o.sellCity;

  if (!db) return <p className="empty-state">Carregando receitas…</p>;
  if (!recipe) return <Notice>Esse item não tem receita de craft.</Notice>;

  const step = recipe.e[ench];

  // Calcula custo efetivo de cada material, respeitando matMode
  const matRows = step.r.map(([rid, qty, noReturn]) => {
    const id = marketId(rid);
    const refInfo = refinedMats[id];
    const mode = matMode[id] || (refInfo ? 'buy' : 'buy');
    const buyPrice = prices?.m.get(priceKey(id, matCity, 1))?.sMin;

    let refinePrice = null;
    if (refInfo) {
      const rawPrice = prices?.m.get(priceKey(refInfo.rawId, matCity, 1))?.sMin;
      const lowerRefPrice = refInfo.lowerRef ? prices?.m.get(priceKey(refInfo.lowerRef, matCity, 1))?.sMin : 0;
      if (rawPrice) refinePrice = selfRefineEstimate(rawPrice, lowerRefPrice, refInfo.tier, s, o.bonus);
    }

    const effectivePrice = mode === 'refine' && refinePrice != null ? refinePrice : buyPrice;
    return { id, qty, noReturn: !!noReturn, buyPrice, refinePrice, effectivePrice, refInfo, mode };
  });

  // craftMath com preços efetivos
  const priceOf = (id) => matRows.find((r) => r.id === id)?.effectivePrice;
  const sp = prices?.p.get(priceKey(prod, sellCity, 1));
  const sellPrice = s.sellMode === 'instant' ? sp?.bMax : sp?.sMin;
  const m = craftMath({ recipe, ench, priceOf, sellPrice, s, cityBonus: o.bonus, focus: o.focus, sellMode: s.sellMode });
  const matValue = itemValueOf(step.r.map(([rid, n]) => [marketId(rid), n]));
  const fee = stationCost(matValue, s);

  return (
    <div className="craft-calc">
      <div className="panel">
        <div className="calc-top">
          <ItemCell id={prod} onClick={() => setModal(prod)} sub={<span>{recipe.a > 1 ? `faz ${recipe.a} por craft` : ''}</span>} />
          <div className="grow"><ItemSearch onlyRecipes onSelect={(id) => { setPick({ id, e: 0 }); setMatMode({}); }} placeholder="Trocar item" /></div>
        </div>
        <div className="calc-route">
          <div className="route-leg">
            <span className="muted small">Comprar materiais em</span>
            <select value={o.matCity} onChange={(e) => set({ matCity: e.target.value })}>
              <option value="auto">Automático</option>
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
        <div className="calc-controls">
          <Field label="Encantamento">
            <Segmented value={String(ench)} onChange={(v) => setPick({ id: pick.id, e: +v })} options={Object.keys(recipe.e).map((k) => [k, '.' + k])} />
          </Field>
          <Field label="Como vender">
            <Segmented value={s.sellMode} onChange={(v) => setS({ sellMode: v })} options={[['order', 'Ordem'], ['instant', 'Direto']]} />
          </Field>
          <label className="check"><input type="checkbox" checked={o.bonus} onChange={(e) => set({ bonus: e.target.checked })} /> Bônus</label>
          <label className="check"><input type="checkbox" checked={o.focus} onChange={(e) => set({ focus: e.target.checked })} /> Foco</label>
        </div>
      </div>

      {err && <Notice kind="error">{err}</Notice>}

      <div className="calc-grid">
        {/* Materiais com opção de refinar */}
        <div className="panel">
          <h3>Materiais — comprar ou refinar?</h3>
          <div className="table-wrap">
            <table className="data compact">
              <thead>
                <tr>
                  <th>Material</th>
                  <th className="num">Qtd</th>
                  <th className="num">Comprar refinado</th>
                  <th className="num">Auto-refinar (est.)</th>
                  <th>Modo</th>
                </tr>
              </thead>
              <tbody>
                {matRows.map((r) => (
                  <tr key={r.id} className={r.mode === 'refine' ? 'hot' : ''}>
                    <td><ItemCell id={r.id} onClick={() => setModal(r.id)} sub={r.noReturn ? <span className="tag-warn">sem retorno</span> : null} /></td>
                    <td className="num">{r.qty}</td>
                    <td className="num"><Money v={r.buyPrice} /></td>
                    <td className="num">
                      {r.refInfo ? (
                        r.refinePrice != null
                          ? <><Money v={r.refinePrice} />{r.refinePrice < r.buyPrice && <span className="pos small"> ✓</span>}</>
                          : <span className="muted">sem preço do raw</span>
                      ) : <span className="muted">—</span>}
                    </td>
                    <td>
                      {r.refInfo ? (
                        <Segmented
                          value={r.mode}
                          onChange={(v) => setMatMode((m2) => ({ ...m2, [r.id]: v }))}
                          options={[['buy', 'Comprar'], ['refine', 'Refinar']]}
                        />
                      ) : <span className="muted small">só compra</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small" style={{ marginTop: 8 }}>
            "Auto-refinar" estima o custo usando 2× raw + RR de refino ({(returnRate(s, { cityBonus: s.rrRefine }) * 100).toFixed(1)}%). Não inclui o custo do refinado de tier inferior.
          </p>
        </div>

        {/* Resultado */}
        <div className="panel result-card">
          <div className="big-result">
            <span>Lucro por craft</span>
            <strong className={m.profit > 0 ? 'pos' : m.profit < 0 ? 'neg' : ''}><Money v={m.profit} sign /></strong>
            <div className="result-sub">
              <span className="muted">Margem <Pct v={m.margin} /></span>
            </div>
          </div>
          <dl className="kv">
            <dt>Custo dos materiais</dt><dd><Money v={m.ret + m.noRet} /></dd>
            <dt>Retorno de recursos</dt><dd>{(m.rr * 100).toFixed(1)}%</dd>
            <dt>Taxa da estação</dt><dd><Money v={fee} /></dd>
            <dt>Custo efetivo</dt><dd><Money v={m.cost} /></dd>
            <dt>Preço de venda ({sellCity})</dt><dd><Money v={sellPrice} /></dd>
            <dt>Receita líquida</dt><dd><Money v={m.net} /></dd>
          </dl>
          <div className="kv-sep" />
          <div className="city-prices" style={{ marginTop: 8 }}>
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
          {m.missing?.length > 0 && <Notice style={{ marginTop: 12 }}>Sem preço para: {m.missing.join(', ')}.</Notice>}
        </div>
      </div>
      {modal && <ItemModal id={modal} onClose={() => setModal(null)} />}
    </div>
  );
}
