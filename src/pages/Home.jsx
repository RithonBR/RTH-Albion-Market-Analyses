import { useEffect, useState } from 'react';
import { getGold } from '../lib/api';
import { goldSignal, useAlerts } from '../lib/alerts';
import { CITIES } from '../lib/constants';
import { useSettings } from '../lib/settings';
import { Spark } from '../components/Chart';
import { ItemSearch, Money, Pct } from '../components/ui';

const TOOLS = [
  ['#/flip', 'Flip', 'Ache itens mais baratos numa cidade do que em outra ou no Black Market.'],
  ['#/craft', 'Craft', 'Custo e lucro de qualquer receita, com retorno de recursos e foco.'],
  ['#/refino', 'Refino', 'Compare madeira, minério, couro, fibra e pedra em todos os tiers.'],
  ['#/compras', 'Compras e alertas', 'Avisa quando um item ou o gold fica barato.'],
  ['#/gold', 'Gold', 'Preço do gold em silver, médias e histórico de 30 dias.'],
];

export default function Home() {
  const { s } = useSettings();
  const a = useAlerts();
  const [gold, setGold] = useState(null);
  useEffect(() => { getGold(s.server, 7).then(setGold).catch(() => setGold([])); }, [s.server]);
  const sig = gold?.length ? goldSignal(gold, a.cfg.gold) : null;
  const buys = a.watch.filter((w) => a.result[w.id + '|' + w.q]?.buy);

  return (
    <section className="page home">
      <div className="hero">
        <h1>Onde está o lucro hoje em Albion?</h1>
        <p>Preços das 7 cidades e do Black Market, enviados pelos próprios jogadores ao Albion Data Project.</p>
        <div className="hero-search">
          <ItemSearch onSelect={(id) => { window.location.hash = '#/item/' + id; }} placeholder="Ver preço de um item (ex.: espada larga, T6 bolsa, poção de cura)" autoFocus />
        </div>
        <div className="city-band" aria-hidden="true">
          {CITIES.map((c) => <span key={c.id} style={{ background: c.color, color: c.ink, borderColor: c.border || c.color }}>{c.short}</span>)}
        </div>
      </div>

      <div className="home-grid">
        <a className="panel gold-card" href="#/gold">
          <span className="label">Gold agora</span>
          <strong><Money v={sig?.now} /> <small>silver</small></strong>
          <span className="muted">Média 7 dias <Money v={sig?.avg7} /> · <Pct v={sig?.vs} /></span>
          {gold?.length > 1 && <Spark points={gold.map((p) => ({ t: p.t, v: p.price }))} color="#e0b040" width={280} height={56} />}
          {sig?.buy && <span className="badge buy">COMPRAR: {sig.reason}</span>}
        </a>
        <a className="panel" href="#/compras">
          <span className="label">Sua lista de compras</span>
          <strong>{a.watch.length} {a.watch.length === 1 ? 'item' : 'itens'}</strong>
          {buys.length > 0 ? <span className="pos">{buys.length} com preço bom agora</span>
            : <span className="muted">{a.lastCheck ? 'Nenhum item abaixo do alvo' : 'Abra para verificar os preços'}</span>}
          <span className="muted small">{a.cfg.every ? `Verificando a cada ${a.cfg.every} min` : 'Verificação automática desligada'}</span>
        </a>
      </div>

      <nav className="tools" aria-label="Ferramentas">
        {TOOLS.map(([href, t, d]) => (
          <a key={href} href={href} className="tool">
            <b>{t}</b>
            <span>{d}</span>
          </a>
        ))}
      </nav>
    </section>
  );
}
