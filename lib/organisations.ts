// Reads for /organisations and /organisations/<slug> (report 71), from organisation_index and organisation_contracts
// (migration 2026-10-27c) and the source tables. Donations, contracts and grants are found by Companies House number
// only: the index stores the exact number strings each register used, and the record lists read the rows with those
// strings. Meetings and lobbying come through the lobbying registry's checked spellings (lib/lobbying.ts). Nothing is
// found by name.

import { cache } from 'react';
import { atWordStart } from '@/lib/search/query-understanding';
import { unstable_cache } from 'next/cache';
import { supabase } from '@/lib/supabase';
import { readAll } from '@/lib/read-all';
import { nameBasisCorrections } from '@/lib/contract-notices';
import { getOrgMeetings, getOrgLobbying, type OrgMeeting, type OrgLobbying } from '@/lib/lobbying';
import { cachedQuery, tagged } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';
import { normaliseCompanyNumber, companiesHouseUrl } from '@/lib/companies-house';
import { onePerLot, panelPlacesText } from '@/lib/panel-lots';

export type OrgIndexRow = {
  slug: string;
  kind: 'registry' | 'company';
  lobby_org_id: number | null;
  name: string;
  org_type: string | null;
  company_number: string | null;
  name_variants: string[] | null;
  donations: number;
  donations_accepted: number;
  donated_accepted: number;
  donations_not_accepted: number;
  last_donation: string | null;
  donation_number_raws: string[] | null;
  contracts: number;
  contract_value: number;
  contracts_unpublished: number;
  framework_places: number;
  framework_max_value: number;
  panel_places: number;
  last_contract: string | null;
  grants: number;
  grant_value: number;
  last_grant: string | null;
  grant_number_raws: string[] | null;
  meetings: number;
  last_meeting: string | null;
  lobbying_quarters: number;
  lobbying_firms: number;
  last_lobbying_quarter: string | null;
  datasets: number;
  refreshed_at: string;
};

export type OrgListRow = Pick<OrgIndexRow, 'slug' | 'kind' | 'name' | 'company_number' | 'name_variants' | 'donations' | 'contracts' | 'framework_places' | 'panel_places' | 'grants' | 'meetings' | 'lobbying_quarters' | 'datasets'>;

export type OrgDonation = {
  id: number; donor_name: string; recipient_name: string | null; amount: number | null; accepted_date: string | null;
  received_date: string | null; donation_action: string | null; ec_ref: string | null; donation_type_label: string | null; nature: string | null;
};
// One contract per OCID, award and supplier since 3 Nov 2026 (contract_awards, migration 2026-11-03h): the id is text.
export type OrgContract = {
  id: string; ocid: string | null; supplier: string; dept_slug: string; title: string | null; value: number | null;
  awarded_date: string | null; is_framework: boolean;
  panel_lot: boolean; lot_suppliers: number | null; lot_value: number | null; // ENTRY 1318 (lib/panel-lots.ts)
};
export type OrgGrant = {
  identifier: string; title: string | null; amount: number | null; award_date: string | null; recipient_name: string | null;
  funder_name: string | null; scheme_title: string | null;
};

export const DATASETS = ['donations', 'contracts', 'grants'] as const;
export type Dataset = (typeof DATASETS)[number];

const NUMERIC: (keyof OrgIndexRow)[] = ['donations', 'donations_accepted', 'donated_accepted', 'donations_not_accepted', 'contracts', 'contract_value',
  'contracts_unpublished', 'framework_places', 'framework_max_value', 'panel_places', 'grants', 'grant_value', 'meetings', 'lobbying_quarters', 'lobbying_firms', 'datasets'];

function numbers<T extends Partial<OrgIndexRow>>(r: T): T {
  const out = { ...r } as Record<string, unknown>;
  for (const k of NUMERIC) if (k in out) out[k] = Number(out[k]) || 0;
  // ENTRY 1318: a row read before panel_places existed (an old cache entry) counts as none, so no sum becomes NaN.
  if (!('panel_places' in out) && ('contracts' in out || 'framework_places' in out)) out.panel_places = 0;
  return out as T;
}

