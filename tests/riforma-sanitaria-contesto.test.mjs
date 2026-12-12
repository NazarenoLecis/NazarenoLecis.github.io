import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const readData = name => JSON.parse(read('data/sanita-italia/' + name + '.json'));
const evidence = readData('riforma-sanitaria-evidenze-v1');
const access = readData('riforma-sanitaria-accesso-v1');
const health = readData('health-system');
const ssn = read('dashboard/sanita-italia/index.html');
const topics = ['sedi', 'attese', 'infermieri', 'domicilio', 'inverno', 'spesa'];
const sites = evidence.community.find(r => r.geo === 'Italia');
const costs = Object.fromEntries(health.rows
  .filter(r => r.metric === 'financing_composition' && r.geo === 'IT' && r.year === 2025 && r.function === 'TOT_HC')
  .map(r => [r.financing, r.value]));
const weeks = read('data/sanita-italia/riforma-sanitaria-ricoveri-respiratori-2025-26.csv')
  .trim().split('\n').slice(1).map(row => row.split(','));
const weekly = season => {
  const values = weeks.filter(row => row[4] === season);
  return values.reduce((n, row) => n + Number(row[6]), 0) / values.length;
};

for (const lang of ['it', 'en']) {
  const prefix = lang === 'en' ? 'en/' : '';
  const page = read(prefix + 'dashboard/riforma-sanitaria/index.html');
  const overview = page.split('id="contesto"')[1].split('id="simulatore"')[0];
  const format = (v, places=0) => v.toLocaleString(lang === 'it' ? 'it-IT' : 'en-GB',
    {useGrouping:'always', minimumFractionDigits:places, maximumFractionDigits:places});
  const detail = key => overview.split('id="dati-' + key + '"')[1].split('</section>')[0];

  test(lang + ' — observed indicators precede the simulator and point both ways', () => {
    assert.ok(page.indexOf('id="contesto"') < page.indexOf('id="simulatore"'));
    assert.doesNotMatch(overview, /data-(?:do|quick|value|bar|reach)=/);
    const ids = [...page.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual([...overview.matchAll(/id="dati-([^"]+)"/g)].map(m => m[1]), topics);
    for (const [,anchor] of overview.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(anchor),anchor);
    for (const key of topics) {
      const card = detail(key);
      const chart = new URL(card.match(/class="sc-data" href="([^"]+)"/)[1].replaceAll('&amp;', '&'), 'https://www.nazarenolecis.com');
      assert.equal(chart.pathname, '/dashboard/sanita-italia/');
      assert.equal(chart.searchParams.get('lang'),lang);
      assert.equal(chart.hash,'#ssn-' + key);
      const landing = ssn.split('id="ssn-' + key + '"')[1].split('</aside>')[0];
      assert.ok(landing.includes('/' + prefix + 'dashboard/riforma-sanitaria/?lang=' + lang + '#dati-' + key));
      assert.ok(card.includes('class="sc-cta" href="#'));
      assert.ok(card.includes('class="sc-credit"><a href="https://'));
      if (key === 'sedi') assert.equal(chart.searchParams.get('hs_community_year'),evidence.period.slice(0,4));
      if (key === 'attese') assert.equal(chart.searchParams.get('waitingMetric'),'within_target_percent');
      if (key === 'infermieri') assert.equal(chart.searchParams.get('hs_workforce_metric'),'workforce_NRS_PRACT');
      if (key === 'spesa') assert.equal(chart.searchParams.get('hs_financing_year'),'2025');
    }
  });

  test(lang + ' — national counts, complements and denominators agree with both dashboards', () => {
    assert.equal(sites.any,access.dm77.sites);
    for (const n of [sites.full,sites.any-sites.full,sites.planned-sites.any])
      assert.ok(detail('sedi').includes('<b>' + format(n) + '</b>'));
    assert.ok(overview.includes('<b>' + format(sites.planned-sites.full) + '</b>'));
    assert.ok(detail('sedi').includes(access.dm77.percent.shared_calendar + '%'));
    for (const series of Object.values(evidence.waiting)) {
      for (const year of [2025,2026]) assert.ok(detail('attese').includes(format(100-series[year],1) + '%'));
    }
    const nurses = health.rows.filter(r => r.geo === 'IT' && r.metric === 'workforce_NRS_PRACT');
    for (const [year, value] of Object.entries(evidence.nurses)) {
      assert.ok(Math.abs(nurses.find(r => r.year === Number(year)).value - value) < 1e-10);
      assert.ok(detail('infermieri').includes('<b>' + format(value,2) + '</b>'));
    }
    for (const count of Object.values(evidence.home65)) assert.ok(ssn.includes('<b>' + format(count) + '</b>'));
    for (const season of ['autunno','inverno','primavera'])
      assert.ok(detail('inverno').includes('<b>' + format(weekly(season)) + '</b>'));
    assert.ok(overview.includes('+' + format(100*(weekly('inverno')/weekly('autunno')-1),1) + '%'));
    assert.ok(detail('spesa').includes(format(100*costs.HF3/costs.TOT_HF,1) + '%'));
    for (const key of ['HF1','HF2','HF3','TOT_HF'])
      assert.ok(detail('spesa').includes(format(costs[key]/1000,1)));
  });
}

test('chart and return links keep their territory across dashboard translation refreshes', () => {
  const languageScript = read('assets/lang.js');
  const links = [...ssn.matchAll(/<a class="sc-ssn-link" href="([^"]+)" data-local-href>/g)];
  assert.equal(links.length, 12);
  for (const language of ['it','en']) {
    const location = new URL('https://www.nazarenolecis.com/dashboard/sanita-italia/?lang=' + language + '&hs_community_geo=Sardegna#ssn-sedi');
    const href = links.find(([,value]) => value.endsWith('?lang=' + language + '#dati-sedi'))[1];
    const url = new URL(href, location);
    url.searchParams.set('territorio','Sardegna');
    const link = {dataset:{}, hasAttribute:key => key === 'data-local-href',
      getAttribute:() => url.href, setAttribute:(_, value) => { url.href = new URL(value,location).href; }};
    const document = { readyState:'loading', documentElement:{lang:language}, addEventListener(){},
      querySelectorAll:selector => selector === 'a[href]' ? [link] : [] };
    const window = { location };
    runInNewContext(languageScript, {window,document,URL,URLSearchParams});
    window.SiteLanguage.refresh();
    assert.equal(url.searchParams.get('territorio'),'Sardegna');
    assert.equal(url.hash,'#dati-sedi');
    assert.equal(url.searchParams.get('lang'),language);
  }
});
