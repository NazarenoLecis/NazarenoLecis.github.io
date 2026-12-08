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
      assert.equal((page.match(/<figure /g) || []).length, 10);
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

test('cardiology compares like-for-like services in months with all 21 territories', () => {
  const access = JSON.parse(read('data/sanita-italia/riforma-sanitaria-accesso-v1.json'));
  const { rows, priority, target_days } = access.pnla;
  assert.equal(priority, 'B');
  assert.equal(target_days, 10);
  assert.equal(rows.length, 168);
  assert.equal(rows.reduce((total,row) => total + row[2], 0), 263501);
  for (let month = 1; month <= 8; month++) {
    assert.equal(new Set(rows.filter(r => r[0] === month).map(r => r[1])).size, 21);
  }
  assert.deepEqual(rows.find(r => r[0] === 8 && r[1] === 'Puglia').slice(2), [1683,46.8,77.3,42.1,30.5]);
  assert.equal(access.dm77.sites, italy.any);
  assert.deepEqual(access.ptv.times.triage_to_visit, [45452,132.7]);
  assert.deepEqual(access.ptv.times.visit_to_admission, [9562,2377.1]);
  const intervals = Object.values(access.ptv.times).map(([,v]) => {
    const n = Math.round(v);
    return Math.floor(n / 60) + ' h ' + String(n % 60).padStart(2, '0') + ' min';
  });
  for (const locale of ['', 'en/']) {
    for (const path of ['articoli/riforma-sanitaria.html','dashboard/riforma-sanitaria/index.html']) {
      const page = read(locale + path);
      assert.deepEqual(JSON.parse(page.match(/data-cardio-series>(.*?)<\/script>/)[1]), rows);
      for (const duration of intervals) assert.ok(page.includes('>' + duration + '</b>'));
      for (const id of ['ccnl','pronto-soccorso','costo-aziendale','assicurazione','domicilio','prevenzione']) {
        assert.equal(page.split('id="' + id + '"').length - 1, 1);
      }
      assert.ok(page.includes('data-posts') && page.includes('data-bill-limit'));
      assert.ok(page.includes('riforma-sanitaria-accesso-v1.csv'));
    }
  }
});
