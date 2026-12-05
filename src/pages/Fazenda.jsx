import { useMemo, useState } from 'react';
import { getHistory, getPrices, priceKey, useAutoRefresh } from '../lib/api';
import { ALL_CITIES, BUY_CITIES } from '../lib/constants';
import { returnRate, taxOf } from '../lib/calc';
import { useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, Chips, CityTag, Field, ItemCell, Money, Notice, Progress, Segmented, SortTable } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

// ─── dados de plantas ─────────────────────────────────────────────────────────
const FARM_TYPES = [
  { id: 'farm', label: 'Lavoura' },
  { id: 'herbgarden', label: 'Jardim de ervas' },
];
const BASE_YIELD = 36;
function seedToProduct(id) { return id.replace('_FARM_', '_').replace('_SEED', ''); }

// ─── dados de animais de pasto ────────────────────────────────────────────────
const PASTURE_ANIMALS = [
  { id: 'CHICKEN', label: 'Galinha',   t: 3, babyId: 'T3_FARM_CHICKEN_BABY', foodId: 'T3_WHEAT',   foodLabel: 'Trigo',   productId: 'T3_EGG',  productLabel: 'Ovos de Galinha', meatId: 'T3_MEAT', cityBonus: 'Fort Sterling', babyBack: 0.60 },
  { id: 'GOAT',    label: 'Cabra',     t: 4, babyId: 'T4_FARM_GOAT_BABY',    foodId: 'T4_TURNIP',  foodLabel: 'Nabo',    productId: 'T4_MILK', productLabel: 'Leite de Cabra',  meatId: 'T4_MEAT', cityBonus: 'Bridgewatch',   babyBack: 0.73 },
  { id: 'GOOSE',   label: 'Ganso',     t: 5, babyId: 'T5_FARM_GOOSE_BABY',   foodId: 'T5_CABBAGE', foodLabel: 'Repolho', productId: 'T5_EGG',  productLabel: 'Ovos de Ganso',  meatId: 'T5_MEAT', cityBonus: 'Lymhurst',      babyBack: 0.80 },
  { id: 'SHEEP',   label: 'Ovelha',    t: 6, babyId: 'T6_FARM_SHEEP_BABY',   foodId: 'T6_POTATO',  foodLabel: 'Batata',  productId: 'T6_MILK', productLabel: 'Leite de Ovelha', meatId: 'T6_MEAT', cityBonus: 'Fort Sterling', babyBack: 0.87 },
  { id: 'PIG',     label: 'Porco',     t: 7, babyId: 'T7_FARM_PIG_BABY',     foodId: 'T7_CORN',    foodLabel: 'Milho',   productId: null,      productLabel: null,              meatId: 'T7_MEAT', cityBonus: null,            babyBack: 0.91 },
  { id: 'COW',     label: 'Vaca',      t: 8, babyId: 'T8_FARM_COW_BABY',     foodId: 'T8_PUMPKIN', foodLabel: 'Abóbora', productId: 'T8_MILK', productLabel: 'Leite de Vaca',   meatId: 'T8_MEAT', cityBonus: 'Martlock',      babyBack: 0.93 },
];
const CYCLES_PER_DAY = 24 / 22;