// A company page is named after how the records spell the company. Where that is a former name and the company is
// not the organisation the name now belongs to, the page takes its Companies House name and a note (owner, 27 Oct
// 2026, checked on Companies House). Keyed by Companies House number; company pages only.
const COMPANY_NAME_CORRECTIONS: Record<string, { name: string; note: string }> = {
  '09223384': {
    name: 'National Grid Electricity Distribution plc',
    note: 'Formerly Western Power Distribution plc (until 20 September 2022).',
  },
  '04570581': {
    name: 'Rethink Trading Ltd',
    note: 'Called Rethink Mental Illness Ltd until 2 February 2023. A separate company from the charity Rethink Mental Illness (01227970).',
  },
};

export function nameNote(org: Pick<OrgIndexRow, 'kind' | 'company_number'>): string | null {
  return (org.kind === 'company' && org.company_number && COMPANY_NAME_CORRECTIONS[org.company_number]?.note) || null;
}

function corrected<T extends Pick<OrgIndexRow, 'kind' | 'company_number' | 'name'>>(r: T): T {
  const c = r.kind === 'company' && r.company_number ? COMPANY_NAME_CORRECTIONS[r.company_number] : undefined;
  return c ? { ...r, name: c.name } : r;
}

export const getOrganisation = cache(async (slug: string): Promise<OrgIndexRow | null> => {
  const { data, error } = await cachedQuery(['q:lib/organisations.ts:b314a2ac3b', JSON.stringify([slug])], tableTags('organisation_index'), () => supabase.from('organisation_index').select('*').eq('slug', slug).maybeSingle());
  if (error) throw new Error(`organisation_index ${slug}: ${error.message}`);
  return data ? corrected(numbers(data as OrgIndexRow)) : null;
});

// An old address of a company page (Cowork ENTRY 771 fix 3, migration 2026-11-27a): organisation_slugs keeps every slug a company
// has had; one with current = false sends the reader on, permanently, to the company's page as organisation_index now names it.
// null when the slug was never a company page's (a real 404) or the company has no page now.
export const oldSlugTarget = cache(async (slug: string): Promise<string | null> => {
  const { data, error } = await cachedQuery(['q:lib/organisations.ts:old-slug', JSON.stringify([slug])], tableTags('organisation_slugs', 'organisation_index'), async () => {
    const old = await supabase.from('organisation_slugs').select('company_number').eq('slug', slug).eq('current', false).maybeSingle();
    if (old.error || !old.data) return old;
    return supabase.from('organisation_index').select('slug').eq('company_number', (old.data as { company_number: string }).company_number).limit(1).maybeSingle();
  });
  if (error) throw new Error(`organisation_slugs ${slug}: ${error.message}`);
  const to = (data as { slug?: string } | null)?.slug;
  return to && to !== slug ? to : null;
});

// Companies House numbers checked on find-and-update.company-information.service.gov.uk on 7 Nov 2026, where the name there matches
// the name we hold, for organisations whose name another page shares. Only these go in a page title. Not confirmed, so left out:
// 00209907 and 00303675 (Deloitte LLP: no such company; OC303675 is Deloitte LLP), 09223384 (National Grid Electricity
// Distribution plc, not National Grid), 04570581 (Rethink Trading Ltd).
export const CH_NUMBERS_CHECKED = new Set(['08971493', 'RS009045', 'OC303675', '01227970', 'BR000105', 'FC002099']);

