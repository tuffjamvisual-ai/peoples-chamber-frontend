import { Fragment } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { isCouncilLazyTab } from '@/lib/council-panels';
import { panelNotes, panelSources } from '@/lib/panel-sources';
import PageSources from '../../../../components/PageSources';
import FoldNotes from '../../../../components/FoldNotes';
import { loadPanelContext, panelParts } from '../../panels';

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
// One detail tab of a council page, read by CouncilTabs when the tab is opened (owner, 4 Nov 2026). Kept and refreshed
// like the council page itself (lib/council-refresh.ts). Only the #council-panel-body part is used. Not for search
// engines: the council page is the page to find.
export const revalidate = false; // A16: rebuilt only when council data changes (council-data and table tags), or on a deploy
export const fetchCache = 'default-cache';
function staticParams() { return []; }

export const metadata: Metadata = { title: 'Council figures', robots: { index: false, follow: true } };

export default async function CouncilPanel({ params }: { params: Promise<{ slug: string; tab: string }> }) {
  await noVercelSave();
  const { slug, tab } = await params;
  if (!isCouncilLazyTab(tab)) notFound();
  const ctx = await loadPanelContext(slug);
  if (!ctx) notFound();
  const parts = panelParts(tab, ctx, <div data-welfare-slot="1" />);
  // Each section that shows figures adds its source as it renders (lib/panel-sources.ts). Read them first, one after
  // another, so the tab's one Sources fold (T1-5c, 11 Nov 2026) lists them in the tab's order. The reads are the page's
  // own, from the data cache, so rendering the sections below repeats none of them against the database.
  for (const p of parts) await p.read();
  const sources = [...panelSources()];
  const notes = [...panelNotes()];
  // The paper background (Cowork 13 Nov 2026, ENTRY 9, proposal 1): opened at its own address (a shared link, a crawler),
  // the panel had no shell, so its ink coloured text sat on the dark page. The council page's tab takes only the inside of
  // #council-panel-body (CouncilTabs), so the tab is unchanged.
  return (
    <div style={{ background: '#e1c495', minHeight: '100vh', padding: '0 8px', boxSizing: 'border-box' }}>
    <div id="council-panel-body">
      {parts.map((p, i) => <Fragment key={i}>{p.node}</Fragment>)}
      <PageSources sources={sources} marginTop="8px"><FoldNotes notes={notes} /></PageSources>
    </div>
    </div>
  );
}

// ENTRY 1084 C5: no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
