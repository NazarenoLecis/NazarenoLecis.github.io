import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scenario, simulate } from '../assets/riforma-sanitaria-model.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const data = JSON.parse(read('data/sanita-italia/riforma-sanitaria-evidenze-v1.json'));
const model = JSON.parse(read('data/sanita-italia/riforma-sanitaria-v1.json'));
const italy = data.community.find(r => r.geo === 'Italia');
const regions = data.community.filter(r => r !== italy);

test('the 2026 release matches the model’s planned sites, while services are a separate measure', () => {
  assert.equal(italy.planned, model.observed.plannedClinics);
  assert.equal(italy.prior.full, 66);
  assert.equal(italy.full, 1283);
  assert.equal(italy.any - italy.full, 187);
  assert.equal(italy.planned - italy.any, 332);
  assert.equal(new Set(regions.map(r => r.geo)).size, 21);
  for (const key of ['planned', 'any', 'full', 'hospitals', 'beds', 'palliative']) {
    assert.equal(regions.reduce((sum,r) => sum + r[key], 0), italy[key]);
  }
  assert.equal(Math.round(regions.reduce((sum,r) => sum + r.standard, 0) / 21), italy.standard);
  const x = scenario(model);
  const base = simulate(model, x);
  const fewer = simulate(model, {...x, staffed: italy.full});
  assert.equal(Math.round(fewer.budget - base.budget),119);
  assert.equal(fewer.start, base.start);
});

test('both languages and both pages present the same evidence, including the no-script tables', () => {
  for (const locale of ['', 'en/']) {
    const article = read(locale + 'articoli/riforma-sanitaria.html');
    assert.deepEqual([...article.matchAll(/<h2 id="([^"]+)"/g)].map(m => m[1]),
      ['introduzione', 'contesto', 'problemi', 'soluzioni']);
    for (const page of [article, read(locale + 'dashboard/riforma-sanitaria/index.html')]) {
      assert.match(page, /class="rs-credit">.*Nazareno Lecis/);
      assert.equal((page.match(/<figure /g) || []).length, 5);
      assert.equal((page.match(/data-quick=/g) || []).length, 14);
      assert.equal((page.match(/id="rs-fields"/g) || []).length, 1);
      for (const r of data.community) {
        const name = locale && r.geo === 'Italia' ? 'Italy' : r.geo;
        assert.ok(page.includes('<th scope="row">' + name + '</th>'
          + [r.planned,r.any,r.full,r.standard].map(n => '<td>' + n + '</td>').join('')));
      }
      for (const year of Object.keys(data.waiting.first)) {
        for (const amounts of Object.values(data.waiting)) {
          const label = amounts[year].toFixed(1).replace('.', locale ? '.' : ',');
          assert.ok(page.includes('<b>' + label + '%</b>'));
        }
      }
      for (const [year,v] of Object.entries(data.home65)) {
        const label = (v / 1e6).toFixed(2).replace('.', locale ? '.' : ',');
        assert.ok(page.includes('<b>' + label + '</b>') && page.includes('<span>' + year + '</span>'));
      }
    }
  }
});
