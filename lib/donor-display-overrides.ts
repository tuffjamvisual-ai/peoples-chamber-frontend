// Donor names shown in a shorter form (owner decision, ENTRY 1425 Task B, 17 Dec 2026, privacy). The site shows a
// donor's initials in place of the registered name and gives the donor page a new address; the old address answers
// 410 Gone (lib/url-gone.ts, isGoneDonorSlug), not a redirect. The stored rows are never changed (political_donations
// keeps the register's name, and the nightly sync may write it again); the name is replaced only where the site shows
// it, so a sync cannot bring it back.
//
// The list itself is NOT in this repository (the repository is public, and listing a name next to its initials here
// would publish the very link the request is about). It is kept in the private database table donor_display_overrides
// (ENTRY 1425a: service role only, row level security with no policies), read on the server by
// lib/donor-display-overrides-load.ts and handed to this module with setDonorDisplayOverrides. In browser code the list
// is empty: the server already passes the display name to browser components, and its slug follows from it.
//
// Matching is on the EC donor id where a read has it, and otherwise on the WHOLE registered name (case, spaces and
// punctuation set aside, as donor pages group spellings), never on a part of a name: a different donor whose longer
// name contains the same words is not matched and keeps its name.
//
// Pure (no database reads, no server imports): used by lib/donor-slug.ts, which client components import too.

export type DonorDisplayOverride = {
  donorId: number;      // EC donor id (political_donations.donor_id)
  registeredName: string; // the whole name as the register gives it
  display: string;      // what the site shows
  slug: string;         // the donor page address, /donors/<slug>
  oldSlug: string;      // the address the registered name used to give; answers 410
};

// The loaded list, held on globalThis so every copy of this module in one server process sees the same list.
type Store = { list: readonly DonorDisplayOverride[]; byName: Map<string, DonorDisplayOverride>; byId: Map<number, DonorDisplayOverride>; oldSlugs: Set<string>; loaded: boolean };
const KEY = Symbol.for('opengovt.donorDisplayOverrides');
function store(): Store {
  const g = globalThis as unknown as Record<symbol, Store | undefined>;
  return (g[KEY] ??= { list: [], byName: new Map(), byId: new Map(), oldSlugs: new Set(), loaded: false });
}

// Called by the server loader with the rows of the private table.
export function setDonorDisplayOverrides(list: readonly DonorDisplayOverride[]): void {
  const s = store();
  s.list = list.map((o) => ({ ...o, donorId: Number(o.donorId), oldSlug: o.oldSlug.toLowerCase() }));
  s.byName = new Map(s.list.map((o) => [wholeNameKey(o.registeredName), o]));
  s.byId = new Map(s.list.map((o) => [o.donorId, o]));
  s.oldSlugs = new Set(s.list.map((o) => o.oldSlug));
  s.loaded = true;
}

export function donorDisplayOverrides(): readonly DonorDisplayOverride[] { return store().list; }
export function donorDisplayOverridesLoaded(): boolean { return store().loaded; }

// Letters and digits only, lower case: a name with doubled spaces, in capitals or with a trailing space is the same whole name.
function wholeNameKey(name: string): string {
  return name.normalize('NFKC').toLowerCase().replace(/&/g, 'and').replace(/['’‘]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
}


// The override for a donor, by EC donor id when given, else by the whole registered name.
export function donorOverride(name: string | null | undefined, donorId?: number | string | null): DonorDisplayOverride | null {
  if (donorId != null && donorId !== '') {
    const byId = store().byId.get(Number(donorId));
    if (byId) return byId;
  }
  if (!name) return null;
  return store().byName.get(wholeNameKey(name)) ?? null;
}

// The name to show for a donor: the override's display form, or the name as given.
export function donorDisplayName<T extends string | null | undefined>(name: T, donorId?: number | string | null): T | string {
  const o = donorOverride(name, donorId);
  return o ? o.display : name;
}

// True for a registered name that is shown in a shorter form. A name search leaves these out, so searching the
// registered name does not lead to the page.
export function isOverriddenDonorName(name: string | null | undefined): boolean {
  return !!name && store().byName.has(wholeNameKey(name));
}

// True for an old donor address that answers 410 Gone.
export function isGoneDonorSlug(slug: string): boolean {
  return store().oldSlugs.has(slug.toLowerCase());
}