// ─── triplos de selaria (filhote → adulto → selado) ──────────────────────────
// matId/matQty = materiais de selagem (couro ou prancha); extraMat = tokens de facção (sem preço de mercado)
// growH = horas de crescimento sem premium
const HORSE_GROW = { 3: 44, 4: 92, 5: 140, 6: 188, 7: 236, 8: 284 };
function horseTriplets() {
  return [3, 4, 5, 6, 7, 8].map((t) => ({
    babyId: `T${t}_FARM_HORSE_BABY`, grownId: `T${t}_FARM_HORSE_GROWN`, saddledId: `T${t}_MOUNT_HORSE`,
    matId: `T${t}_LEATHER`, matQty: 20, growH: HORSE_GROW[t], kennel: false,
  }));
}
function oxTriplets() {
  return [3, 4, 5, 6, 7, 8].map((t) => ({
    babyId: `T${t}_FARM_OX_BABY`, grownId: `T${t}_FARM_OX_GROWN`, saddledId: `T${t}_MOUNT_OX`,
    matId: `T${t}_PLANKS`, matQty: 30, growH: HORSE_GROW[t], kennel: false,
  }));
}
const MOUNT_TRIPLES = [
  ...horseTriplets(),
  ...oxTriplets(),
  { babyId: 'T4_FARM_GIANTSTAG_BABY',       grownId: 'T4_FARM_GIANTSTAG_GROWN',       saddledId: 'T4_MOUNT_GIANTSTAG',         matId: 'T4_LEATHER', matQty: 20, growH: null, kennel: false },
  { babyId: 'T6_FARM_GIANTSTAG_MOOSE_BABY', grownId: 'T6_FARM_GIANTSTAG_MOOSE_GROWN', saddledId: 'T6_MOUNT_GIANTSTAG_MOOSE',   matId: 'T6_LEATHER', matQty: 20, growH: null, kennel: false },
  // selaria (kennel)
  { babyId: 'T6_FARM_DIREWOLF_BABY',    grownId: 'T6_FARM_DIREWOLF_GROWN',    saddledId: 'T6_MOUNT_DIREWOLF',           matId: 'T6_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T7_FARM_DIREBOAR_BABY',    grownId: 'T7_FARM_DIREBOAR_GROWN',    saddledId: 'T7_MOUNT_DIREBOAR',           matId: 'T7_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T8_FARM_DIREBEAR_BABY',    grownId: 'T8_FARM_DIREBEAR_GROWN',    saddledId: 'T8_MOUNT_DIREBEAR',           matId: 'T8_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T7_FARM_SWAMPDRAGON_BABY', grownId: 'T7_FARM_SWAMPDRAGON_GROWN', saddledId: 'T7_MOUNT_SWAMPDRAGON',        matId: 'T7_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T8_FARM_MAMMOTH_BABY',     grownId: 'T8_FARM_MAMMOTH_GROWN',     saddledId: 'T8_MOUNT_MAMMOTH_TRANSPORT',  matId: 'T8_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T5_FARM_COUGAR_BABY',      grownId: 'T5_FARM_COUGAR_GROWN',      saddledId: 'T5_MOUNT_COUGAR_KEEPER',      matId: 'T5_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T8_FARM_DRAKE_BABY',       grownId: 'T8_FARM_DRAKE_GROWN',       saddledId: 'T8_MOUNT_DRAKE_FIRE',         matId: 'T8_LEATHER', matQty: 20, growH: 668,  kennel: true },
  // facção T5 — tokens de facção sem preço de mercado (custo de selagem parcial)
  { babyId: 'T5_FARM_MOABIRD_FW_BRIDGEWATCH_BABY',   grownId: 'T5_FARM_MOABIRD_FW_BRIDGEWATCH_GROWN',   saddledId: 'T5_MOUNT_MOABIRD_FW_BRIDGEWATCH',   matId: 'T5_LEATHER', matQty: 20, growH: null, kennel: true, extraMat: 'T1_FACTION_STEPPE_TOKEN_1', extraQty: 5 },
  { babyId: 'T5_FARM_DIREBEAR_FW_FORTSTERLING_BABY',  grownId: 'T5_FARM_DIREBEAR_FW_FORTSTERLING_GROWN',  saddledId: 'T5_MOUNT_DIREBEAR_FW_FORTSTERLING', matId: 'T5_LEATHER', matQty: 20, growH: null, kennel: true, extraMat: 'T1_FACTION_FORTSTERLING_TOKEN_1', extraQty: 5 },
  { babyId: 'T5_FARM_DIREBOAR_FW_LYMHURST_BABY',     grownId: 'T5_FARM_DIREBOAR_FW_LYMHURST_GROWN',     saddledId: 'T5_MOUNT_DIREBOAR_FW_LYMHURST',     matId: 'T5_LEATHER', matQty: 20, growH: null, kennel: true, extraMat: 'T1_FACTION_FOREST_TOKEN_1', extraQty: 5 },
  { babyId: 'T5_FARM_RAM_FW_MARTLOCK_BABY',           grownId: 'T5_FARM_RAM_FW_MARTLOCK_GROWN',           saddledId: 'T5_MOUNT_RAM_FW_MARTLOCK',           matId: 'T5_LEATHER', matQty: 20, growH: null, kennel: true, extraMat: 'T1_FACTION_MOUNTAIN_TOKEN_1', extraQty: 5 },
  { babyId: 'T5_FARM_SWAMPDRAGON_FW_THETFORD_BABY',  grownId: 'T5_FARM_SWAMPDRAGON_FW_THETFORD_GROWN',  saddledId: 'T5_MOUNT_SWAMPDRAGON_FW_THETFORD',  matId: 'T5_LEATHER', matQty: 20, growH: null, kennel: true, extraMat: 'T1_FACTION_SWAMP_TOKEN_1', extraQty: 5 },
  { babyId: 'T5_FARM_GREYWOLF_FW_CAERLEON_BABY',     grownId: 'T5_FARM_GREYWOLF_FW_CAERLEON_GROWN',     saddledId: 'T5_MOUNT_GREYWOLF_FW_CAERLEON',     matId: 'T5_LEATHER', matQty: 20, growH: null, kennel: true, extraMat: 'T1_FACTION_CAERLEON_TOKEN_1', extraQty: 5 },
  { babyId: 'T5_FARM_OWL_FW_BRECILIEN_BABY',         grownId: 'T5_FARM_OWL_FW_BRECILIEN_GROWN',         saddledId: 'T5_MOUNT_OWL_FW_BRECILIEN',         matId: 'T5_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T5_FARM_SPIDER_HELL_BABY',               grownId: 'T5_FARM_SPIDER_HELL_GROWN',               saddledId: 'T5_MOUNT_SPIDER_HELL',               matId: 'T5_LEATHER', matQty: 20, growH: null, kennel: true, extraMat: 'T1_FACTION_CAERLEON_TOKEN_1', extraQty: 5 },
  // facção T8
  { babyId: 'T8_FARM_MOABIRD_FW_BRIDGEWATCH_BABY',   grownId: 'T8_FARM_MOABIRD_FW_BRIDGEWATCH_GROWN',   saddledId: 'T8_MOUNT_MOABIRD_FW_BRIDGEWATCH_ELITE',   matId: 'T8_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T8_FARM_DIREBEAR_FW_FORTSTERLING_BABY',  grownId: 'T8_FARM_DIREBEAR_FW_FORTSTERLING_GROWN',  saddledId: 'T8_MOUNT_DIREBEAR_FW_FORTSTERLING_ELITE', matId: 'T8_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T8_FARM_DIREBOAR_FW_LYMHURST_BABY',     grownId: 'T8_FARM_DIREBOAR_FW_LYMHURST_GROWN',     saddledId: 'T8_MOUNT_DIREBOAR_FW_LYMHURST_ELITE',     matId: 'T8_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T8_FARM_RAM_FW_MARTLOCK_BABY',           grownId: 'T8_FARM_RAM_FW_MARTLOCK_GROWN',           saddledId: 'T8_MOUNT_RAM_FW_MARTLOCK_ELITE',           matId: 'T8_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T8_FARM_SWAMPDRAGON_FW_THETFORD_BABY',  grownId: 'T8_FARM_SWAMPDRAGON_FW_THETFORD_GROWN',  saddledId: 'T8_MOUNT_SWAMPDRAGON_FW_THETFORD_ELITE',  matId: 'T8_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T8_FARM_GREYWOLF_FW_CAERLEON_BABY',     grownId: 'T8_FARM_GREYWOLF_FW_CAERLEON_GROWN',     saddledId: 'T8_MOUNT_GREYWOLF_FW_CAERLEON_ELITE',     matId: 'T8_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T8_FARM_OWL_FW_BRECILIEN_BABY',         grownId: 'T8_FARM_OWL_FW_BRECILIEN_GROWN',         saddledId: 'T8_MOUNT_OWL_FW_BRECILIEN_ELITE',         matId: 'T8_LEATHER', matQty: 20, growH: null, kennel: true },
  { babyId: 'T8_FARM_SPIDER_HELL_BABY',               grownId: 'T8_FARM_SPIDER_HELL_GROWN',               saddledId: 'T8_MOUNT_SPIDER_HELL',                    matId: 'T8_LEATHER', matQty: 20, growH: null, kennel: true },
];

