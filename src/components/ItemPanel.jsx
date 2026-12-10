import { useEffect, useState } from 'react';
import { getHistory, getPrices, priceKey, useAutoRefresh, weightedAvg } from '../lib/api';
import { ALL_CITIES, CITY, QUALITIES } from '../lib/constants';
import { iconUrl, itemName, tierLabel } from '../lib/items';
import { useSettings } from '../lib/settings';
import { LineChart } from './Chart';
import { Age, CityTag, Money, Notice, Segmented } from './ui';

const PERIODS = [['1', '24 h'], ['7', '7 dias'], ['30', '30 dias']];

export default function ItemPanel({ id: idProp, q: q0 = 1 }) {
  const { s } = useSettings();
  // separa base do encantamento embutido no ID (ex: T6_2H_AXE@1 → base=T6_2H_AXE, ench=1)
  const baseId = idProp.includes('@') ? idProp.split('@')[0] : idProp;
  const initEnch = idProp.includes('@') ? +idProp.split('@')[1] : 0;
  const [ench, setEnch] = useState(initEnch);
  const id = ench > 0 ? `${baseId}@${ench}` : baseId;
  const [q, setQ] = useState(q0);
  const [days, setDays] = useState('30');
  const [prices, setPrices] = useState(null);
  const [hist, setHist] = useState(null);
  const [hidden, setHidden] = useState([]);
  const [err, setErr] = useState(null);

  useEffect(() => {
    let off = false;
    setPrices(null); setHist(null); setErr(null);
    const scale = days === '1' ? 1 : days === '7' ? 6 : 24;
    Promise.all([getPrices(s.server, [id], ALL_CITIES, [q]), getHistory(s.server, [id], ALL_CITIES, q, +days, scale)])
      .then(([p, h]) => { if (!off) { setPrices(p); setHist(h); } })
      .catch((e) => !off && setErr(e.message));
    return () => { off = true; };
  }, [id, q, days, s.server]);
  useAutoRefresh(() => {
    setPrices(null); setHist(null); setErr(null);
    const scale = days === '1' ? 1 : days === '7' ? 6 : 24;
    Promise.all([getPrices(s.server, [id], ALL_CITIES, [q]), getHistory(s.server, [id], ALL_CITIES, q, +days, scale)])
      .then(([p, h]) => { setPrices(p); setHist(h); })
      .catch((e) => setErr(e.message));
  }, !!prices);

  const rows = ALL_CITIES.map((c) => {
    const p = prices?.get(priceKey(id, c, q));
    const h = hist?.find((x) => x.city === c);
    return { city: c, p, avg: h ? weightedAvg(h.points, 7) : null, vol: h ? h.points.reduce((a, b) => a + b.count, 0) : 0 };
  });
  const chartH = days === '30' ? 420 : days === '7' ? 340 : 280;

  const series = (hist || []).filter((h) => h.points.length && CITY[h.city] && !hidden.includes(h.city))
    .map((h) => ({ name: h.city, color: CITY[h.city].color === '#121212' ? '#e0b040' : CITY[h.city].color, points: h.points.map((p) => ({ t: p.t, v: p.price })) }));

  return (
    <div className="item-panel">
      <header className="item-head">
        <img src={iconUrl(id, q)} alt="" width="72" height="72" />
        <div>
          <h2>{itemName(id)}</h2>
          <p className="muted">Tier {tierLabel(id)} · <code>{id}</code></p>
        </div>
        <div className="item-head-controls">
          <label className="field inline">
            <span className="field-label">Encantamento</span>
            <Segmented value={String(ench)} onChange={(v) => setEnch(+v)} options={[['0','.0'],['1','.1'],['2','.2'],['3','.3'],['4','.4']]} />
          </label>
          <label className="field inline">
            <span className="field-label">Qualidade</span>
            <select value={q} onChange={(e) => setQ(+e.target.value)}>
              {QUALITIES.map((l, i) => <option key={l} value={i + 1}>{l}</option>)}
            </select>
          </label>
        </div>
      </header>
      {err && <Notice kind="error">{err}</Notice>}
      <div className="table-wrap">
        <table className="data compact">
          <thead><tr><th>Cidade</th><th className="num">Menor venda</th><th className="num">Idade</th><th className="num">Maior compra</th><th className="num">Idade</th><th className="num">Média 7 dias</th><th className="num">Volume no período</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.city}>
                <td><CityTag city={r.city} /></td>
                <td className="num"><Money v={r.p?.sMin || null} /></td>
                <td className="num">{r.p?.sMin ? <Age h={r.p.sMinH} /> : ''}</td>
                <td className="num"><Money v={r.p?.bMax || null} /></td>
                <td className="num">{r.p?.bMax ? <Age h={r.p.bMaxH} /> : ''}</td>
                <td className="num"><Money v={r.avg} /></td>
                <td className="num">{r.vol ? r.vol.toLocaleString('pt-BR') : <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row between wrap gap">
        <h3>Preço médio negociado</h3>
        <Segmented options={PERIODS} value={days} onChange={setDays} />
      </div>
      {!hist && !err && <div className="chart-empty" style={{ height: chartH }}>Carregando histórico…</div>}
      {hist && <LineChart series={series} height={chartH} hourly={days === '1'} />}
      {hist && hist.length > 0 && (
        <div className="chips toggles">
          {hist.filter((h) => h.points.length && CITY[h.city]).map((h) => (
            <button type="button" key={h.city} className={'chip' + (hidden.includes(h.city) ? '' : ' on')}
              onClick={() => setHidden((x) => (x.includes(h.city) ? x.filter((c) => c !== h.city) : [...x, h.city]))}>
              <i className="dot" style={{ background: CITY[h.city].color === '#121212' ? '#e0b040' : CITY[h.city].color }} />{h.city}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ItemModal({ id, q, onClose }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [onClose]);
  if (!id) return null;
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={itemName(id)}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Fechar">×</button>
        <ItemPanel id={id} q={q} />
      </div>
    </div>
  );
}
