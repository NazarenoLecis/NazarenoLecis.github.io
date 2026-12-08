import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scenario, simulate } from '../assets/riforma-sanitaria-model.js';

const file = new URL('../data/sanita-italia/riforma-sanitaria-v1.json', import.meta.url);
const data = JSON.parse(readFileSync(file, 'utf8'));
const run = (changes = {}, index = 1) => simulate(data, { ...scenario(data, index), ...changes });
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.00001, a + ' != ' + b);

test('published scenarios reproduce the original independent calculator (EUR millions)', () => {
  const expected = [[4544.406882, 4907.032242, 1238.4], [8957.251394, 10008.119062, 3066],
    [18743.562533, 21119.126644, 6942.3]];
  assert.equal(Object.keys(data.parameters).length, 73);
  expected.forEach(([budget, total, start], index) => {
    const z = run({}, index);
    near(z.budget, budget);
    near(z.total, total);
    near(z.start, start);
    near(z.savings, 0);
    near(z.premiums, z.privatePremiums + z.statePremiums);
    near(z.total, z.services + z.cover + z.newCare + z.fees);
  });
});

test('financing transfers do not change the aggregate or count premiums twice', () => {
  const r = run();
  near(r.premiums, 8745 / 0.85);
  near(r.displaced, 7685);
  near(run({tax: 100}).privatePremiums, 0);
  near(run({tax: 100}).total, r.total);
  near(run({employer: 0}).total, r.total);
  near(run({basket: 0}).premiums, 0);
  near(run({refund: 60}).claims, 6996);
  near(run({refund: 90}).claims, 10494);
});

test('shared nurses are bounded, the ANT comparison and unused hours are not expenses', () => {
  const r = run();
  near(r.shared, 1525);
  near(r.released, 1277120);
  near(run({nurseVisits: 0, shared: 100}).shared, 0);
  near(run({antCases: 0}).total, r.total);
  near(run({users: 0}).budget, r.budget - r.intensive);
  near(run({catchment: 15000}).home, r.home);
  near(run({catchment: 15000}).newClinics, 2128);
  near(run({payRise: 10}).budget, 8016.352092);
  near(run({payRise: 20}).budget, 9898.150696);
});

test('actual savings affect annual expenditure once, setup costs remain separate', () => {
  const r = run();
  const example = run(data.savingsExample);
  near(example.savings, 200);
  near(example.total, r.total - 200);
  near(example.budget, r.budget - 200);
  near(example.start, r.start);
  near(run({building: 0}).total, r.total);
  near(run({uptake: 0}).cover, 0);
});

test('employer costs include charges once and the targeted award is gross pay', () => {
  const z = run();
  near(z.ossEmployerCost, 43700);
  near(z.nurseEmployerCost, 57500);
  near(z.ossHour, 43700 / 1450);
  near(z.nurseHour, 57500 / 1450);
  near(z.intensive, z.ossHour * 100000 * 180 / 1e6);
  near(run({ossCost: 40000, payRise: 20}).ossEmployerCost, 48000);
  near(run({payRise: 0}).ossEmployerCost, z.baseOssCost);
  near(z.shortages, 291.6);
  near(run({priority: 90000, allowance: 2400}).shortages, z.shortages);
  near(run({charges: 0}).shortages, 216);
  near(run({charges: 0}).ossEmployerCost, z.ossEmployerCost);
  for (const key of ['ossCost','nurseCost','doctorCost','psychCost','dietCost']) {
    assert.match(data.parameters[key].it[0], /costo aziendale/);
    assert.match(data.parameters[key].en[0], /employer cost/);
  }
});
