const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export const silver = (v) => (v == null || !Number.isFinite(v) ? '—' : nf0.format(Math.round(v)));
export const compact = (v) => {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e6) return nf1.format(v / 1e6) + ' mi';
  if (a >= 1e4) return nf0.format(v / 1e3) + ' mil';
  return nf0.format(Math.round(v));
};
export const pct = (v) => (v == null || !Number.isFinite(v) ? '—' : nf1.format(v * 100) + '%');
export const signed = (v) => (v == null || !Number.isFinite(v) ? '—' : (v > 0 ? '+' : '') + silver(v));

export function age(h) {
  if (h == null || !Number.isFinite(h)) return 'sem dado';
  if (h < 1) return Math.max(1, Math.round(h * 60)) + ' min';
  if (h < 48) return Math.round(h) + ' h';
  return Math.round(h / 24) + ' d';
}
export const ageClass = (h) => (!Number.isFinite(h) ? 'age-none' : h <= 3 ? 'age-fresh' : h <= 24 ? 'age-ok' : 'age-old');

export const dateTime = (d) =>
  d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
export const dateShort = (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
