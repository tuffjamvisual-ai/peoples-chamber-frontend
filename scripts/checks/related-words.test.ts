// ENTRY 1222/1222a (owner, 7 Dec 2026): 'specifically related' (lib/related-words.ts): a shared specific name or a shared
// subject group; never common words, never a topic hub alone.
//   npx tsx --tsconfig tsconfig.json --test scripts/checks/related-words.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { namesOf, relatedBy } from '../../lib/related-words';

const p = (slug: string, standfirst: string, summary = '') => ({ slug, standfirst, summary });

test('names: people, organisations and places; not sentence starts, months, titles or ubiquitous bodies', () => {
  const n = namesOf(p('x', 'Andy Burnham took loans from Manchester City owners. The Home Office and NS&I said nothing in December. Ministers told Parliament.'));
  for (const k of ['andy burnham', 'burnham', 'manchester city', 'manchester', 'ns&i']) assert.ok(n.has(k), k);
  for (const k of ['andy', 'the', 'home', 'office', 'december', 'ministers', 'parliament', 'city']) assert.ok(!n.has(k), k);
});

test('a shared name alone is enough (no subject group needed)', () => {
  const r = relatedBy(p('a1', 'Andy Burnham borrowed from Sheikh Mansour.', 'Andy Burnham borrowed from Sheikh Mansour.'), p('a2', 'Declared gifts to Andy Burnham vanished.', 'Gifts to Andy Burnham vanished from the registers.'));
  assert.ok(r && r.names.includes('burnham'));
});

test('common words alone never qualify (child, council, parents)', () => {
  assert.equal(relatedBy(p('b1', 'The law on child rape has a gap, the council was told.'), p('b2', 'Parents of a seriously ill child get no paid leave; the council said so.')), null);
});

test('a shared first name alone is not a shared name', () => {
  assert.equal(relatedBy(p('c1', 'Peter Mandelson was cleared against vetting advice.'), p('c2', 'Peter Kyle answered on AI safety tests.')), null);
});

test('numbers, leading "the" and subject words are not names', () => {
  const n = namesOf(p('d', 'It took 14 months. The MOD and the Information Commissioner said Universal Credit and the Spending Review in 2027 would help.'));
  for (const k of ['14', '2027', 'the mod', 'commissioner', 'universal credit', 'spending review']) assert.ok(!n.has(k), k);
  assert.ok(!n.has('mod'));   // departments are generic while DEPARTMENTS_GENERIC
});

test('a shared name must be in both headlines or summaries, not a passing mention (T2: the sitting PM)', () => {
  const a = { slug: 'e1', headline: 'Burnham Took Loans', standfirst: 'Andy Burnham borrowed.', summary: 'Andy Burnham borrowed from a donor.' };
  const passing = { slug: 'e2', headline: 'Three Defence Secretaries in Six Weeks', standfirst: 'Andy Burnham said so on air.', summary: 'Defence had three secretaries.' };
  const about = { slug: 'e3', headline: "Burnham's Gifts Vanish", standfirst: 'Andy Burnham gifts.', summary: 'Gifts to Andy Burnham vanished.' };
  assert.equal(relatedBy(a, passing), null);
  assert.ok(relatedBy(a, about));
});

test('media sources, "digital" and departments are not names; no match inside a longer word', () => {
  const n = namesOf(p('f', 'The BBC reported it. The Digital Markets Unit and the MoD and DWP replied. Mr Smith spoke to Sky News.'));
  for (const k of ['bbc', 'digital', 'mod', 'dwp', 'sky']) assert.ok(!n.has(k), k);
  const x = { slug: 'g1', headline: 'Ofwat Fined Thames Water', standfirst: 'Ofwat fined Thames Water.', summary: 'Ofwat fined Thames Water.' };
  const y = { slug: 'g2', headline: 'Ofwatch Model', standfirst: 'Ofwatch modelled it.', summary: 'Ofwatch modelled it.' };
  assert.equal(relatedBy(x, y), null);
});
