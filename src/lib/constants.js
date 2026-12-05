// Cidades com a cor do bioma de cada uma
export const CITIES = [
  { id: 'Caerleon', short: 'Caerleon', color: '#d0473f', ink: '#fff' },
  { id: 'Bridgewatch', short: 'Bridgewatch', color: '#e0893a', ink: '#1b2633' },
  { id: 'Fort Sterling', short: 'Fort Sterling', color: '#e6ebf0', ink: '#1b2633' },
  { id: 'Lymhurst', short: 'Lymhurst', color: '#62b05b', ink: '#10220f' },
  { id: 'Martlock', short: 'Martlock', color: '#4d8fd8', ink: '#fff' },
  { id: 'Thetford', short: 'Thetford', color: '#9c68cc', ink: '#fff' },
  { id: 'Brecilien', short: 'Brecilien', color: '#62bdb3', ink: '#0d2523' },
  { id: 'Black Market', short: 'Black Market', color: '#121212', ink: '#e0b040', border: '#e0b040' },
];
export const CITY = Object.fromEntries(CITIES.map((c) => [c.id, c]));
export const BM = 'Black Market';
export const BUY_CITIES = CITIES.filter((c) => c.id !== BM).map((c) => c.id);
export const ALL_CITIES = CITIES.map((c) => c.id);

export const SERVERS = [
  { id: 'west', label: 'Américas' },
  { id: 'europe', label: 'Europa' },
  { id: 'east', label: 'Ásia' },
];

export const QUALITIES = ['Normal', 'Bom', 'Notável', 'Excelente', 'Obra-prima'];

// Refino: recurso bruto -> refinado, cidade com bônus de refino
export const RESOURCES = [
  { id: 'wood', label: 'Madeira', raw: 'WOOD', ref: 'PLANKS', city: 'Fort Sterling' },
  { id: 'ore', label: 'Minério', raw: 'ORE', ref: 'METALBAR', city: 'Thetford' },
  { id: 'hide', label: 'Couro', raw: 'HIDE', ref: 'LEATHER', city: 'Martlock' },
  { id: 'fiber', label: 'Fibra', raw: 'FIBER', ref: 'CLOTH', city: 'Lymhurst' },
  { id: 'rock', label: 'Pedra', raw: 'ROCK', ref: 'STONEBLOCK', city: 'Bridgewatch' },
];

// Grupos de categorias para Flip e Ranking de craft: [rótulo, categoria da loja, subcategorias (vazio = todas)]
export const GROUPS = [
  { id: 'armas', label: 'Armas', cats: ['weapons'] },
  { id: 'cabeca', label: 'Capacetes', cats: ['head'] },
  { id: 'peito', label: 'Armaduras', cats: ['armors'] },
  { id: 'pes', label: 'Botas', cats: ['shoes'] },
  { id: 'offhand', label: 'Mão secundária', cats: ['offhands'] },
  { id: 'acess', label: 'Bolsas e capas', cats: ['bags', 'capes'] },
  { id: 'montarias', label: 'Montarias', cats: ['mounts'] },
  { id: 'consumiveis', label: 'Poções e comidas', cats: ['consumables'] },
  { id: 'refinados', label: 'Recursos refinados', cats: ['crafting'], subs: ['refinedresources'] },
  { id: 'brutos', label: 'Recursos brutos', cats: ['crafting'], subs: ['resources'] },
  { id: 'artefatos', label: 'Artefatos', cats: ['artefacts'] },
  { id: 'mobilia', label: 'Mobília', cats: ['furniture'] },
  { id: 'fazenda', label: 'Fazenda', cats: ['farming'] },
  { id: 'coleta', label: 'Ferramentas de coleta', cats: ['gathering'] },
  { id: 'tomes', label: 'Tomos de habilidade', cats: ['consumables'], subs: ['tomes'] },
  { id: 'peixes', label: 'Peixes', cats: ['crafting', 'gathering'], subs: ['fish'] },
  { id: 'tesouros', label: 'Itens de luxo', cats: ['other'], subs: ['luxurygoods'] },
];

export const SUB_LABELS = {
  sword: 'Espadas', axe: 'Machados', mace: 'Maças', hammer: 'Martelos', crossbow: 'Bestas', bow: 'Arcos', spear: 'Lanças',
  dagger: 'Adagas', quarterstaff: 'Bordões', knuckles: 'Manoplas', shapeshifterstaff: 'Cajados metamorfos', firestaff: 'Cajados de fogo', froststaff: 'Cajados de gelo',
  arcanestaff: 'Cajados arcanos', holystaff: 'Cajados sagrados', naturestaff: 'Cajados da natureza', cursestaff: 'Cajados amaldiçoados',
  plate_helmet: 'Elmos de placa', leather_helmet: 'Capuzes de couro', cloth_helmet: 'Capuzes de tecido',
  plate_armor: 'Armaduras de placa', leather_armor: 'Jaquetas de couro', cloth_armor: 'Robes de tecido',
  plate_shoes: 'Botas de placa', leather_shoes: 'Sapatos de couro', cloth_shoes: 'Sandálias de tecido',
  shieldtype: 'Escudos', booktype: 'Livros', torchtype: 'Tochas', bags: 'Bolsas', satchels: 'Sacolas', capes: 'Capas', other: 'Outros', resources: 'Brutos',
  accessoires_capes_capes: 'Capas comuns', accessoires_capes_avalon: 'Capa avaloniana', accessoires_capes_smuggler: 'Capa de contrabandista',
  accessoires_capes_heretic: 'Capa herege', accessoires_capes_undead: 'Capa morta-viva', accessoires_capes_keeper: 'Capa protetora',
  accessoires_capes_morgana: 'Capa de Morgana', accessoires_capes_demon: 'Capa demoníaca', accessoires_capes_bridgewatch: 'Capa de Bridgewatch',
  accessoires_capes_fortsterling: 'Capa de Fort Sterling', accessoires_capes_lymhurst: 'Capa de Lymhurst', accessoires_capes_martlock: 'Capa de Martlock',
  accessoires_capes_thetford: 'Capa de Thetford', accessoires_capes_caerleon: 'Capa de Caerleon', accessoires_capes_brecilien: 'Capa de Brecilien',
  basemounts: 'Montarias comuns', raremounts: 'Montarias raras', battle_mount: 'Montarias de batalha',
  potions: 'Poções', food: 'Comidas', tomes: 'Tomos de habilidade',
  refinedresources: 'Refinados', wood: 'Madeira', ore: 'Minério', hide: 'Couro', fiber: 'Fibra', rock: 'Pedra',
  fish: 'Peixes',
  weapons: 'Artefatos de armas', head: 'Artefatos de cabeça', armors: 'Artefatos de armadura', shoes: 'Artefatos de botas', offhands: 'Artefatos de mão secundária',
  repairkit: 'Kits de reparo', chest: 'Baús', house: 'Móveis', island: 'Itens de ilha', world: 'Decorações',
  farm: 'Cultivo', farmingproducts: 'Produtos agropecuários', herbgarden: 'Jardim de ervas', kennel: 'Canil', pasture: 'Pasto',
  tracking: 'Rastreamento',
  luxurygoods: 'Itens de luxo', labourers: 'Trabalhadores',
};

export const API_DOC = 'https://www.albion-online-data.com/';
