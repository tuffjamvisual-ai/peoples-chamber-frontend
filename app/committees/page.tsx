import { noVercelSave } from '@/lib/vercel-no-save';
import type { Metadata } from 'next';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { readAll } from '@/lib/read-all';
import OpenGovShell from '../components/OpenGovShell';
import { displayMpName } from '@/lib/mp-name';
import { ShowAll } from '@/app/components/NoJsPager';
import BackLink from '@/app/components/BackLink';
import { cachedQuery, tagged } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: 'Select Committees: UK Parliament',
  description: 'Current membership of the 29 select committees of the House of Commons, including those whose work spans several departments, sourced from UK Parliament.',
  alternates: { canonical: '/committees' },
};

const INK = '#14100d';
const ACCENT = '#7a1612';
const MONO = 'var(--font-special-elite), monospace';

type CommitteeRow = {
  id: number;
  name: string;
  committee_type_id: number | null;
};

type MembershipRow = {
  committee_id: number;
  member_id: number;
  role: string | null;
};

type MpRow = {
  member_id: number;
  display_name: string;
};

// Groups shown on the index, in display order.
const GROUPS: { label: string; typeIds: number[] }[] = [
  { label: 'Departmental Select Committees', typeIds: [1] },
  { label: 'Select Committees Across Departments', typeIds: [22] },
  { label: 'Other Select Committees', typeIds: [3, 2, 4, 9, 23, 24, 26] },
];

export default async function CommitteesIndexPage() {
  await noVercelSave();
  const [committeesRes, membershipsRes] = await Promise.all([
    cachedQuery(['q:app/committees/page.tsx:0e711077ce'], tableTags('committees'), () => supabase
      .from('committees')
      .select('id, name, committee_type_id')
      .order('name')),
    // Every current membership (24 Oct 2026, report 36): a single read stops at 1,000 rows (822 today), in the
    // table's primary key order so paging is stable. lib/read-all.ts throws on any failure.
    tagged(['ra:app/committees/page.tsx:432ac19324'], tableTags('mp_committee_memberships'), () => readAll<MembershipRow>(() => supabase.from('mp_committee_memberships'), {
      columns: 'committee_id, member_id, role',
      filter: (q) => q.is('end_date', null),
      orderBy: ['member_id', 'committee_id', 'start_date'].map((column) => ({ column })),
      label: '/committees memberships',
    })),
  ]);
  if (committeesRes.error) throw new Error(`/committees committees: ${committeesRes.error.message}`);

  const committees: CommitteeRow[] = committeesRes.data ?? [];
  const memberships: MembershipRow[] = membershipsRes;

  // Collect chair member_ids so we can fetch their display names.
  const chairMemberIds = [
    ...new Set(
      memberships
        .filter((m) => m.role === 'Chair')
        .map((m) => m.member_id),
    ),
  ];

  let mps: MpRow[] = [];
  if (chairMemberIds.length > 0) {
    const { data, error: dataErr } = await cachedQuery(['q:app/committees/page.tsx:01463b9c9a', JSON.stringify([chairMemberIds])], tableTags('mps'), () => supabase
      .from('mps')
      .select('member_id, display_name')
      .in('member_id', chairMemberIds));
    if (dataErr && dataErr.code !== 'PGRST116') throw new Error(`/committees mps: ${dataErr.message}`);
    mps = data ?? [];
  }

  const mpById = new Map(mps.map((m) => [m.member_id, displayMpName(m.display_name)]));

  // Build per-committee stats.
  const stats = new Map<number, { count: number; chair: string | null }>();
  for (const m of memberships) {
    const s = stats.get(m.committee_id) ?? { count: 0, chair: null };
    s.count++;
    if (m.role === 'Chair') s.chair = mpById.get(m.member_id) ?? null;
    stats.set(m.committee_id, s);
  }

  return (
    <OpenGovShell>
      <BackLink fallbackHref="/" />
      <header className="mb-10">
        <p className="text-[15px] uppercase tracking-[0.3em] mb-3" style={{ color: ACCENT, fontFamily: MONO }}>
          UK Parliament
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold leading-tight" style={{ color: INK }}>
          Select Committees
        </h1>
        <p className="mt-4 text-base leading-relaxed" style={{ color: INK, maxWidth: '72ch' }}>
          Select committees scrutinise the work of government departments and public bodies on behalf of the House of Commons. Membership and chair data sourced from UK Parliament.
        </p>
      </header>

      {GROUPS.map((group) => {
        const groupCommittees = committees.filter((c) =>
          group.typeIds.includes(c.committee_type_id ?? -1),
        );
        if (groupCommittees.length === 0) return null;

        return (
          <section key={group.label} className="mb-12">
            <h2
              className="text-[15px] uppercase tracking-[0.25em] mb-5 pb-2 border-b"
              style={{ color: ACCENT, fontFamily: MONO, borderColor: `${INK}22` }}
            >
              {group.label}
            </h2>
            <ShowAll id={`committees-${group.typeIds.join('-')}`} count={(groupCommittees).length} rows="> *">
            <div className="divide-y" style={{ borderColor: `${INK}18` }}>
              {groupCommittees.map((c) => {
                const s = stats.get(c.id);
                return (
                  <div key={c.id} className="py-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <Link
                      href={`/committees/${c.id}`}
                      className="font-semibold text-base hover:underline"
                      style={{ color: INK }}
                    >
                      {c.name}
                    </Link>
                    <span className="text-[15px]" style={{ color: INK, fontFamily: MONO }}>
                      {s ? `${s.count} member${s.count !== 1 ? 's' : ''}` : 'no data'}
                      {s?.chair ? ` · Chair: ${s.chair}` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
            </ShowAll>
          </section>
        );
      })}

      <p className="text-[15px] mt-8" style={{ color: INK, fontFamily: MONO }}>
        Source: UK Parliament members and committees APIs. Updated nightly.
      </p>
    </OpenGovShell>
  );
}
