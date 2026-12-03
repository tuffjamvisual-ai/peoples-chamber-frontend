// ENTRY 893 tests: the 'Updated' date of a peer's posts comes from the posts' own dates, so the same posts always give the
// same text whatever time a feed ran; a date still to come is ignored; no dates gives no line.
//   npx --no-install tsx scripts/checks/record-dates-893.test.ts
import { newestPostDate } from '../../lib/newest-post-date';
let ok = 0, bad = 0;
const t = (name: string, cond: boolean) => { if (cond) { ok++; console.log(`ok   ${name}`); } else { bad++; console.log(`FAIL ${name}`); } };
const posts = [{ startDate: '2020-02-13', endDate: '2022-01-24' }, { startDate: '2024-07-09', endDate: null }];
const committees = [{ startDate: '2025-03-01', endDate: '2026-05-12' }];
const now = new Date('2026-12-03T12:00:00Z');
t('newest of start and end dates across lists', newestPostDate([posts, committees], now) === '12 May 2026');
t('a run later the same posts give the same text', newestPostDate([posts, committees], new Date('2026-12-10T03:00:00Z')) === newestPostDate([posts, committees], now));
t('a date still to come is ignored', newestPostDate([[{ startDate: '2024-01-01', endDate: '2027-01-01' }]], now) === '1 January 2024');
t('no dates gives null (no line)', newestPostDate([[], [{ startDate: null, endDate: null }]], now) === null);
t('empty lists give null', newestPostDate([], now) === null);
t('a bad date is skipped', newestPostDate([[{ startDate: 'not a date', endDate: '2023-06-30' }]], now) === '30 June 2023');
console.log(`${ok} ok, ${bad} failed`); process.exit(bad ? 1 : 0);
