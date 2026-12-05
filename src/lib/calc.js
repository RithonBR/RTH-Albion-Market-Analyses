// Taxas do mercado e fórmulas do jogo

export const taxOf = (s) => (s.premium ? s.taxPremium : s.taxFree);

// Vender direto para uma ordem de compra: paga só o imposto
export const netInstant = (price, s) => price * (1 - taxOf(s));
// Criar ordem de venda: imposto + setup
export const netOrder = (price, s) => price * (1 - taxOf(s) - s.setup);
// Criar ordem de compra: paga setup em cima
export const costBuyOrder = (price, s) => price * (1 + s.setup);

// Retorno de recursos: 1 - 1 / (1 + soma dos bônus)
export function returnRate(s, { cityBonus = 0, focus = false } = {}) {
  return 1 - 1 / (1 + s.rrBase + cityBonus + (focus ? s.rrFocus : 0));
}

// Taxa da estação: valor do item × 0,1125 = nutrição; custo = nutrição × taxa / 100
export const stationCost = (itemValue, s) => (itemValue * 0.1125 * s.stationFee) / 100;

export function ageHours(iso) {
  if (!iso || String(iso).startsWith('0001')) return Infinity;
  const str = String(iso);
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(str) ? str : str + 'Z');
  return Number.isNaN(t) ? Infinity : (Date.now() - t) / 36e5;
}

export const tierOf = (id) => {
  const m = /^T(\d)/.exec(id);
  const e = /@(\d)$/.exec(id);
  return { t: m ? +m[1] : 0, e: e ? +e[1] : 0 };
};

export const withEnchant = (baseId, e) => (e > 0 ? `${baseId}@${e}` : baseId);

// ID de recurso (bruto ou refinado) com encantamento: T5_PLANKS_LEVEL1@1
export const resId = (code, t, e) => (e > 0 ? `T${t}_${code}_LEVEL${e}@${e}` : `T${t}_${code}`);
