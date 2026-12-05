import { useEffect, useMemo, useRef, useState } from 'react';
import { CITY, QUALITIES } from '../lib/constants';
import { age, ageClass } from '../lib/format';
import { iconUrl, itemName, search, tierLabel, useItems } from '../lib/items';

export function CityTag({ city, small }) {
  const c = CITY[city];
  if (!c) return <span className="city-tag plain">{city || '—'}</span>;
  return (
    <span className={'city-tag' + (small ? ' small' : '')} style={{ background: c.color, color: c.ink, borderColor: c.border || c.color }}>
      {c.short}
    </span>
  );
}

export function Route({ from, to }) {
  return (
    <span className="route">
      <CityTag city={from} small />
      <svg width="18" height="10" viewBox="0 0 18 10" aria-label="para"><path d="M0 5h15M11 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      <CityTag city={to} small />
    </span>
  );
}

export function ItemCell({ id, q = 1, onClick, sub }) {
  const tl = tierLabel(id);
  return (
    <button type="button" className="item-cell" onClick={onClick} disabled={!onClick} title={id}>
      <img src={iconUrl(id, q)} alt="" width="40" height="40" loading="lazy" />
      <span className="item-cell-text">
        <span className="item-name">{itemName(id)}</span>
        <span className="item-meta">
          {tl && <b className="tier">{tl}</b>}
          {q > 1 && <span>{QUALITIES[q - 1]}</span>}
          {sub}
        </span>
      </span>
    </button>
  );
}

export function Age({ h }) {
  return <span className={'age ' + ageClass(h)}>{age(h)}</span>;
}

export function Progress({ done, total, label }) {
  if (!total) return null;
  return (
    <div className="progress" role="status">
      <div className="progress-bar"><span style={{ width: `${(done / total) * 100}%` }} /></div>
      <span>{label || 'Buscando preços'}: {done} de {total}</span>
    </div>
  );
}

export function Notice({ kind = 'info', children }) {
  return <div className={'notice ' + kind}>{children}</div>;
}

/** Chips liga/desliga para escolher vários valores */
export function Chips({ options, value, onChange, render }) {
  const toggle = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className="chips">
      {options.map((o) => (
        <button type="button" key={o} className={'chip' + (value.includes(o) ? ' on' : '')} aria-pressed={value.includes(o)} onClick={() => toggle(o)}>
          {render ? render(o) : o}
        </button>
      ))}
    </div>
  );
}

