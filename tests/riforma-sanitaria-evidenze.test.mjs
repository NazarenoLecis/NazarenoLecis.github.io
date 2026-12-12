import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scenario, simulate } from '../assets/riforma-sanitaria-model.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const data = JSON.parse(read('data/sanita-italia/riforma-sanitaria-evidenze-v1.json'));
const model = JSON.parse(read('data/sanita-italia/riforma-sanitaria-v8.json'));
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
  const otherSetup = r => r.start - r.training - r.placementSetup;
  assert.ok(Math.abs(otherSetup(fewer) - otherSetup(base)) < 1e-8);
});

test('both languages and both pages present the same evidence, including the no-script tables', () => {
  for (const locale of ['', 'en/']) {
    const article = read(locale + 'articoli/riforma-sanitaria.html');
    assert.deepEqual([...article.matchAll(/<h2 id="([^"]+)"/g)].map(m => m[1]),
      ['introduzione', 'contesto', 'problemi', 'soluzioni']);
    for (const page of [article, read(locale + 'dashboard/riforma-sanitaria/index.html')]) {
      assert.match(page, /class="rs-credit">.*Nazareno Lecis/);
      assert.equal((page.match(/<figure /g) || []).length, 16);
      assert.equal((page.match(/data-quick=/g) || []).length, 58);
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

test('the hospital cost charts reproduce the published CSV in each language', () => {
  const file = 'riforma-sanitaria-efficienza-ospedali-v1.csv';
  const rows = read('data/sanita-italia/' + file).trim().split('\n').slice(1);
  assert.equal(rows.length, 3);
  for (const locale of ['', 'en/']) {
    const format = new Intl.NumberFormat(locale ? 'en-GB' : 'it-IT', {
      maximumFractionDigits: 0, useGrouping: 'always'
    });
    for (const path of ['articoli/riforma-sanitaria.html', 'dashboard/riforma-sanitaria/index.html']) {
      const page = read(locale + path);
      const chart = page.split('<figure class="rs-figure rs-hospital-costs"')[1].split('</figure>')[0];
      for (const row of rows) {
        const [year, type, low, median, high, source] = row.split(',');
        assert.equal(year, '2022');
        assert.ok(chart.includes(source) && chart.includes(file));
        const item = chart.split('data-provider="' + type + '"')[1].split('</li>')[0];
        const labels = [...item.matchAll(/<b>([^<]+)<\/b>/g)].map(match => match[1]);
        assert.deepEqual(labels, [low, median, high].map(x => format.format(Number(x))));
      }
      const policy = page.split('<section id="efficienza-ospedali"')[1].split('</section>')[0];
      assert.deepEqual([...policy.matchAll(/<h4 id="ospedali-([^"]+)"/g)].map(match => match[1]),
        ['acquisti', 'sale', 'dimissioni', 'volumi', 'budget']);
      assert.doesNotMatch(policy, /<input|<button|data-quick|data-value/);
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

test('the record and booking examples use the existing cost model and separate illustrative waits', () => {
  const x = scenario(model);
  const reference = simulate(model, x);
  assert.equal(reference.digital, x.aiUsers * x.license / 1e6 + x.booking);
  assert.equal(reference.digital, 220);
  assert.equal(reference.digitalSetup, 400);
  const without = simulate(model, {...x, aiUsers: 0, booking: 0, digital: 0});
  assert.ok(Math.abs(reference.budget - without.budget - 220) < 1e-8);
  assert.equal(reference.start - without.start, 400);
  for (const locale of ['', 'en/']) {
    const article = read(locale + 'articoli/riforma-sanitaria.html');
    const introduction = article.split('<h2 id="introduzione">')[1].split('<h2 id="contesto">')[0];
    assert.match(introduction, /1978/);
    const billions = number => (number / 1000).toFixed(2).replace('.', locale ? '.' : ',');
    assert.doesNotMatch(introduction, /200 (chilo|kilo)/);
    assert.ok(!introduction.includes(billions(reference.budget)));
    assert.ok(article.indexOf('id="rete"') < article.search(/200 (chilo|kilo)/));
    const overview = article.split('<h3 id="scenari">')[1].split('id="simulatore"')[0];
    for (const amount of [reference.budget, reference.total, reference.start]) {
      assert.ok(overview.includes(billions(amount)));
    }
    for (const page of [article, read(locale + 'dashboard/riforma-sanitaria/index.html')]) {
      for (const id of ['digitale','documentazione','prenotazioni','esempio-prenotazione','costi-digitali']) {
        assert.equal(page.split('id="' + id + '"').length - 1, 1);
      }
      const example = page.split('id="esempio-prenotazione"')[1].split('</figure>')[0];
      assert.doesNotMatch(example, /data-quick|data-value/);
      assert.match(example, /value="14" id="wait-centre"/);
      assert.match(example, /value="3" id="wait-network"/);
      assert.match(example, /11 (giorni|days)/);
      for (const param of ['aiUsers','license','booking','digital']) {
        assert.equal(page.split('data-quick="' + param + '"').length - 1, 1);
        assert.ok(page.includes('value="' + x[param] + '" data-quick="' + param + '"'));
      }
    }
  }
});

test('short stays are an illustrative insurance benefit separate from the national totals', () => {
  const nightly = 80;
  const covered = nightly * scenario(model).refund / 100;
  for (const locale of ['', 'en/']) {
    const euro = n => locale ? '€' + n.toLocaleString('en-GB') : n.toLocaleString('it-IT') + ' euro';
    for (const path of ['articoli/riforma-sanitaria.html','dashboard/riforma-sanitaria/index.html']) {
      const page = read(locale + path);
      assert.match(page, /hub &amp; spoke/i);
      assert.equal(page.split('id="soggiorni"').length - 1, 1);
      const note = page.split('id="soggiorni"')[1].split('</p>').slice(0,4).join(' ');
      for (const amount of [covered * 2, (nightly - covered) * 2, covered * 10000]) {
        assert.ok(note.includes(euro(amount)));
      }
      const simulator = page.split('id="simulatore"')[1].split('</section>')[0];
      assert.match(simulator, /href="#soggiorni"/);
    }
  }
});

test('staffing, nursing time and setup can be explored on all four pages', () => {
  for (const locale of ['', 'en/']) {
    for (const path of ['articoli/riforma-sanitaria.html','dashboard/riforma-sanitaria/index.html']) {
      const page = read(locale + path);
      for (const id of ['titoli-esteri','organizzazione-infermieri']) {
        assert.equal(page.split('id="' + id + '"').length - 1, 1);
      }
      for (const id of ['recognisedNurses','reviewCases','digitalMinutes','aideMinutes',
          'supervisionMinutes','rosterShare','aideCost','bridgeSetup']) {
        assert.equal(page.split('data-quick="' + id + '"').length - 1, 1);
      }
      for (const id of ['fewerEntrants','aidePayroll','bridgeSetup','rosterHours','patientHours']) {
        assert.ok(page.includes('data-value="' + id + '"'));
      }
      assert.doesNotMatch(page, /87 (ipotesi|parametri|parameters|model inputs)/);
      assert.ok(page.includes('data-bar="clinicStaff operations aidePayroll"'));
      assert.ok(page.includes('riforma-sanitaria.js?v=20261212-8'));
    }
  }
});

test('nursing documentation evidence and shift comparison work independently of the national budget', () => {
  for (const locale of ['', 'en/']) {
    for (const pagePath of ['articoli/riforma-sanitaria.html','dashboard/riforma-sanitaria/index.html']) {
      const page = read(locale + pagePath);
      for (const key of ['tempo-documentazione','documentazione-infermieristica','documentazione-turno']) {
        assert.equal(page.split('id="' + key + '"').length - 1, 1);
      }
      for (const source of ['27556651','29895467','10.1111/phn.70042','2026/1/e86078','PMC12373461']) {
        assert.ok(page.includes(source));
      }
      const figure = page.split('id="documentazione-turno"')[1].split('</figure>')[0];
      assert.doesNotMatch(figure, /data-quick|data-value/);
      assert.match(figure, /data-doc-controls hidden/);
      assert.equal((figure.match(/>120 min</g) || []).length, 2);
      assert.match(figure, /data-doc-result>0 min \(0%\)/);
      assert.match(figure, /24 (minuti|minut(es)?)/);
    }
  }
});

test('winter comparison uses weekly respiratory admissions from the same 514 emergency departments', () => {
  const csv = 'data/sanita-italia/riforma-sanitaria-ricoveri-respiratori-2025-26.csv';
  const weeks = read(csv).trim().split('\n').slice(1).map(line => line.split(','));
  assert.equal(weeks.length, 28);
  assert.equal(weeks[0][2], '2025-10-13');
  assert.equal(weeks[27][3], '2026-04-26');
  const day = 86400000;
  for (const [i, row] of weeks.entries()) {
    assert.equal(Date.parse(row[2]), Date.parse(weeks[0][2]) + i * 7 * day);
    assert.equal(Date.parse(row[3]) - Date.parse(row[2]), 6 * day);
    assert.equal(row[5], '514');
    assert.equal(row[8], '2026-12-11');
  }
  assert.deepEqual([weeks[12][2], weeks[12][3], weeks[12][6]], ['2026-01-05', '2026-01-11', '5002']);
  const periods = ['autunno','inverno','primavera'].map(p => weeks.filter(w => w[4] === p));
  assert.deepEqual(periods.map(group => group.length), [7,13,8]);
  const sums = periods.map(group => group.reduce((sum,w) => sum + Number(w[6]), 0));
  assert.deepEqual(sums, [25551,59244,33240]);
  const means = sums.map((sum,i) => sum / periods[i].length);
  assert.equal(Math.round(means[1] - means[0]), 907);
  const change = ((means[1] / means[0] - 1) * 100).toFixed(1);
  assert.equal(change, '24.9');
  for (const locale of ['', 'en/']) {
    const format = new Intl.NumberFormat(locale ? 'en-GB' : 'it-IT', {
      maximumFractionDigits: 0, useGrouping: 'always'
    });
    for (const path of ['articoli/riforma-sanitaria.html','dashboard/riforma-sanitaria/index.html']) {
      const page = read(locale + path);
      const chart = page.split('id="ricoveri-inverno">')[1].split('</figure>')[0];
      assert.ok(chart.includes(csv) && chart.includes(weeks[0][9]));
      assert.deepEqual([...chart.matchAll(/<b>([^<]+)<\/b>/g)].map(m => m[1]), means.map(n => format.format(n)));
      const intro = page.split('id="pressione-inverno">')[1].split('<figure')[0];
      assert.ok(intro.includes((locale ? change : change.replace('.', ',')) + '%'));
      assert.ok(intro.includes(format.format(5002)));
      assert.ok(page.includes('href="#tirocini-inverno"'));
    }
  }
});

test('winter schedule and placement controls agree with the reference budget on all pages', () => {
  const controls = Object.entries(model.parameters).filter(([,p]) => p.group === 'placements');
  assert.equal(controls.length, 10);
  const result = simulate(model, scenario(model));
  for (const locale of ['', 'en/']) {
    const format = new Intl.NumberFormat(locale ? 'en-GB' : 'it-IT', {
      minimumFractionDigits: 1, maximumFractionDigits: 1
    });
    for (const path of ['articoli/riforma-sanitaria.html','dashboard/riforma-sanitaria/index.html']) {
      const page = read(locale + path);
      const placement = page.split('id="tirocini">')[1].split('</section>')[0];
      assert.ok(placement.includes('id="tirocini-inverno"') && placement.includes('2027/28'));
      assert.ok(placement.includes('id="indennita-tirocini"'));
      assert.ok(placement.includes(locale ? '6 Dec – 16 Jan' : '6 dic – 16 gen'));
      for (const key of ['placement50','placement60']) {
        assert.equal(placement.split('data-do="' + key + '"').length - 1, 1);
      }
      assert.ok(placement.includes('data-do="placement50" aria-pressed="true"'));
      assert.ok(placement.includes('data-quick="payRise"'));
      assert.ok(placement.includes(model.sources.contractPay.url) && placement.includes(model.sources.fixedAllowances.url));
      assert.doesNotMatch(placement, /quick-placementRate|€5 gross|5 euro lordi per ogni ora|add €1.50|aggiungerei 1,50/);
      for (const [key, spec] of controls) {
        if (['nursingGrossPay','ossGrossPay','placementShare'].includes(key)) continue;
        const input = placement.split('data-quick="' + key + '"');
        assert.equal(input.length, 2);
        assert.ok(input[0].endsWith('value="' + spec.values[1] + '" '));
      }
      for (const key of ['placementGross','placementBudget','placementSetup']) {
        assert.ok(placement.includes('data-value="' + key + '" data-format="one">' + format.format(result[key]) + '</span>'));
      }
      assert.equal(page.split('data-value="placementNet"').length - 1, 2);
    }
  }
});

test('without JavaScript the family and public cost comparisons match both scenarios in both languages', () => {
  const reference = simulate(model, scenario(model));
  for (const locale of ['', 'en/']) {
    const number = (v, d) => new Intl.NumberFormat(locale ? 'en-GB' : 'it-IT', {
      minimumFractionDigits:d, maximumFractionDigits:d, useGrouping:'always'
    }).format(v);
    for (const path of ['articoli/riforma-sanitaria.html','dashboard/riforma-sanitaria/index.html']) {
      const page = read(locale + path);
      for (const share of [50,60]) {
        for (const id of ['nursingRate','ossRate','nursingMonth','ossMonth','nursingGrant','ossGrant','placementGross','placementSetup']) {
          const key = id + share, v = reference[key];
          const digits = id.startsWith('placement') ? 1 : id.endsWith('Grant') && Number.isInteger(v) ? 0 : 2;
          const el = page.split('data-value="' + key + '"')[1].split('</span>')[0];
          assert.equal(el.split('>')[1], number(v,digits));
        }
      }
      for (const key of ['budget','start','total']) {
        const val = number(reference[key]/1e3, 2);
        assert.ok(page.includes('data-value="' + key + '" data-format="bn">' + val + '</span>'));
      }
      assert.doesNotMatch(page, /207[.,]5 (milioni|million)|621[.,]7 (milioni|million)|15[.,]74 (miliardi|billion)/);
    }
  }
});

test('winter plan keeps the evidence and the illustrative flu budget separate from model totals', () => {
  const people65 = 14_821_000;
  const additionalDoses = people65 * 10 / 100;
  const oneSeason = additionalDoses * 20 / 1e6;
  for (const locale of ['', 'en/']) {
    const number = (v, digits = 0) => new Intl.NumberFormat(locale ? 'en-GB' : 'it-IT', {
      minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: 'always'
    }).format(v);
    const pages = ['articoli/riforma-sanitaria.html', 'dashboard/riforma-sanitaria/index.html'];
    const plans = pages.map(path => {
      const page = read(locale + path);
      const parts = page.split('<h3 id="piano-inverno">');
      assert.equal(parts.length, 2);
      assert.ok(page.includes('href="#piano-inverno"'));
      const plan = parts[1].split('<h3')[0];
      for (const target of ['ricoveri-inverno', 'tirocini-inverno', 'domicilio']) {
        assert.ok(plan.includes('href="#' + target + '"') && page.includes('id="' + target + '"'));
      }
      const panels = plan.split('<details>');
      assert.equal(panels.length, 4);
      assert.ok(panels[0].includes(number(49.81,2) + '%'));
      assert.ok(panels[0].includes('articolo-32') && panels[0].includes('2023/14'));
      assert.ok(panels[1].includes('vaccination-multi-model-analysis.pdf'));
      assert.ok(panels[1].includes(number(5.8,1) + '%'));
      assert.ok(panels[2].includes(number(0.62,2)) && panels[2].includes(number(0.46,2)));
      assert.ok(panels[3].includes(number(additionalDoses)) && panels[3].includes(number(oneSeason,1)));
      assert.doesNotMatch(plan, /data-(?:value|quick|bar)=|<input/);
      const sources = page.split('<section id="fonti">')[1];
      for (const [,url] of plan.matchAll(/href="(https:[^"]+)"/g)) {
        assert.ok(sources.includes(url), url);
      }
      return plan.trim();
    });
    assert.equal(plans[0], plans[1]);
  }
});

test('check-up leave and paid cover match the reference scenario in both languages', () => {
  const reference = simulate(model, scenario(model));
  for (const locale of ['', 'en/']) {
    const fmt = (n, digits) => new Intl.NumberFormat(locale ? 'en-GB' : 'it-IT', {
      minimumFractionDigits: digits, maximumFractionDigits: digits
    }).format(n);
    for (const file of ['articoli/riforma-sanitaria.html', 'dashboard/riforma-sanitaria/index.html']) {
      const page = read(locale + file);
      assert.ok(page.includes(locale ? 'half a day of paid leave each year' : 'mezza giornata di permesso retribuito all’anno'));
      assert.doesNotMatch(page, /one paid day a year|one day of paid preventive leave|una giornata retribuita|un giorno all’anno per il check-up/i);
      for (const term of locale
        ? ['one continuous block', 'independent professionals', 'suitably equipped facility', 'Public and private sector employees']
        : ['non frazionabile', 'liberi professionisti', 'struttura idonea', 'dipendenti pubblici e privati']) {
        assert.ok(page.includes(term), term);
      }
      assert.doesNotMatch(page, /permesso sarebbe frazionabile|could split the leave|in un altro giorno|75% of the half day|75% della mezza giornata/i);
      assert.equal(page.split('data-quick="independentUptake"').length, 2);
      for (const [field, digits] of [['independentCheckups', 0], ['workerCheckups', 0], ['additionalCheckups', 0], ['leaveHours8h', 0], ['cover', 2], ['stateCover', 2], ['privateCover', 2], ['timeValue', 1]]) {
        const entries = page.split('data-value="' + field + '"').slice(1);
        assert.ok(entries.length > 0);
        for (const part of entries) assert.equal(part.split('</span>')[0].split('>')[1], fmt(reference[field], digits));
      }
    }
  }
});

test('hospice capacity and hypothetical bed days use distinct national denominators in both languages', () => {
  const csv = 'data/sanita-italia/riforma-sanitaria-hospice-2023-2024.csv';
  const rows = read(csv).trim().split('\n').slice(1).map(line => line.split(',', 6));
  const values = Object.fromEntries(rows.map(([, , , key, value]) => [key, Number(value)]));
  const { residenti, letti, ricoveri, da_ospedale } = values;
  assert.deepEqual([residenti, letti, ricoveri, da_ospedale], [58_971_230, 3_351, 57_652, 33_807]);
  assert.equal(values.quota_da_ospedale, +(100 * da_ospedale / ricoveri).toFixed(1));
  assert.equal(values.durata_da_1_a_7_giorni, +(100 * 24_534 / ricoveri).toFixed(2));
  assert.equal(values.attesa_oltre_7_giorni, 10.94);
  assert.equal(values.letti_per_100000, +(letti * 100_000 / residenti).toFixed(2));
  for (const threshold of [8, 10]) {
    const beds = Math.round(residenti * threshold / 100_000);
    assert.equal(values['posti_a_' + threshold], beds);
    assert.equal(values['differenza_a_' + threshold], beds - letti);
  }
  for (const locale of ['', 'en/']) {
    const fmt = n => new Intl.NumberFormat(locale ? 'en-GB' : 'it-IT', { useGrouping: 'always' }).format(n);
    const sections = ['articoli/riforma-sanitaria.html', 'dashboard/riforma-sanitaria/index.html'].map(path => {
      const page = read(locale + path);
      const parts = page.split('<section class="rs-card rs-plan" id="hospice">');
      assert.equal(parts.length, 2);
      const section = parts[1].split('</section>')[0];
      assert.ok(page.split('<nav class="rs-links"')[1].split('</nav>')[0].includes('href="#hospice"'));
      assert.ok(page.split('id="simulatore">')[1].split('</p>')[0].includes('href="#hospice"'));
      assert.ok(section.includes('href="/' + csv + '"'));
      assert.doesNotMatch(section, /data-(?:value|quick|bar)=|<input/);
      const sources = page.split('<section id="fonti">')[1];
      for (const [,url] of section.matchAll(/href="(https:[^"]+)"/g)) assert.ok(sources.includes(url), url);
      for (const [, , , key, , unit] of rows.filter(r => r[0] !== 'ipotesi')) {
        const label = fmt(values[key]) + (unit === '%' ? '%' : '');
        assert.ok(section.includes(label), label);
      }
      for (const days of [1, 2, 3, 5]) {
        const freed = da_ospedale * days;
        const beds = Math.round(freed / 365);
        assert.equal(values['giornate_recuperate_media_' + days], freed);
        assert.equal(values['letti_equivalenti_media_' + days], beds);
        assert.ok(section.includes('<th scope="row">' + days + '</th><td>' + fmt(freed) + '</td><td>' + fmt(beds) + '</td>'));
      }
      return section;
    });
    assert.equal(sections[0], sections[1]);
  }
});

test('residential fees use the existing insurance scenario, separate from additional RSA capacity', () => {
  const csv = 'data/sanita-italia/riforma-sanitaria-rsa.csv';
  const lines = read(csv).trim().split('\n').slice(1);
  // Only the first two fields are unquoted. Source descriptions can contain commas.
  const v = Object.fromEntries(lines.map(line => {
    const [key, number] = line.split(',', 2);
    return [key, Number(number)];
  }));
  assert.equal(Object.keys(v).length, lines.length);
  const close = (a, b) => assert.ok(Math.abs(a - b) < 0.00001, a + ' != ' + b);
  const x = scenario(model);
  const policy = simulate(model, x);
  const without = simulate(model, {...x, ltcUsers: 0});
  close(v.rimborso, policy.ltcMonthlyBenefit);
  close(v.a_carico_famiglia, policy.ltcPatient);
  close(v.rimborsi / 1e6, policy.ltcClaims);
  close(v.premi_aggiuntivi / 1e6, policy.ltcPremiums);
  close(v.aggiunta_dipendente, policy.ltcEmployeeMonth);
  close(v.aggiunta_autonomo, policy.ltcContribution / 12);
  close(v.premi_meno_rimborsi / 1e6, policy.total - without.total);
  const beds = 425780 * 0.624;
  const by2030 = beds / 14356736 * 58700000 * 0.272;
  close(v.posti_2024, beds);
  close(v.posti_2030, by2030);
  close(v.variazione_posti, by2030 - beds);
  assert.equal(v.posti_scenario, Math.round(v.variazione_posti / 1000) * 1000);
  assert.equal(v.ore_annue, x.hours);
  const roles = [
    ['infermieri', 30, policy.nurseEmployerCost], ['oss', 120, policy.ossEmployerCost],
    ['medici', 6, x.doctorCost], ['fisioterapisti', 12, 50000]
  ];
  let fte = 0, payroll = 0;
  for (const [key, minutes, cost] of roles) {
    const staff = minutes * 30000 * 365 / (60 * x.hours);
    close(v['equivalenti_' + key], staff);
    close(v['spesa_' + key], staff * cost);
    fte += staff;
    payroll += staff * cost;
  }
  close(v.equivalenti_totali, fte);
  close(v.costo_personale, payroll);
  for (const [level, daily] of [['basso', 30], ['centrale', 40], ['alto', 50]]) {
    close(v['gestione_' + level], payroll + 30000 * 365 * daily);
  }
  assert.equal((100 * v.dimissioni_strutture / v.dimissioni_ordinarie_acuti).toFixed(1), '2.2');
  assert.equal(v.trasferimenti, 10000);
  for (const d of [1, 2, 3]) {
    close(v['giornate_' + d], d * v.trasferimenti);
    close(v['letti_' + d], d * v.trasferimenti / 365);
  }
  for (const locale of ['', 'en/']) {
    const fmt = (n, digits = 0) => new Intl.NumberFormat(locale ? 'en-GB' : 'it-IT', {
      maximumFractionDigits: digits, minimumFractionDigits: digits, useGrouping: 'always'
    }).format(n);
    const sections = ['articoli/riforma-sanitaria.html', 'dashboard/riforma-sanitaria/index.html'].map(path => {
      const page = read(locale + path);
      const parts = page.split('<section class="rs-card rs-plan" id="rsa">');
      assert.equal(parts.length, 2);
      const section = parts[1].split('</section>')[0];
      assert.ok(page.split('<nav class="rs-links"')[1].split('</nav>')[0].includes('href="#rsa"'));
      assert.ok(page.split('id="simulatore">')[1].split('</p>')[0].includes('href="#rsa"'));
      assert.ok(section.includes('href="/' + csv + '"'));
      assert.doesNotMatch(section, /data-(?:value|quick|bar)=|<input/);
      const sources = page.split('<section id="fonti">')[1];
      for (const [,url] of section.matchAll(/href="(https:[^"]+)"/g)) assert.ok(sources.includes(url), url);
      for (const target of ['equipe-poliambulatori', 'polizza-residenze', 'ospedali-dimissioni', 'hospice', 'domicilio']) {
        assert.ok(section.includes('href="#' + target + '"') && page.includes('id="' + target + '"'));
      }
      for (const [key, minutes] of roles) {
        assert.ok(section.includes('<td>' + minutes + '</td><td>' + fmt(v['equivalenti_' + key]) + '</td>'));
      }
      for (const label of [fmt(policy.ltcEmployeeMonth, 2), fmt(policy.ltcContribution / 12, 2),
        fmt(v.premi_aggiuntivi / 1e9, 2), fmt(v.equivalenti_totali), fmt(v.giornate_2),
        fmt(v.letti_2), fmt(v.dimissioni_strutture), fmt(v.occupazione_donne_45_64, 1) + '%',
        fmt(v.cura_intensa_donne, 1) + '%', fmt(v.cura_intensa_uomini, 1) + '%',
        ...['basso','centrale','alto'].map(k => fmt(v['gestione_' + k] / 1e9, 2))]) {
        assert.ok(section.includes(label), label);
      }
      return section;
    });
    assert.equal(sections[0], sections[1]);
  }
});
