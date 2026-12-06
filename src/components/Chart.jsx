import { useEffect, useMemo, useRef, useState } from 'react';
import { dateShort, dateTime } from '../lib/format';

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!ref.current) return;
    // mede imediatamente ao montar para corrigir o valor inicial antes do primeiro paint
    const measured = Math.floor(ref.current.getBoundingClientRect().width);
    if (measured > 0) setW(Math.max(260, measured));
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.floor(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function niceTicks(min, max, n = 4) {
  if (min === max) { min -= 1; max += 1; }
  const step0 = (max - min) / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) || step0;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(v);
  return out;
}

const fmtAxis = (v) => (Math.abs(v) >= 1e6 ? (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi'
  : Math.abs(v) >= 1e4 ? (v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' mil' : v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }));

/**
 * Gráfico de linhas no tempo.
 * series: [{name, color, points:[{t:Date, v:number}], dashed}]
 * bars: série opcional de volume [{t, v}] desenhada embaixo
 */
export function LineChart({ series, height = 300, bars, barColor = 'rgba(201,206,214,.35)', valueFmt = fmtAxis, hourly }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState(null);
  const pad = { l: 56, r: 14, t: 12, b: 26 };
  const barH = bars ? 56 : 0;
  const H = height;
  const all = series.flatMap((s) => s.points);
  const geo = useMemo(() => {
    if (!all.length) return null;
    const ts = all.map((p) => p.t.getTime());
    const vs = all.map((p) => p.v);
    const t0 = Math.min(...ts), t1 = Math.max(...ts);
    const ticks = niceTicks(Math.min(...vs), Math.max(...vs));
    const v0 = ticks[0], v1 = ticks[ticks.length - 1];
    const plotH = H - pad.t - pad.b - barH - (bars ? 8 : 0);
    const x = (t) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - pad.l - pad.r);
    const y = (v) => pad.t + plotH - ((v - v0) / Math.max(1e-9, v1 - v0)) * plotH;
    const days = (t1 - t0) / 864e5;
    const nx = W < 500 ? 4 : 7;
    const xt = Array.from({ length: nx }, (_, i) => t0 + ((t1 - t0) * i) / (nx - 1));
    const bmax = bars ? Math.max(1, ...bars.map((b) => b.v)) : 1;
    return { x, y, ticks, xt, days, plotH, t0, t1, bmax };
  }, [all, W, H, bars]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!geo) return <div className="chart" ref={ref}><div className="chart-empty" style={{ height }}>Sem dados para o gráfico.</div></div>;
  const { x, y, ticks, xt, days, plotH, bmax } = geo;
  const barTop = pad.t + plotH + 8;
  const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t.getTime()).toFixed(1)},${y(p.v).toFixed(1)}`).join('');

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    let best = null;
    for (const s of series) for (const p of s.points) {
      const d = Math.abs(x(p.t.getTime()) - mx);
      if (!best || d < best.d) best = { d, t: p.t.getTime() };
    }
    if (!best) return;
    const rows = series.map((s) => {
      let near = null;
      for (const p of s.points) { const d = Math.abs(p.t.getTime() - best.t); if (!near || d < near.d) near = { d, p }; }
      return near && near.d < 36e5 * 13 ? { name: s.name, color: s.color, v: near.p.v } : null;
    }).filter(Boolean);
    const b = bars?.find((p) => Math.abs(p.t.getTime() - best.t) < 36e5 * 13);
    setHover({ t: best.t, px: x(best.t), rows, vol: b?.v });
  };

  return (
    <div className="chart" ref={ref}>
      <svg width={W} height={H} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label="Gráfico de preço">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="grid" />
            <text x={pad.l - 8} y={y(v) + 4} className="axis" textAnchor="end">{valueFmt(v)}</text>
          </g>
        ))}
        {xt.map((t, i) => (
          <text key={i} x={x(t)} y={H - 6} className="axis" textAnchor={i === 0 ? 'start' : i === xt.length - 1 ? 'end' : 'middle'}>
            {days <= 2 || hourly ? new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : dateShort(new Date(t))}
          </text>
        ))}
        {bars && bars.map((b, i) => {
          const h = (b.v / bmax) * barH;
          const bw = Math.max(2, (W - pad.l - pad.r) / Math.max(bars.length, 1) - 2);
          return <rect key={i} x={x(b.t.getTime()) - bw / 2} y={barTop + barH - h} width={bw} height={h} fill={barColor} />;
        })}
        {series.map((s) => (
          <path key={s.name} d={path(s.points)} fill="none" stroke={s.color} strokeWidth={s.width || 2} strokeDasharray={s.dashed ? '5 4' : undefined} strokeLinejoin="round" />
        ))}
        {hover && <line x1={hover.px} x2={hover.px} y1={pad.t} y2={H - pad.b} className="crosshair" />}
        {hover && hover.rows.map((r) => {
          const p = series.find((s) => s.name === r.name);
          return p ? <circle key={r.name} cx={hover.px} cy={y(r.v)} r="3.5" fill={r.color} stroke="#1b2633" strokeWidth="1.5" /> : null;
        })}
      </svg>
      {hover && (
        <div className="chart-tip" style={{ left: Math.min(hover.px + 12, W - 190) }}>
          <b>{dateTime(new Date(hover.t))}</b>
          {hover.rows.map((r) => (
            <span key={r.name}><i style={{ background: r.color }} />{r.name}: {r.v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
          ))}
          {hover.vol != null && <span className="muted">Volume: {hover.vol.toLocaleString('pt-BR')}</span>}
        </div>
      )}
      {series.length > 1 && (
        <div className="legend">
          {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}
        </div>
      )}
    </div>
  );
}

/** mini gráfico sem eixos */
export function Spark({ points, color = '#c9ced6', width = 160, height = 40 }) {
  if (!points || points.length < 2) return null;
  const vs = points.map((p) => p.v); const ts = points.map((p) => p.t.getTime());
  const v0 = Math.min(...vs), v1 = Math.max(...vs), t0 = Math.min(...ts), t1 = Math.max(...ts);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${(((p.t.getTime() - t0) / Math.max(1, t1 - t0)) * (width - 4) + 2).toFixed(1)},${(height - 3 - ((p.v - v0) / Math.max(1, v1 - v0)) * (height - 6)).toFixed(1)}`).join('');
  return <svg width={width} height={height} className="spark" aria-hidden="true"><path d={d} fill="none" stroke={color} strokeWidth="1.8" /></svg>;
}
