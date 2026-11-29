import { noVercelSave } from '@/lib/vercel-no-save';
import { fitTitle } from '@/lib/seo-title';
import type { Metadata } from 'next';
import Link from 'next/link';
import OpenGovShell from '../components/OpenGovShell';
import BackLink from '@/app/components/BackLink';
import {
  getLiveProgrammes,
  fmtDate,
  fmtNumber,
  type ProgrammeWithFigure,
} from '@/lib/programmes';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: fitTitle('Government programmes: commitments tracked', 'Government programmes'), // T1-A3 (6) (owner approved)
  description: 'Major government policy commitments, tracked over time.',
  alternates: { canonical: '/programmes' },
  // Hidden until it has content (owner, Cowork ENTRY 479, 21 Nov 2026): no programme is published, so the page says only
  // 'No programmes published yet.' Not indexed, not in the sitemap or the A to Z directory; the page and its data stay.
  // To bring it back: drop this line and put the entry back in lib/directory.ts (the sitemap follows the directory).
  robots: { index: false, follow: true },
};

const INK      = '#14100d';
const ACCENT   = '#7a1612';
const HAIRLINE = 'rgba(20,16,13,0.15)';
const MONO     = "var(--font-special-elite), monospace";

const STATUS_COLOUR: Record<string, string> = {
  active:    '#1a5c36',
  paused:    '#7a5c12',
  cancelled: '#7a1612',
  completed: '#1a3a6e',
};

const STATUS_ORDER = ['active', 'paused', 'completed', 'cancelled'] as const;

export default async function ProgrammesIndexPage() {
  await noVercelSave();
  const programmes = await getLiveProgrammes();

  const groups = STATUS_ORDER
    .map((status) => ({
      status,
      items: programmes.filter((p) => p.status === status),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <OpenGovShell>
      <BackLink fallbackHref="/" />
      <header style={{ marginBottom: '32px' }}>
        <h1 style={{
          fontSize: 'clamp(28px, 4vw, 48px)',
          fontWeight: 'bold',
          letterSpacing: '-0.02em',
          lineHeight: 1.1,
          marginBottom: '12px',
        }}>
          Programmes
        </h1>
        <p style={{
          fontFamily: MONO, fontSize: '15px',
          color: '#14100d',
          letterSpacing: '0.03em',
        }}>
          Major government policy commitments, tracked over time.
        </p>
      </header>

      {programmes.length === 0 && (
        <p style={{ fontFamily: MONO, fontSize: '15px', color: '#14100d' }}>
          No programmes published yet.
        </p>
      )}

      {groups.map(({ status, items }) => (
        <section key={status} style={{ marginBottom: '48px' }}>
          <h2 style={{
            fontFamily: MONO, fontSize: '15px',
            textTransform: 'uppercase', letterSpacing: '0.25em',
            color: STATUS_COLOUR[status] ?? INK,
            marginBottom: '16px', fontWeight: 'normal',
            borderBottom: `1px solid ${HAIRLINE}`,
            paddingBottom: '6px',
          }}>
            {status} ({items.length})
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {items.map((prog) => (
              <ProgrammeCard key={prog.slug} prog={prog} />
            ))}
          </div>
        </section>
      ))}
    </OpenGovShell>
  );
}

function ProgrammeCard({ prog }: { prog: ProgrammeWithFigure }) {
  const statusColour = STATUS_COLOUR[prog.status] ?? INK;
  return (
    <Link
      href={`/programmes/${prog.slug}`}
      style={{
        display: 'block',
        border: `1px solid ${HAIRLINE}`,
        padding: '16px 20px',
        textDecoration: 'none',
        color: INK,
        transition: 'border-color 0.15s',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
        <span style={{
          fontFamily: MONO, fontSize: '15px', letterSpacing: '0.12em',
          textTransform: 'uppercase', color: statusColour,
          border: `1px solid ${statusColour}`,
          padding: '1px 6px', flexShrink: 0,
        }}>
          {prog.status}
        </span>
        <span style={{ fontSize: '17px', fontWeight: 700, lineHeight: 1.2, color: INK }}>
          {prog.name}
        </span>
      </div>

      {prog.summary && (
        <p style={{
          fontSize: '15px', lineHeight: 1.6,
          color: '#14100d',
          margin: '4px 0 0',
          maxWidth: '680px',
        }}>
          {prog.summary.length > 160 ? prog.summary.slice(0, 160) + '…' : prog.summary}
        </p>
      )}

      {prog.currentEntry && (
        <p style={{ margin: '10px 0 0' }}>
          <span style={{ fontFamily: MONO, fontSize: '20px', fontWeight: 700, color: INK }}>
            {fmtNumber(prog.currentEntry.figure_value!)}
          </span>
          {prog.currentEntry.figure_unit && (
            <span style={{ fontFamily: MONO, fontSize: '15px', fontWeight: 'normal', color: '#14100d', marginLeft: '5px' }}>
              {prog.currentEntry.figure_unit}
            </span>
          )}
          <span style={{ fontFamily: MONO, fontSize: '15px', color: '#14100d', marginLeft: '10px', letterSpacing: '0.04em' }}>
            {fmtDate(prog.currentEntry.entry_date)}
          </span>
        </p>
      )}

      {prog.target_figure !== null && (
        <p style={{
          fontFamily: MONO, fontSize: '15px',
          color: '#14100d',
          margin: '4px 0 0', letterSpacing: '0.04em',
        }}>
          Target: {fmtNumber(prog.target_figure)}
          {prog.target_unit ? ` ${prog.target_unit}` : ''}
          {prog.target_label ? `: ${prog.target_label}` : ''}
        </p>
      )}
    </Link>
  );
}
