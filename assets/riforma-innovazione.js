import { formatted, resultsHTML, projectionCSV } from './riforma-innovazione-model.js?v=20261208-1';

import { careHTML, careCSV } from './riforma-tecnologie-model.js?v=20261208-1';

function mount(root, care) {
  if (!root) return;
  // Published with the page for instant rendering even if the data host is unavailable.
  const data = JSON.parse(root.querySelector(care ? '[data-tx-data]' : '[data-rx-data]').textContent);
  const lang = document.documentElement.lang === 'it' ? 'it' : 'en';
  const fmt = formatted(lang);
  const key = (care ? 'rs:pathway:' : 'rs:innovation:') + data.version;
  const settings = root.querySelector(care ? '.tx-controls' : '.rx-controls');
  const results = root.querySelector(care ? '.tx-results' : '.rx-results');
  const fields = [...settings.querySelectorAll('input, select')];
  const defaults = care ? data.example : { basket: data.scenario.defaultBasket, ...data.scenario.rates };
  const presets = care ? {
    ageing: {...defaults, gdp:0, pharmaGrowth:0},
    demand: {...defaults, need:15, exams:3},
    shifts: {...defaults, need:15, exams:3, capacity:6000},
    reset: defaults
  } : {
    slow: {gdp: 0, cost: 2, volume: 0},
    equal: {gdp: 2, cost: 2, volume: 0},
    uptake: {gdp: 1, cost: -1, volume: 3},
    reset: defaults
  };
  let values;
  function refresh() {
    values = {};
    for (const field of fields) {
      if (field.type === 'range') {
        values[field.name] = field.valueAsNumber;
        field.previousElementSibling.textContent = fmt(field.valueAsNumber, +(field.dataset.digits ?? 1)) + (field.dataset.unit ?? '%');
      } else {
        values.basket = field.value;
      }
    }
    for (const b of root.querySelectorAll('button[aria-pressed]')) {
      const match = Object.entries(presets[b.dataset.txPreset ?? b.dataset.rxPreset]).every(([k,v]) => (values[k] ?? defaults[k]) === v);
      b.setAttribute('aria-pressed', String(match));
    }
    results.innerHTML = (care ? careHTML : resultsHTML)(data, values, lang);
  }
  function apply(next) {
    for (const el of fields) {
      if (!Object.hasOwn(next,el.name)) continue;
      const n = next[el.name];
      if (el.name === 'basket' ? typeof n === 'string' && Object.hasOwn(data.baskets,n)
        : Number.isFinite(n) && n >= +el.min && n <= +el.max) el.value = n;
    }
    refresh();
  }
  settings.addEventListener('input',refresh);
  settings.querySelector('select')?.addEventListener('change',refresh);
  for (const btn of root.querySelectorAll('[data-rx-preset], [data-tx-preset]')) {
    btn.addEventListener('click', () => apply(presets[btn.dataset.txPreset ?? btn.dataset.rxPreset]));
  }
  root.querySelector('[data-rx-download], [data-tx-download]').addEventListener('click', () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([(care ? careCSV : projectionCSV)(data, values, lang)], {type:'text/csv;charset=utf-8'}));
    link.download = 'sanita-2050-' + (care ? 'tecnologie' : values.basket) + '-' + lang + '.csv';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1500);
  });

  // Preserve the reader's assumptions across article/dashboard and language switches.
  document.addEventListener('click', e => {
    const target = e.target.closest('[data-reform-link]') ? lang : e.target.closest('.language-switch button')?.dataset.lang;
    if (!target) return;
    try {
      sessionStorage.setItem(key, JSON.stringify({values, lang: target, at: Date.now()}));
    } catch { /* Optional, as in the main calculator. */ }
  }, true);
  let initial = defaults;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    sessionStorage.removeItem(key);
    if (saved?.lang === lang && saved.values && Date.now() - saved.at < 30000) initial = {...defaults, ...saved.values};
  } catch { /* Inputs work without storage. */ }
  apply(initial);
  root.classList.add(care ? 'tx-ready' : 'rx-ready');
}


mount(document.querySelector('#tecnologie-2050'), true);
mount(document.querySelector('#frontiera-2050'), false);
