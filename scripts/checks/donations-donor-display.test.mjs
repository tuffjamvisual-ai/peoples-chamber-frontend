// ENTRY 1425e (17 Dec 2026): the ten donations pages that print donor names read the private donor display list before
// they render (loadDonorDisplayOverrides fails closed when the list has never been read) and print every donor name
// through donorDisplayName. A source check, no database reads.
//   node --test scripts/checks/donations-donor-display.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PAGES = ['bequest', 'constituencies', 'constituencies/[slug]', 'double-dip', 'foreign', 'government-contractors', 'late-disclosed',
  'leadership-contests', 'sponsored-visits', 'trust-funded'];

for (const p of PAGES) {
  test(`/donations/${p}: awaits the list first and prints donor names through donorDisplayName`, () => {
    const src = readFileSync(`app/donations/${p}/page.tsx`, 'utf8');
    assert.match(src, /import \{ donorDisplayName \} from '@\/lib\/donor-display-overrides';/);
    assert.match(src, /import \{ loadDonorDisplayOverrides \} from '@\/lib\/donor-display-overrides-load';/);
    const at = src.search(/export default async function \w+\([^)]*\)[^{]*\{\n/);
    assert.ok(at >= 0, 'has a default page function');
    const firstLine = src.slice(at).split('\n')[1];
    assert.match(firstLine, /^\s*await loadDonorDisplayOverrides\(\);/, 'the first line of the page awaits the list');
    // Every line that links a donor page shows the name only through donorDisplayName (trust-funded shows the trust's name).
    const lines = src.split('\n').filter((l) => l.includes('/donors/$'));
    assert.ok(lines.length >= 1, 'links at least one donor page');
    for (const line of lines) {
      const shown = [...line.matchAll(/>\{([^}]+(?:\([^)]*\))?)\}<\/Link>|<>\{([^}]+(?:\([^)]*\))?)\}<\/>|<strong>\{([^}]+(?:\([^)]*\))?)\}<\/strong>|\) : ([a-zA-Z.]+(?:\([^)]*\))?)\}$/g)]
        .map((m) => (m[1] ?? m[2] ?? m[3] ?? m[4]).trim());
      assert.ok(shown.length >= 1, `finds the printed name in: ${line.trim().slice(0, 80)}`);
      for (const s of shown) assert.ok(/^donorDisplayName\(/.test(s) || /\.trust_name$/.test(s), `'${s}' is printed without donorDisplayName`);
    }
  });
}
