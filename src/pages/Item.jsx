import ItemPanel from '../components/ItemPanel';
import { ItemSearch } from '../components/ui';
import { useItems } from '../lib/items';

export default function Item({ id }) {
  const { db } = useItems();
  return (
    <section className="page">
      <header className="page-head">
        <h1>Preço e histórico</h1>
        <div className="hero-search narrow">
          <ItemSearch onSelect={(x) => { window.location.hash = '#/item/' + x; }} />
        </div>
      </header>
      {id ? (db ? <div className="panel"><ItemPanel key={id} id={id} /></div> : <p className="empty-state">Carregando…</p>)
        : <p className="empty-state">Busque um item para ver o preço em cada cidade e o gráfico.</p>}
    </section>
  );
}
