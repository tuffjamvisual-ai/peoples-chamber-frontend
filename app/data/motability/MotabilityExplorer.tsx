'use client';

// Search and sortable tables for /data/motability (Cowork ENTRY 1297). Every row arrives as props from the server page
// (318 councils, 575 constituencies), so sorting and filtering need no database call; the postcode search only asks
// /api/sewage/lookup which council area and constituency a postcode is in (codes only, the postcode is not kept).
// "[c]" rows (1 to 4 claimants, censored by DWP) have no figures, so they sort last and show no change.

import { useMemo, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import PhoneTable from '../../components/PhoneTable';
import NoJsPager from '@/app/components/NoJsPager';
import PhoneMore from '@/app/components/PhoneMore';
import { phoneUpTo } from '@/lib/breakpoints';
import '@/app/components/search-box-desk.css';

export type ExplorerRow = { code: string; name: string; jul2025: number | null; jul2026: number | null; href: string | null; hrefLabel: string | null };
type SortKey = 'jul2026' | 'jul2025' | 'change' | 'pct';
type TableId = 'councils' | 'constituencies';

const INK = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.2)';
const ACCENT = '#7a1612';
const MONO = 'var(--font-special-elite), monospace';

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'jul2026', label: 'July 2026' },
  { key: 'jul2025', label: 'July 2025' },
  { key: 'change', label: 'Change' },
  { key: 'pct', label: 'Change, per cent' },
];

const fmt = (v: number | null) => (v == null ? '[c]' : v.toLocaleString('en-GB'));
const change = (r: ExplorerRow) => (r.jul2025 == null || r.jul2026 == null ? null : r.jul2026 - r.jul2025);
const pct = (r: ExplorerRow) => (r.jul2025 == null || r.jul2026 == null || r.jul2025 === 0 ? null : ((r.jul2026 - r.jul2025) / r.jul2025) * 100);
const signed = (v: number | null, dp = 0) => (v == null ? '' : `${v > 0 ? '+' : ''}${v.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`);
const value = (r: ExplorerRow, k: SortKey) => (k === 'change' ? change(r) : k === 'pct' ? pct(r) : r[k]);

const CSS = '.mot-cards { display: none; }'
  + ` @media ${phoneUpTo(1023.98)} { .mot-table, .mot-all { display: none !important; } .mot-cards { display: block; list-style: none; margin: 0; padding: 0; }`
  + ' .mot-card { border-top: 1px solid rgba(20,16,13,0.25); padding: 10px 0; } .mot-card:last-child { border-bottom: 1px solid rgba(20,16,13,0.25); } }'
  + ' .mot-pick { display: grid; grid-template-columns: 1fr 1fr 1fr; align-items: end; gap: 10px 16px; margin: 0 0 10px; }'
  + ' .mot-pick label { display: block; font-size: 15px; } .mot-pick select, .mot-pick input { display: block; width: 100%; min-height: 44px; margin-top: 4px; font-size: 16px; padding: 6px 8px; border: 1px solid #14100d; background: transparent; color: #14100d; border-radius: 0; box-sizing: border-box; }'
  + ` @media ${phoneUpTo(767.98)} { .mot-pick { grid-template-columns: 1fr; } }`;

type Lookup = { councilCode: string | null; councilName: string | null; constituencyCode: string | null; constituencyName: string | null };

