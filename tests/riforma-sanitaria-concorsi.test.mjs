import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const file = 'data/sanita-italia/riforma-sanitaria-concorsi-infermieri.csv';
const rows = read(file).trimEnd().split('\n').slice(1).map(line => {
  // The notes and source links come after the nine numerical and identifier fields.
  const [round, region, date, name, posts, admitted, listed, ratio, gap] = line.split(',', 9);
  return {round, region, date, name, posts:+posts, admitted:admitted ? +admitted : null,
    listed:+listed, ratio:+ratio, gap:+gap};
});

// Number of lists, advertised posts, candidates on the final lists, gross shortfall by employer.
// A surplus on another list does not automatically fill a vacancy.
const expected = {
  ven26: [12, 916, 1881, 75], ven25: [11, 640, 1513, 84],
  fvo: [5, 251, 101, 153], fvm: [6, 306, 253, 65], sar: [6, 90, 396, 0]
};

test('nurse recruitment data match the five official rounds and keep each list separate', () => {
  assert.equal(rows.length, 40);
  assert.equal(new Set(rows.map(r => r.round + ':' + r.name)).size, rows.length);
  for (const [round, totals] of Object.entries(expected)) {
    const group = rows.filter(r => r.round === round);
    const sum = field => group.reduce((s,r) => s + r[field], 0);
    assert.deepEqual([group.length, sum('posts'), sum('listed'), sum('gap')], totals, round);
    for (const r of group) {
      assert.ok(r.posts > 0 && r.listed >= 0);
      assert.equal(r.gap, Math.max(r.posts - r.listed, 0));
      assert.ok(Math.abs(r.ratio - r.listed / r.posts) <= .00000051);
      assert.ok(round === 'sar' ? r.admitted === null : r.admitted >= r.listed);
    }
  }
  const samePosts = rows.filter(r => r.round === 'ven26' && r.posts === 110);
  assert.deepEqual(samePosts.map(r => [r.admitted,r.listed,r.gap]), [[105,62,48],[160,124,0]]);
});

for (const lang of ['it','en']) {
  test(lang + ' article matches the CSV, the 1:1 marker and the five comparable Veneto lists', () => {
    const page = read((lang === 'it' ? '' : 'en/') + 'articoli/riforma-sanitaria.html');
    const part = page.split('id="ccnl">')[1].split('id="digitale">')[0];
    const section = part.split('id="concorsi-infermieri">')[1].split('id="stipendi-sede">')[0];
    const fmt = n => new Intl.NumberFormat(lang === 'it' ? 'it-IT' : 'en-GB',
      {minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
    assert.ok(section.includes(file) && page.includes('href="#concorsi-infermieri"'));
    assert.equal((section.match(/data-round="/g) || []).length, 5);
    assert.doesNotMatch(section, /data-value=|data-quick=|data-posts/);
    for (const round of Object.keys(expected)) {
      const table = section.split('data-round="' + round + '"')[1].split('</details>')[0];
      const actual = [...table.matchAll(/<th scope="row">([^<]+)<\/th><td>(\d+)<\/td><td>(\d+)<\/td><td>([^<]+)<\/td>/g)]
        .map(m => [m[1],+m[2],+m[3],m[4]]);
      assert.deepEqual(actual, rows.filter(r => r.round === round)
        .map(r => [r.name,r.posts,r.listed,fmt(r.listed/r.posts)]));
      assert.match(table, /href="https:\/\//);
    }
    const group = rows.filter(r => r.round === 'ven26' && r.name.startsWith('ULSS ') && [100,110].includes(r.posts));
    const bars = [...section.matchAll(/<li(.*?)><span>([^<]+)<small>.*?width:([\d.]+)%.*?<b>([^<]+)<\/b><\/li>/g)];
    assert.equal(bars.length, 5);
    for (const [i,r] of group.entries()) {
      const [,style,label,width,val] = bars[i];
      assert.equal(style.includes('rs-below'), r.listed < r.posts);
      assert.ok(r.name.endsWith(label));
      assert.equal(val,fmt(r.listed / r.posts));
      assert.ok(Math.abs(+width - r.listed * 50 / r.posts) < .0001);
    }
    assert.ok(part.includes('151') && part.includes('403') && part.includes('DTD-3365'));
    assert.ok(part.includes('88/2026/CON') || part.includes('parte-iii-n-46-del-18-11-2026'));
  });
}