// Whether another organisation page carries the same name (two companies called Deloitte LLP), so its title adds the Companies House number (owner, 7 Nov 2026).
export const orgNameShared = cache(async (name: string, slug: string): Promise<boolean> => {
  const { count, error } = await cachedQuery(['q:lib/organisations.ts:796b83d9de', JSON.stringify([name, slug])], tableTags('organisation_index'), () => supabase.from('organisation_index').select('slug', { count: 'exact', head: true }).eq('name', name).neq('slug', slug));
  if (error) throw new Error(`organisation_index same name ${slug}: ${error.message}`);
  return (count ?? 0) > 0;
});

const LIST_COLS = 'slug, kind, name, company_number, name_variants, donations, contracts, framework_places, panel_places, grants, meetings, lobbying_quarters, datasets';

// Every page, for the index and the sitemap (about 1,800 rows).
export const listOrganisations = cache(async (): Promise<OrgListRow[]> => {
  const rows = await tagged(['ra:lib/organisations.ts:035b100a95', JSON.stringify([LIST_COLS])], tableTags('organisation_index'), () => readAll<OrgListRow>(() => supabase.from('organisation_index'), { columns: LIST_COLS, orderBy: 'slug', label: 'organisation_index' }));
  return rows.map((r) => corrected(numbers(r)));
});

// The same list cached for an hour across requests, for /organisations and the Organisations group on /search.
export const cachedOrganisationList = unstable_cache(async () => listOrganisations(), ['organisation-list-v3'], { revalidate: false, tags: tableTags('organisation_index') }); // F04 batch 1 (A16): no timer; refreshed by its tag

// A Companies House number as Companies House writes it, and its address: lib/companies-house.ts (shared with client code).
export { normaliseCompanyNumber, companiesHouseUrl };

// Search on the name, the other spellings and the Companies House number. Returns the best matches first: an exact
// number, then names that start with the words, then the rest by size of record.
// wordStart (/search, Cowork ENTRY 384 stage B2): what was typed must start a word of the name ('hmo' no longer finds
// names with 'Richmond' in them); /organisations keeps the match anywhere in the name.
export function searchOrganisations(all: OrgListRow[], q: string, opts: { wordStart?: boolean } = {}): OrgListRow[] {
  const query = q.trim().toLowerCase();
  if (query.length < 2) return [];
  const number = normaliseCompanyNumber(query);
  const holds = (text: string) => (opts.wordStart ? atWordStart(text, query) : text.toLowerCase().includes(query));
  const scored: { r: OrgListRow; score: number }[] = [];
  for (const r of all) {
    if (number && r.company_number === number) { scored.push({ r, score: 0 }); continue; }
    const name = r.name.toLowerCase();
    if (name.startsWith(query)) scored.push({ r, score: 1 });
    else if (holds(r.name)) scored.push({ r, score: 2 });
    else if ((r.name_variants || []).some((v) => holds(v))) scored.push({ r, score: 3 });
  }
  const size = (r: OrgListRow) => r.donations + r.contracts + r.framework_places + r.panel_places + r.grants + r.meetings + r.lobbying_quarters;
  return scored.sort((a, b) => a.score - b.score || size(b.r) - size(a.r) || a.r.name.localeCompare(b.r.name)).map((s) => s.r);
}

export const getOrgDonations = cache(async (org: OrgIndexRow, limit?: number): Promise<OrgDonation[]> => {
  const raws = org.donation_number_raws || [];
  if (raws.length === 0) return [];
  const cols = 'id, donor_name, recipient_name, amount, accepted_date, received_date, donation_action, ec_ref, donation_type_label, nature';
  if (limit) {
    const { data, error } = await cachedQuery(['q:lib/organisations.ts:28f735ae7e', JSON.stringify([cols, raws, limit])], tableTags('political_donations'), () => supabase.from('political_donations').select(cols).in('company_registration_number', raws).or('donor_type.is.null,donor_type.neq.Individual')
      .order('accepted_date', { ascending: false, nullsFirst: false }).order('id', { ascending: false }).limit(limit));
    if (error) throw new Error(`organisation donations: ${error.message}`);
    return (data ?? []) as OrgDonation[];
  }
  return tagged(['ra:lib/organisations.ts:7b2cc289c1', JSON.stringify([cols, raws])], tableTags('political_donations'), () => readAll<OrgDonation>(() => supabase.from('political_donations'), {
    columns: cols,
    filter: (q) => q.in('company_registration_number', raws).or('donor_type.is.null,donor_type.neq.Individual'),
    orderBy: [{ column: 'accepted_date', ascending: false }, { column: 'id', ascending: false }],
    label: 'organisation donations',
  }));
});

