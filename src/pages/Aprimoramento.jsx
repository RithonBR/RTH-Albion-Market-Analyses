import { useMemo, useState } from 'react';
import { getPrices, priceKey, useAutoRefresh } from '../lib/api';
import { ALL_CITIES, BUY_CITIES, GROUPS, SUB_LABELS } from '../lib/constants';
import { netInstant, netOrder } from '../lib/calc';
import { expandEnchants, idsOfGroup, subsOfGroup, useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, Chips, CityTag, Field, ItemCell, Money, Notice, Pct, Progress, Segmented, SortTable } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

// Material de aprimoramento por nível de encantamento (a→b)
const UPGRADE_MAT = { 1: 'RUNE', 2: 'SOUL', 3: 'RELIC' };

const APRIM_DEF = { group: 'armas', sub: '', tiers: [4, 5, 6], step: 1, qty: 4, crafts: 1 };

export default function Aprimoramento() {
  const { s, set: setS } = useSettings();
  const { db } = useItems();
  const [_f, setF] = usePersisted('aprimoramento', APRIM_DEF);
  const f = { ...APRIM_DEF, ..._f };
  const set = (p) => setF((o) => ({ ...APRIM_DEF, ...o, ...p }));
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
      const baseIds = idsOfGroup(f.group, { tiers: f.tiers, sub: f.sub });
      if (!baseIds.length) throw new Error('Nenhum item com esses filtros.');
      // Versões base (nível f.step - 1) e aprimoradas (nível f.step)
      const srcIds = f.step === 1 ? baseIds : expandEnchants(baseIds, [f.step - 1]);
      const dstIds = expandEnchants(baseIds, [f.step]);
      if (!dstIds.length) throw new Error('Esses itens não têm encantamento nível ' + f.step + '. Tente tier T4 ou superior.');
      const matId = `T4_${UPGRADE_MAT[f.step]}`; // placeholder; tier-specific below
      const matIds = f.tiers.map((t) => `T${t}_${UPGRADE_MAT[f.step]}`);
      const ids = [...new Set([...srcIds, ...dstIds, ...matIds])];
      const [pm, pp] = await Promise.all([
        getPrices(s.server, srcIds, BUY_CITIES, [1], { onProgress: (d, t) => setProg({ d, t: t * 2 }) }),
        getPrices(s.server, [...dstIds, ...matIds], ALL_CITIES, [1], { onProgress: (d, t) => setProg({ d: t, t: t * 2 }) }),
      ]);
      void matId; void ids;
      setData({ baseIds, pm, pp, f: { ...f }, when: new Date() });
    } catch (e) { setErr(e.message); } finally { setBusy(false); setProg(null); }
  }

  const rows = useMemo(() => {
    if (!data || !db) return [];
    return data.baseIds.map((base) => {
      const tier = /^T(\d)/.exec(base)?.[1];
      if (!tier) return null;
      const srcId = data.f.step === 1 ? base : `${base}@${data.f.step - 1}`;
      const dstId = `${base}@${data.f.step}`;
      const matId = `T${tier}_${UPGRADE_MAT[data.f.step]}`;

      // menor compra para o item base
      let buySrc = null, buySrcH = null, buySrcCity = null;
      for (const c of BUY_CITIES) {
        const p = data.pm.get(priceKey(srcId, c, 1));
        if (p?.sMin > 0 && (buySrc == null || p.sMin < buySrc)) { buySrc = p.sMin; buySrcH = p.sMinH; buySrcCity = c; }
      }

      // menor compra para o material
      let buyMat = null, buyMatH = null, buyMatCity = null;
      for (const c of BUY_CITIES) {
        const p = data.pp.get(priceKey(matId, c, 1));
        if (p?.sMin > 0 && (buyMat == null || p.sMin < buyMat)) { buyMat = p.sMin; buyMatH = p.sMinH; buyMatCity = c; }
      }

      // melhor venda para o item aprimorado
      let sellDst = null, sellDstH = null, sellDstCity = null;
      for (const c of ALL_CITIES) {
        const p = data.pp.get(priceKey(dstId, c, 1));
        const sv = s.sellMode === 'instant' ? p?.bMax : p?.sMin;
        const svH = s.sellMode === 'instant' ? p?.bMaxH : p?.sMinH;
        if (sv > 0 && (sellDst == null || sv > sellDst)) { sellDst = sv; sellDstH = svH; sellDstCity = c; }
      }

      const crafts = data.f.crafts ?? 1;
      const matCost = buyMat != null ? buyMat * data.f.qty * crafts : null;
      const cost = buySrc != null && matCost != null ? buySrc * crafts + matCost : null;
      const netPer = sellDst != null ? (s.sellMode === 'instant' ? netInstant(sellDst, s) : netOrder(sellDst, s)) : null;
      const net = netPer != null ? netPer * crafts : null;
      const profit = cost != null && net != null ? net - cost : null;
      return { base, srcId, dstId, matId, tier: +tier, buySrc, buySrcH, buySrcCity, buyMat, buyMatH, buyMatCity, matCost, sellDst, sellDstH, sellDstCity, cost, net, profit, margin: profit != null && cost > 0 ? profit / cost : null };
    }).filter(Boolean).filter((r) => r.profit != null);
  }, [data, s, db]);

  const matLabel = UPGRADE_MAT[f.step]?.toLowerCase();

  const columns = [
    { key: 'item', label: 'Item', value: (r) => r.base, render: (r) => <ItemCell id={r.dstId} onClick={() => setOpen(r.base)} /> },
    {
      key: 'buy', label: 'Comprar base', num: true, value: (r) => r.buySrc,
      render: (r) => <span className="stack">{r.buySrcCity && <CityTag city={r.buySrcCity} small />}<span><Money v={r.buySrc} />{r.buySrcH != null && <Age h={r.buySrcH} />}</span></span>,
    },
    {
      key: 'mat', label: `${f.qty * (f.crafts > 1 ? f.crafts : 1)}× ${matLabel}`, num: true, value: (r) => r.matCost,
      render: (r) => <span className="stack">{r.buyMatCity && <CityTag city={r.buyMatCity} small />}<span><Money v={r.matCost} />{r.buyMatH != null && <Age h={r.buyMatH} />}</span></span>,
    },
    {
      key: 'sell', label: 'Vender aprimorado', num: true, value: (r) => r.sellDst,
      render: (r) => <span className="stack">{r.sellDstCity && <CityTag city={r.sellDstCity} small />}<span><Money v={r.sellDst} />{r.sellDstH != null && <Age h={r.sellDstH} />}</span></span>,
    },
    { key: 'profit', label: 'Lucro', num: true, value: (r) => r.profit, render: (r) => <Money v={r.profit} sign /> },
    { key: 'margin', label: 'Margem', num: true, value: (r) => r.margin, render: (r) => <Pct v={r.margin} /> },
  ];

  return (
    <section className="page">
      <header className="page-head">
        <h1>Aprimoramento (encantamento)</h1>
        <p>Compre o item base, encantar com runas/almas/relíquias e venda o item aprimorado. O lucro já desconta o imposto.</p>
      </header>
      <div className="panel filters">
        <div className="filters-grid">
          <Field label="Categoria">
            <select value={f.group} onChange={(e) => set({ group: e.target.value, sub: '' })}>
              {GROUPS.filter((g) => !['brutos', 'montarias'].includes(g.id)).map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </Field>
          <Field label="Tipo">
            <select value={f.sub} onChange={(e) => set({ sub: e.target.value })}>
              <option value="">Todos</option>
              {subs.map((x) => <option key={x} value={x}>{SUB_LABELS[x] || x}</option>)}
            </select>
          </Field>
          <Field label="Nível de aprimoramento">
            <select value={f.step} onChange={(e) => set({ step: +e.target.value })}>
              <option value={1}>.0 → .1 (usar runas)</option>
              <option value={2}>.1 → .2 (usar almas)</option>
              <option value={3}>.2 → .3 (usar relíquias)</option>
            </select>
          </Field>
          <Field label="Quantidade de materiais">
            <input type="number" min="1" max="64" value={f.qty} onChange={(e) => set({ qty: +e.target.value || 1 })}
              title="Varia por tipo de item: ~4 para 1H, ~8 para 2H, ~4 para armaduras" />
          </Field>
          <Field label="Quantidade de encantamentos">
            <input type="number" min="1" max="1000" value={f.crafts} onChange={(e) => set({ crafts: +e.target.value || 1 })}
              title="Total de encantamentos que você quer fazer — multiplica custo e lucro" />
          </Field>
        </div>
        <div className="filters-grid two">
          <Field label="Tiers"><Chips options={[4, 5, 6, 7, 8]} value={f.tiers} onChange={(v) => set({ tiers: v })} render={(t) => 'T' + t} /></Field>
        </div>
        <div className="row wrap gap end">
          <Field label="Como vender">
            <Segmented value={s.sellMode} onChange={(v) => setS({ sellMode: v })} options={[['order', 'Ordem de venda'], ['instant', 'Venda direta']]} />
          </Field>
          <button type="button" className="btn primary" onClick={run} disabled={busy || !db || !f.tiers.length}>
            {busy ? 'Buscando…' : 'Calcular aprimoramento'}
          </button>
        </div>
      </div>
      {prog && <Progress done={prog.d} total={prog.t} />}
      {err && <Notice kind="error">{err}</Notice>}
      {data && <p className="result-meta">{rows.length} itens com lucro calculado{data.f.crafts > 1 ? ` · ${data.f.crafts}× encantamentos` : ''} · ajuste a <b>Qtd. materiais</b> conforme o tipo (1H≈4, 2H≈8) · {data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}
      {data && <SortTable columns={columns} rows={rows} initialSort={{ key: 'profit', dir: -1 }} rowKey={(r) => r.dstId}
        empty="Sem preços para calcular. Mude a categoria, tier ou nível de aprimoramento." />}
      {!data && !busy && <p className="empty-state">Escolha a categoria e clique em <b>Calcular aprimoramento</b>.</p>}
      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
