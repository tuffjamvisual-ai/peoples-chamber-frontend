'use client';

import { reportLabel } from '@/lib/report-label';
import Link from 'next/link';
import NoJsPager, { NoJsFold } from '@/app/components/NoJsPager';
import { useRouter } from 'next/navigation';
import { wordsOf, anyWordMatches } from '@/lib/search/words';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import ContinueToArticle from '../components/ContinueToArticle';
import { phoneUpTo } from '@/lib/breakpoints';
import '@/app/components/search-box-desk.css';

// The /reports archive (23 Oct 2026): search and 20 a page, all on the client. Every report is rendered into the page's
// HTML by the server; the client only hides the ones that do not match or are on another page, so search engines see the
// full list and the page stays cached. q and page live in the address bar (history.replaceState), so Back from a report
// restores them. The topic and type dropdowns were removed as clutter (T1-RFILT, owner decision 12 Nov 2026): search
// covers every report, and an old address with ?topic= or ?type= opens the whole list and drops those from the address.
// Two columns grouped by month (24 Oct 2026): each month's visible reports sit under a month heading in a two-column
// grid (one column below 720px). A month with no visible report on the current page is hidden with its heading.

export type ArchiveItem = {
  href: string;
  type: 'Investigation' | 'Briefing' | 'Commentary';
  kicker: string | null;
  headline: string;
  standfirst: string; // searched, not shown (ENTRY 304)
  summary: string;
  dateLabel: string;
  monthKey: string;   // "2026-10"
  monthLabel: string; // "October 2026"
  readingLabel: string; // "6 min read" (lib/reading-time.ts)
};

const INK = '#14100d';
const HAIRLINE = 'rgba(20,16,13,0.25)';
const INK_HAIRLINE = 'rgba(20,16,13,0.3)';
const ACCENT = '#7a1612';
const MONO = 'var(--font-special-elite), monospace';
const PER_PAGE = 20;

// Parchment form controls, as on the bills filter bar.
const field: CSSProperties = {
  padding: '10px 14px',
  background: 'rgba(20,16,13,0.05)',
  color: INK,
  border: `1px solid ${INK_HAIRLINE}`,
  borderRadius: 0,
  fontFamily: 'var(--font-special-elite), monospace',
  fontSize: '15px',
  outline: 'none',
};
const pageBtn = (disabled: boolean): CSSProperties => ({
  padding: '6px 14px',
  background: 'transparent',
  color: INK,
  border: `1px solid ${INK}`,
  borderRadius: 0,
  fontFamily: 'var(--font-special-elite), monospace',
  fontSize: '15px',
  letterSpacing: '0.06em',
  cursor: disabled ? 'default' : 'pointer',
  textDecoration: disabled ? 'line-through' : 'none', // black ink rule: struck through when unavailable, never greyed
  borderStyle: disabled ? 'dashed' : 'solid',
});

type State = { q: string; page: number };
const EMPTY: State = { q: '', page: 1 };

function readUrl(): State {
  const p = new URLSearchParams(window.location.search);
  const page = Math.max(1, Math.floor(Number(p.get('page')) || 1));
  return { q: p.get('q') || '', page };
}

