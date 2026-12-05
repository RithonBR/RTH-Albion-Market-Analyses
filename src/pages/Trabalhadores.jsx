import { useMemo, useState } from 'react';
import { getPrices, priceKey, useAutoRefresh } from '../lib/api';
import { ALL_CITIES, BUY_CITIES } from '../lib/constants';
import { usePersisted, useSettings } from '../lib/settings';
import { Age, Chips, CityTag, Field, Money, Notice, Progress, Segmented, SortTable } from '../components/ui';

// ─── dados do jogo (fonte: albionfreemarket.com/articles/view/albion-online-laborers-and-journals-guide) ───
// Recursos base devolvidos por diário cheio a 100% de rendimento
const BASE_RET_GATHERING = { 2: 38, 3: 60, 4: 48, 5: 32, 6: 32, 7: 38.4, 8: 38.4 };
const BASE_RET_CRAFTING   = { 2: 38, 3: 24, 4: 16, 5:  8, 6: 5.3, 7:  4.4, 8:  4.2 };

// Prata base do Mercenário a 100% de rendimento (prata por diário)
const MERC_SILVER = { 2: 371, 3: 660, 4: 1123, 5: 1746, 6: 2690, 7: 4202, 8: 6584 };

// Capacidade de trabalhadores por tier de casa
const HOUSE_CAP = { 2: 1, 3: 2, 4: 2, 5: 3, 6: 3, 7: 3, 8: 3 };

// Artesãos: split de materiais refinados por tipo
const CRAFT_SPLIT = {
  BLACKSMITH: [{ res: (t) => `T${t}_METALBAR`,    pct: 0.70 }, { res: (t) => `T${t}_PLANKS`, pct: 0.20 }, { res: (t) => `T${t}_CLOTH`, pct: 0.10 }],
  FLETCHER:   [{ res: (t) => `T${t}_LEATHER`,     pct: 0.45 }, { res: (t) => `T${t}_PLANKS`, pct: 0.27 }, { res: (t) => `T${t}_METALBAR`, pct: 0.28 }],
  IMBUER:     [{ res: (t) => `T${t}_CLOTH`,        pct: 0.50 }, { res: (t) => `T${t}_PLANKS`, pct: 0.40 }, { res: (t) => `T${t}_METALBAR`, pct: 0.10 }],
  TINKER:     [{ res: (t) => `T${t}_PLANKS`,       pct: 0.44 }, { res: (t) => `T${t}_METALBAR`, pct: 0.22 }, { res: (t) => `T${t}_CLOTH`, pct: 0.22 }, { res: (t) => `T${t}_LEATHER`, pct: 0.11 }],
};

// Tipos de trabalhadores disponíveis
const LABS = [
  { id: 'LUMBERJACK', label: 'Lenhador',   retType: 'gathering', resId: (t) => `T${t}_WOOD`,  resLabel: 'Toras' },
  { id: 'QUARRIER',   label: 'Pedreiro',   retType: 'gathering', resId: (t) => `T${t}_ROCK`,  resLabel: 'Pedra' },
  { id: 'MINER',      label: 'Prospector', retType: 'gathering', resId: (t) => `T${t}_ORE`,   resLabel: 'Minério' },
  { id: 'SKINNER',    label: 'Guardeiro',  retType: 'gathering', resId: (t) => `T${t}_HIDE`,  resLabel: 'Couro' },
  { id: 'CROPPER',    label: 'Colhedor',   retType: 'gathering', resId: (t) => `T${t}_FIBER`, resLabel: 'Fibra' },
  { id: 'FISHERMAN',  label: 'Pescador',   retType: 'fishing',   resId: null,                 resLabel: 'Peixes (misto)' },
  { id: 'BLACKSMITH', label: 'Ferreiro',   retType: 'crafting',  resId: null,                 resLabel: 'Misto (barras)' },
  { id: 'FLETCHER',   label: 'Fleteiro',   retType: 'crafting',  resId: null,                 resLabel: 'Misto (couro)' },
  { id: 'IMBUER',     label: 'Imbuidores', retType: 'crafting',  resId: null,                 resLabel: 'Misto (pano)' },
  { id: 'TINKER',     label: 'Artesão',    retType: 'crafting',  resId: null,                 resLabel: 'Misto (tábuas)' },
  { id: 'WARRIOR',    label: 'Mercenário', retType: 'silver',    resId: null,                 resLabel: 'Prata' },
];