export const getOrgContracts = cache(async (companyNumber: string | null, limit?: number): Promise<OrgContract[]> => {
  if (!companyNumber) return [];
  const cols = 'id, ocid, supplier, dept_slug, title, value, awarded_date, is_framework, panel_lot, lot_suppliers, lot_value';
  if (limit) {
    const { data, error } = await cachedQuery(['q:lib/organisations.ts:e8d03e309a', JSON.stringify([cols, companyNumber, limit])], tableTags('organisation_contracts'), () => supabase.from('organisation_contracts').select(cols).eq('company_number', companyNumber).eq('superseded', false)
      .order('awarded_date', { ascending: false, nullsFirst: false }).order('id', { ascending: false }).limit(limit));
    if (error) throw new Error(`organisation contracts: ${error.message}`);
    return onePerLot((data ?? []) as OrgContract[]);
  }
  return onePerLot(await tagged(['ra:lib/organisations.ts:fcc53bd9d8', JSON.stringify([cols, companyNumber])], tableTags('organisation_contracts'), () => readAll<OrgContract>(() => supabase.from('organisation_contracts'), {
    columns: cols,
    filter: (q) => q.eq('company_number', companyNumber).eq('superseded', false),
    orderBy: [{ column: 'awarded_date', ascending: false }, { column: 'id', ascending: false }],
    label: 'organisation contracts',
  })));
});

// Values over 1 billion pounds held back from the totals until checked (contract_awards.held_back, 3 Nov 2026).
export const getOrgHeldBack = cache(async (companyNumber: string | null): Promise<number> => {
  if (!companyNumber) return 0;
  const { count, error } = await cachedQuery(['q:lib/organisations.ts:f3a9aa24a8', JSON.stringify([companyNumber])], tableTags('contract_awards'), () => supabase.from('contract_awards').select('id', { count: 'exact', head: true })
    .eq('company_number', companyNumber).eq('held_back', true));
  if (error) throw new Error(`organisation held back contracts: ${error.message}`);
  return count ?? 0;
});

export const getOrgGrants = cache(async (org: OrgIndexRow, limit?: number): Promise<OrgGrant[]> => {
  const raws = org.grant_number_raws || [];
  if (raws.length === 0) return [];
  const cols = 'identifier, title, amount, award_date, recipient_name, funder_name, scheme_title';
  if (limit) {
    const { data, error } = await cachedQuery(['q:lib/organisations.ts:95303059e2', JSON.stringify([cols, raws, limit])], tableTags('government_grants'), () => supabase.from('government_grants').select(cols).in('recipient_company_number', raws)
      .order('award_date', { ascending: false, nullsFirst: false }).order('identifier').limit(limit));
    if (error) throw new Error(`organisation grants: ${error.message}`);
    return (data ?? []) as OrgGrant[];
  }
  return tagged(['ra:lib/organisations.ts:60652b391e', JSON.stringify([cols, raws])], tableTags('government_grants'), () => readAll<OrgGrant>(() => supabase.from('government_grants'), {
    columns: cols,
    filter: (q) => q.in('recipient_company_number', raws),
    orderBy: [{ column: 'award_date', ascending: false }, { column: 'identifier' }],
    label: 'organisation grants',
  }));
});

