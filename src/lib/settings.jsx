import { createContext, useContext, useEffect, useState } from 'react';

export const DEFAULTS = {
  server: 'west',
  premium: true,
  taxPremium: 0.04,
  taxFree: 0.08,
  setup: 0.025,
  maxAge: 24, // horas
  stationFee: 400, // silver por 100 de nutrição
  rrBase: 0.18,
  rrRefine: 0.4,
  rrCraft: 0.15,
  rrFocus: 0.59,
  sellMode: 'order', // 'order' = ordem de venda, 'instant' = venda direta
};

const KEY = 'albion-mercado:ajustes';
const Ctx = createContext(null);

export function load(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}
export function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* navegador sem armazenamento */ }
}

export function SettingsProvider({ children }) {
  const [s, setS] = useState(() => ({ ...DEFAULTS, ...load(KEY, {}) }));
  useEffect(() => save(KEY, s), [s]);
  const set = (patch) => setS((old) => ({ ...old, ...patch }));
  const reset = () => setS({ ...DEFAULTS });
  return <Ctx.Provider value={{ s, set, reset }}>{children}</Ctx.Provider>;
}

export const useSettings = () => useContext(Ctx);

// Estado que sobrevive ao recarregar a página
export function usePersisted(key, initial) {
  const full = 'albion-mercado:' + key;
  const [v, setV] = useState(() => load(full, initial));
  useEffect(() => save(full, v), [full, v]);
  return [v, setV];
}