export default function ReportsArchive({ items }: { items: ArchiveItem[] }) {
  const [state, setState] = useState<State>(EMPTY);
  const ready = useRef(false);

  // Read the address bar once, after mount (the server renders the first page of every report).
  useEffect(() => {
    const t = setTimeout(() => {
      setState(readUrl());
      ready.current = true;
      // The removed filters (T1-RFILT): an old ?topic= or ?type= address is shown as /reports, with any search and page kept.
      const url = new URL(window.location.href);
      url.searchParams.delete('topic');
      url.searchParams.delete('type');
      if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url.href);
    }, 0);
    return () => clearTimeout(t);
  }, []);


  // The search (owner request 18 Nov 2026, Cowork ENTRY 304): each word typed is matched on its own, in any order, against
  // the starts of the words of a report (one letter's typo allowed in words of 5 letters or more; lib/search/words.ts); every
  // word must match somewhere. Headline matches rank first, then the standfirst, summary, kicker or type, then the article
  // text, which comes from /reports/search-index, fetched once when the box is first used (the rest works before it arrives).
  const router = useRouter();
  const typed = useMemo(() => wordsOf(state.q), [state.q]);
  const searching = typed.length > 0;
  const fields = useMemo(() => items.map((e) => ({ head: wordsOf(e.headline), mid: wordsOf(`${e.standfirst} ${e.summary} ${e.kicker ?? ''} ${e.type}`) })), [items]);
  const [body, setBody] = useState<Record<string, string[]> | null>(null);
  const asked = useRef(false);
  const loadBody = () => {
    if (asked.current) return;
    asked.current = true;
    fetch('/reports/search-index').then((r) => (r.ok ? r.json() : null)).then((j: Record<string, string> | null) => {
      if (j) setBody(Object.fromEntries(Object.entries(j).map(([k, v]) => [k, v.split(' ')])));
    }).catch(() => { asked.current = false; });
  };
  useEffect(() => { if (state.q) loadBody(); }, [state.q]);
  // The words as typed first; only if they find nothing, a second try allowing one letter's typo (T2, 16:07: with typos on
  // from the start, 'water' found 77 more pieces by 'later').
  const ranked = useMemo(() => {
    if (!searching) return [] as number[];
    const rank = (typos: boolean) => {
      const scored: [number, number][] = [];
      items.forEach((e, i) => {
        let score = 0;
        for (const w of typed) {
          if (anyWordMatches(w, fields[i].head, typos)) score += 3;
          else if (anyWordMatches(w, fields[i].mid, typos)) score += 2;
          else if (body?.[e.href] && anyWordMatches(w, body[e.href], typos)) score += 1;
          else return;
        }
        scored.push([i, score]);
      });
      return scored.sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([i]) => i);
    };
    const exact = rank(false);
    return exact.length || !typed.some((w) => w.length >= 5) ? exact : rank(true);
  }, [items, fields, body, typed, searching]);
  const matches = useMemo(() => items.map(() => !searching), [items, searching]);
  const count = searching ? ranked.length : items.length;
  const totalPages = Math.max(1, Math.ceil(count / PER_PAGE));
  const page = Math.min(state.page, totalPages);

  // Keep the address bar in step (no new history entries).
  useEffect(() => {
    if (!ready.current) return;
    const url = new URL(window.location.href);
    const set = (k: string, v: string) => { if (v) url.searchParams.set(k, v); else url.searchParams.delete(k); };
    set('q', state.q.trim());
    set('page', page > 1 ? String(page) : '');
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url.href);
  }, [state.q, page]);

  const update = (patch: Partial<State>) => setState((s) => ({ ...s, ...patch, page: patch.page ?? 1 }));
  const goTo = (p: number) => { update({ page: p }); window.scrollTo({ top: 0 }); };

  // Without a search: every report, 20 a page, by month. With one: the ranked matches, 20 a page, as one list.
  const visible = useMemo(() => {
    const out: boolean[] = [];
    let rank = 0;
    for (const m of matches) { out.push(m ? Math.floor(rank / PER_PAGE) + 1 === page : false); if (m) rank++; }
    return out;
  }, [matches, page]);
  const pageOfResults = useMemo(() => (searching ? ranked.slice((page - 1) * PER_PAGE, page * PER_PAGE) : []), [searching, ranked, page]);
  // What this page shows: without a search, its 20 by date; with one, the 20 best matches for this page, shown under their
  // month headings (owner decision, ENTRY 306).
  const onPage = useMemo(() => {
    if (!searching) return visible;
    const set = new Set(pageOfResults);
    return items.map((_, i) => set.has(i));
  }, [searching, visible, pageOfResults, items]);

  // Suggestions under the box (ENTRY 304): from the 2nd letter, up to 6 matching headlines, best first.
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const suggestions = state.q.trim().length >= 2 ? ranked.slice(0, 6) : [];
  const showList = open && suggestions.length > 0;
  const openReport = (href: string) => { setOpen(false); router.push(href); };
  const onKey = (ev: KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === 'ArrowDown' && suggestions.length) { ev.preventDefault(); setOpen(true); setActive((a) => (a + 1) % suggestions.length); }
    else if (ev.key === 'ArrowUp' && suggestions.length) { ev.preventDefault(); setOpen(true); setActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1)); }
    else if (ev.key === 'Enter' && showList && active >= 0) { ev.preventDefault(); openReport(items[suggestions[active]].href); }
    else if (ev.key === 'Escape') { setOpen(false); setActive(-1); }
  };
  // The headline with the letters each typed word matched in bold (the start of a word).
  const marked = (headline: string) => headline.split(/(\s+)/).map((part, k) => {
    const w = wordsOf(part)[0];
    const hit = w ? typed.filter((t) => w.startsWith(t)).sort((a, b) => b.length - a.length)[0] : undefined;
    if (!hit) return <span key={k}>{part}</span>;
    const lead = Math.max(0, part.search(/[A-Za-z0-9\u00C0-\u024F]/));
    return <span key={k}>{part.slice(0, lead)}<strong>{part.slice(lead, lead + hit.length)}</strong>{part.slice(lead + hit.length)}</span>;
  });

  // Items grouped by month, in their existing order (newest first), each with its index into items.
  const months = useMemo(() => {
    const out: { key: string; label: string; idx: number[] }[] = [];
    items.forEach((e, i) => {
      const last = out[out.length - 1];
      if (last && last.key === e.monthKey) last.idx.push(i);
      else out.push({ key: e.monthKey, label: e.monthLabel, idx: [i] });
    });
    return out;
  }, [items]);
  const firstShownMonth = months.findIndex((m) => m.idx.some((i) => onPage[i]));

  // One report's card (the month view and the search results).
  const card = (i: number, mainAction: boolean, shown = true) => {
    const e = items[i];
    return (
      <Link
        key={e.href}
        href={e.href}
        className="no-hover-scale reports-card"
        data-main-action={mainAction ? '' : undefined}
        style={{ display: shown ? 'flex' : 'none', flexDirection: 'column', height: '100%', padding: '22px 0', borderBottom: `1px solid ${HAIRLINE}`, textDecoration: 'none', color: INK }}
      >
        {/* The type, then the piece's own kicker when it says something the type does not; no 'Investigation' label (ENTRY 1325, lib/report-label.ts). No empty line when there is none. */}
        {reportLabel(e.type, e.kicker) && (
        <div className="reports-type" style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.22em', color: ACCENT, fontWeight: 'bold', marginBottom: '8px' }}>
          {reportLabel(e.type, e.kicker)}
        </div>
        )}
        <h3 style={{ fontFamily: MONO, fontSize: 'clamp(19px, 1.9vw, 25px)', fontWeight: 'bold', letterSpacing: '0.01em', lineHeight: 1.15, marginBottom: '8px' }}>
          {e.headline}
        </h3>
        <div style={{ fontSize: '15px', color: INK, marginBottom: '6px' }}>{e.dateLabel} · {e.readingLabel}</div>
        {e.summary && <p style={{ fontSize: '15px', lineHeight: 1.55, margin: 0 }}>{e.summary}</p>}
        {/* Pushed to the foot of the card so cards in the same row line up. */}
        <ContinueToArticle style={{ marginTop: 'auto', paddingTop: '6px' }} />
      </Link>
    );
  };

  return (
    <>
      {/* Phones (UX2n, owner approved through Cowork, 10 Nov 2026): the search box at 16px, and smaller gaps above the first
          report. From 768px up, as before. */}
      <style dangerouslySetInnerHTML={{ __html: `@media ${phoneUpTo(767.98)} { .reports-filters > input { font-size: 16px !important; } .reports-filters { margin-bottom: 6px !important; } .reports-count { margin-bottom: 8px !important; } .reports-mh { padding-bottom: 4px !important; } .reports-card { padding-top: 12px !important; } .reports-type { margin-bottom: 4px !important; } }` }} />
      <div className="reports-filters" style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '12px', alignItems: 'baseline' }}>
        <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: '420px' }}>
          <input className="og-sbox-input" aria-label="Search reports" type="search" placeholder="Search reports…" value={state.q}
            role="combobox" aria-autocomplete="list" aria-expanded={showList} aria-controls="reports-suggest"
            aria-activedescendant={showList && active >= 0 ? `reports-suggest-${active}` : undefined}
            onFocus={() => { loadBody(); setOpen(true); }} onBlur={() => setOpen(false)} onKeyDown={onKey}
            onChange={(e) => { update({ q: e.target.value }); setOpen(true); setActive(-1); }} style={{ ...field, width: '100%', boxSizing: 'border-box' }} />
          {/* Up to 6 matching headlines (ENTRY 304): arrow keys and Enter, a tap or a click open the report; Escape closes. */}
          <ul id="reports-suggest" role="listbox" aria-label="Matching reports" hidden={!showList}
            style={{ position: 'absolute', zIndex: 20, left: 0, right: 0, top: '100%', margin: '2px 0 0', padding: 0, listStyle: 'none', background: '#f4ecd8', border: `1px solid ${INK}`, boxShadow: '0 4px 10px rgba(0,0,0,0.15)' }}>
            {suggestions.map((i, k) => (
              <li key={items[i].href} id={`reports-suggest-${k}`} role="option" aria-selected={k === active}
                onMouseDown={(ev) => { ev.preventDefault(); openReport(items[i].href); }} onMouseEnter={() => setActive(k)}
                style={{ display: 'flex', alignItems: 'center', minHeight: '44px', padding: '6px 12px', fontFamily: MONO, fontSize: '15px', lineHeight: 1.3, color: INK, cursor: 'pointer', borderTop: k ? `1px solid ${HAIRLINE}` : 'none', background: k === active ? 'rgba(122,22,18,0.1)' : 'transparent' }}>
                <span>{marked(items[i].headline)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <p aria-live="polite" className="reports-count" style={{ fontFamily: MONO, fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.15em', color: INK, margin: '0 0 16px' }}>
        {state.q.trim() ? `${count} report${count === 1 ? '' : 's'} matching "${state.q.trim()}"` : `${count} report${count === 1 ? '' : 's'}`}
      </p>

      {/* Inline styles cannot hold a media query: the grid's columns live in this class. */}
      <style>{`
        html:not(.og-js) .reports-card { display: flex !important; }
        html:not(.og-js) .reports-month { display: block !important; }
        html:not(.og-js) .reports-pager, html:not(.og-js) .reports-filters { display: none !important; }
        .reports-month-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 40px; row-gap: 0; align-items: stretch; }
        @media (max-width: 719.98px) { .reports-month-grid { grid-template-columns: minmax(0, 1fr); } }
      `}</style>
      <div style={{ fontFamily: MONO }}>
        {/* No month folds (owner decision 18 Nov 2026, ENTRY 306, /reports only): up to 20 reports a page under their month
            headings, at every width, with or without a search; Next page and Previous page move on. The phone month folds
            hid every card after a month's third, so a search's matches past it were counted but not shown (ENTRY 304). */}
        {months.map((m, mi) => {
          const shown = m.idx.some((i) => onPage[i]);
          return (
            <section key={m.key} className="reports-month" style={{ display: shown ? 'block' : 'none' }}>
              <h2 className="reports-mh" style={{ fontFamily: MONO, fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.15em', fontWeight: 'bold', color: INK, borderBottom: `1px solid ${INK_HAIRLINE}`, padding: mi === firstShownMonth ? '0 0 8px' : '28px 0 8px', margin: 0 }}>
                {m.label}
              </h2>
              {/* Phones with JavaScript off only (NoJsFold without 'always'): each month folded under 'N reports', the first
                  open, so the page is not 40,000px long; with JavaScript there are no month folds (ENTRY 306). */}
              <NoJsFold id={`rf-${m.key}`} label={`${m.idx.length} ${m.idx.length === 1 ? 'report' : 'reports'}`} open={mi === 0}>
              {/* Inside the fold, phones with JavaScript off (owner standing rule, Cowork ENTRY 539 and 542, 23 Nov 2026): the
                  first 4 reports, then "Show 5 more" with the count (lib/fold-steps.ts, the cards are tall). ownMore: with
                  JavaScript the page's own pager is the only control, as before. Every report stays in the page. */}
              <NoJsPager id={`rg-${m.key}`} ownMore count={m.idx.length} rows="> *" size={Math.max(m.idx.length, 1)} first={4}>
              <div className="reports-month-grid">
                {m.idx.map((i) => card(i, mi === firstShownMonth && i === m.idx.find((k) => onPage[k]), onPage[i]))}
              </div>
              </NoJsPager>
              </NoJsFold>
            </section>
          );
        })}
        {count === 0 && <p style={{ padding: '22px 0', fontSize: '15px', color: INK }}>No reports match.</p>}
      </div>

      {totalPages > 1 && (
        <nav className="reports-pager" aria-label="Reports pages" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '16px', marginTop: '24px', fontFamily: MONO, fontSize: '15px', color: INK }}>
          {page > 1 && <button type="button" onClick={() => goTo(page - 1)} style={{ ...pageBtn(false), minHeight: '44px' }}>Previous page</button>}
          <span>Page {page} of {totalPages}</span>
          {page < totalPages && <button type="button" onClick={() => goTo(page + 1)} style={{ ...pageBtn(false), minHeight: '44px' }}>Next page</button>}
        </nav>
      )}
    </>
  );
}
