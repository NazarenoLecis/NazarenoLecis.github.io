import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { project, resultsHTML, projectionCSV } from '../assets/riforma-innovazione-model.js';
import { pathway, careHTML, careCSV } from '../assets/riforma-tecnologie-model.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const load = name => JSON.parse(read('data/sanita-italia/riforma-sanitaria-' + name + '-v1.json'));
const rx = load('innovazione'), tx = load('tecnologie');
const preset = {basket: rx.scenario.defaultBasket, ...rx.scenario.rates};
const close = (x,y) => assert.ok(Math.abs(x-y) < 1e-6, x + ' != ' + y);

test('the national projections are contextual only and age groups drive the example', () => {
  const [a,b] = pathway(tx);
  assert.equal(a.older,14548300);
  assert.equal(b.older,18975000);
  assert.equal(a.patients,1170932);
  assert.equal(b.patients,1309000);
  assert.equal(b.scans,2618000);
  assert.equal(b.hours,2618000);
  assert.equal(a.machines,586);
  assert.equal(b.machines,655);
  close(b.totalM,2409.4332467543);
  close(a.eurosPer10k,6.2039822);
  close(b.eurosPer10k,8.88309645);
  close(b.gdpM,2265003 * 1.01 ** 25 * 55/58.9);
  const changed = structuredClone(tx);
  delete changed.series.publicShare;
  delete changed.series.dementia;
  delete changed.series.units;
  assert.deepEqual(pathway(changed),[a,b]);
  const [,c] = pathway(tx,{need:20});
  assert.equal(c.patients,b.patients * 1.2);
  const [,flat] = pathway(tx,{pharmaGrowth:0, gdp:0});
  close(flat.gdpM/a.gdpM,55/58.9);
  close(flat.drugsM/a.drugsM,b.patients/a.patients);
});

test('capacity changes equipment and renewal without changing labour or counting capital twice', () => {
  const [a,b] = pathway(tx,{need:15,exams:3});
  const [c,d] = pathway(tx,{need:15,exams:3,capacity:6000});
  assert.deepEqual(a,c);
  assert.equal(b.patients,d.patients);
  assert.equal(b.hours,d.hours);
  assert.equal(b.labourM,d.labourM);
  assert.equal(b.drugsM,d.drugsM);
  assert.ok(d.machines < b.machines);
  close(b.totalM-d.totalM,(b.machines-d.machines)*.16);
  close(b.totalM,b.drugsM+b.stockM/10+b.maintenanceM+b.labourM+b.suppliesM);
  const [,e] = pathway(tx,{need:15,exams:3,machineGrowth:2});
  close(e.renewalM/b.renewalM,1.02**25);
  close(e.totalM-b.totalM,e.renewalM-b.renewalM);
});

test('the selected medicine series uses its own year, GDP and compounded real rates', () => {
  for (const [basket,base] of Object.entries(rx.baskets)) {
    const rows = project(rx,{...preset,basket,gdp:2});
    assert.equal(rows.length,2051-base.year);
    assert.equal(rows.at(-1).year,2050);
    close(rows[0].eurosPer10k,base.spendM*10000/rx.gdpM[base.year]);
    close(rows.at(-1).relativeChange,0);
    close(rows.at(-1).gapM,0);
  }
  const end = project(rx,preset).at(-1);
  close(end.relativeChange,27.929278187);
  close(end.gapM,661.3*(1.02**25-1.01**25));
  close(project(rx,{...preset,cost:-1,volume:3})[1].costIndex,101.97);
});

test('scenario exports reflect user choices in both locales', () => {
  for (const lang of ['it','en']) {
    const csv = careCSV(tx,{need:20,machineGrowth:2},lang);
    const sep = lang === 'it' ? ';' : ',';
    assert.ok(csv.includes(['1170932','1570800'].join(sep)));
    assert.ok(csv.includes(['input.need',lang === 'it' ? 'Ipotesi' : 'Assumption',0,20].join(sep)));
    const other = projectionCSV(rx,{...preset,gdp:1.9},lang);
    assert.equal(other.trim().split('\r\n').length,1+26*4);
    assert.ok(other.includes(['fund',2025,2050,lang === 'it' ? '1,9' : '1.9'].join(sep)));
  }
});

test('both articles and dashboards have complete, matching static and interactive views', () => {
  for (const lang of ['it','en']) for (const target of ['articoli/riforma-sanitaria.html','dashboard/riforma-sanitaria/index.html']) {
    const page = read((lang === 'it' ? '' : 'en/') + target);
    const embedded = type => JSON.parse(page.split('data-' + type + '-data>')[1].split('</script>')[0]);
    const tech = embedded('tx'), med = embedded('rx');
    assert.deepEqual(tech.example, tx.example);
    for (const [k,v] of Object.entries(tech.series)) assert.deepEqual(v, tx.series[k]);
    assert.deepEqual(med.gdpM,rx.gdpM);
    assert.deepEqual(med.scenario,rx.scenario);
    for (const [k,v] of Object.entries(rx.baskets)) assert.deepEqual(med.baskets[k],{year:v.year,spendM:v.spendM});
    assert.ok(page.includes(careHTML(tx, tx.example, lang)));
    assert.ok(page.includes(resultsHTML(rx, preset, lang)));
    for (const url of Object.values(tx.sources)) assert.ok(page.includes(url));
    for (const id of ['innovazione','tecnologie-2050','pazienti-2050','macchinari','frontiera-2050']) {
      assert.equal(page.split('id="' + id + '"').length,2);
    }
    assert.ok(page.indexOf('id="tecnologie-2050"') < page.indexOf('id="frontiera-2050"'));
  }
});