const LAB_MAP = Object.fromEntries(LABS.map((l) => [l.id, l]));
const TIERS = [2, 3, 4, 5, 6, 7, 8];
const TIER_NAMES = { 2: 'Novato', 3: 'Jornaleiro', 4: 'Adepto', 5: 'Especialista', 6: 'Mestre', 7: 'Grão-Mestre', 8: 'Ancião' };
const CYCLES_PER_DAY = 24 / 22;

// ─── cálculos de felicidade / rendimento ───────────────────────────────────────
function calcHappiness(trophyType, trophyGen, houseTier) {
  const typePts = trophyType.filter((t) => t <= houseTier).length * 10;
  const genPts  = trophyGen.filter((t)  => t <= houseTier).length *  5;
  return { typePts, genPts, total: typePts + genPts };
}

function calcYield(workerTier, journalTier, happy) {
  if (workerTier > journalTier) return 1.5;    // tier acima → 150% automático
  if (workerTier < journalTier) return null;   // não pode usar diário acima do tier
  return Math.min(1.5, 1.0 + 0.005 * happy.total);
}

function baseReturn(lab, journalTier) {
  if (lab.retType === 'gathering') return BASE_RET_GATHERING[journalTier];
  if (lab.retType === 'crafting')  return BASE_RET_CRAFTING[journalTier];
  if (lab.retType === 'silver')    return MERC_SILVER[journalTier];
  return null;
}

function makeGroup() {
  return {
    gid: Date.now().toString() + Math.random(),
    labId: 'LUMBERJACK',
    count: 1,
    workerTier: 4,
    houseTier: 5,
    journalTier: 4,
    trophyType: [2, 3, 4],
    trophyGen:  [2, 3],
  };
}

