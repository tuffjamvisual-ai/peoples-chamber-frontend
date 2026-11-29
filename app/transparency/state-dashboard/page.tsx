import { noVercelSave } from '@/lib/vercel-no-save';
import { SubFold } from '@/app/components/PhoneFolds';
import { phoneUpTo } from '@/lib/breakpoints';
import type { Metadata } from 'next';
import { supabase } from '@/lib/supabase';
import OpenGovShell from '../../components/OpenGovShell';
import { fmtPeriod, fmtChange } from '@/lib/dashboard-format';
import { balanceColumns, TWO_COLUMN_CSS } from '@/lib/balance-columns';
import BackLink from '@/app/components/BackLink';
import PageSources from '@/app/components/PageSources';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

const INK = '#14100d';
const ACCENT = '#7a1612';
const HAIRLINE = 'rgba(20,16,13,0.22)';

export const metadata: Metadata = {
  title: 'The Broken State Dashboard',
  description:
    'The state of England’s public services at a glance, tracked from official primary sources: A&E, elective waiting list, Crown Court backlog, prison occupancy and more, each with the direction of travel and its source.',
  alternates: { canonical: '/transparency/state-dashboard' },
};

type Ind = {
  service: string; indicator_key: string; label: string; unit: string;
  value: number; period: string;
  baseline_value: number | null; baseline_period: string | null;
  trend: string; direction_good: string;
  source_name: string; update_method: string; definition_note: string | null;
  recent_change: string | null; recent_direction: string | null;
  source_url: string | null; checked_on: string | null;
};

const SERVICE_META: Record<string, { name: string }> = {
  general_practice: { name: 'General practice' },
  hospitals: { name: 'Hospitals' },
  adult_social_care: { name: 'Adult social care' },
  childrens_social_care: { name: 'Children’s social care' },
  homelessness: { name: 'Homelessness' },
  schools: { name: 'Schools' },
  police: { name: 'Police' },
  criminal_courts: { name: 'Criminal courts' },
  prisons: { name: 'Prisons' },
};
const SERVICE_ORDER = Object.keys(SERVICE_META);
const COUNCIL_LINKED = new Set(['homelessness', 'adult_social_care', 'childrens_social_care']);

const TREND: Record<string, { label: string; fg: string; bg: string; mark: string }> = {
  worsening: { label: 'Worsening', fg: '#7a1612', bg: 'rgba(122,22,18,0.10)', mark: '▼' },
  improving: { label: 'Improving', fg: '#2f6b3a', bg: 'rgba(47,107,58,0.12)', mark: '▲' },
  flat: { label: 'Broadly flat', fg: 'rgba(20,16,13,0.55)', bg: 'rgba(20,16,13,0.06)', mark: '▬' },
};
function fmtDay(d: string | null): string | null {
  if (!d) return null;
  const t = new Date(`${d}T12:00:00Z`);
  return Number.isNaN(t.getTime()) ? null : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
}
const rank = (t: string) => (t === 'worsening' ? 0 : t === 'flat' ? 1 : 2);

