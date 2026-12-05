// Lista de compras + alertas (preço de item e gold). Tudo fica salvo no navegador.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getGold, getHistory, getPrices, priceKey, weightedAvg } from './api';
import { BUY_CITIES } from './constants';
import { itemName, loadItems } from './items';
import { usePersisted, useSettings } from './settings';

const Ctx = createContext(null);

export function evaluateWatch(w, prices, hist, s, discDefault) {
  const cities = w.cities?.length ? w.cities : BUY_CITIES;
  let best = null;
  for (const c of cities) {
    const p = prices.get(priceKey(w.id, c, w.q));
    if (!p || !(p.sMin > 0) || p.sMinH > s.maxAge) continue;
    if (!best || p.sMin < best.price) best = { city: c, price: p.sMin, h: p.sMinH, bMax: p.bMax };
  }
  if (!best) return { status: 'sem preço' };
  const h = hist.find((x) => x.id === w.id && x.city === best.city && x.q === w.q);
  const avg = h ? weightedAvg(h.points, 7) : null;
  const vs = avg ? best.price / avg - 1 : null;
  const disc = w.disc ?? discDefault;
  const byTarget = w.target > 0 && best.price <= w.target;
  const byDisc = disc > 0 && vs != null && vs <= -disc / 100;
  return { ...best, avg, vs, buy: byTarget || byDisc, reason: byTarget ? 'abaixo do alvo' : byDisc ? `${Math.round(-vs * 100)}% abaixo da média` : '' };
}

export function goldSignal(points, cfg) {
  if (!points?.length) return null;
  const now = points[points.length - 1].price;
  const lim = Date.now() - 7 * 864e5;
  const last7 = points.filter((p) => p.t.getTime() >= lim);
  const avg7 = last7.reduce((a, b) => a + b.price, 0) / (last7.length || 1);
  const byTarget = cfg.target > 0 && now <= cfg.target;
  const byDrop = cfg.drop > 0 && now <= avg7 * (1 - cfg.drop / 100);
  return { now, avg7, vs: now / avg7 - 1, buy: byTarget || byDrop, reason: byTarget ? 'abaixo do alvo' : byDrop ? `${Math.round((1 - now / avg7) * 100)}% abaixo da média de 7 dias` : '' };
}

function beep() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(); const g = ac.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
    g.gain.setValueAtTime(0.15, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.5);
    o.start(); o.stop(ac.currentTime + 0.5);
  } catch { /* sem áudio */ }
}

export function AlertsProvider({ children }) {
  const { s } = useSettings();
  const [watch, setWatch] = usePersisted('compras', [
    { id: 'T4_MOUNT_OX', q: 1, target: 0 }, { id: 'T8_BAG', q: 1, target: 0 }, { id: 'T6_POTION_HEAL', q: 1, target: 0 },
  ]);
  const [cfg, setCfg] = usePersisted('alertas-cfg', { every: 0, disc: 15, sound: true, gold: { target: 0, drop: 5 } });
  const [result, setResult] = useState({});
  const [gold, setGold] = useState(null);
  const [log, setLog] = usePersisted('alertas-log', []);
  const [checking, setChecking] = useState(false);
  const [lastCheck, setLastCheck] = useState(null);
  const [err, setErr] = useState(null);
  const active = useRef(new Set());

  const check = useCallback(async () => {
    setChecking(true); setErr(null);
    try {
      await loadItems();
      const ids = watch.map((w) => w.id);
      const quals = [...new Set(watch.map((w) => w.q))];
      const [prices, hist, gpts] = await Promise.all([
        getPrices(s.server, ids, BUY_CITIES, quals, { fresh: true }),
        Promise.all(quals.map((q) => getHistory(s.server, watch.filter((w) => w.q === q).map((w) => w.id), BUY_CITIES, q, 8, 24))).then((a) => a.flat()),
        getGold(s.server, 30, { fresh: true }),
      ]);
      const res = {};
      for (const w of watch) res[w.id + '|' + w.q] = evaluateWatch(w, prices, hist, s, cfg.disc);
      const gs = goldSignal(gpts, cfg.gold);
      setResult(res); setGold({ points: gpts, signal: gs }); setLastCheck(new Date());

      // só avisa o que virou COMPRAR desde a última verificação
      const now = new Set();
      const fresh = [];
      for (const w of watch) {
        const r = res[w.id + '|' + w.q];
        if (r?.buy) {
          const k = 'i|' + w.id + '|' + w.q; now.add(k);
          if (!active.current.has(k)) fresh.push({ t: Date.now(), kind: 'Compra', text: `${itemName(w.id)}: ${Math.round(r.price).toLocaleString('pt-BR')} em ${r.city} (${r.reason})` });
        }
      }
      if (gs?.buy) {
        now.add('gold');
        if (!active.current.has('gold')) fresh.push({ t: Date.now(), kind: 'Gold', text: `Gold a ${Math.round(gs.now).toLocaleString('pt-BR')} silver (${gs.reason})` });
      }
      active.current = now;
      if (fresh.length) {
        setLog((l) => [...fresh, ...l].slice(0, 100));
        if (cfg.sound) beep();
        if ('Notification' in window && Notification.permission === 'granted') {
          fresh.forEach((a) => { try { new Notification('Albion Mercado — ' + a.kind, { body: a.text }); } catch { /* bloqueado */ } });
        }
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setChecking(false);
    }
  }, [watch, s, cfg, setLog]);

  // verificação automática enquanto o site estiver aberto
  const checkRef = useRef(check);
  checkRef.current = check;
  useEffect(() => {
    if (!cfg.every) return undefined;
    checkRef.current();
    const t = setInterval(() => checkRef.current(), cfg.every * 60 * 1000);
    return () => clearInterval(t);
  }, [cfg.every]);

  const value = { watch, setWatch, cfg, setCfg, result, gold, log, setLog, check, checking, lastCheck, err };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAlerts = () => useContext(Ctx);
