// Catálogo de itens e receitas (gerado de ao-data/ao-bin-dumps por scripts/prep_items.py)
import { useEffect, useState } from 'react';
import { GROUPS } from './constants';

let promise = null;
let db = null;

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function loadItems() {
  if (!promise) {
    promise = fetch(`${import.meta.env.BASE_URL}data/items.json`)
      .then((r) => { if (!r.ok) throw new Error('Não consegui carregar a lista de itens.'); return r.json(); })
      .then((d) => {
        const byId = new Map();
        const list = d.items.map(([id, pt, en, t, cat, sub]) => {
          const it = { id, pt, en, t, cat, sub, key: norm(`${pt} ${en} ${id}`) };
          byId.set(id, it);
          return it;
        });
        db = { list, byId, recipes: d.recipes, values: d.values };
        return db;
      });
  }
  return promise;
}

export function useItems() {
  const [state, setState] = useState(db);
  const [error, setError] = useState(null);
  useEffect(() => { if (!db) loadItems().then(setState).catch((e) => setError(e.message)); }, []);
  return { db: state, error };
}

export function baseOf(id) {
  return id.includes('_LEVEL') ? id : id.split('@')[0];
}

/** nome para exibição: "Espada Larga do Adepto .1" quando encantado */
export function itemName(id) {
  if (!db) return id;
  const e = /@(\d)$/.exec(id)?.[1];
  const it = db.byId.get(id) || db.byId.get(baseOf(id));
  if (!it) return id;
  return e ? `${it.pt} .${e}` : it.pt;
}

export const tierLabel = (id) => {
  const t = /^T(\d)/.exec(id), e = /@(\d)$/.exec(id);
  return t ? `${t[1]}.${e ? e[1] : 0}` : '';
};

export function iconUrl(id, q = 1) {
  return `https://render.albiononline.com/v1/item/${encodeURIComponent(id)}.png?size=64&quality=${q}`;
}

export function search(query, { onlyRecipes = false, limit = 30 } = {}) {
  if (!db || !query.trim()) return [];
  // detecta sufixo de encantamento: "machada .1", "machada 1", "machada.1"
  const enchSuffix = /[.\s]?([1-4])$/.exec(query.trim());
  const enchLevel = enchSuffix ? +enchSuffix[1] : null;
  const baseQuery = enchLevel !== null ? query.trim().slice(0, query.trim().length - enchSuffix[0].length).trim() : query;
  const words = norm(baseQuery).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out = [];
  for (const it of db.list) {
    if (onlyRecipes && !db.recipes[it.id]) continue;
    if (words.every((w) => it.key.includes(w))) {
      out.push(it);
      if (out.length >= limit * 4) break;
    }
  }
  const sorted = out.sort((a, b) => a.t - b.t || a.pt.length - b.pt.length);
  if (enchLevel !== null) {
    // retorna variantes encantadas no nível pedido
    return sorted.slice(0, limit).map((it) => ({
      ...it,
      id: `${it.id}@${enchLevel}`,
      pt: `${it.pt} .${enchLevel}`,
    }));
  }
  return sorted.slice(0, limit);
}

/** IDs base de um grupo de categorias (Flip / Ranking) */
export function idsOfGroup(groupId, { tiers, sub, onlyRecipes = false }) {
  const g = GROUPS.find((x) => x.id === groupId);
  if (!db || !g) return [];
  return db.list.filter((it) =>
    g.cats.includes(it.cat) && (!g.subs || g.subs.includes(it.sub)) && (!sub || it.sub === sub) &&
    tiers.includes(it.t) && !it.id.includes('@') && (!onlyRecipes || db.recipes[it.id]) &&
    !/_LEVEL\d/.test(it.id) && !/UNIQUE|_ADC_|_EVENT_|TOKEN|_NONTRADABLE|_TELLAFRIEND|_KILLTROPHY/.test(it.id),
  ).map((it) => it.id);
}

export function subsOfGroup(groupId) {
  const g = GROUPS.find((x) => x.id === groupId);
  if (!db || !g) return [];
  const set = new Set(db.list.filter((it) => g.cats.includes(it.cat) && (!g.subs || g.subs.includes(it.sub))).map((it) => it.sub));
  return [...set].filter(Boolean);
}

/** expande IDs base para os encantamentos pedidos (equipamentos: @n; recursos: _LEVELn@n) */
export function expandEnchants(baseIds, enchants) {
  const out = [];
  for (const id of baseIds) {
    for (const e of enchants) {
      if (e === 0) { out.push(id); continue; }
      const isRes = /^T\d_(WOOD|ORE|HIDE|FIBER|ROCK|PLANKS|METALBAR|LEATHER|CLOTH|STONEBLOCK)$/.test(id);
      const cand = isRes ? `${id}_LEVEL${e}@${e}` : `${id}@${e}`;
      // equipamento/consumível: só existe encantado se a receita do encantamento existir
      if (isRes ? db.byId.has(cand) : Boolean(db.recipes[id]?.e?.[e])) out.push(cand);
    }
  }
  return out;
}

/** valor do item (para a taxa da estação) */
export function itemValueOf(recipeRes) {
  if (!db) return 0;
  return recipeRes.reduce((s, [rid, n]) => s + (db.values[rid] ?? db.values[rid.split('@')[0]] ?? 0) * n, 0);
}