// ─── Componente: card de configuração de um grupo ──────────────────────────────
function GroupCard({ g, onChange, onRemove }) {
  const lab   = LAB_MAP[g.labId];
  const happy = calcHappiness(g.trophyType, g.trophyGen, g.houseTier);
  const yld   = calcYield(g.workerTier, g.journalTier, happy);
  const base  = baseReturn(lab, g.journalTier);
  const resPerJournal = base != null && yld != null ? base * yld : null;
  const resPerDay     = resPerJournal != null ? resPerJournal * g.count * CYCLES_PER_DAY : null;

  const yldColor = yld == null ? 'var(--neg)' : yld >= 1.5 ? 'var(--pos)' : yld >= 1.2 ? 'var(--warn)' : 'var(--muted)';

  return (
    <div className="panel group-card">
      <div className="group-card-header">
        <strong style={{ font: '700 16px var(--cond)' }}>{TIER_NAMES[g.workerTier]} {lab.label}</strong>
        <span className="muted small">{g.count} trabalhador{g.count !== 1 ? 'es' : ''}</span>
        <button type="button" className="icon-btn" style={{ marginLeft: 'auto' }} onClick={onRemove} title="Remover">×</button>
      </div>

      <div className="filters-grid" style={{ marginTop: 10 }}>
        <Field label="Tipo">
          <select value={g.labId} onChange={(e) => onChange({ labId: e.target.value })}>
            {LABS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </Field>
        <Field label="Nº de trabalhadores">
          <input type="number" min="1" max="9999" value={g.count}
            onChange={(e) => onChange({ count: Math.max(1, +e.target.value || 1) })} />
        </Field>
        <Field label="Tier do trabalhador">
          <select value={g.workerTier} onChange={(e) => onChange({ workerTier: +e.target.value })}>
            {TIERS.map((t) => <option key={t} value={t}>T{t} — {TIER_NAMES[t]}</option>)}
          </select>
        </Field>
        <Field label={`Tier da casa (máx ${HOUSE_CAP[g.houseTier]} trab./casa)`}>
          <select value={g.houseTier} onChange={(e) => onChange({ houseTier: +e.target.value })}>
            {TIERS.map((t) => <option key={t} value={t}>T{t} — {TIER_NAMES[t]}</option>)}
          </select>
        </Field>
        <Field label="Tier do diário a usar">
          <select value={g.journalTier} onChange={(e) => onChange({ journalTier: +e.target.value })}>
            {TIERS.map((t) => (
              <option key={t} value={t}>
                T{t}{t < g.workerTier ? ' (150% auto)' : t > g.workerTier ? ' (inválido)' : ''}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="filters-grid" style={{ marginTop: 10 }}>
        <Field label="Troféus de tipo (+10 felicidade/tier)">
          <Chips options={TIERS.filter((t) => t <= g.houseTier)} value={g.trophyType}
            onChange={(v) => onChange({ trophyType: v })} render={(t) => 'T' + t} />
        </Field>
        <Field label="Troféus genéricos (+5 felicidade/tier)">
          <Chips options={TIERS.filter((t) => t <= g.houseTier)} value={g.trophyGen}
            onChange={(v) => onChange({ trophyGen: v })} render={(t) => 'T' + t} />
        </Field>
      </div>

      {/* Resultado calculado */}
      <div className="group-result">
        <span className="kv-pair"><span className="muted">Felicidade:</span> <strong>{happy.typePts}pts tipo + {happy.genPts}pts genérico = {happy.total}pts</strong></span>
        <span className="kv-pair">
          <span className="muted">Rendimento:</span>
          <strong style={{ color: yldColor }}>
            {yld == null ? '— (tier inválido)' : `${(yld * 100).toFixed(1)}%`}
            {yld === 1.5 && ' ★ máx'}
          </strong>
        </span>
        {resPerJournal != null && (
          <span className="kv-pair">
            <span className="muted">{lab.retType === 'silver' ? 'Prata' : lab.resLabel} por diário:</span>
            <strong>{resPerJournal.toFixed(1)}</strong>
          </span>
        )}
        {resPerDay != null && (
          <span className="kv-pair">
            <span className="muted">Total por dia ({g.count}×):</span>
            <strong style={{ color: 'var(--pos)' }}>
              {lab.retType === 'silver' ? <Money v={resPerDay} /> : resPerDay.toFixed(0)}
            </strong>
          </span>
        )}
        {happy.total < 100 && yld != null && yld < 1.5 && g.workerTier <= g.journalTier && (
          <span className="kv-pair muted small">
            Para 150% faltam {100 - happy.total}pts de troféu — adicione {Math.ceil((100 - happy.total) / 10)} troféu(s) de tipo ou {Math.ceil((100 - happy.total) / 5)} genérico(s)
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Componente principal ───────────────────────────────────────────────────────
export default function Trabalhadores() {
  const { s, set: setS } = useSettings();
  const [tab, setTab]     = useState('config');
  const [groups, setGroups] = usePersisted('trab-groups-v2', [makeGroup()]);
  const [buyCity, setBuyCity]   = usePersisted('trab-buy',  'auto');
  const [sellCity, setSellCity] = usePersisted('trab-sell', 'auto');

  const setGroup = (gid, patch) => setGroups((gs) => gs.map((g) => g.gid === gid ? { ...g, ...patch } : g));
  const removeGroup = (gid) => setGroups((gs) => gs.filter((g) => g.gid !== gid));
  const addGroup = () => setGroups((gs) => [...gs, makeGroup()]);

  // --- Aba Mercado ---
  const [data, setData]  = useState(null);
  const [busy, setBusy]  = useState(false);
  const [prog, setProg]  = useState(null);
  const [err, setErr]    = useState(null);
  useAutoRefresh(run, !!data);

  async function run() {
    setErr(null); setBusy(true); setData(null);
    try {
      const journalFull = new Set(), journalEmpty = new Set(), resIds = new Set();
      for (const g of groups) {
        const lab = LAB_MAP[g.labId];
        const jFull  = `T${g.journalTier}_JOURNAL_${g.labId}_FULL`;
        const jEmpty = `T${g.journalTier}_JOURNAL_${g.labId}_EMPTY`;
        journalFull.add(jFull);
        journalEmpty.add(jEmpty);
        if (lab?.resId) resIds.add(lab.resId(g.journalTier));
        // Para artesãos, buscar recursos do split
        if (lab?.retType === 'crafting' && CRAFT_SPLIT[g.labId]) {
          CRAFT_SPLIT[g.labId].forEach((s) => resIds.add(s.res(g.journalTier)));
        }
      }
      const bCities = buyCity  === 'auto' ? BUY_CITIES : [buyCity];
      const sCities = sellCity === 'auto' ? ALL_CITIES : [sellCity];
      let a = 0, b = 0, ta = 1, tb = 1;
      const upd = () => setProg({ d: a + b, t: ta + tb });
      const [pJ, pR] = await Promise.all([
        getPrices(s.server, [...journalFull, ...journalEmpty], bCities, [1], { onProgress: (d, t) => { a = d; ta = t; upd(); } }),
        resIds.size ? getPrices(s.server, [...resIds], sCities, [1], { onProgress: (d, t) => { b = d; tb = t; upd(); } }) : Promise.resolve(new Map()),
      ]);
      setData({ pJ, pR, snap: groups.map((g) => ({ ...g })), buyCity, sellCity, when: new Date() });
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); setProg(null); }
  }

  // Resultado da aba Mercado
  const rows = useMemo(() => {
    if (!data) return [];
    const tax   = s.premium ? s.taxPremium : s.taxFree;
    const setup = s.setup;
    const bCities = data.buyCity  === 'auto' ? BUY_CITIES : [data.buyCity];
    const sCities = data.sellCity === 'auto' ? ALL_CITIES : [data.sellCity];

    return data.snap.map((g) => {
      const lab   = LAB_MAP[g.labId];
      const happy = calcHappiness(g.trophyType, g.trophyGen, g.houseTier);
      const yld   = calcYield(g.workerTier, g.journalTier, happy);
      const base  = baseReturn(lab, g.journalTier);

      // Custo: diário cheio mais barato
      const fullId  = `T${g.journalTier}_JOURNAL_${g.labId}_FULL`;
      const emptyId = `T${g.journalTier}_JOURNAL_${g.labId}_EMPTY`;
      let jCost = null, jCity = null, jH = null;
      for (const c of bCities) {
        const p = data.pJ.get(priceKey(fullId, c, 1));
        if (p?.sMin > 0 && (jCost == null || p.sMin < jCost)) { jCost = p.sMin; jCity = c; jH = p.sMinH; }
      }

      // Diário vazio (referência: enchê-los você mesmo)
      let emptyPrice = null;
      for (const c of bCities) {
        const p = data.pJ.get(priceKey(emptyId, c, 1));
        if (p?.sMin > 0 && (emptyPrice == null || p.sMin < emptyPrice)) emptyPrice = p.sMin;
      }

      // Valor dos recursos devolvidos
      let resValue = 0, resSellCity = null;
      const qty = base != null && yld != null ? base * yld : 0;

      if (lab.retType === 'gathering' && lab.resId && qty > 0) {
        const resId = lab.resId(g.journalTier);
        for (const c of sCities) {
          const p = data.pR.get(priceKey(resId, c, 1));
          const unit = s.sellMode === 'instant'
            ? (p?.bMax || 0) * (1 - tax)
            : (p?.sMin || 0) * (1 - tax - setup);
          const total = unit * qty;
          if (total > resValue) { resValue = total; resSellCity = c; }
        }
      } else if (lab.retType === 'crafting' && CRAFT_SPLIT[g.labId] && qty > 0) {
        for (const seg of CRAFT_SPLIT[g.labId]) {
          const resId = seg.res(g.journalTier);
          for (const c of sCities) {
            const p = data.pR.get(priceKey(resId, c, 1));
            const unit = s.sellMode === 'instant'
              ? (p?.bMax || 0) * (1 - tax)
              : (p?.sMin || 0) * (1 - tax - setup);
            const segVal = unit * qty * seg.pct;
            if (segVal > 0) { resValue += segVal; resSellCity = c; }
          }
        }
      } else if (lab.retType === 'silver' && qty > 0) {
        resValue = qty; // prata já é o valor direto
      }

      const profitPerJournal = resValue > 0 && jCost != null ? resValue - jCost : null;
      const profitPerDay     = profitPerJournal != null ? profitPerJournal * g.count * CYCLES_PER_DAY : null;

      return {
        gid: g.gid, g, lab,
        happy, yld, qty,
        jCost, jCity, jH, emptyPrice,
        resValue: resValue > 0 ? resValue : null, resSellCity,
        profitPerJournal, profitPerDay,
      };
    });
  }, [data, s]);

  const totalPerDay = rows.reduce((s, r) => s + (r.profitPerDay || 0), 0);

  const cols = [
    {
      key: 'name', label: 'Trabalhador', value: (r) => `${r.lab.label}${r.g.workerTier}`,
      render: (r) => (
        <span className="stack">
          <span style={{ fontWeight: 700 }}>T{r.g.workerTier} {r.lab.label} × {r.g.count}</span>
          <span className="muted small">T{r.g.journalTier} diário · {(r.yld * 100).toFixed(1)}% rend. · {r.qty.toFixed(1)} {r.lab.resLabel}/diário</span>
        </span>
      ),
    },
    {
      key: 'jCost', label: 'Diário cheio (comprar)', num: true, value: (r) => r.jCost,
      render: (r) => r.jCost ? (
        <span className="stack">
          {r.jCity && <CityTag city={r.jCity} small />}
          <span><Money v={r.jCost} /><Age h={r.jH} /></span>
          {r.emptyPrice && <span className="muted small">vazio: <Money v={r.emptyPrice} /></span>}
        </span>
      ) : '—',
    },
    {
      key: 'resValue', label: 'Valor devolvido', num: true, value: (r) => r.resValue,
      render: (r) => r.resValue ? (
        <span className="stack">
          {r.resSellCity && <CityTag city={r.resSellCity} small />}
          <Money v={r.resValue} />
          <span className="muted small">{r.qty.toFixed(1)} × {r.lab.resLabel}</span>
        </span>
      ) : '—',
    },
    {
      key: 'profitPerJournal', label: 'Lucro/diário', num: true, value: (r) => r.profitPerJournal,
      render: (r) => r.profitPerJournal != null
        ? <span style={{ color: r.profitPerJournal >= 0 ? 'var(--pos)' : 'var(--neg)', fontWeight: 700 }}><Money v={r.profitPerJournal} sign /></span>
        : '—',
    },
    {
      key: 'profitPerDay', label: 'Lucro/dia (total)', num: true, value: (r) => r.profitPerDay,
      render: (r) => r.profitPerDay != null
        ? <span style={{ color: r.profitPerDay >= 0 ? 'var(--pos)' : 'var(--neg)', fontWeight: 700 }}><Money v={r.profitPerDay} sign /></span>
        : '—',
    },
  ];

  return (
    <section className="page">
      <header className="page-head">
        <h1>Trabalhadores</h1>
        <p>Configure seus trabalhadores com felicidade real, depois veja o lucro por tipo de diário no mercado.</p>
      </header>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[['config', 'Minha configuração'], ['market', 'Mercado']]}
      />

      {/* ─── Aba: Configuração ─────────────────────────────────── */}
      {tab === 'config' && (
        <>
          {groups.map((g) => (
            <GroupCard
              key={g.gid}
              g={g}
              onChange={(patch) => setGroup(g.gid, patch)}
              onRemove={() => removeGroup(g.gid)}
            />
          ))}
          <div className="row gap">
            <button type="button" className="btn ghost" onClick={addGroup}>+ Adicionar tipo de trabalhador</button>
            <button type="button" className="btn primary" style={{ marginLeft: 'auto' }} onClick={() => setTab('market')}>
              Ver no mercado →
            </button>
          </div>
          <p className="result-meta">
            Total configurado: <b>{groups.reduce((s, g) => s + g.count, 0)}</b> trabalhadores ·
            ciclo de 22h → <b>{(groups.reduce((s, g) => s + g.count, 0) * CYCLES_PER_DAY).toFixed(1)}</b> diários/dia
          </p>
        </>
      )}

      {/* ─── Aba: Mercado ──────────────────────────────────────── */}
      {tab === 'market' && (
        <>
          <div className="panel filters">
            <div className="filters-grid">
              <Field label="Comprar diário em">
                <select value={buyCity} onChange={(e) => setBuyCity(e.target.value)}>
                  <option value="auto">Cidade mais barata</option>
                  {BUY_CITIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Vender recursos em">
                <select value={sellCity} onChange={(e) => setSellCity(e.target.value)}>
                  <option value="auto">Melhor cidade</option>
                  {ALL_CITIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Como vender recursos">
                <Segmented value={s.sellMode} onChange={(v) => setS({ sellMode: v })} options={[['order', 'Ordem de venda'], ['instant', 'Venda direta']]} />
              </Field>
            </div>
            <div className="row gap end" style={{ marginTop: 10 }}>
              <button type="button" className="btn ghost" onClick={() => setTab('config')}>← Editar configuração</button>
              <button type="button" className="btn primary" onClick={run} disabled={busy || !groups.length}>
                {busy ? 'Buscando preços…' : 'Calcular mercado'}
              </button>
            </div>
          </div>

          {prog && <Progress done={prog.d} total={prog.t} />}
          {err  && <Notice kind="error">{err}</Notice>}

          {data && (
            <>
              <p className="result-meta">
                {rows.length} grupos · {data.when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                {totalPerDay !== 0 && (
                  <> · Lucro total/dia: <strong style={{ color: totalPerDay >= 0 ? 'var(--pos)' : 'var(--neg)' }}><Money v={totalPerDay} sign /></strong></>
                )}
              </p>
              <SortTable columns={cols} rows={rows} initialSort={{ key: 'profitPerDay', dir: -1 }}
                rowKey={(r) => r.gid} empty="Nenhum preço encontrado. Verifique os IDs de diários ou tente outras cidades." />
              <p className="result-meta" style={{ marginTop: 8 }}>
                Quantidades de retorno são aproximadas (fonte: albionfreemarket.com). Pesca e artesanato têm retorno misto estimado.
                Fórmula: rendimento = 100% + 0.5% × pontos de troféu (máx 150%). Worker tier &gt; journal tier → 150% automático.
              </p>
            </>
          )}

          {!data && !busy && (
            <p className="empty-state">Clique em <b>Calcular mercado</b> para buscar preços de diários e recursos.</p>
          )}
        </>
      )}
    </section>
  );
}
