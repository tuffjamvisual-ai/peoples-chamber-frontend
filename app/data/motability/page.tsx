// /data/motability: PIP claimants with a Motability Scheme contract, by council and constituency, July 2025 and July
// 2026 (Cowork ENTRY 1297, owner approved 10 Dec 2026; not linked or published until the owner says publish).
// Source: DWP FOI2026/117867 (lib/motability.ts). Layout as /sewage: "Your area" first, then the tables, then the
// national figures, DWP's notes word for word, our note, and the sources.
import { noVercelSave } from '@/lib/vercel-no-save';
import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
import OpenGovShell from '../../components/OpenGovShell';
import BackLink from '../../components/BackLink';
import MotabilityExplorer from './MotabilityExplorer';
import { motabilityTables, motabilityTotals, MOTABILITY_NOTES } from '@/lib/motability';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: { absolute: 'Motability Scheme: PIP claimants by council and constituency' },
  description:
    'How many Personal Independence Payment claimants had a Motability Scheme contract in every council and constituency in England and Wales, July 2025 and July 2026, from DWP.',
  alternates: { canonical: '/data/motability' },
};

const INK = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.2)';
const ACCENT = '#7a1612';
const MONO = 'var(--font-special-elite), monospace';
const h2: CSSProperties = { fontFamily: MONO, fontSize: '15px', letterSpacing: '0.22em', textTransform: 'uppercase', color: ACCENT, fontWeight: 'bold', margin: '0 0 14px' };
const para: CSSProperties = { fontFamily: MONO, fontSize: '15px', lineHeight: 1.75, color: INK, margin: '0 0 14px', maxWidth: '46em' };
const section: CSSProperties = { borderTop: `1px solid ${INK_HAIRLINE}`, paddingTop: '20px', marginBottom: '28px' };

export default async function MotabilityPage() {
  await noVercelSave();
  const { councils, constituencies } = await motabilityTables();
  const t = motabilityTotals(councils);
  const up = t.jul2026 - t.jul2025;
  const pct = ((up / t.jul2025) * 100).toFixed(1);

  return (
    <OpenGovShell pageStamp="Data">
      <BackLink fallbackHref="/" label="← Back" className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '14px', color: INK, textDecoration: 'none', fontFamily: MONO, fontSize: '15px' }} />
      <article style={{ padding: 'clamp(15px, 2vw, 24px) 0', color: INK, fontFamily: MONO }}>
        <header style={{ borderTop: `1.5px solid ${INK}`, borderBottom: `1.5px solid ${INK}`, padding: '14px 12px', textAlign: 'center', marginBottom: '16px' }}>
          <div style={{ fontSize: '15px', letterSpacing: '0.16em', fontVariant: 'small-caps', marginBottom: '4px' }}>England · Wales · Personal Independence Payment</div>
          <h1 style={{ fontSize: 'clamp(28px, 3.4vw, 44px)', fontWeight: 500, lineHeight: 1.18, margin: 0 }}>Motability Scheme</h1>
          <p style={{ fontSize: '15px', lineHeight: 1.5, margin: '8px 0 0' }}>PIP claimants with a Motability contract in every council and constituency, July 2025 and July 2026.</p>
        </header>

        <MotabilityExplorer councils={councils} constituencies={constituencies} />

        <section style={section} aria-label="England and Wales">
          <h2 style={h2}>England and Wales</h2>
          <p style={{ fontSize: '20px', lineHeight: 1.4, margin: '0 0 6px' }}>
            July 2026: <strong>{t.jul2026.toLocaleString('en-GB')}</strong> PIP claimants with a Motability contract, up from {t.jul2025.toLocaleString('en-GB')} in July 2025 ({up.toLocaleString('en-GB')} more, {pct} per cent).
          </p>
          <p style={para}>
            These totals add up DWP’s council table, in which each council’s figure is rounded to the nearest 10. The constituency table is rounded separately, so its rows add up to slightly different totals.
          </p>
        </section>

        <section style={section} aria-label="DWP’s notes">
          <h2 style={h2}>DWP’s notes</h2>
          {MOTABILITY_NOTES.map((n) => <p key={n} style={para}>{n}</p>)}
          <p style={para}>DWP also said: “The Department currently has no plans to publish this data.”</p>
        </section>

        <section style={section} aria-label="What these figures cover">
          <h2 style={h2}>What these figures cover</h2>
          <p style={para}>
            These figures count Personal Independence Payment claimants only. People on the Motability Scheme through Disability Living Allowance or the Armed Forces Independence Payment are not counted here.
          </p>
        </section>

        <section style={section} aria-label="Sources">
          <h2 style={h2}>Sources</h2>
          <p style={para}>
            Department for Work and Pensions, Freedom of Information response FOI2026/117867, 10 December 2026, to a request from opengovt.uk: <a href="/foi/dwp-foi2026-117867-response.pdf" style={{ color: INK }}>DWP’s response (PDF)</a> and <a href="/foi/dwp-foi2026-117867-tables.xlsx" download style={{ color: INK }}>DWP’s original spreadsheet (Excel)</a>.
            {' '}The figures as a spreadsheet: <a href="/data/motability-117867.csv" download style={{ color: INK }}>download the CSV</a> (both tables, July 2025 and July 2026, with DWP’s area codes).
          </p>
        </section>
      </article>
    </OpenGovShell>
  );
}
