import { useMemo, useState } from 'react';
import { usePersisted } from '../lib/settings';
import { ItemCell, ItemSearch, Money, Field } from '../components/ui';
import { ItemModal } from '../components/ItemPanel';

const empty = () => ({ id: Date.now(), itemId: null, qty: 1, buyPrice: '', sellPrice: '', date: new Date().toISOString().slice(0, 10), note: '' });

export default function Ledger() {
  const [trades, setTrades] = usePersisted('ledger-trades', []);
  const [form, setForm] = useState(empty());
  const [open, setOpen] = useState(null);
  const setF = (p) => setForm((o) => ({ ...o, ...p }));

  function add() {
    if (!form.itemId || !form.buyPrice || !form.sellPrice) return;
    setTrades((prev) => [{ ...form, id: Date.now() }, ...prev]);
    setForm(empty());
  }

  function remove(id) {
    setTrades((prev) => prev.filter((t) => t.id !== id));
  }

  const stats = useMemo(() => {
    let invested = 0, revenue = 0, profit = 0;
    for (const t of trades) {
      const cost = +t.buyPrice * +t.qty;
      const rev = +t.sellPrice * +t.qty;
      invested += cost;
      revenue += rev;
      profit += rev - cost;
    }
    return { invested, revenue, profit, roi: invested > 0 ? profit / invested : null };
  }, [trades]);

  return (
    <section className="page">
      <header className="page-head">
        <h1>Rastreador de trades</h1>
        <p>Anote suas compras e vendas para acompanhar o lucro real. Os dados ficam salvos no navegador.</p>
      </header>

      {/* Formulário */}
      <div className="panel">
        <h2>Adicionar trade</h2>
        <div className="filters-grid">
          <Field label="Item">
            <ItemSearch onSelect={(id) => setF({ itemId: id })} placeholder="Nome do item" />
          </Field>
          <Field label="Quantidade">
            <input type="number" min="1" value={form.qty} onChange={(e) => setF({ qty: Math.max(1, +e.target.value || 1) })} style={{ width: 90 }} />
          </Field>
          <Field label="Preço de compra (un.)">
            <input type="number" min="0" value={form.buyPrice} onChange={(e) => setF({ buyPrice: e.target.value })} placeholder="0" style={{ width: 140 }} />
          </Field>
          <Field label="Preço de venda (un.)">
            <input type="number" min="0" value={form.sellPrice} onChange={(e) => setF({ sellPrice: e.target.value })} placeholder="0" style={{ width: 140 }} />
          </Field>
          <Field label="Data">
            <input type="date" value={form.date} onChange={(e) => setF({ date: e.target.value })} />
          </Field>
          <Field label="Nota (opcional)">
            <input type="text" value={form.note} onChange={(e) => setF({ note: e.target.value })} placeholder="ex.: flip Bridgewatch" style={{ width: 200 }} />
          </Field>
        </div>
        <div className="row end" style={{ marginTop: 12 }}>
          <button type="button" className="btn primary" onClick={add} disabled={!form.itemId || !form.buyPrice || !form.sellPrice}>
            Adicionar
          </button>
        </div>
        {form.itemId && (
          <div style={{ marginTop: 12 }}>
            <ItemCell id={form.itemId} onClick={() => setOpen(form.itemId)} />
            {form.buyPrice && form.sellPrice && (
              <p className="muted small" style={{ marginTop: 6 }}>
                Lucro estimado: <strong className={(+form.sellPrice - +form.buyPrice) >= 0 ? 'pos' : 'neg'}>
                  {((+form.sellPrice - +form.buyPrice) * form.qty).toLocaleString('pt-BR')} silver
                </strong> ({form.qty}× itens)
              </p>
            )}
          </div>
        )}
      </div>

      {/* Resumo */}
      {trades.length > 0 && (
        <div className="panel">
          <dl className="kv" style={{ maxWidth: 480 }}>
            <dt>Total investido</dt><dd><Money v={stats.invested} /></dd>
            <dt>Total recebido</dt><dd><Money v={stats.revenue} /></dd>
            <dt>Lucro total</dt><dd className={stats.profit >= 0 ? 'pos' : 'neg'}><Money v={stats.profit} sign /></dd>
            <dt>ROI</dt><dd className={stats.roi >= 0 ? 'pos' : 'neg'}>{stats.roi != null ? (stats.roi * 100).toFixed(1) + '%' : '—'}</dd>
          </dl>
        </div>
      )}

      {/* Lista */}
      {trades.length > 0 ? (
        <div className="table-wrap">
          <table className="data compact">
            <thead>
              <tr>
                <th>Data</th>
                <th>Item</th>
                <th className="num">Qtd</th>
                <th className="num">Compra (un.)</th>
                <th className="num">Venda (un.)</th>
                <th className="num">Lucro total</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => {
                const profit = (+t.sellPrice - +t.buyPrice) * +t.qty;
                return (
                  <tr key={t.id}>
                    <td className="muted small">{t.date}{t.note && <><br /><span className="muted">{t.note}</span></>}</td>
                    <td><ItemCell id={t.itemId} onClick={() => setOpen(t.itemId)} /></td>
                    <td className="num">{t.qty}</td>
                    <td className="num"><Money v={+t.buyPrice} /></td>
                    <td className="num"><Money v={+t.sellPrice} /></td>
                    <td className="num"><span className={profit >= 0 ? 'pos' : 'neg'}><Money v={profit} sign /></span></td>
                    <td>
                      <button type="button" className="icon-link" onClick={() => remove(t.id)} title="Remover" style={{ color: 'var(--neg)' }}>✕</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty-state">Nenhum trade registrado ainda. Adicione sua primeira operação acima.</p>
      )}

      {trades.length > 0 && (
        <div className="row end" style={{ marginTop: 8 }}>
          <button type="button" className="btn" onClick={() => { if (confirm('Apagar todos os trades?')) setTrades([]); }}>
            Limpar histórico
          </button>
        </div>
      )}

      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
