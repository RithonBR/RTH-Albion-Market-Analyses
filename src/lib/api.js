// Cliente da API do Albion Online Data Project (https://www.albion-online-data.com)
// Limite da API: ~180 requisições por minuto por pessoa. Aqui: até 4 em paralelo e cache de 3 minutos.
import { useEffect, useRef } from 'react';
import { ageHours } from './calc';

const OVERRIDE = import.meta.env.VITE_API_BASE; // só para testes locais
export const apiBase = (server) => OVERRIDE || `https://${server}.albion-online-data.com/api/v2/stats/`;

const cache = new Map();
const TTL = 3 * 60 * 1000;
let active = 0;
const waiting = [];

function slot() {
  return new Promise((resolve) => {
    const go = () => { active++; resolve(); };
    if (active < 4) go(); else waiting.push(go);
  });
}
function release() {
  active--;
  const next = waiting.shift();
  if (next) next();
}

async function getJson(url, { fresh = false } = {}) {
  const hit = cache.get(url);
  if (!fresh && hit && Date.now() - hit.t < TTL) return hit.data;
  await slot();
  try {
    for (let i = 0; i < 4; i++) {
      const r = await fetch(url);
      if (r.ok) {
        const data = await r.json();
        cache.set(url, { t: Date.now(), data });
        return data;
      }
      if (r.status === 429 || r.status >= 500) { await new Promise((ok) => setTimeout(ok, 3000 * (i + 1))); continue; }
      throw new Error(`A API respondeu ${r.status}.`);
    }
    throw new Error('A API está limitando as consultas. Espere um minuto e tente de novo.');
  } finally {
    release();
  }
}

// divide a lista para a URL não passar de ~3500 caracteres
function chunks(ids, room) {
  const out = []; let cur = [], len = 0;
  for (const id of ids) {
    const e = encodeURIComponent(id);
    if (len + e.length + 1 > room && cur.length) { out.push(cur); cur = []; len = 0; }
    cur.push(e); len += e.length + 1;
  }
  if (cur.length) out.push(cur);
  return out;
}
const qs = (o) => Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
const uniq = (a) => [...new Set(a.filter(Boolean))];

/**
 * Preços atuais. Retorna Map "ID|Cidade|Qualidade" -> {sMin, sMinH, bMax, bMaxH}
 * onProgress(feitas, total)
 */
export async function getPrices(server, ids, cities, qualities = [1], { onProgress, fresh } = {}) {
  ids = uniq(ids);
  const map = new Map();
  if (!ids.length) return map;
  const params = qs({ locations: cities.join(','), qualities: uniq(qualities).join(',') });
  const groups = chunks(ids, 3500 - params.length - 120);
  let done = 0;
  onProgress?.(0, groups.length);
  await Promise.all(groups.map(async (g) => {
    const data = await getJson(`${apiBase(server)}prices/${g.join(',')}.json?${params}`, { fresh });
    for (const r of data || []) {
      map.set(`${r.item_id}|${r.city}|${r.quality}`, {
        sMin: +r.sell_price_min || 0, sMinH: ageHours(r.sell_price_min_date),
        bMax: +r.buy_price_max || 0, bMaxH: ageHours(r.buy_price_max_date),
      });
    }
    onProgress?.(++done, groups.length);
  }));
  return map;
}
export const priceKey = (id, city, q = 1) => `${id}|${city}|${q}`;

const ymd = (d) => d.toISOString().slice(0, 10);
const parseUtc = (s) => new Date(/[zZ]$/.test(s) ? s : s + 'Z');

/** Histórico: [{city, id, q, points:[{t:Date, price, count}]}] */
export async function getHistory(server, ids, cities, q, days, scale = 24, { fresh } = {}) {
  ids = uniq(ids);
  if (!ids.length) return [];
  const params = qs({
    locations: cities.join(','), qualities: q, 'time-scale': scale,
    date: ymd(new Date(Date.now() - days * 864e5)), end_date: ymd(new Date(Date.now() + 864e5)),
  });
  const out = [];
  for (const g of chunks(ids, 3500 - params.length - 120)) {
    const data = await getJson(`${apiBase(server)}history/${g.join(',')}.json?${params}`, { fresh });
    for (const s of data || []) {
      out.push({
        city: s.location, id: s.item_id, q: +s.quality || 1,
        points: (s.data || []).map((d) => ({ t: parseUtc(d.timestamp), price: +d.avg_price || 0, count: +d.item_count || 0 }))
          .filter((d) => d.price > 0).sort((a, b) => a.t - b.t),
      });
    }
  }
  return out;
}

/** Gold: [{t:Date, price}] */
export async function getGold(server, days = 30, { fresh } = {}) {
  const params = qs({ date: ymd(new Date(Date.now() - days * 864e5)), end_date: ymd(new Date(Date.now() + 864e5)) });
  const data = await getJson(`${apiBase(server)}gold.json?${params}`, { fresh });
  return (data || []).map((d) => ({ t: parseUtc(d.timestamp), price: +d.price || 0 })).filter((d) => d.price > 0).sort((a, b) => a.t - b.t);
}

export function clearCache() { cache.clear(); }

// Hook: re-executa run() automaticamente quando o botão ↺ for clicado, se já houver dados na tela.
export function useAutoRefresh(run, hasData) {
  const runRef = useRef(run);
  useEffect(() => { runRef.current = run; });
  const hasDataRef = useRef(hasData);
  useEffect(() => { hasDataRef.current = hasData; }, [hasData]);
  useEffect(() => {
    const handler = () => { if (hasDataRef.current) runRef.current(); };
    window.addEventListener('albion-refresh', handler);
    return () => window.removeEventListener('albion-refresh', handler);
  }, []);
}

/** Volume diário médio (itens/dia) a partir de entradas de getHistory para um item */
export function dailyVol(entries, days = 7) {
  const lim = Date.now() - days * 864e5;
  let total = 0;
  for (const h of entries) for (const p of h.points) if (p.t.getTime() >= lim) total += p.count;
  return Math.round(total / days) || 0;
}

/** média ponderada pelo volume nos últimos N dias */
export function weightedAvg(points, days = 7) {
  const lim = Date.now() - days * 864e5;
  let sp = 0, sn = 0;
  for (const p of points) if (p.t.getTime() >= lim) { const n = Math.max(p.count, 1); sp += p.price * n; sn += n; }
  return sn ? sp / sn : null;
}
