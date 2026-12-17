// The donations a recipient did not keep (lib/donation-kept.ts), read for pages whose totals come from a database view,
// function or stored table that adds up every row (ENTRY 1425, owner approved: the database is not changed; the page
// takes these rows off). 495 rows across the whole register on 17 Dec 2026, so one small read. Kept in the shared data
// cache under the political_donations tags, so it is read again only after the donations sync or sweep wrote rows.
import { supabase } from '@/lib/supabase';
import { readAll } from '@/lib/read-all';
import { tagged } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';
import { notKeptOnly } from '@/lib/donation-kept';

export type NotKeptRow = { id: number; donor_name: string | null; recipient_name: string | null; addr_country: string | null; amount: number | string | null };

export function readNotKeptRows(): Promise<NotKeptRow[]> {
  return tagged(['not-kept-donations-v1'], tableTags('political_donations'), () =>
    readAll<NotKeptRow>(() => supabase.from('political_donations'), {
      columns: 'id, donor_name, recipient_name, addr_country, amount',
      filter: (q) => notKeptOnly(q),
      orderBy: 'id',
      label: 'not kept donations',
    }));
}
