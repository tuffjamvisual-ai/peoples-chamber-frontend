import type { Metadata } from 'next';
import OpenGovShell from '../components/OpenGovShell';
import BackLink from '../components/BackLink';
import Link from 'next/link';
import { Fragment } from 'react';

import { noVercelSave } from '@/lib/vercel-no-save';
export const metadata: Metadata = {
  title: 'About',
  description:
    'About opengovt, methodology, sources and editorial principles for our UK political transparency project.',
  alternates: { canonical: '/about' },
};

// ENTRY 892 ADDENDA 3 to 5 (owner, 1 Dec 2026): the whole text is the owner's, word for word, from "Claude outputs/articles/
// about-page-v4.txt" (md5 4fd8aec4; ADDENDUM 5 replaces v2 and v3); its title line "About opengovt" is the page's existing heading (the "opengovt" label
// above the "About" h1). The note on our name below is unchanged.
const paragraphs = [
  `opengovt is a public record of how power is exercised across Britain, from Westminster to local councils.`,
  `We exist to make government easier to examine and those who exercise power easier to hold to account.`,
  `What was promised? What was delivered? Where did the money go? Who was responsible?`,
  `Follow the evidence. Examine the record.`,
  `We record how MPs vote, what they declare, what they earn outside Parliament and what they claim in expenses. We examine what councils charge residents and what they provide in return. Our investigations uncover failures in public services, scrutinise government decisions and follow the spending of public money.`,
  `We apply the same standards to every political party, government department and public body, regardless of who is in power.`,
  `Our reporting is grounded in public records, with sources available for readers to examine for themselves. Where the evidence establishes failure, we say so. Where it does not, we do not pretend otherwise.`,
  `Readers can cast their own votes on the same Commons divisions faced by MPs and compare their choices with those of their elected representative.`,
  `MP profiles use caricatures instead of official portraits because politics already comes with enough image management.`,
  `Our articles are published under the opengovt name, without individual bylines. The work should stand or fall on its accuracy. Every investigation is checked against the public record before publication. Errors are corrected. The editor, John Sanders, is responsible for everything we publish.`,
  `opengovt is independent and self funded, with optional reader donations. It is not part of Parliament, GOV.UK or any government body. It receives no government funding and has no political party affiliation.`,
];

// Moved here from the homepage About block (audit reassessment, 16 Oct 2026), which is now one line.
const NAME_NOTE = `We changed our name to opengovt in 2026 as a courtesy, to avoid confusion with another organisation.`;
// ENTRY 1157 (owner, 6 Dec 2026, word for word): two lines added, each its own paragraph. The first is drawn straight after its paragraph
// (not added to the list), so every existing paragraph keeps its tilt.
const AFTER_QUESTIONS = `These are, we appreciate, questions government finds inconvenient.`;
const NAME_NOTE_2 = `Government generates quite enough confusion without our help.`;

export default async function AboutPage() {
  await noVercelSave();
  return (
    <OpenGovShell>
      <BackLink
        fallbackHref="/"
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: '#14100d', textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }}
      />

      <header style={{ marginBottom: '5%' }}>
        <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', marginBottom: '12px', transform: 'rotate(-0.2deg)' }}>
          opengovt
        </p>
        <h1 style={{ fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', transform: 'rotate(-0.3deg)', textShadow: '1px 1px 0px rgba(0,0,0,0.1)' }}>
          About
        </h1>
      </header>

      <article style={{ maxWidth: '640px', margin: '0 auto' }}>
        <div style={{ fontSize: '17px', lineHeight: 1.85, letterSpacing: '0.01em' }}>
          {paragraphs.map((para, idx) => {
            const tilt = idx % 4;
            const rot = tilt === 0 ? '0.08deg' : tilt === 1 ? '-0.12deg' : tilt === 2 ? '0.1deg' : '-0.08deg';
            return (
              <Fragment key={idx}>
              <p style={{ marginBottom: '20px', transform: `rotate(${rot})` }}>
                {para}
                {/* ENTRY 1012 (owner, 4 Dec 2026): one sentence at the end of the method paragraph, linking the editorial standards page. */}
                {para.startsWith('Our reporting is grounded in public records') && (
                  <> <Link href="/editorial-standards" style={{ color: 'inherit', textDecoration: 'underline' }}>Read our editorial standards.</Link>{' '}
                    {/* ENTRY 1013: after the standards sentence. */}
                    <Link href="/corrections" style={{ color: 'inherit', textDecoration: 'underline' }}>See our corrections.</Link></>
                )}
              </p>
              {para.startsWith('What was promised? What was delivered?') && (
                <p style={{ marginBottom: '20px', transform: 'rotate(-0.1deg)' }}>{AFTER_QUESTIONS}</p>
              )}
              </Fragment>
            );
          })}
          <h2 style={{ fontSize: '1.1em', fontWeight: 'bold', marginTop: '28px', marginBottom: '6px' }}>A note on our name</h2>
          <p style={{ marginBottom: '20px' }}>{NAME_NOTE}</p>
          <p style={{ marginBottom: '20px' }}>{NAME_NOTE_2}</p>
        </div>
      </article>

    </OpenGovShell>
  );
}
