import { useMemo, useState } from 'react';
import { getPrices, priceKey, useAutoRefresh } from '../lib/api';
import { BUY_CITIES } from '../lib/constants';
import { returnRate } from '../lib/calc';
import { useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, Chips, CityTag, Field, ItemCell, ItemSearch, Money, Notice, Progress, Segmented, SortTable } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

// ── Diários ────────────────────────────────────────────────────────────────
const JOURNAL_TYPES = [
  { id: 'WARRIOR', label: 'Guerreiro' },
  { id: 'HUNTER', label: 'Caçador' },
  { id: 'MAGE', label: 'Mago' },
  { id: 'TOOLMAKER', label: 'Artesão' },
  { id: 'MERCENARY', label: 'Mercenário' },
  { id: 'WOOD', label: 'Lenhador' },
  { id: 'ORE', label: 'Minerador' },
  { id: 'HIDE', label: 'Caçador de Pele' },
  { id: 'FIBER', label: 'Colhedor de Fibra' },
  { id: 'STONE', label: 'Pedreiro' },
  { id: 'FISHER', label: 'Pescador' },
];
const DIARIOS_DEF = { types: JOURNAL_TYPES.map((j) => j.id), tiers: [4, 5, 6] };

function Diarios() {
  const { s } = useSettings();
  const { db } = useItems();
  const [_f, setF] = usePersisted('diarios', DIARIOS_DEF);
  const f = { ...DIARIOS_DEF, ..._f };
  const set = (p) => setF((o) => ({ ...DIARIOS_DEF, ...o, ...p }));
  const [data, setData] = useState(null);
  const [prog, setProg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  useAutoRefresh(run, !!data);
  const [open, setOpen] = useState(null);

  async function run() {
    setErr(null); setBusy(true); setData(null);
    try {
      const combos = JOURNAL_TYPES.filter((j) => f.types.includes(j.id))
        .flatMap((j) => f.tiers.map((t) => ({ j, t, empty: `T${t}_JOURNAL_${j.id}_EMPTY`, full: `T${t}_JOURNAL_${j.id}_FULL` })));
      if (!combos.length) throw new Error('Marque ao menos um tipo e um tier.');
      const ids = combos.flatMap((c) => [c.empty, c.full]);
      const map = await getPrices(s.server, ids, BUY_CITIES, [1], { onProgress: (d, t) => setProg({ d, t }) });
      setData({ combos, map, when: new Date() });
    } catch (e) { setErr(e.message); } finally { setBusy(false); setProg(null); }
  }

  const rows = useMemo(() => {
    if (!data) return [];
    const tax = 1 - (s.premium ? s.taxPremium : s.taxFree);
    return data.combos.map((c) => {
      let buyEmpty = null, buyEmptyH = null, buyEmptyCity = null;
      let buyFull = null, buyFullH = null, buyFullCity = null;
      let sellFull = null, sellFullH = null, sellFullCity = null;
      for (const city of BUY_CITIES) {
        const pe = data.map.get(priceKey(c.empty, city, 1));
        const pf = data.map.get(priceKey(c.full, city, 1));
        if (pe?.sMin > 0 && (buyEmpty == null || pe.sMin < buyEmpty)) { buyEmpty = pe.sMin; buyEmptyH = pe.sMinH; buyEmptyCity = city; }
        if (pf?.sMin > 0 && (buyFull == null || pf.sMin < buyFull)) { buyFull = pf.sMin; buyFullH = pf.sMinH; buyFullCity = city; }
        if (pf?.bMax > 0 && (sellFull == null || pf.bMax > sellFull)) { sellFull = pf.bMax; sellFullH = pf.bMaxH; sellFullCity = city; }
      }
      const profitFarm = buyEmpty != null && sellFull != null ? sellFull * tax - buyEmpty : null;
      const profitBuy = buyFull != null && sellFull != null ? sellFull * tax - buyFull : null;
      return { ...c, buyEmpty, buyEmptyH, buyEmptyCity, buyFull, buyFullH, buyFullCity, sellFull, sellFullH, sellFullCity, profitFarm, profitBuy };
    }).filter((r) => r.profitFarm != null || r.profitBuy != null)
      .sort((a, b) => (b.profitFarm ?? -Infinity) - (a.profitFarm ?? -Infinity));
  }, [data, s]);

  const columns = [
    { key: 'item', label: 'Diário', value: (r) => r.full, render: (r) => <ItemCell id={r.full} onClick={() => setOpen(r.full)} sub={<span>T{r.t} · {r.j.label}</span>} /> },
    { key: 'buyEmpty', label: 'Comprar vazio', num: true, value: (r) => r.buyEmpty, render: (r) => <span className="stack">{r.buyEmptyCity && <CityTag city={r.buyEmptyCity} small />}<span><Money v={r.buyEmpty} /><Age h={r.buyEmptyH} /></span></span> },
    { key: 'buyFull', label: 'Comprar cheio', num: true, value: (r) => r.buyFull, render: (r) => <span className="stack">{r.buyFullCity && <CityTag city={r.buyFullCity} small />}<span><Money v={r.buyFull} /><Age h={r.buyFullH} /></span></span> },
    { key: 'sell', label: 'Vender cheio', num: true, value: (r) => r.sellFull, render: (r) => <span className="stack">{r.sellFullCity && <CityTag city={r.sellFullCity} small />}<span><Money v={r.sellFull} /><Age h={r.sellFullH} /></span></span> },
    { key: 'profitFarm', label: 'Lucro Farm', num: true, value: (r) => r.profitFarm, render: (r) => <Money v={r.profitFarm} sign /> },
    { key: 'profitBuy', label: 'Lucro Compra', num: true, value: (r) => r.profitBuy, render: (r) => <Money v={r.profitBuy} sign /> },
  ];

  return (
    <>
      <div className="panel filters">
        <div className="filters-grid two">
          <Field label="Tipos de diário">
            <Chips options={JOURNAL_TYPES.map((j) => j.id)} value={f.types} onChange={(v) => set({ types: v })} render={(id) => JOURNAL_TYPES.find((j) => j.id === id).label} />
          </Field>
          <Field label="Tiers"><Chips options={[2, 3, 4, 5, 6, 7, 8]} value={f.tiers} onChange={(v) => set({ tiers: v })} render={(t) => 'T' + t} /></Field>
        </div>
        <div className="row end">
          <button type="button" className="btn primary" onClick={run} disabled={busy || !db || !f.types.length || !f.tiers.length}>
            {busy ? 'Buscando…' : 'Calcular diários'}
          </button>
        </div>
      </div>
      {prog && <Progress done={prog.d} total={prog.t} />}
      {err && <Notice kind="error">{err}</Notice>}
      {data && <p className="result-meta">{rows.length} diários com preço · <b>Lucro Farm</b>: compra vazio → enche jogando → vende cheio · <b>Lucro Compra</b>: compra cheio barato → vende mais caro · {data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}
      {data && <SortTable columns={columns} rows={rows} initialSort={{ key: 'profitFarm', dir: -1 }} rowKey={(r) => r.empty} empty="Sem preços para diários nessa seleção." />}
      {!data && !busy && <p className="empty-state">Clique em <b>Calcular diários</b> para ver o lucro de vender diários cheios.</p>}
      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

// ── Calculadora de RRR ─────────────────────────────────────────────────────
function RRR() {
  const { s, set } = useSettings();
  const rrSteps = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120];
  const baseBonus = s.rrBase;
  return (
    <>
      <div className="panel">
        <p className="muted small">Ajuste os bônus nas configurações (<a href="#/ajustes">Ajustes</a>) para ver sua taxa atual. A tabela mostra como cada nível de bônus base afeta o retorno.</p>
        <dl className="kv" style={{ maxWidth: 420 }}>
          <dt>Seu bônus base atual</dt><dd>{(baseBonus * 100).toFixed(1)}%</dd>
          <dt>Sem bônus de cidade, sem foco</dt><dd className="pos">{(returnRate(s, { cityBonus: 0, focus: false }) * 100).toFixed(1)}%</dd>
          <dt>Com bônus de cidade de refino</dt><dd className="pos">{(returnRate(s, { cityBonus: s.rrRefine, focus: false }) * 100).toFixed(1)}%</dd>
          <dt>Com foco</dt><dd className="pos">{(returnRate(s, { cityBonus: 0, focus: true }) * 100).toFixed(1)}%</dd>
          <dt>Com bônus de cidade + foco</dt><dd className="pos">{(returnRate(s, { cityBonus: s.rrRefine, focus: true }) * 100).toFixed(1)}%</dd>
        </dl>
      </div>
      <div className="table-wrap">
        <table className="data compact">
          <thead><tr><th>Bônus base</th><th className="num">Sem cidade/foco</th><th className="num">Com bônus cidade</th><th className="num">Com foco</th><th className="num">Cidade + foco</th></tr></thead>
          <tbody>
            {rrSteps.map((step) => {
              const bonus = step / 100;
              const fakeS = { ...s, rrBase: bonus };
              return (
                <tr key={step} className={Math.abs(bonus - baseBonus) < 0.001 ? 'hot' : ''}>
                  <td>{step}%</td>
                  <td className="num">{(returnRate(fakeS, { cityBonus: 0, focus: false }) * 100).toFixed(1)}%</td>
                  <td className="num">{(returnRate(fakeS, { cityBonus: s.rrRefine, focus: false }) * 100).toFixed(1)}%</td>
                  <td className="num">{(returnRate(fakeS, { cityBonus: 0, focus: true }) * 100).toFixed(1)}%</td>
                  <td className="num">{(returnRate(fakeS, { cityBonus: s.rrRefine, focus: true }) * 100).toFixed(1)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ── Calculadora de Reparo ─────────────────────────────────────────────────
function Reparo() {
  const { db } = useItems();
  const [itemId, setItemId] = useState(null);
  const [wear, setWear] = useState(100);
  const [open, setOpen] = useState(null);

  const value = db && itemId ? (db.values[itemId] ?? db.values[itemId?.split('@')[0]] ?? 0) : 0;
  // Repair cost ≈ item_silver_value × 0.1 × (wear / 100)
  const repairCost = value > 0 ? Math.round(value * 0.1 * (wear / 100)) : null;

  return (
    <>
      <div className="panel">
        <div className="filters-grid">
          <Field label="Item">
            <ItemSearch onSelect={setItemId} placeholder="Nome do item (ex.: bolsa, espada larga)" />
          </Field>
          <Field label="Desgaste (%)">
            <input type="number" min="0" max="100" value={wear} onChange={(e) => setWear(Math.min(100, Math.max(0, +e.target.value || 0)))} />
          </Field>
        </div>
        {itemId && (
          <div style={{ marginTop: 16 }}>
            <ItemCell id={itemId} onClick={() => setOpen(itemId)} />
            <dl className="kv" style={{ marginTop: 12, maxWidth: 360 }}>
              <dt>Valor base do item</dt><dd>{value > 0 ? value.toLocaleString('pt-BR') + ' silver' : '—'}</dd>
              <dt>Desgaste</dt><dd>{wear}%</dd>
              <dt>Custo de reparo estimado</dt><dd className={repairCost > 0 ? 'neg' : ''}>{repairCost != null && repairCost > 0 ? repairCost.toLocaleString('pt-BR') + ' silver' : '—'}</dd>
            </dl>
            <p className="muted small" style={{ marginTop: 8 }}>Estimativa baseada no valor de crafting do item. O custo real varia conforme o tipo, tier e cidade de reparo.</p>
          </div>
        )}
        {!itemId && <p className="muted small" style={{ marginTop: 8 }}>Busque um item para estimar o custo de reparo.</p>}
      </div>
      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

// ── Página principal ───────────────────────────────────────────────────────
export default function Utilitarios() {
  const [tab, setTab] = usePersisted('util-tab', 'diarios');

  return (
    <section className="page">
      <header className="page-head">
        <h1>Utilitários</h1>
        <p>Ferramentas de apoio: diários de fama, tabela de retorno de recursos (RRR) e estimativa de reparo.</p>
      </header>
      <Segmented value={tab} onChange={setTab} options={[['diarios', 'Diários de fama'], ['rrr', 'Retorno de recursos (RRR)'], ['reparo', 'Reparo']]} />
      {tab === 'diarios' && <Diarios />}
      {tab === 'rrr' && <RRR />}
      {tab === 'reparo' && <Reparo />}
    </section>
  );
}
