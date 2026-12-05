import { useEffect, useMemo, useState } from 'react';
import { getGold } from '../lib/api';
import { goldSignal, useAlerts } from '../lib/alerts';
import { useSettings, usePersisted } from '../lib/settings';
import { LineChart } from '../components/Chart';
import { Field, Money, Notice, Pct, Segmented } from '../components/ui';

export default function Gold() {
  const { s } = useSettings();
  const a = useAlerts();
  const [pts, setPts] = useState(null);
  const [err, setErr] = useState(null);
  const [range, setRange] = useState('7');
  const [premiumGold, setPremiumGold] = usePersisted('gold-premium', 3750);
  const cfg = a.cfg.gold;
  const setGold = (p) => a.setCfg((c) => ({ ...c, gold: { ...c.gold, ...p } }));

  const load = (fresh) => { setErr(null); getGold(s.server, 30, { fresh }).then(setPts).catch((e) => setErr(e.message)); };
  useEffect(() => { load(false); }, [s.server]); // eslint-disable-line react-hooks/exhaustive-deps

  const view = useMemo(() => {
    if (!pts) return null;
    const lim = Date.now() - +range * 864e5;
    const sel = pts.filter((p) => p.t.getTime() >= lim);
    const ma = sel.map((p) => {
      const w = pts.filter((q) => q.t <= p.t && p.t - q.t <= 864e5);
      return { t: p.t, v: w.reduce((x, y) => x + y.price, 0) / w.length };
    });
    const vals = sel.map((p) => p.price);
    return { sel, ma, min: Math.min(...vals), max: Math.max(...vals) };
  }, [pts, range]);
  const sig = pts ? goldSignal(pts, cfg) : null;
  const avg24 = pts ? (() => { const l = pts.filter((p) => p.t.getTime() >= Date.now() - 864e5); return l.reduce((x, y) => x + y.price, 0) / (l.length || 1); })() : null;

  return (
    <section className="page">
      <header className="page-head">
        <h1>Gold</h1>
        <p>Quanto custa 1 gold em silver no servidor {s.server === 'west' ? 'Américas' : s.server === 'east' ? 'Ásia' : 'Europa'}.</p>
      </header>
      {err && <Notice kind="error">{err}</Notice>}
      <div className="gold-hero panel">
        <div className="gold-now">
          <span className="coin" aria-hidden="true" />
          <div>
            <span className="label">Agora</span>
            <strong><Money v={sig?.now} /></strong>
            <span className="muted">silver por gold</span>
          </div>
        </div>
        <dl className="gold-stats">
          <div><dt>Média 24 h</dt><dd><Money v={avg24} /></dd></div>
          <div><dt>Média 7 dias</dt><dd><Money v={sig?.avg7} /></dd></div>
          <div><dt>vs. média 7 dias</dt><dd><Pct v={sig?.vs} /></dd></div>
          <div><dt>Mín. no período</dt><dd><Money v={view?.min} /></dd></div>
          <div><dt>Máx. no período</dt><dd><Money v={view?.max} /></dd></div>
          <div><dt>Premium 30 dias</dt><dd><Money v={sig ? sig.now * premiumGold : null} /> <small className="muted">silver</small></dd></div>
        </dl>
        <div className={'gold-signal' + (sig?.buy ? ' buy' : '')}>
          {sig ? (sig.buy ? <>Bom momento para comprar gold: {sig.reason}.</> : <>Sem sinal de compra. Alerta quando cair {cfg.drop}% abaixo da média{cfg.target ? ` ou chegar a ${cfg.target.toLocaleString('pt-BR')}` : ''}.</>) : 'Carregando…'}
        </div>
      </div>
      <div className="panel">
        <div className="row between wrap gap">
          <h3>Histórico</h3>
          <div className="row gap">
            <Segmented value={range} onChange={setRange} options={[['1', '24 h'], ['7', '7 dias'], ['30', '30 dias']]} />
            <button type="button" className="btn ghost" onClick={() => load(true)}>Atualizar</button>
          </div>
        </div>
        {view ? (
          <LineChart height={320} hourly={range === '1'}
            series={[{ name: 'Preço', color: '#e0b040', points: view.sel.map((p) => ({ t: p.t, v: p.price })), width: 1.6 },
              { name: 'Média móvel 24 h', color: '#c9ced6', points: view.ma, width: 2.2, dashed: true }]} />
        ) : <div className="chart-empty" style={{ height: 320 }}>Carregando…</div>}
      </div>
      <div className="panel">
        <h3>Alerta de gold</h3>
        <div className="filters-grid">
          <Field label="Avisar quando o preço for ≤" hint="0 = desligado"><input type="number" min="0" step="10" value={cfg.target} onChange={(e) => setGold({ target: +e.target.value || 0 })} /></Field>
          <Field label="Ou cair X% abaixo da média de 7 dias"><input type="number" min="0" max="50" value={cfg.drop} onChange={(e) => setGold({ drop: +e.target.value || 0 })} /></Field>
          <Field label="Gold do premium de 30 dias" hint="Confira o valor no jogo"><input type="number" min="0" value={premiumGold} onChange={(e) => setPremiumGold(+e.target.value || 0)} /></Field>
        </div>
        <p className="muted small">O aviso usa a verificação automática da página Compras e alertas.</p>
      </div>
    </section>
  );
}