export async function getOrgRegistryRecords(org: OrgIndexRow): Promise<{ meetings: OrgMeeting[]; lobbying: OrgLobbying[] }> {
  if (!org.lobby_org_id) return { meetings: [], lobbying: [] };
  const [meetings, lobbying] = await Promise.all([getOrgMeetings(org.lobby_org_id), getOrgLobbying(org.lobby_org_id)]);
  return { meetings, lobbying };
}

// "Also see" (owner, 4 Nov 2026; scripts/link-organisations.js): the page at the other end of a checked link between a
// registry page and a company page. The two stay separate pages with separate records. No link, no line; a failed read
// shows none rather than failing the page.
export async function getOrgAlsoSee(org: Pick<OrgIndexRow, 'kind' | 'slug' | 'lobby_org_id' | 'company_number'>): Promise<{ slug: string; name: string } | null> {
  const link = org.kind === 'registry' ? (org.lobby_org_id ? { lobby_org_id: org.lobby_org_id } : null) : org.company_number ? { company_number: org.company_number } : null;
  if (!link) return null;
  const { data, error } = await cachedQuery(['q:lib/organisations.ts:05712d8edf', JSON.stringify([link])], tableTags('organisation_links'), () => supabase.from('organisation_links').select('lobby_org_id, company_number').match(link).maybeSingle());
  if (error) {
    if (error.code !== 'PGRST205') console.error(`/organisations/${org.slug} also see: ${error.message}`); // PGRST205: table not created yet
    return null;
  }
  if (!data) return null;
  const other = org.kind === 'registry' ? { column: 'company_number', value: data.company_number } : { column: 'lobby_org_id', value: data.lobby_org_id };
  const { data: page, error: pageErr } = await cachedQuery(['q:lib/organisations.ts:a132703d6d', JSON.stringify([other.column, other.value, org.kind])], tableTags('organisation_index'), () => supabase.from('organisation_index').select('slug, kind, name, company_number').eq(other.column, other.value).neq('kind', org.kind).maybeSingle());
  if (pageErr || !page) return null;
  return { slug: page.slug, name: corrected(page as Pick<OrgIndexRow, 'kind' | 'company_number' | 'name'> & { slug: string }).name };
}

export const GRANTNAV_HOME = 'https://grantnav.threesixtygiving.org/';
export const grantNavUrl = (identifier: string) => `https://grantnav.threesixtygiving.org/grant/${encodeURIComponent(identifier)}`;
export const findTenderUrl = (ocid: string) => `https://www.find-tender.service.gov.uk/Procurement/${encodeURIComponent(ocid)}`;
// Find a Tender links go only in a page's Sources fold (owner, Cowork ENTRY 410, 412 and 423): the page text gives the plain
// notice number or procurement id. The register's home is the one fold entry for a list of contracts (ENTRY 412 (2)).
export const FIND_TENDER_HOME = 'https://www.find-tender.service.gov.uk/';
// A notice's number from its address (https://www.find-tender.service.gov.uk/Notice/012345-2025 gives 012345-2025),
// the form every contract_notices.source_url had on 20 Nov 2026.
export const findTenderNoticeNumber = (url: string) => decodeURIComponent(url.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop() || url);

// Of the OCIDs given, those with an on-site /contracts/<ocid> page (rows in contract_notices), through
// contract_ocids_with_notices (migration 2026-10-23h, at most 200 a call), as /transparency/contracts does. A failed read
// gives none, so the rows show without the on-site link.
export async function ocidsWithContractPages(ocids: (string | null | undefined)[]): Promise<Set<string>> {
  const list = [...new Set(ocids.filter((o): o is string => typeof o === 'string' && /^ocds-[a-z0-9]+-[A-Za-z0-9-]+$/.test(o)))].sort();
  const out = new Set<string>();
  for (let i = 0; i < list.length; i += 200) {
    const part = list.slice(i, i + 200);
    const { data, error } = await cachedQuery(['q:lib/organisations.ts:ocids-with-pages', JSON.stringify([part])], tableTags('contract_notices'), () => supabase.rpc('contract_ocids_with_notices', { p_ocids: part }));
    if (error) { console.error('contract_ocids_with_notices:', error.message); return new Set(); }
    for (const o of (data as string[] | null) ?? []) out.add(o);
  }
  return out;
}

