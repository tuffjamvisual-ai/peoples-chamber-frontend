// Donations not kept by the recipient (owner approved, ENTRY 1425, 17 Dec 2026). The Electoral Commission register lists
// donations a party or other recipient gave back or had to give up as well as those it kept. They are stored as they
// come (political_donations, never changed); the pages leave them out of every received total and count and show them
// on their own under 'Returned: not kept by the party' (or 'by the recipient').
//
// The rule, defined here once (read only, 17 Dec 2026: 508 rows carry a flag, all with no accepted date; 495 of them
// are not kept):
//   NOT KEPT = donation_action is 'Returned' or 'Forfeited'
//              OR returned_date is set
//              OR (impermissibility_reason is set AND accepted_date is not set)
// A 'Deferred' donation with no returned date and no impermissibility reason (13 rows) is counted as kept.
//
// keptOnly / notKeptOnly apply the same rule to a supabase-js query builder (PostgREST filters). Two .or() calls on one
// query are ANDed by PostgREST (checked read only, 17 Dec 2026: kept 94,651 of 95,146 rows; not kept 495).

export type KeptFields = {
  donation_action?: string | null;
  returned_date?: string | null;
  impermissibility_reason?: string | null;
  accepted_date?: string | null;
};

// Columns a read must select for donationNotKept to work.
export const KEPT_COLUMNS = 'donation_action, returned_date, impermissibility_reason, accepted_date';

const NOT_KEPT_ACTIONS = new Set(['returned', 'forfeited']);

export function donationNotKept(r: KeptFields): boolean {
  const action = (r.donation_action ?? '').trim().toLowerCase();
  if (NOT_KEPT_ACTIONS.has(action)) return true;
  if (r.returned_date) return true;
  if ((r.impermissibility_reason ?? '').trim() && !r.accepted_date) return true;
  return false;
}

export function donationKept(r: KeptFields): boolean {
  return !donationNotKept(r);
}

// What the 'Returned: not kept' rows show as their status: the Electoral Commission's action, or 'Returned' when only
// the returned date is set, or 'Impermissible, not accepted'.
export function notKeptStatus(r: KeptFields): string {
  const action = (r.donation_action ?? '').trim();
  if (action && NOT_KEPT_ACTIONS.has(action.toLowerCase())) return action;
  if (r.returned_date) return 'Returned';
  return 'Impermissible, not accepted';
}

// The heading of the separate block, exactly as the owner set it.
export function notKeptHeading(recipientIsParty: boolean): string {
  return recipientIsParty ? 'Returned: not kept by the party' : 'Returned: not kept by the recipient';
}

// The PostgREST filters. The builders are deeply generic; these only chain filters on them.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Builder = any;

export const NOT_KEPT_OR = 'donation_action.in.(Returned,Forfeited),returned_date.not.is.null,and(impermissibility_reason.not.is.null,accepted_date.is.null)';

// Kept donations only: the rule's opposite, as three filters that AND together.
export function keptOnly<B>(q: B): B {
  return (q as Builder)
    .or('donation_action.is.null,donation_action.not.in.(Returned,Forfeited)')
    .is('returned_date', null)
    .or('impermissibility_reason.is.null,accepted_date.not.is.null');
}

// Not kept donations only.
export function notKeptOnly<B>(q: B): B {
  return (q as Builder).or(NOT_KEPT_OR);
}

// A list split into the two groups, in the order given.
export function splitKept<T extends KeptFields>(rows: T[]): { kept: T[]; notKept: T[] } {
  const kept: T[] = [];
  const notKept: T[] = [];
  for (const r of rows) (donationNotKept(r) ? notKept : kept).push(r);
  return { kept, notKept };
}