export function CityChips({ options, value, onChange }) {
  const toggle = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className="chips">
      {options.map((o) => {
        const c = CITY[o]; const on = value.includes(o);
        return (
          <button type="button" key={o} className={'chip city-chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggle(o)}
            style={on ? { background: c.color, color: c.ink, borderColor: c.border || c.color } : { borderColor: c.color }}>
            {c.short}
          </button>
        );
      })}
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Segmented({ options, value, onChange }) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map(([v, l]) => (
        <button type="button" key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

/** Busca de itens por nome em português, inglês ou ID */
export function ItemSearch({ onSelect, onlyRecipes, placeholder = 'Buscar item (ex.: espada larga, bolsa t6, T4_BAG)', autoFocus }) {
  const { db } = useItems();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef(null);
  const results = useMemo(() => (db ? search(q, { onlyRecipes, limit: 12 }) : []), [q, db, onlyRecipes]);
  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const pick = (it) => { onSelect(it.id); setQ(''); setOpen(false); };
  return (
    <div className="item-search" ref={box}>
      <input
        type="search" value={q} placeholder={db ? placeholder : 'Carregando itens…'} disabled={!db} autoFocus={autoFocus}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, results.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          if (e.key === 'Enter' && results[hi]) { e.preventDefault(); pick(results[hi]); }
          if (e.key === 'Escape') setOpen(false);
        }}
        aria-label="Buscar item"
      />
      {open && q && (
        <ul className="search-results" role="listbox">
          {results.length === 0 && <li className="empty">Nenhum item com esse nome.</li>}
          {results.map((it, i) => (
            <li key={it.id} role="option" aria-selected={i === hi} className={i === hi ? 'hi' : ''} onMouseDown={(e) => { e.preventDefault(); pick(it); }} onMouseEnter={() => setHi(i)}>
              <img src={iconUrl(it.id)} alt="" width="32" height="32" loading="lazy" />
              <span>{it.pt}<small>{tierLabel(it.id)} · {it.id}</small></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Tabela ordenável.
 * columns: [{key, label, render(row), value(row), num, className}]
 */
export function SortTable({ columns, rows, initialSort, rowKey, empty = 'Nada para mostrar.', limit = 300, onRowClick, searchable, pageSize, rowSearch }) {
  const [sort, setSort] = useState(initialSort || { key: columns[0].key, dir: -1 });
  const [show, setShow] = useState(limit);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);

  useEffect(() => { setPage(0); }, [query, rows]);

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return rows;
    const val = col.value || ((r) => r[col.key]);
    return [...rows].sort((a, b) => {
      const x = val(a), y = val(b);
      const xn = x == null || (typeof x === 'number' && !Number.isFinite(x));
      const yn = y == null || (typeof y === 'number' && !Number.isFinite(y));
      if (xn && yn) return 0; if (xn) return 1; if (yn) return -1;
      return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y) * sort.dir;
    });
  }, [rows, sort, columns]);

  const filtered = useMemo(() => {
    if (!searchable || !query.trim()) return sorted;
    const q = query.toLowerCase();
    return sorted.filter((r) => {
      const text = rowSearch ? rowSearch(r) : String(columns[0].value ? columns[0].value(r) : r[columns[0].key] || '');
      return text.toLowerCase().includes(q);
    });
  }, [sorted, query, searchable, rowSearch, columns]);

  if (!rows.length) return <p className="empty-state">{empty}</p>;

  const totalPages = pageSize ? Math.max(1, Math.ceil(filtered.length / pageSize)) : null;
  const visible = pageSize ? filtered.slice(page * pageSize, (page + 1) * pageSize) : filtered.slice(0, show);

  const Pagination = () => totalPages > 1 ? (
    <div className="pagination">
      <button type="button" className="btn ghost pag-btn" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>‹</button>
      <span className="pag-info">{page + 1} / {totalPages} <span className="muted">({filtered.length})</span></span>
      <button type="button" className="btn ghost pag-btn" disabled={page >= totalPages - 1} onClick={() => setPage((p) => p + 1)}>›</button>
    </div>
  ) : null;

  return (
    <div className="table-wrap">
      {(searchable || pageSize) && (
        <div className="table-controls">
          {searchable && (
            <input type="search" className="search-input" placeholder="Buscar por nome…"
              value={query} onChange={(e) => setQuery(e.target.value)} />
          )}
          <Pagination />
          {searchable && query && <span className="muted small">{filtered.length} resultado{filtered.length !== 1 ? 's' : ''}</span>}
        </div>
      )}
      <table className="data">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={(c.num ? 'num ' : '') + (c.className || '')} aria-sort={sort.key === c.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
                {c.sortable === false ? c.label : (
                  <button type="button" onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? -s.dir : c.num ? -1 : 1 }))}>
                    {c.label}{sort.key === c.key && <span className="sort-arrow">{sort.dir > 0 ? '▲' : '▼'}</span>}
                  </button>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((r, i) => (
            <tr key={rowKey ? rowKey(r) : i} onClick={onRowClick ? () => onRowClick(r) : undefined} className={onRowClick ? 'clickable' : ''}>
              {columns.map((c) => <td key={c.key} className={(c.num ? 'num ' : '') + (c.className || '')}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {pageSize && <Pagination />}
      {!pageSize && filtered.length > show && (
        <button type="button" className="btn ghost more" onClick={() => setShow((s) => s + limit)}>Mostrar mais {Math.min(limit, filtered.length - show)} de {filtered.length - show}</button>
      )}
    </div>
  );
}

export const Money = ({ v, sign }) => {
  if (v == null || !Number.isFinite(v)) return <span className="muted">—</span>;
  const s = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(Math.round(v));
  return <span className={sign ? (v > 0 ? 'pos' : v < 0 ? 'neg' : '') : ''}>{sign && v > 0 ? '+' : ''}{s}</span>;
};

export const Pct = ({ v }) => {
  if (v == null || !Number.isFinite(v)) return <span className="muted">—</span>;
  return <span className={v > 0 ? 'pos' : v < 0 ? 'neg' : ''}>{(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%</span>;
};