export function money(n: number): string {
  return `£${Math.round(n).toLocaleString('en-GB')}`;
}

export function fmtDay(d: string | null): string {
  if (!d) return 'date not given';
  const iso = d.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return d;
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

// A contract's buyer from its department slug, as the donor pages write it. Initials stay in capitals as whole words
// (owner, 1 Nov 2026: NHS, CCG, ICB, HMRC, MOD, DWP, BBC, UK, GP; HM as before).
export function buyerLabel(slug: string): string {
  return slug.split('-').map((w) => (w.length > 3 || /^(nhs|uk|hm)$/i.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ')
    .replace(/^./, (c) => c.toUpperCase()).replace(/\b(nhs|ccg|icb|hmrc|mod|dwp|bbc|uk|gp|hm)\b/gi, (w) => w.toUpperCase());
}

// One sentence of what the page holds, for the page, its link preview and the index.
export function orgSummaryLine(o: Pick<OrgIndexRow, 'name' | 'donations' | 'donated_accepted' | 'contracts' | 'contract_value' | 'framework_places' | 'panel_places' | 'grants' | 'grant_value' | 'meetings' | 'lobbying_quarters'>): string {
  const parts: string[] = [];
  if (o.donations) parts.push(`${money(o.donated_accepted)} in political donations accepted`);
  if (o.contracts) parts.push(`${money(o.contract_value)} in public contracts awarded`);
  else if (o.framework_places) parts.push(`${o.framework_places.toLocaleString('en-GB')} public framework place${o.framework_places === 1 ? '' : 's'}`);
  else if (o.panel_places) parts.push(panelPlacesText(o.panel_places));
  if (o.grants) parts.push(`${money(o.grant_value)} in government grants`);
  if (o.meetings) parts.push(`${o.meetings.toLocaleString('en-GB')} meeting${o.meetings === 1 ? '' : 's'} with ministers`);
  if (o.lobbying_quarters) parts.push(`${o.lobbying_quarters.toLocaleString('en-GB')} quarter${o.lobbying_quarters === 1 ? '' : 's'} as a lobbying client`);
  if (parts.length === 0) return `${o.name}: no linked records.`;
  const last = parts.pop();
  return `${o.name}: ${parts.length ? `${parts.join(', ')} and ${last}` : last}.`;
}

// Contract notices linked to this company by the supplier name they print, because the Companies House number they gave
// exists on no register (lib/contract-notices.ts, basis 'name'; owner, 7 Nov 2026, L8): the name as printed and the
// notice's address, read from contract_notices. Companies with none cost no read.
export const getOrgNameBasisNotices = cache(async (companyNumber: string | null): Promise<{ name: string; url: string }[]> => {
  const list = nameBasisCorrections(companyNumber);
  if (!list.length) return [];
  const out: { name: string; url: string }[] = [];
  for (const c of list) {
    const { data, error } = await cachedQuery(['q:lib/organisations.ts:c9b976e34c', JSON.stringify([c.ocid])], tableTags('contract_notices'), () => supabase.from('contract_notices').select('source_url, suppliers, published_at').eq('ocid', c.ocid)
      .order('published_at', { ascending: true }));
    if (error) throw new Error(`organisation name basis notices: ${error.message}`);
    const row = ((data ?? []) as { source_url: string; suppliers: { name: string; id?: string }[] | null }[])
      .find((r) => (r.suppliers ?? []).some((s) => s.id === c.corrected && s.name.trim() === c.name));
    const printed = row?.suppliers?.find((s) => s.id === c.corrected && s.name.trim() === c.name)?.name.trim();
    if (row && printed && !out.some((o) => o.url === row.source_url)) out.push({ name: printed, url: row.source_url });
  }
  return out;
});