// ─── componente principal ─────────────────────────────────────────────────────
export default function Fazenda() {
  const { s } = useSettings();
  const [tab, setTab] = usePersisted('fazenda-tab', 'plantas');
  const [open, setOpen] = useState(null);

  return (
    <section className="page">
      <header className="page-head">
        <h1>Fazenda</h1>
        <p>Lucratividade de cultivos, criação de animais e selaria de montarias.</p>
      </header>
      <Segmented value={tab} onChange={setTab} options={[['plantas', 'Plantas'], ['animais', 'Animais'], ['selaria', 'Selaria']]} />
      {tab === 'plantas' && <TabPlantas s={s} onOpen={setOpen} />}
      {tab === 'animais' && <TabAnimais s={s} onOpen={setOpen} />}
      {tab === 'selaria' && <TabSelaria s={s} onOpen={setOpen} />}
      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

// ─── Aba: Plantas ─────────────────────────────────────────────────────────────
const PLANTAS_DEF = { types: ['farm', 'herbgarden'], tiers: [4, 5, 6, 7, 8], yield: BASE_YIELD, growsPerDay: 1, sellMode: 'instant', focus: false };
function TabPlantas({ s, onOpen }) {
  const { db } = useItems();
  const [_f, setF] = usePersisted('fazenda', PLANTAS_DEF);
  const f = { ...PLANTAS_DEF, ..._f };
  const set = (p) => setF((o) => ({ ...PLANTAS_DEF, ...o, ...p }));
  const [data, setData] = useState(null);
  const [prog, setProg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  useAutoRefresh(run, !!data);

  const pairs = useMemo(() => {
    if (!db) return [];
    return db.list.filter((it) =>
      it.cat === 'farming' && f.types.includes(it.sub) && f.tiers.includes(it.t) &&
      it.id.includes('_SEED') && !/UNIQUE|_ADC_|_EVENT_|TOKEN|_NONTRADABLE/.test(it.id)
    ).map((seed) => {
      const prodId = seedToProduct(seed.id);
      const prod = db.byId.get(prodId);
      return prod ? { seedId: seed.id, prodId, tier: seed.t } : null;
    }).filter(Boolean);
  }, [db, f.types, f.tiers]);

  async function run() {
    setErr(null); setBusy(true); setData(null);
    try {
      if (!pairs.length) throw new Error('Nenhum item com esses filtros.');
      const ids = [...new Set(pairs.flatMap((p) => [p.seedId, p.prodId]))];
      const map = await getPrices(s.server, ids, BUY_CITIES, [1], { onProgress: (d, t) => setProg({ d, t }) });
      setData({ pairs, map, when: new Date() });
    } catch (e) { setErr(e.message); } finally { setBusy(false); setProg(null); }
  }

  const rows = useMemo(() => {
    if (!data) return [];
    const tax   = taxOf(s);
    const setup = f.sellMode === 'order' ? s.setup : 0;
    // Foco reduz o custo efetivo da semente (retorno de recursos)
    const rr    = f.focus ? returnRate(s, { focus: true }) : 0;
    return data.pairs.map((p) => {
      let seedBuy = null, seedH = null, seedCity = null;
      let prodSell = null, prodH = null, prodCity = null;
      for (const c of BUY_CITIES) {
        const ps = data.map.get(priceKey(p.seedId, c, 1));
        const pp = data.map.get(priceKey(p.prodId, c, 1));
        const sv = f.sellMode === 'instant' ? pp?.bMax : pp?.sMin;
        if (ps?.sMin > 0 && (seedBuy == null || ps.sMin < seedBuy)) { seedBuy = ps.sMin; seedH = ps.sMinH; seedCity = c; }
        if (sv > 0 && (prodSell == null || sv > prodSell)) { prodSell = sv; prodH = f.sellMode === 'instant' ? pp?.bMaxH : pp?.sMinH; prodCity = c; }
      }
      if (!seedBuy || !prodSell) return null;
      const effectiveSeedCost = seedBuy * (1 - rr);
      const revenue     = prodSell * (1 - tax - setup) * f.yield * f.growsPerDay;
      const cost        = effectiveSeedCost * f.growsPerDay;
      const profit      = revenue - cost;
      const profitPerCycle = profit / f.growsPerDay;
      return { ...p, seedBuy, seedH, seedCity, prodSell, prodH, prodCity, profitPerCycle, profit };
    }).filter(Boolean);
  }, [data, f, s]);

  const cols = [
    { key: 'seed', label: 'Semente', value: (r) => r.seedId,
      render: (r) => <ItemCell id={r.seedId} onClick={() => onOpen(r.seedId)} /> },
    { key: 'prod', label: 'Produto', value: (r) => r.prodId,
      render: (r) => <ItemCell id={r.prodId} onClick={() => onOpen(r.prodId)} /> },
    { key: 'seedBuy', label: 'Comprar semente', num: true, value: (r) => r.seedBuy,
      render: (r) => <span className="stack">{r.seedCity && <CityTag city={r.seedCity} small />}<span><Money v={r.seedBuy} /><Age h={r.seedH} /></span></span> },
    { key: 'prodSell', label: 'Vender produto (un.)', num: true, value: (r) => r.prodSell,
      render: (r) => <span className="stack">{r.prodCity && <CityTag city={r.prodCity} small />}<span><Money v={r.prodSell} /><Age h={r.prodH} /></span></span> },
    { key: 'profitPerCycle', label: 'Lucro por ciclo', num: true, value: (r) => r.profitPerCycle,
      render: (r) => <Money v={r.profitPerCycle} sign /> },
    { key: 'profit', label: 'Lucro/dia (1 plot)', num: true, value: (r) => r.profit,
      render: (r) => <strong style={{ color: r.profit >= 0 ? 'var(--pos)' : 'var(--neg)' }}><Money v={r.profit} sign /></strong> },
  ];

  return (
    <>
      <div className="panel filters">
        <div className="filters-grid two">
          <Field label="Tipo de plantio">
            <Chips options={FARM_TYPES.map((t) => t.id)} value={f.types} onChange={(v) => set({ types: v })} render={(id) => FARM_TYPES.find((t) => t.id === id).label} />
          </Field>
          <Field label="Tiers">
            <Chips options={[1,2,3,4,5,6,7,8]} value={f.tiers} onChange={(v) => set({ tiers: v })} render={(t) => 'T' + t} />
          </Field>
        </div>
        <div className="filters-grid">
          <Field label={`Rendimento por semente (${f.yield} itens)`}>
            <input type="range" min="10" max="80" value={f.yield} onChange={(e) => set({ yield: +e.target.value })} style={{ width: 180 }} />
          </Field>
          <Field label="Ciclos de colheita por dia">
            <input type="number" min="0.1" max="10" step="0.1" value={f.growsPerDay} onChange={(e) => set({ growsPerDay: Math.max(0.1, +e.target.value || 1) })} style={{ width: 80 }} />
          </Field>
          <Field label="Como vender">
            <Segmented value={f.sellMode} onChange={(v) => set({ sellMode: v })} options={[['instant', 'Venda direta'], ['order', 'Ordem de venda']]} />
          </Field>
          <Field label="Foco">
            <label className="check"><input type="checkbox" checked={!!f.focus} onChange={(e) => set({ focus: e.target.checked })} /> Usar foco (reduz custo de sementes)</label>
          </Field>
        </div>
        <div className="row end">
          <button type="button" className="btn primary" onClick={run} disabled={busy || !db || !f.types.length || !f.tiers.length}>
            {busy ? 'Buscando…' : 'Calcular fazenda'}
          </button>
        </div>
      </div>
      {prog && <Progress done={prog.d} total={prog.t} />}
      {err  && <Notice kind="error">{err}</Notice>}
      {data && <p className="result-meta">{rows.length} cultivos · {f.yield} itens/semente · {f.growsPerDay}× por dia{f.focus ? ' · foco ativo' : ''} · {data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}
      {data && <SortTable columns={cols} rows={rows} initialSort={{ key: 'profit', dir: -1 }} rowKey={(r) => r.seedId} empty="Sem preços para calcular. Tente outros tiers." />}
      {!data && !busy && <p className="empty-state">Clique em <b>Calcular fazenda</b> para ver o lucro de cada cultivo.</p>}
    </>
  );
}

const ANIMAIS_DEF = { foodQty: 9, prodQty: 9, premium: false, focus: false, sellMode: 'instant' };
// ─── Aba: Animais ─────────────────────────────────────────────────────────────
function TabAnimais({ s, onOpen }) {
  const [_f, setF] = usePersisted('fazenda-animais', ANIMAIS_DEF);
  const f = { ...ANIMAIS_DEF, ..._f };
  const set = (p) => setF((o) => ({ ...ANIMAIS_DEF, ...o, ...p }));
  const [data, setData] = useState(null);
  const [prog, setProg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  useAutoRefresh(run, !!data);

  // Premium dobra produção; foco reduz consumo de alimento via returnRate
  const effectiveProdQty = f.premium ? f.prodQty * 2 : f.prodQty;

  async function run() {
    setErr(null); setBusy(true); setData(null);
    try {
      const ids = new Set();
      PASTURE_ANIMALS.forEach((a) => {
        ids.add(a.babyId); ids.add(a.foodId);
        if (a.productId) ids.add(a.productId);
        if (a.meatId)    ids.add(a.meatId);
      });
      const map = await getPrices(s.server, [...ids], [...new Set([...BUY_CITIES, ...ALL_CITIES])], [1], { onProgress: (d, t) => setProg({ d, t }) });
      setData({ map, when: new Date() });
    } catch (e) { setErr(e.message); } finally { setBusy(false); setProg(null); }
  }

  const rows = useMemo(() => {
    if (!data) return [];
    const tax   = taxOf(s);
    const setup = f.sellMode === 'order' ? s.setup : 0;
    // Foco reduz custo de alimento (retorno de recursos no ciclo)
    const rr    = f.focus ? returnRate(s, { focus: true }) : 0;
    return PASTURE_ANIMALS.map((a) => {
      let babyPrice = null, babyCity = null, babyH = null;
      let foodPrice = null, foodCity = null, foodH = null;
      let prodPrice = null, prodCity = null, prodH = null;
      let meatPrice = null, meatCity = null;

      for (const c of BUY_CITIES) {
        const p = data.map.get(priceKey(a.babyId, c, 1));
        if (p?.sMin > 0 && (babyPrice == null || p.sMin < babyPrice)) { babyPrice = p.sMin; babyCity = c; babyH = p.sMinH; }
      }
      for (const c of BUY_CITIES) {
        const p = data.map.get(priceKey(a.foodId, c, 1));
        if (p?.sMin > 0 && (foodPrice == null || p.sMin < foodPrice)) { foodPrice = p.sMin; foodCity = c; foodH = p.sMinH; }
      }
      if (a.productId) {
        for (const c of ALL_CITIES) {
          const p = data.map.get(priceKey(a.productId, c, 1));
          const sv = f.sellMode === 'instant' ? p?.bMax : p?.sMin;
          if (sv > 0 && (prodPrice == null || sv > prodPrice)) { prodPrice = sv; prodCity = c; prodH = f.sellMode === 'instant' ? p?.bMaxH : p?.sMinH; }
        }
      }
      if (a.meatId) {
        for (const c of ALL_CITIES) {
          const p = data.map.get(priceKey(a.meatId, c, 1));
          const sv = f.sellMode === 'instant' ? p?.bMax : p?.sMin;
          if (sv > 0 && (meatPrice == null || sv > meatPrice)) { meatPrice = sv; meatCity = c; }
        }
      }

      const effectiveFoodQty  = f.foodQty * (1 - rr);
      const foodCostPerCycle  = foodPrice != null ? foodPrice * effectiveFoodQty : null;
      const prodRevPerCycle   = prodPrice != null ? prodPrice * effectiveProdQty * (1 - tax - setup) : null;
      const profitPerCycle    = prodRevPerCycle != null && foodCostPerCycle != null ? prodRevPerCycle - foodCostPerCycle : null;
      const profitPerDay      = profitPerCycle != null ? profitPerCycle * CYCLES_PER_DAY : null;

      return { a, babyPrice, babyCity, babyH, foodPrice, foodCity, foodH, prodPrice, prodCity, prodH, meatPrice, meatCity, foodCostPerCycle, prodRevPerCycle, profitPerCycle, profitPerDay };
    });
  }, [data, f, s, effectiveProdQty]);

  const cols = [
    { key: 'animal', label: 'Animal', value: (r) => r.a.label,
      render: (r) => (
        <span className="stack">
          <ItemCell id={r.a.babyId} onClick={() => onOpen(r.a.babyId)} />
          {r.a.productId
            ? <span className="muted small">{r.a.productLabel} · bônus: {r.a.cityBonus || '—'}</span>
            : <span className="muted small">Sem produto recorrente (só carne)</span>}
        </span>
      ) },
    { key: 'babyPrice', label: 'Filhote (comprar)', num: true, value: (r) => r.babyPrice,
      render: (r) => r.babyPrice
        ? <span className="stack">{r.babyCity && <CityTag city={r.babyCity} small />}<span><Money v={r.babyPrice} /><Age h={r.babyH} /></span></span>
        : '—' },
    { key: 'foodCostPerCycle', label: `Alimento/ciclo`, num: true, value: (r) => r.foodCostPerCycle,
      render: (r) => r.foodCostPerCycle != null
        ? <span className="stack">{r.foodCity && <CityTag city={r.foodCity} small />}<span><Money v={r.foodCostPerCycle} /><span className="muted small"> {r.a.foodLabel}</span></span></span>
        : '—' },
    { key: 'prodRevPerCycle', label: `Produto/ciclo (${effectiveProdQty}×)`, num: true, value: (r) => r.prodRevPerCycle,
      render: (r) => r.prodRevPerCycle != null
        ? <span className="stack">{r.prodCity && <CityTag city={r.prodCity} small />}<Money v={r.prodRevPerCycle} /></span>
        : r.a.productId ? '—' : <span className="muted">sem produto</span> },
    { key: 'profitPerCycle', label: 'Lucro/ciclo', num: true, value: (r) => r.profitPerCycle,
      render: (r) => r.profitPerCycle != null
        ? <span style={{ color: r.profitPerCycle >= 0 ? 'var(--pos)' : 'var(--neg)' }}><Money v={r.profitPerCycle} sign /></span>
        : '—' },
    { key: 'profitPerDay', label: 'Lucro/dia', num: true, value: (r) => r.profitPerDay,
      render: (r) => r.profitPerDay != null
        ? <strong style={{ color: r.profitPerDay >= 0 ? 'var(--pos)' : 'var(--neg)' }}><Money v={r.profitPerDay} sign /></strong>
        : '—' },
    { key: 'meatPrice', label: 'Carne (ao abater)', num: true, value: (r) => r.meatPrice,
      render: (r) => r.meatPrice
        ? <span className="stack">{r.meatCity && <CityTag city={r.meatCity} small />}<Money v={r.meatPrice} /></span>
        : '—' },
  ];

  return (
    <>
      <div className="panel filters">
        <div className="filters-grid">
          <Field label={`Alimento favorito/ciclo (${f.foodQty} un.)`}>
            <input type="number" min="1" max="50" value={f.foodQty} onChange={(e) => set({ foodQty: Math.max(1, +e.target.value || 9) })} />
          </Field>
          <Field label={`Produto/ciclo sem premium (${f.prodQty} un.)`}>
            <input type="number" min="1" max="50" value={f.prodQty} onChange={(e) => set({ prodQty: Math.max(1, +e.target.value || 9) })} />
          </Field>
          <Field label="Como vender produtos">
            <Segmented value={f.sellMode} onChange={(v) => set({ sellMode: v })} options={[['instant', 'Venda direta'], ['order', 'Ordem de venda']]} />
          </Field>
        </div>
        <div className="filters-grid">
          <Field label="Premium">
            <label className="check"><input type="checkbox" checked={!!f.premium} onChange={(e) => set({ premium: e.target.checked })} /> Dobra produção de ovos/leite</label>
          </Field>
          <Field label="Foco">
            <label className="check"><input type="checkbox" checked={!!f.focus} onChange={(e) => set({ focus: e.target.checked })} /> Usar foco (reduz consumo de alimento)</label>
          </Field>
        </div>
        <div className="row end">
          <button type="button" className="btn primary" onClick={run} disabled={busy}>
            {busy ? 'Buscando…' : 'Calcular animais'}
          </button>
        </div>
      </div>
      <Notice>
        Dados (albionfreemarket.com): ciclo 22h · alimento favorito = 9 un./ciclo · produção base ≈ 9 itens/ciclo · premium dobra ovos/leite · foco reduz consumo de alimento.
        Baby-back sem nurturing: Galinha 60% · Cabra 73% · Ganso 80% · Ovelha 87% · Porco 91% · Vaca 93%.
      </Notice>
      {prog && <Progress done={prog.d} total={prog.t} />}
      {err  && <Notice kind="error">{err}</Notice>}
      {data && <p className="result-meta">Ciclo 22h · {effectiveProdQty} produtos/ciclo{f.premium ? ' (premium)' : ''}{f.focus ? ' · foco ativo' : ''} · {data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}
      {data && <SortTable columns={cols} rows={rows} initialSort={{ key: 'profitPerDay', dir: -1 }} rowKey={(r) => r.a.id} empty="Sem preços disponíveis." />}
      {!data && !busy && <p className="empty-state">Clique em <b>Calcular animais</b> para buscar preços de filhotes, alimentos e produtos.</p>}
    </>
  );
}

// ─── Aba: Selaria ─────────────────────────────────────────────────────────────
// Cada montaria gera até 3 linhas:
//   crescer  — compra filhote, vende adulto sem sela
//   selar    — compra adulto + materiais, vende selado
//   completo — compra filhote + materiais, vende selado (pipeline total)
const SELARIA_DEF = { onlyKennel: false, sellMode: 'instant', focus: false, stages: ['crescer', 'selar', 'completo'] };
function TabSelaria({ s, onOpen }) {
  const [_f, setF] = usePersisted('fazenda-selaria', SELARIA_DEF);
  const f = { ...SELARIA_DEF, ..._f };
  const set = (p) => setF((o) => ({ ...SELARIA_DEF, ...o, ...p }));
  const [data, setData] = useState(null);
  const [prog, setProg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  useAutoRefresh(run, !!data);

  const triples = f.onlyKennel ? MOUNT_TRIPLES.filter((t) => t.kennel) : MOUNT_TRIPLES;

  async function run() {
    setErr(null); setBusy(true); setData(null);
    try {
      const ids = new Set();
      const histIds = new Set();
      triples.forEach((t) => {
        ids.add(t.babyId); ids.add(t.grownId);
        if (t.saddledId) { ids.add(t.saddledId); histIds.add(t.saddledId); }
        if (t.matId)     ids.add(t.matId);
        histIds.add(t.grownId);
      });
      const cities = [...new Set([...BUY_CITIES, ...ALL_CITIES])];
      let prog2 = 0, total2 = 1;
      const [map, hist] = await Promise.all([
        getPrices(s.server, [...ids], cities, [1], { onProgress: (d, t) => { setProg({ d: d + prog2, t: t + total2 }); } }),
        getHistory(s.server, [...histIds], ALL_CITIES, 1, 7, 24).then((h) => { prog2 = 1; return h; }),
      ]);
      setData({ map, hist, when: new Date() });
    } catch (e) { setErr(e.message); } finally { setBusy(false); setProg(null); }
  }

  const rows = useMemo(() => {
    if (!data) return [];
    const tax   = taxOf(s);
    const setup = f.sellMode === 'order' ? s.setup : 0;
    const rr    = f.focus ? returnRate(s, { focus: true }) : 0;

    // volume médio/dia últimos 7 dias por (itemId|city)
    const lim = Date.now() - 7 * 864e5;
    const volMap = new Map();
    for (const h of data.hist || []) {
      let n = 0;
      for (const p of h.points) if (p.t.getTime() >= lim) n += p.count;
      const key = h.id + '|' + h.city;
      volMap.set(key, (volMap.get(key) || 0) + Math.round(n / 7));
    }

    const out   = [];

    for (const t of triples) {
      // Preços base
      let babyPrice = null, babyCity = null, babyH = null;
      let grownPrice = null, grownCity = null, grownH = null;
      let saddledPrice = null, saddledCity = null, saddledH = null;
      let matPrice = null, matCity = null;

      for (const c of BUY_CITIES) {
        const pb = data.map.get(priceKey(t.babyId, c, 1));
        if (pb?.sMin > 0 && (babyPrice == null || pb.sMin < babyPrice)) { babyPrice = pb.sMin; babyCity = c; babyH = pb.sMinH; }
        const pg = data.map.get(priceKey(t.grownId, c, 1));
        if (pg?.sMin > 0 && (grownPrice == null || pg.sMin < grownPrice)) { grownPrice = pg.sMin; grownCity = c; grownH = pg.sMinH; }
        if (t.matId) {
          const pm = data.map.get(priceKey(t.matId, c, 1));
          if (pm?.sMin > 0 && (matPrice == null || pm.sMin < matPrice)) { matPrice = pm.sMin; matCity = c; }
        }
      }
      if (t.saddledId) {
        for (const c of ALL_CITIES) {
          const ps = data.map.get(priceKey(t.saddledId, c, 1));
          const sv = f.sellMode === 'instant' ? ps?.bMax : ps?.sMin;
          if (sv > 0 && (saddledPrice == null || sv > saddledPrice)) {
            saddledPrice = sv; saddledCity = c;
            saddledH = f.sellMode === 'instant' ? ps?.bMaxH : ps?.sMinH;
          }
        }
      }

      // Material total (com retorno de foco sobre materiais de selagem, não sobre o animal)
      const effectiveMatQty = t.matId ? t.matQty * (1 - rr) : 0;
      const matCost         = t.matId && matPrice != null ? matPrice * effectiveMatQty : null;
      const hasMatPrice     = !t.matId || matCost != null;

      // ── Linha 1: Crescer (filhote → adulto) ──────────────────────────────────
      if (f.stages.includes('crescer')) {
        let grownSell = null, grownSellCity = null, grownSellH = null;
        for (const c of ALL_CITIES) {
          const pg = data.map.get(priceKey(t.grownId, c, 1));
          const sv = f.sellMode === 'instant' ? pg?.bMax : pg?.sMin;
          if (sv > 0 && (grownSell == null || sv > grownSell)) {
            grownSell = sv; grownSellCity = c;
            grownSellH = f.sellMode === 'instant' ? pg?.bMaxH : pg?.sMinH;
          }
        }
        const grownNet  = grownSell != null ? grownSell * (1 - tax - setup) : null;
        const growProfit = grownNet != null && babyPrice != null ? grownNet - babyPrice : null;
        const growRoi    = growProfit != null && babyPrice > 0 ? growProfit / babyPrice : null;
        const growVol = grownSellCity ? (volMap.get(t.grownId + '|' + grownSellCity) || 0) : 0;
        out.push({ key: t.babyId + '_crescer', t, stage: 'crescer', label: 'Crescer',
          buyItem: t.babyId, buyPrice: babyPrice, buyCity: babyCity, buyH: babyH,
          matCost: null, matCity: null,
          sellItem: t.grownId, sellPrice: grownSell, sellCity: grownSellCity, sellH: grownSellH,
          profit: growProfit, roi: growRoi, vol: growVol });
      }

      // ── Linha 2: Selar (adulto → selado) ─────────────────────────────────────
      if (f.stages.includes('selar') && t.saddledId) {
        const saddledNet = saddledPrice != null ? saddledPrice * (1 - tax - setup) : null;
        const totalBuy   = grownPrice != null && hasMatPrice ? grownPrice + (matCost || 0) : null;
        const sadProfit  = saddledNet != null && totalBuy != null ? saddledNet - totalBuy : null;
        const sadRoi     = sadProfit != null && totalBuy > 0 ? sadProfit / totalBuy : null;
        const sadVol = saddledCity ? (volMap.get(t.saddledId + '|' + saddledCity) || 0) : 0;
        out.push({ key: t.babyId + '_selar', t, stage: 'selar', label: 'Selar',
          buyItem: t.grownId, buyPrice: grownPrice, buyCity: grownCity, buyH: grownH,
          matCost, matCity,
          sellItem: t.saddledId, sellPrice: saddledPrice, sellCity: saddledCity, sellH: saddledH,
          profit: sadProfit, roi: sadRoi, vol: sadVol });
      }

      // ── Linha 3: Completo (filhote → selado) ─────────────────────────────────
      if (f.stages.includes('completo') && t.saddledId) {
        const saddledNet = saddledPrice != null ? saddledPrice * (1 - tax - setup) : null;
        const totalBuy   = babyPrice != null && hasMatPrice ? babyPrice + (matCost || 0) : null;
        const totProfit  = saddledNet != null && totalBuy != null ? saddledNet - totalBuy : null;
        const totRoi     = totProfit != null && totalBuy > 0 ? totProfit / totalBuy : null;
        const totVol = saddledCity ? (volMap.get(t.saddledId + '|' + saddledCity) || 0) : 0;
        out.push({ key: t.babyId + '_completo', t, stage: 'completo', label: 'Filhote→Selado',
          buyItem: t.babyId, buyPrice: babyPrice, buyCity: babyCity, buyH: babyH,
          matCost, matCity,
          sellItem: t.saddledId, sellPrice: saddledPrice, sellCity: saddledCity, sellH: saddledH,
          profit: totProfit, roi: totRoi, vol: totVol });
      }
    }
    return out.filter((r) => r.buyPrice != null || r.sellPrice != null);
  }, [data, f, s, triples]);

  const STAGE_LABELS = { crescer: 'Crescer', selar: 'Selar', completo: 'Filhote→Selado' };

  const cols = [
    { key: 'animal', label: 'Montaria', value: (r) => r.t.babyId,
      render: (r) => (
        <span className="stack">
          <ItemCell id={r.t.babyId} onClick={() => onOpen(r.t.babyId)} />
          <span className="muted small">{r.t.kennel ? 'Selaria' : 'Pasto'}{r.t.growH ? ` · ${r.t.growH}h` : ''}</span>
        </span>
      ) },
    { key: 'stage', label: 'Etapa', value: (r) => r.stage,
      render: (r) => <span className={`stage-badge stage-${r.stage}`}>{r.label}</span> },
    { key: 'buyItem', label: 'Comprar', value: (r) => r.buyPrice,
      render: (r) => (
        <span className="stack">
          <ItemCell id={r.buyItem} onClick={() => onOpen(r.buyItem)} />
          {r.buyPrice != null
            ? <span>{r.buyCity && <CityTag city={r.buyCity} small />} <Money v={r.buyPrice} /><Age h={r.buyH} /></span>
            : <span className="muted">sem preço</span>}
          {r.matCost != null && r.matCost > 0 && (
            <span className="mat-row">
              <img src={`https://render.albiononline.com/v1/item/${r.t.matId}.png`} className="mat-icon" alt="" />
              <span className="muted">{r.t.matQty}×</span>
              {r.matCity && <CityTag city={r.matCity} small />}
              <Money v={r.matCost} />
              {r.t.extraMat && <span className="muted"> +tokens</span>}
            </span>
          )}
        </span>
      ) },
    { key: 'sellItem', label: 'Vender', value: (r) => r.sellPrice,
      render: (r) => (
        <span className="stack">
          <ItemCell id={r.sellItem} onClick={() => onOpen(r.sellItem)} />
          {r.sellPrice != null
            ? <span>{r.sellCity && <CityTag city={r.sellCity} small />} <Money v={r.sellPrice} /><Age h={r.sellH} /></span>
            : <span className="muted">sem preço</span>}
        </span>
      ) },
    { key: 'profit', label: 'Lucro', num: true, value: (r) => r.profit,
      render: (r) => r.profit != null
        ? <strong style={{ color: r.profit >= 0 ? 'var(--pos)' : 'var(--neg)' }}><Money v={r.profit} sign /></strong>
        : '—' },
    { key: 'roi', label: 'ROI', num: true, value: (r) => r.roi,
      render: (r) => {
        if (r.roi == null) return '—';
        const pct = (r.roi * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
        return <span style={{ color: r.roi >= 0 ? 'var(--pos)' : 'var(--neg)' }}>{pct}%</span>;
      } },
    { key: 'vol', label: 'Vol/dia', num: true, value: (r) => r.vol,
      render: (r) => r.vol > 0 ? (r.vol >= 1000 ? (r.vol / 1000).toFixed(1) + 'k' : String(r.vol)) : '—' },
  ];

  return (
    <>
      <div className="panel filters">
        <div className="filters-grid">
          <Field label="Etapas a mostrar">
            <Chips
              options={['crescer', 'selar', 'completo']}
              value={f.stages}
              onChange={(v) => set({ stages: v })}
              render={(s) => STAGE_LABELS[s]}
            />
          </Field>
          <Field label="Mostrar apenas selaria">
            <label className="check"><input type="checkbox" checked={!!f.onlyKennel} onChange={(e) => set({ onlyKennel: e.target.checked })} /> Apenas montarias raras</label>
          </Field>
          <Field label="Como vender">
            <Segmented value={f.sellMode} onChange={(v) => set({ sellMode: v })} options={[['instant', 'Venda direta'], ['order', 'Ordem de venda']]} />
          </Field>
          <Field label="Foco">
            <label className="check"><input type="checkbox" checked={!!f.focus} onChange={(e) => set({ focus: e.target.checked })} /> Usar foco (reduz materiais de selagem)</label>
          </Field>
        </div>
        <div className="row end">
          <button type="button" className="btn primary" onClick={run} disabled={busy}>
            {busy ? 'Buscando…' : 'Calcular selaria'}
          </button>
        </div>
      </div>
      <Notice>
        Tempo de crescimento (cavalos/bois, sem premium): T3=44h · T4=92h · T5=140h · T6=188h · T7=236h · T8=284h. Premium = metade.
        Montarias faccionais: custo inclui couro + tokens de facção (tokens sem preço de mercado — não somados ao custo).
      </Notice>
      {prog && <Progress done={prog.d} total={prog.t} />}
      {err  && <Notice kind="error">{err}</Notice>}
      {data && <p className="result-meta">{rows.length} linhas{f.focus ? ' · foco ativo' : ''} · {data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}
      {data && <SortTable columns={cols} rows={rows} initialSort={{ key: 'profit', dir: -1 }} rowKey={(r) => r.key} empty="Sem preços disponíveis." />}
      {!data && !busy && <p className="empty-state">Clique em <b>Calcular selaria</b> para ver as 3 etapas de cada montaria.</p>}
    </>
  );
}
