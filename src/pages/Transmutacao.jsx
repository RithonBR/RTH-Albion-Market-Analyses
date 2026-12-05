import { useMemo, useState } from 'react';
import { getPrices, priceKey, useAutoRefresh } from '../lib/api';
import { BUY_CITIES, RESOURCES } from '../lib/constants';
import { netInstant, netOrder, stationCost } from '../lib/calc';
import { useItems } from '../lib/items';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, Chips, CityTag, Field, Money, Notice, Pct, Progress, Segmented, SortTable } from '../components/ui';

// Transmutação: 1× T(n) refinado + taxa de prata → 1× T(n+1) refinado (na estação de transmutação)
const TIERS_SRC = [4, 5, 6, 7];
const TRANS_DEF = { res: RESOURCES.map((r) => r.id), tiers: [4, 5, 6], silverTax: 0 };

export default function Transmutacao() {
  const { s, set: setS } = useSettings();
  const { db } = useItems();
  const [_f, setF] = usePersisted('transmutacao', TRANS_DEF);
  const f = { ...TRANS_DEF, ..._f };
  const set = (p) => setF((o) => ({ ...TRANS_DEF, ...o, ...p }));
  const [data, setData] = useState(null);
  const [prog, setProg] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  useAutoRefresh(run, !!data);

  const plan = () => {
    const rows = [];
    for (const R of RESOURCES.filter((r) => f.res.includes(r.id))) {
      for (const t of f.tiers.filter((t) => t < 8)) {
        rows.push({ R, t, src: `T${t}_${R.ref}`, dst: `T${t + 1}_${R.ref}` });
      }
    }
    return rows;
  };

  async function run() {
    setErr(null); setBusy(true); setData(null);
    try {
      const rows = plan();
      if (!rows.length) throw new Error('Marque ao menos um recurso e um tier de origem.');
      const ids = [...new Set(rows.flatMap((r) => [r.src, r.dst]))];
      const map = await getPrices(s.server, ids, BUY_CITIES, [1], { onProgress: (d, t) => setProg({ d, t }) });
      setData({ rows, map, when: new Date() });
    } catch (e) { setErr(e.message); } finally { setBusy(false); setProg(null); }
  }

  const rows = useMemo(() => {
    if (!data) return [];
    return data.rows.map((r) => {
      let buySrc = null, buySrcH = null, buySrcCity = null;
      let sellDst = null, sellDstH = null, sellDstCity = null;
      for (const c of BUY_CITIES) {
        const ps = data.map.get(priceKey(r.src, c, 1));
        const pd = data.map.get(priceKey(r.dst, c, 1));
        if (ps?.sMin > 0 && (buySrc == null || ps.sMin < buySrc)) { buySrc = ps.sMin; buySrcH = ps.sMinH; buySrcCity = c; }
        const sv = s.sellMode === 'instant' ? pd?.bMax : pd?.sMin;
        const svH = s.sellMode === 'instant' ? pd?.bMaxH : pd?.sMinH;
        if (sv > 0 && (sellDst == null || sv > sellDst)) { sellDst = sv; sellDstH = svH; sellDstCity = c; }
      }
      const cost = buySrc != null ? buySrc + f.silverTax : null;
      const fee = db ? stationCost(db.values[r.dst] ?? 0, s) : 0;
      const net = sellDst != null ? (s.sellMode === 'instant' ? netInstant(sellDst, s) : netOrder(sellDst, s)) : null;
      const profit = cost != null && net != null ? net - cost - fee : null;
      return { ...r, buySrc, buySrcH, buySrcCity, sellDst, sellDstH, sellDstCity, cost, fee, net, profit, margin: profit != null && cost > 0 ? profit / cost : null };
    });
  }, [data, s, db]);

  const columns = [
    { key: 'src', label: 'Origem', value: (r) => r.src, render: (r) => <span className="stack">{r.buySrcCity && <CityTag city={r.buySrcCity} small />}<span>1× T{r.t} {r.R.label}{r.buySrc > 0 && <> = <Money v={r.buySrc} /></>}{r.buySrcH != null && <Age h={r.buySrcH} />}</span></span> },
    { key: 'dst', label: 'Resultado', value: (r) => r.dst, render: (r) => <span className="stack">{r.sellDstCity && <CityTag city={r.sellDstCity} small />}<span>1× T{r.t + 1} {r.R.label}{r.sellDst > 0 && <> = <Money v={r.sellDst} /></>}{r.sellDstH != null && <Age h={r.sellDstH} />}</span></span> },
    { key: 'fee', label: 'Taxa estação', num: true, value: (r) => r.fee, render: (r) => <Money v={r.fee} /> },
    { key: 'profit', label: 'Lucro', num: true, value: (r) => r.profit, render: (r) => <Money v={r.profit} sign /> },
    { key: 'margin', label: 'Margem', num: true, value: (r) => r.margin, render: (r) => <Pct v={r.margin} /> },
  ];

  return (
    <section className="page">
      <header className="page-head">
        <h1>Transmutação</h1>
        <p>Converte 1× recurso refinado T(n) + taxa de prata → 1× T(n+1) na estação de transmutação. Informe a taxa cobrada pela estação e clique em calcular.</p>
      </header>
      <div className="panel filters">
        <div className="filters-grid two">
          <Field label="Recursos">
            <Chips options={RESOURCES.map((r) => r.id)} value={f.res} onChange={(v) => set({ res: v })} render={(id) => RESOURCES.find((r) => r.id === id).label} />
          </Field>
          <Field label="Tier de origem">
            <Chips options={TIERS_SRC} value={f.tiers} onChange={(v) => set({ tiers: v })} render={(t) => `T${t}→T${t + 1}`} />
          </Field>
        </div>
        <div className="row wrap gap end">
          <Field label="Taxa de prata (silver)">
            <input type="number" min="0" value={f.silverTax} onChange={(e) => set({ silverTax: +e.target.value || 0 })}
              title="Custo fixo em prata cobrado pela estação de transmutação" style={{ width: 110 }} />
          </Field>
          <Field label="Como vender">
            <Segmented value={s.sellMode} onChange={(v) => setS({ sellMode: v })} options={[['order', 'Ordem de venda'], ['instant', 'Venda direta']]} />
          </Field>
          <button type="button" className="btn primary" onClick={run} disabled={busy || !db || !f.res.length || !f.tiers.length}>
            {busy ? 'Buscando…' : 'Calcular transmutação'}
          </button>
        </div>
      </div>
      {prog && <Progress done={prog.d} total={prog.t} />}
      {err && <Notice kind="error">{err}</Notice>}
      {data && <p className="result-meta">{rows.filter((r) => r.profit != null).length} rotas com preço · {data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>}
      {data && <SortTable columns={columns} rows={rows} initialSort={{ key: 'profit', dir: -1 }} rowKey={(r) => r.src + r.dst}
        empty="Sem preços para calcular. Pode ser que esses recursos não tenham movimento nessas cidades." />}
      {!data && !busy && <p className="empty-state">Clique em <b>Calcular transmutação</b> para ver as conversões lucrativas.</p>}
    </section>
  );
}