function fmt(v: number | null, unit: string): string {
  if (v == null) return 'n/a';
  if (unit === '%') return `${v}%`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}m`;
  return v.toLocaleString('en-GB');
}

export default async function StateDashboard() {
  await noVercelSave();
  const { data, error } = await cachedQuery(['q:app/transparency/state-dashboard/page.tsx:5e0d56bbfc'], tableTags('dashboard_indicators'), () => supabase.from('dashboard_indicators').select('*'));
  if (error) {
    throw new Error(`StateDashboard: dashboard_indicators query failed - ${error.message}`);
  }
  const rows = (data || []) as Ind[];
  const byService = new Map<string, Ind[]>();
  for (const r of rows) { const a = byService.get(r.service) ?? []; a.push(r); byService.set(r.service, a); }
  const services = SERVICE_ORDER.filter((s) => byService.has(s));
  const counts = {
    worsening: rows.filter((r) => r.trend === 'worsening').length,
    improving: rows.filter((r) => r.trend === 'improving').length,
    flat: rows.filter((r) => r.trend === 'flat').length,
  };

  const renderService = (s: string) => {
    const inds = byService.get(s)!.slice().sort((a, b) => rank(a.trend) - rank(b.trend));
    const cardTrend = inds.reduce((w, r) => (rank(r.trend) < rank(w) ? r.trend : w), 'improving');
    const accent = TREND[cardTrend].fg;
    return (
      <section key={s} style={{ borderTop: `3px solid ${accent}`, padding: '14px 0 22px' }}>
        <p className="sd-name" style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.18em', color: INK, marginBottom: '10px' }}>{SERVICE_META[s].name}</p>
        {/* T1-GUARD (owner approved 13 Nov 2026): on phones and tablets each service folds under its name, the fold's line
            giving its first measure's figure and direction; from 1,024px as before. */}
        <SubFold tablets label={SERVICE_META[s].name} summary={`${fmt(inds[0].value, inds[0].unit)}, ${(TREND[inds[0].trend] || TREND.flat).label.toLowerCase()}${inds.length > 1 ? ` (${inds.length} measures)` : ''}`}>
        {inds.map((r, i) => {
          const t = TREND[r.trend] || TREND.flat;
          const rt = r.recent_direction ? TREND[r.recent_direction] || TREND.flat : null;
          const d = fmtChange(r);
          const checked = fmtDay(r.checked_on);
          return (
            <div key={r.indicator_key} style={{ borderTop: i ? `1px solid ${HAIRLINE}` : 'none', paddingTop: i ? '14px' : 0, marginTop: i ? '14px' : 0 }}>
              <div style={{ fontSize: '15px', color: INK, marginBottom: '6px', lineHeight: 1.3 }}>{r.label}</div>
              <div style={{ fontSize: '34px', fontWeight: 'bold', color: INK, lineHeight: 1 }}>{fmt(r.value, r.unit)}</div>
              <div style={{ fontSize: '15px', color: INK, marginTop: '6px' }}>As of {fmtPeriod(r.period)}</div>
              {d && r.baseline_period && (
                <div style={{ fontSize: '15px', marginTop: '8px', lineHeight: 1.45 }}>
                  <span style={{ fontWeight: 'bold', color: t.fg, background: t.bg, padding: '2px 8px', borderRadius: 20 }}>{t.mark} {t.label}</span>{' '}
                  <span style={{ color: INK }}>Since {fmtPeriod(r.baseline_period)}: <strong style={{ color: t.fg }}>{d}</strong></span>
                </div>
              )}
              {r.recent_change && rt && (
                <div style={{ fontSize: '15px', marginTop: '8px', lineHeight: 1.45 }}>
                  <span style={{ fontWeight: 'bold', color: rt.fg, background: rt.bg, padding: '2px 8px', borderRadius: 20 }}>{rt.mark} {rt.label}</span>{' '}
                  <span style={{ color: INK }}>Recent: {r.recent_change}</span>
                </div>
              )}
              {r.definition_note && <div style={{ fontSize: '15px', color: INK, marginTop: '10px', lineHeight: 1.55 }}>{r.definition_note}</div>}
              <div style={{ fontSize: '15px', color: INK, marginTop: '10px' }}>
                Source: {r.source_name}
                {checked && <> · Checked against the source on {checked}</>}
                {COUNCIL_LINKED.has(r.service) && <> · <a href="/councils" style={{ color: ACCENT, textDecoration: 'underline' }}>by council</a></>}
              </div>
            </div>
          );
        })}
        </SubFold>
      </section>
    );
  };
  // Height estimate: each measure's lines plus its note.
  const serviceColumns = balanceColumns(services, (s) =>
    byService.get(s)!.reduce((t, r) => t + 6 + (r.recent_change ? 1 : 0) + (r.definition_note ? r.definition_note.length / 55 : 0), 2));

  return (
    <OpenGovShell>
      <BackLink fallbackHref="/transparency" />

      <header style={{ marginBottom: '28px' }}>
        <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', fontWeight: 500, marginBottom: '12px', color: ACCENT }}>Dashboard</p>
        <h1 style={{ fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', transform: 'rotate(-0.3deg)', textShadow: '1px 1px 0px rgba(0,0,0,0.1)' }}>
          The Broken State
        </h1>
        <p style={{ fontSize: '17px', lineHeight: 1.7, maxWidth: '680px', color: INK }}>
          Ten measures across nine public services, taken from official statistics. Each measure shows its latest figure, the change since its own starting point where a comparable figure exists, and its most recent movement with the period it covers.
        </p>
      </header>

      {/* At-a-glance summary */}
      <p style={{ fontSize: '15px', color: INK, marginBottom: '8px' }}>Direction of each measure over the long term (the recent direction where no comparable starting figure exists)</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0', marginBottom: '28px' }}>
        {(['worsening', 'flat', 'improving'] as const).map((k, i) => {
          const t = TREND[k];
          return (
            <div key={k} style={{ flex: '1 1 120px', padding: '16px 20px', borderLeft: i ? `1px solid ${HAIRLINE}` : 'none', textAlign: 'center' }}>
              <div style={{ fontSize: '34px', fontWeight: 'bold', lineHeight: 1, color: t.fg }}>{counts[k]}</div>
              <div style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.12em', marginTop: '6px', color: INK }}>{t.mark} {t.label}</div>
            </div>
          );
        })}
      </div>

      {/* Services in two balanced columns, no boxes. The coloured rule above each
          service keeps its worst long term direction. */}
      <style>{TWO_COLUMN_CSS + `@media ${phoneUpTo(1023.98)} { .sd-name { display: none; } }`}</style>
      <div className="og-two">
        {serviceColumns.map((col, ci) => (
          <div key={ci}>
            {col.map((s) => renderService(s))}
          </div>
        ))}
      </div>

      {/* T1-GUARD: on phones the note on the figures folds; from 768px as before. */}
      <div style={{ marginTop: '32px' }}>
      <SubFold label="About these figures">
      <p style={{ fontSize: '15px', lineHeight: 1.7, maxWidth: '680px', color: INK, marginTop: 0 }}>
        Figures are for England, except the justice indicators (police, criminal courts and prisons), which cover England and Wales. Each figure is entered by hand from the source named on its card and shows the date it was last checked. Where a published measure changes, no change over the long term is shown rather than joining two different series.
      </p>
      </SubFold>
      </div>
      {/* EL1 (owner, 11 Nov 2026): the sources named on the cards are linked in this one Sources fold, in card order. */}
      <PageSources sources={services.flatMap((s) => byService.get(s)!.map((r) => r.source_url && { label: `${SERVICE_META[s].name}: ${r.source_name}`, href: r.source_url }))} />
    </OpenGovShell>
  );
}