export default function MotabilityExplorer({ councils, constituencies }: { councils: ExplorerRow[]; constituencies: ExplorerRow[] }) {
  const [tableId, setTableId] = useState<TableId>('councils');
  const [sort, setSort] = useState<SortKey>('jul2026');
  const [filter, setFilter] = useState('');
  const [postcode, setPostcode] = useState('');
  const [busy, setBusy] = useState(false);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const all = tableId === 'councils' ? councils : constituencies;
  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const shown = q ? all.filter((r) => r.name.toLowerCase().includes(q) || (r.hrefLabel ?? '').toLowerCase().includes(q)) : all;
    return [...shown].sort((a, b) => {
      const va = value(a, sort), vb = value(b, sort);
      if (va == null && vb == null) return a.name.localeCompare(b.name);
      if (va == null) return 1;
      if (vb == null) return -1;
      return vb - va || a.name.localeCompare(b.name);
    });
  }, [all, sort, filter]);

  async function onSearch(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setLookupError(null); setLookup(null);
    try {
      const r = await fetch(`/api/sewage/lookup?postcode=${encodeURIComponent(postcode)}`);
      const j = await r.json();
      if (!r.ok) setLookupError(j?.message || 'Lookup failed. Please try again.');
      else setLookup(j as Lookup);
    } catch {
      setLookupError('Lookup is unavailable right now. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const resultLine = (label: string, list: ExplorerRow[], code: string | null, name: string | null) => {
    const row = code ? list.find((r) => r.code === code) : undefined;
    const p: CSSProperties = { fontFamily: MONO, fontSize: '15px', lineHeight: 1.7, color: INK, margin: '0 0 8px' };
    if (!row) {
      const why = code && /^[SN]/.test(code) ? 'DWP gave figures for England and Wales only.' : 'not found in DWP’s table.';
      return <p style={p}><strong>{label}{name ? `: ${name}` : ''}</strong>: {why}</p>;
    }
    return (
      <p style={p}>
        <strong>{label}: {row.href && !row.hrefLabel ? <a href={row.href} style={{ color: INK }}>{row.name}</a> : row.name}</strong>
        {row.hrefLabel && row.href && <> (MP: <a href={row.href} style={{ color: INK }}>{row.hrefLabel}</a>)</>}
        <br />
        {row.jul2026 == null ? 'Between 1 and 4 PIP claimants with a Motability contract in both months (shown by DWP as [c]).'
          : <>{fmt(row.jul2026)} PIP claimants with a Motability contract in July 2026 ({fmt(row.jul2025)} in July 2025, {signed(change(row))}, {signed(pct(row), 1)} per cent)</>}
      </p>
    );
  };

  const th: CSSProperties = { textAlign: 'left', padding: '6px 10px 6px 0', borderBottom: `1px solid ${INK}`, fontWeight: 'normal', whiteSpace: 'nowrap' };
  const td: CSSProperties = { padding: '6px 10px 6px 0', borderBottom: `1px solid ${INK_HAIRLINE}`, verticalAlign: 'top' };
  const tdNum: CSSProperties = { ...td, textAlign: 'right', whiteSpace: 'nowrap' };
  const head = (key: SortKey, text: string) => (
    <th style={{ ...th, textAlign: 'right', color: sort === key ? ACCENT : INK }}>
      <button type="button" onClick={() => setSort(key)} style={{ all: 'unset', cursor: 'pointer' }} aria-label={`Sort by ${text}`}>{text}{sort === key ? ' ▼' : ''}</button>
    </th>
  );
  const h2: CSSProperties = { fontFamily: MONO, fontSize: '15px', letterSpacing: '0.22em', textTransform: 'uppercase', color: ACCENT, fontWeight: 'bold', margin: '0 0 12px' };
  const btn: CSSProperties = { fontFamily: MONO, fontSize: '15px', padding: '6px 10px', cursor: 'pointer', background: INK, color: '#f4efe6', border: `1px solid ${INK}`, borderRadius: 0, minHeight: '44px' };

  return (
    <div>
      <style>{CSS}</style>
      <section id="your-area" style={{ borderTop: `1px solid ${INK_HAIRLINE}`, paddingTop: '16px', marginBottom: '8px' }}>
        <h2 style={h2}>Your area</h2>
        <form onSubmit={onSearch} style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginBottom: '12px' }}>
          <label htmlFor="mot-postcode" style={{ fontFamily: MONO, fontSize: '15px', color: INK }}>Postcode</label>
          <input className="og-sbox-input" id="mot-postcode" value={postcode} onChange={(e) => setPostcode(e.target.value)} autoComplete="postal-code" placeholder="e.g. CF10 1EP"
            style={{ fontFamily: MONO, fontSize: '15px', padding: '6px 8px', border: `1px solid ${INK}`, background: 'transparent', color: INK, width: '11em' }} />
          <button className="og-sbox-btn" type="submit" disabled={busy || !postcode.trim()} style={btn}>{busy ? 'Looking up…' : 'Find'}</button>
        </form>
        {lookupError && <p style={{ fontFamily: MONO, fontSize: '15px', color: ACCENT, margin: '0 0 8px' }}>{lookupError}</p>}
        {lookup && (
          <div>
            {resultLine('Council area', councils, lookup.councilCode, lookup.councilName)}
            {resultLine('Constituency', constituencies, lookup.constituencyCode, lookup.constituencyName)}
          </div>
        )}
      </section>

      <section id="tables" style={{ borderTop: `1px solid ${INK_HAIRLINE}`, paddingTop: '12px', marginBottom: '28px' }}>
        <h2 style={h2}>Every council and constituency</h2>
        <form className="mot-pick" style={{ fontFamily: MONO, color: INK }} onSubmit={(e) => e.preventDefault()}>
          <label>
            Areas
            <select value={tableId} onChange={(e) => setTableId(e.target.value as TableId)}>
              <option value="councils">Councils ({councils.length.toLocaleString('en-GB')})</option>
              <option value="constituencies">Constituencies ({constituencies.length.toLocaleString('en-GB')})</option>
            </select>
          </label>
          <label>
            Sort by
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </label>
          <label>
            Find by name{tableId === 'constituencies' ? ' or MP' : ''}
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={tableId === 'councils' ? 'e.g. Leeds' : 'e.g. Aldershot'} />
          </label>
        </form>
        <p style={{ fontFamily: MONO, fontSize: '15px', lineHeight: 1.6, color: INK, margin: '0 0 10px' }}>
          {filter.trim() ? `${rows.length.toLocaleString('en-GB')} of ${all.length.toLocaleString('en-GB')}` : all.length.toLocaleString('en-GB')} {tableId === 'councils' ? 'councils' : 'constituencies'}, England and Wales. Change is July 2025 to July 2026, from DWP’s rounded figures.
        </p>
        <div className="mot-table">
          <PhoneTable sticky={2}>
            <table style={{ borderCollapse: 'collapse', fontFamily: MONO, fontSize: '15px', color: INK, width: '100%', minWidth: '640px' }}>
              <thead>
                <tr>
                  <th style={{ ...th, textAlign: 'right' }}>#</th>
                  <th style={th}>{tableId === 'councils' ? 'Council' : 'Constituency'}</th>
                  {head('jul2026', 'July 2026')}
                  {head('jul2025', 'July 2025')}
                  {head('change', 'Change')}
                  {head('pct', 'Per cent')}
                  {tableId === 'constituencies' && <th style={th}>MP</th>}
                </tr>
              </thead>
              <tbody id="mot-tbody">
                {rows.map((r, i) => (
                  <tr key={r.code}>
                    <td style={tdNum}>{i + 1}</td>
                    <td style={td}>{tableId === 'councils' && r.href ? <a href={r.href} style={{ color: INK }}>{r.name}</a> : r.name}</td>
                    <td style={tdNum}>{fmt(r.jul2026)}</td>
                    <td style={tdNum}>{fmt(r.jul2025)}</td>
                    <td style={tdNum}>{signed(change(r))}</td>
                    <td style={tdNum}>{signed(pct(r), 1)}</td>
                    {tableId === 'constituencies' && <td style={td}>{r.href && r.hrefLabel ? <a href={r.href} style={{ color: INK }}>{r.hrefLabel}</a> : ''}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </PhoneTable>
        </div>
        <NoJsPager id="mot-list" count={rows.length} rows="> li" size={25} first={3}>
          <ol className="mot-cards" style={{ fontFamily: MONO, fontSize: '15px', color: INK }}>
            {rows.map((r, i) => (
              <li key={r.code} className="mot-card">
                <span style={{ display: 'block', fontWeight: 'bold', fontSize: '16px', lineHeight: 1.3 }}>
                  {i + 1}. {tableId === 'councils' && r.href ? <a href={r.href} style={{ color: INK }}>{r.name}</a> : r.name}
                </span>
                <span style={{ display: 'block', marginTop: '2px' }}>
                  July 2026: {fmt(r.jul2026)} · July 2025: {fmt(r.jul2025)}{change(r) != null && ` · ${signed(change(r))} (${signed(pct(r), 1)} per cent)`}
                </span>
                {tableId === 'constituencies' && r.href && r.hrefLabel && <a href={r.href} style={{ display: 'inline-block', padding: '10px 0 0', color: ACCENT }}>MP: {r.hrefLabel}</a>}
              </li>
            ))}
          </ol>
        </NoJsPager>
        <div className="mot-all"><PhoneMore key={`${tableId}-${sort}-${filter}`} selector="#mot-tbody" total={rows.length} /></div>
      </section>
    </div>
  );
}
