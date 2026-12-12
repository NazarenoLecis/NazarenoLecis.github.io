import { scenario, simulate } from './riforma-sanitaria-model.js?v=20261212-8';

const root = document.querySelector('.rs');
const lang = document.documentElement.lang === 'en' ? 'en' : 'it';
const t = (it, en) => lang === 'it' ? it : en;
const formatters = [0, 1, 2].map(digits => new Intl.NumberFormat(t('it-IT', 'en-GB'), {
  minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: 'always'
}));
const fmt = (n, digits = 1) => formatters[digits].format(n);
const fmtValue = (n, type) => type === 'hoursM' ? fmt(n / 1e6, 2) : type === 'bn' ? fmt(n / 1000, 2)
  : type === 'rate' ? fmt(n, Math.abs(n - Math.round(n)) < .005 ? 0 : 2)
  : fmt(n, type === 'n' ? 0 : type === 'euro' ? 2 : 1);
const groups = {
  network: t('Personale, ambulatori e ospedali', 'Staff, clinics and hospitals'),
  home: t('Cure palliative e domicilio', 'Palliative and home care'),
  skills: t('Specializzazioni, formazione e salute mentale', 'Specialties, training and mental health'),
  placements: t('Tirocini di Infermieristica e OSS', 'Nursing and care assistant placements'),
  care: t('Liste di attesa, digitale e prevenzione', 'Waiting lists, digital tools and prevention'),
  insurance: t('Assicurazione integrativa', 'Supplementary insurance'),
  savings: t('Risparmi di cassa', 'Cash savings'),
  setup: t('Investimenti e avvio', 'Investment and setup')
};
const key = 'sanita-italia/riforma-sanitaria-v8.json';
const storageKey = 'rs:2026-12-12.8';
const all = selector => [...root.querySelectorAll(selector)];
const form = root.querySelector('#rs-fields');
const status = root.querySelector('#rs-status');

function validate(data) {
  if (!data.assumptions?.staffCostBasis || data.version !== '2026-12-12.8' || Object.keys(data.parameters).length !== 105) return false;
  const inputs = Object.values(data.parameters);
  if (!inputs.every(p => Object.hasOwn(groups, p.group) && p[lang]?.length === 2 &&
      p.values.length === 3 && p.values.every(n => Number.isFinite(n) && n >= p.min && n <= p.max))) return false;
  const r = simulate(data, scenario(data));
  return Object.values(r).every(Number.isFinite) && Math.abs(r.budget - 15968.560239) < 0.00001
    && Math.abs(r.total - 16574.913541) < 0.00001 && Math.abs(r.start - 5537.108682) < .00001
    && data.assumptions.preventiveLeaveDays === 0.5 && r.leaveHours8h === 4 && Math.abs(r.cover - 95.24) < .00001
    && r.workerCheckups === 12181500 && Math.abs(r.prevention - 438.534) < .00001
    && r.placementShare === 50 && r.nursingRate === 9.06 && r.ossRate === 7.37
    && Math.abs(r.placementNet - 353.175) < .00001 && Math.abs(r.placementSetup - 979.313682) < .00001
    && r.served === 900000 && r.ossWork === 216000000 && r.converted === 0 && r.ltcClaims === 3600;
}

async function loadData() {
  status.textContent = t('Caricamento del simulatore…', 'Loading the simulator…');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  async function read(url) {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
    if (!response.ok) throw new Error('Article dataset unavailable');
    const data = await response.json();
    if (!validate(data)) throw new Error('Unexpected article dataset');
    return data;
  }

  // The local version is deployed with the interface. Use the mirror if slow.
  let startFallback;
  const fallback = new Promise(resolve => { startFallback = resolve; });
  const timer = setTimeout(startFallback, 1500);
  const primary = read(new URL('../data/' + key, import.meta.url));
  primary.catch(() => startFallback());
  try {
    return await Promise.any([
      primary,
      fallback.then(() => read('https://data.nazarenolecis.com/' + key))
    ]);
  } finally {
    clearTimeout(timer);
    clearTimeout(timeout);
    controller.abort();
  }
}

function element(tag, label) {
  const node = document.createElement(tag);
  if (label != null) node.textContent = label;
  return node;
}

function controls(data) {
  const fields = {};
  for (const [group, heading] of Object.entries(groups)) {
    const section = element('details');
    const container = element('div');
    container.className = 'rs-field-grid';
    for (const [id, spec] of Object.entries(data.parameters)) {
      if (spec.group !== group) continue;
      const label = element('label', spec[lang][0]);
      const input = element('input');
      Object.assign(input, { name: id, type: 'number', min: spec.min, max: spec.max, step: spec.step, required: true });
      fields[id] = input;
      label.append(element('small', spec[lang][1]), input);
      container.append(label);
    }
    section.append(element('summary', heading), container);
    form.append(section);
  }
  return fields;
}

function download(data, values, result) {
  const csv = [[t('Sezione','Section'), t('Voce','Item'), t('Valore','Value'), t('Unità','Unit')]];
  const number = n => String(+n.toFixed(5)).replace('.', t(',', '.'));
  for (const [id, field] of Object.entries(data.parameters)) {
    csv.push([groups[field.group], field[lang][0], number(values[id]), field[lang][1]]);
  }
  for (const table of all('.rs-ledger')) {
    const title = table.parentNode.querySelector('summary').textContent;
    for (const row of table.rows) {
      const field = row.querySelector('[data-value]').dataset.value;
      csv.push([title, row.cells[0].textContent, number(result[field]), t('milioni di euro','EUR million')]);
    }
  }
  for (const rise of [10, 15, 20]) {
    const z = simulate(data, { ...values, payRise: rise });
    ['services', 'budget', 'total'].forEach((id, i) => csv.push([
      t('Aumento ', 'Pay rise ') + rise + '%',
      root.querySelector('[data-raise]').closest('table').rows[0].cells[i + 1].textContent.replace('¹',''),
      number(z[id]), t('milioni di euro annui', 'EUR million/year')
    ]));
  }
  const hourUnit = t('€ lordi per ora', 'gross €/hour');
  const monthUnit = t('€ lordi nel mese di esempio', 'gross € in example month');
  const courseUnit = t('€ lordi per corso', 'gross € for full course');
  for (const share of [50, 60]) {
    const group = t('Tirocini al ', 'Placements at ') + share + '%';
    for (const [prefix, profile] of [['nursing', t('Infermieristica','Nursing')], ['oss', t('OSS','Care assistant')]]) {
      for (const [suffix, unit] of [['Rate', hourUnit], ['Month', monthUnit], ['Grant', courseUnit]]) {
        csv.push([group, profile, number(result[prefix + suffix + share]), unit]);
      }
    }
    csv.push([group, t('Corsi ordinari', 'Ordinary courses'), number(result['placementGross' + share]), t('milioni di € annui','€ million/year')],
      [group, t('Posti aggiuntivi', 'Additional places'), number(result['placementSetup' + share]), t('milioni di € sul piano','€ million over rollout')]);
  }
  csv.push([groups.network, t('Infermieri', 'Nurses'), number(result.nurses), 'FTE'],
    [groups.network, t('OSS', 'Care assistants'), number(result.assistants), 'FTE']);
  for (const [id, label, unit] of [
    ['nursingFullHourly', t('Infermiere, lordo orario di riferimento','Nurse, reference gross pay'), hourUnit],
    ['ossFullHourly', t('OSS, lordo orario di riferimento','Care assistant, reference gross pay'), hourUnit],
    ['nursingRate', t('Infermieristica, indennità oraria','Nursing, placement allowance'), hourUnit],
    ['ossRate', t('OSS, indennità oraria','Care assistant, placement allowance'), hourUnit],
    ['nursingMonthHours', t('Infermieristica, ore nel mese di esempio','Nursing, hours in example month'), 'h'],
    ['ossMonthHours', t('OSS, ore nel mese di esempio','Care assistant, hours in example month'), 'h'],
    ['nursingMonth', t('Infermieristica, indennità mensile','Nursing, amount for example month'), monthUnit],
    ['ossMonth', t('OSS, indennità mensile','Care assistant, amount for example month'), monthUnit],
    ['nursingGrant', t('Indennità per studente di Infermieristica','Placement allowance per nursing student'), t('€ per triennio','€ per degree')],
    ['ossGrant', t('Indennità per allievo OSS','Placement allowance per care assistant trainee'), t('€ per corso','€ per course')],
    ['nursingOrdinary', t('Indennità lorde, corsi ordinari di Infermieristica','Gross allowances, ordinary nursing intake'), t('milioni di € annui','€ million/year')],
    ['ossOrdinary', t('Indennità lorde, corsi ordinari OSS','Gross allowances, ordinary care assistant intake'), t('milioni di € annui','€ million/year')],
    ['placementGross', t('Indennità ordinarie prima delle coperture','Ordinary allowances before existing funding'), t('milioni di € annui','€ million/year')],
    ['placementBudget', t('Spesa pubblica aggiuntiva per i tirocini ordinari','Additional public spending on ordinary placements'), t('milioni di € annui','€ million/year')],
    ['placementOffset', t('Indennità ordinarie già coperte','Existing funding applied to ordinary placements'), t('milioni di € annui','€ million/year')],
    ['nursingRollout', t('Indennità, posti aggiuntivi di Infermieristica','Allowances for extra nursing places'), t('milioni di € sul piano','€ million over rollout')],
    ['ossRollout', t('Indennità, posti aggiuntivi OSS','Allowances for extra care assistant places'), t('milioni di € sul piano','€ million over rollout')],
    ['recognisedUsed', t('Infermieri assunti con qualifica estera riconosciuta','Nurses hired with recognised overseas qualifications'), t('persone','people')],
    ['fewerEntrants', t('Iscrizioni iniziali in meno grazie a questi assunti','Fewer initial degree entrants due to these hires'), t('iscritti','entrants')],
    ['reviewsUsed', t('Controlli interessati','Eligible reviews selected'), t('controlli/anno','reviews/year')],
    ['recordsHours', t('Tempo infermieristico recuperato nella documentazione','Nurse time recovered on records'), 'h'],
    ['aideHours', t('Ore lavorate dagli assistenti infermieri','Nursing assistant hours'), 'h'],
    ['supervisionHours', t('Ore infermieristiche aggiuntive per la supervisione','Additional nursing supervision'), 'h'],
    ['netNurseHours', t('Ore infermieristiche recuperate al netto della supervisione','Net nursing time recovered'), 'h'],
    ['rosterHours', t('Riduzione delle ore infermieristiche da assumere','Reduction in additional nursing hours to recruit'), 'h'],
    ['patientHours', t('Tempo infermieristico in più per i pazienti','Extra nurse time with patients'), 'h'],
    ['aideFte', t('Assistenti infermieri necessari','Nursing assistants required'), 'FTE'],
    ['aideEmployerCost', t('Assistente infermiere, costo aziendale dopo l’aumento','Nursing assistant, employer cost after pay rise'), t('euro annui a tempo pieno','EUR/year per full-time post')],
    ['ossEmployerCost', t('OSS, costo aziendale dopo l’aumento','Care assistant, employer cost after pay rise'), t('euro annui a tempo pieno','EUR/year per full-time post')],
    ['nurseEmployerCost', t('Infermiere, costo aziendale dopo l’aumento','Nurse, employer cost after pay rise'), t('euro annui a tempo pieno','EUR/year per full-time post')],
    ['ossHour', t('OSS, costo aziendale per ora','Care assistant, hourly employer cost'), t('euro/ora','EUR/hour')],
    ['nurseHour', t('Infermiere, costo aziendale per ora','Nurse, hourly employer cost'), t('euro/ora','EUR/hour')],
    ['employeesOnLeave', t('Dipendenti che usano il permesso','Employees taking leave'), t('persone','people')],
    ['independentCheckups', t('Indipendenti che fanno il check-up, inclusi i liberi professionisti','Self-employed participants, including independent professionals'), t('persone','people')],
    ['workerCheckups', t('Occupati che fanno il check-up','Workers attending check-ups'), t('persone','people')],
    ['additionalCheckups', t('Occupati con esami aggiuntivi','Workers receiving additional tests'), t('persone','people')],
    ['leaveHours8h', t('Permesso in un unico blocco su un turno di 8 ore','Uninterrupted leave on an 8-hour shift'), t('ore','hours')],
    ['cover', t('Sostituzioni totali per il check-up','Total paid cover for check-ups'), t('milioni di euro','EUR million')],
    ['timeValue', t('Valore delle ore di permesso','Value of leave taken'), t('milioni di euro','EUR million')],
    ['ltcGapBefore', t('Somma mancante con 1.200 € disponibili, prima della polizza','Shortfall with €1,200 available, before insurance'), t('euro al mese','EUR/month')],
    ['ltcGapAfter', t('Somma mancante con 1.200 € disponibili, dopo la polizza','Shortfall with €1,200 available, after insurance'), t('euro al mese','EUR/month')],
    ['ltcMonthlyBenefit', t('Rimborso sulla retta','Residential fee reimbursement'), t('euro al mese','EUR/month')],
    ['ltcPatient', t('Retta residua a carico della famiglia','Remaining residential fee'), t('euro al mese','EUR/month')],
    ['ltcHouseholdYear', t('Retta residua nell’anno','Residential fee left over the year'), t('euro annui','EUR/year')],
    ['ltcEmployeeMonth', t('Aumento per dipendente per le rette','Employee increase for residential care'), t('euro al mese','EUR/month')],
    ['employeeWithout', t('Dipendente senza copertura residenziale','Employee without residential cover'), t('euro al mese','EUR/month')],
    ['served', t('Persone raggiunte','People reached'), t('persone','people')],
    ['nursingRecipients', t('Di cui con visite infermieristiche','Of whom also receiving nursing care'), t('persone','people')],
    ['ossContact', t('Assistenza diretta OSS','Direct personal care'), 'h'],
    ['ossTravel', t('Spostamenti OSS','Care assistant travel'), 'h'],
    ['ossWork', t('Lavoro OSS a casa con viaggi','Care assistant hours including travel'), 'h'],
    ['nurseContact', t('Assistenza infermieristica diretta','Direct nursing care'), 'h'],
    ['nurseTravel', t('Spostamenti infermieri','Nurse travel'), 'h'],
    ['nurseWork', t('Visite infermieristiche con viaggi','Nursing visits including travel'), 'h'],
    ['palWork', t('Ore infermieristiche palliative aggiuntive','Additional palliative nursing'), 'h'],
    ['nurseTotalHours', t('Ore infermieri, intero piano','Nurse hours across the plan'), 'h'],
    ['ossTotalHours', t('Ore OSS, intero piano','Care assistant hours across the plan'), 'h'],
    ['overlap', t('Assistiti con indennità aderenti','Participating allowance recipients'), t('persone','people')],
    ['concurrentMonths', t('Mesi di sovrapposizione applicati','Months of overlap applied'), t('mesi','months')],
    ['perFamily', t('Minore trasferimento annuo per aderente','Annual reduction in cash per participant'), 'EUR'],
    ['intensiveFte', t('OSS per le ore quotidiane','Care assistants for daily support'), 'FTE'],
    ['additional', t('Infermieri aggiuntivi per cure palliative','Additional palliative care nurses'), 'FTE'],
    ['employeeMonth', t('Premio dipendente','Employee premium'), t('euro al mese','EUR/month')],
    ['employerMonth', t('Premio datore','Employer premium'), t('euro al mese','EUR/month')],
    ['contribution', t('Premio autonomo','Self-employed premium'), t('euro annui','EUR/year')],
    ['ant', t('Confronto con ANT, escluso dal totale','ANT benchmark, excluded from total'), t('milioni di euro','EUR million')]
  ]) csv.push([t('Altri risultati','Other results'), label, number(result[id]), unit]);
  for (const [prefix, role] of [['nurse', t('Infermieri','Nurses')], ['oss', t('OSS','Care assistants')],
      ['specialist', t('Infermieri da specializzare','Nurses taking specialist training')]]) {
    for (const [suffix, description, unit] of [
      ['Hires', t('Persone da assumere','New hires'), t('persone','people')],
      ['Gap', t('Qualificati da formare','New qualifications needed'), t('persone','people')],
      ['Intake', t('Iscrizioni complessive','Total entrants'), t('iscritti','entrants')],
      ['Cohorts', t('Coorti utili','Intake years'), t('anni','years')],
      ['Annual', t('Posti per coorte, arrotondati','Places per intake, rounded up'), t('posti','places')],
      ['Training', t('Formazione iniziale','Initial training'), t('milioni di euro','EUR million')]
    ]) {
      const n = result[prefix + suffix];
      if (Number.isFinite(n)) csv.push([role, description, number(n), unit]);
    }
  }
  csv.push([t('Riferimenti', 'Sources'), 'INPS 2026', number(data.observed.monthlyAllowance2026), t('euro al mese','EUR/month')],
    [t('Riferimenti', 'Sources'), 'Istat EHIS 2019', number(data.observed.unmetSelfCare65_2019), t('persone','people')]);
  const text = csv.map(row => row.map(cell => '"' + cell.replaceAll('"', '""') + '"').join(t(';', ','))).join('\r\n');
  const link = element('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff' + text], {type:'text/csv;charset=utf-8'}));
  link.download = 'riforma-sanitaria-' + lang + '.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

function init(data) {
  const header = document.querySelector('.site-header');
  if (header && 'ResizeObserver' in window) {
    new ResizeObserver(() => {
      root.style.setProperty('--offset', (header.offsetHeight + 14) + 'px');
    }).observe(header);
  }
  const fields = controls(data);
  const sliders = all('[data-quick]');
  const outputs = all('[data-value]');
  const bars = all('[data-bar]');
  const rows = all('[data-raise]');
  const buttons = all('[data-do]');
  const error = root.querySelector('#rs-error');
  const exportButton = root.querySelector('[data-do="csv"]');
  const reference = scenario(data);
  const referenceBudget = simulate(data, reference).budget;
  const difference = root.querySelector('[data-difference]');
  let values = { ...reference };
  let result;
  // Carry the current selection across the site's native IT / EN page switch.
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    sessionStorage.removeItem(storageKey);
    if (saved && saved.lang === lang && Date.now() - saved.time < 30000) {
      for (const [id, s] of Object.entries(data.parameters)) {
        const n = saved.values[id];
        if (Number.isFinite(n) && n >= s.min && n <= s.max) values[id] = n;
      }
    }
  } catch { /* Storage is optional. */ }

  function render() {
    const invalid = Object.values(fields).find(f => !f.validity.valid);
    exportButton.disabled = !!invalid;
    error.textContent = invalid ? t('Correggi il valore evidenziato. I risultati restano quelli dell’ultima selezione valida.',
      'Correct the highlighted value. Results still reflect the last valid selection.') : '';
    if (invalid) return;
    values = Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.valueAsNumber]));
    result = simulate(data, values);
    if (difference) {
      const delta = result.budget - referenceBudget;
      const amount = fmt(Math.abs(delta));
      const sign = Math.abs(delta) < .05 ? '' : delta < 0 ? '−' : '+';
      difference.textContent = sign + t(amount + ' mln €', '€' + amount + 'm');
    }
    for (const node of outputs) {
      node.textContent = fmtValue(result[node.dataset.value], node.dataset.format);
    }
    for (const slider of sliders) {
      const n = values[slider.dataset.quick];
      // Direct entries can be more precise or higher than the quick slider's usual range.
      slider.min = Math.min(+slider.dataset.min, n);
      slider.max = Math.max(+slider.dataset.max, n);
      slider.step = Number.isInteger((n - +slider.min) / +slider.dataset.step) ? slider.dataset.step : '0.01';
      slider.value = n;
      slider.previousElementSibling.textContent = fmt(n, Number.isInteger(n) ? 0 : 2);
    }
    const maximumHome = simulate(data, { ...values, coverage: 100 }).allHome;
    for (const row of all('[data-reach]')) {
      const rate = +row.dataset.reach;
      const at = simulate(data, { ...values, coverage: rate });
      row.querySelector('i').style.width = (100 * at.allHome / Math.max(.0000001, maximumHome)) + '%';
      row.querySelector('b').textContent = fmt(at.allHome / 1000, 2);
      row.classList.toggle('rs-picked', values.coverage === rate);
    }
    const sums = bars.map(b => b.dataset.bar.split(' ').reduce((sum, id) => sum + result[id], 0));
    const max = Math.max(1, ...sums);
    bars.forEach((b, i) => {
      b.querySelector('b').textContent = fmt(sums[i]);
      b.querySelector('i').style.width = (100 * sums[i] / max) + '%';
    });
    for (const row of rows) {
      const rise = +row.dataset.raise;
      const z = simulate(data, { ...values, payRise: rise });
      ['services','budget','total'].forEach((id, i) => row.cells[i + 1].textContent = fmt(z[id] / 1000, 2));
      row.classList.toggle('rs-picked', rise === values.payRise);
    }
    const active = data.scenarios.findIndex((_, i) =>
      Object.entries(data.parameters).every(([id, field]) => field.values[i] === values[id]));
    let label = t('Scenario personalizzato', 'Custom scenario');
    buttons.forEach(b => {
      if (b.dataset.do === 'placement50' || b.dataset.do === 'placement60') {
        b.setAttribute('aria-pressed', String(b.dataset.do === 'placement' + values.placementShare));
        return;
      }
      if (!/^[0-2]$/.test(b.dataset.do)) return;
      const selected = active === +b.dataset.do;
      if (b.closest('.rs-main')) {
        b.setAttribute('aria-pressed', String(selected));
        if (selected) label = b.textContent;
      }
    });
    root.querySelector('[data-state]').textContent = label;
    if (result.savings > result.services) {
      error.textContent = t('I risparmi superano il costo dei servizi. Controlla volumi e costi evitabili.',
        'Savings exceed service costs. Check the volumes and avoidable costs.');
    } else if (result.shared + 1e-6 < values.palNurses * values.shared / 100) {
      error.textContent = t('La sovrapposizione è limitata alle ore domiciliari disponibili.',
        'Overlap is capped at the available home nursing hours.');
    }
  }

  function set(changes) {
    for (const [k, v] of Object.entries(changes)) fields[k].value = v;
    render();
  }
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', render);
  for (const s of sliders) {
    Object.assign(s.dataset, { min: s.min, max: s.max, step: s.step });
    s.addEventListener('input', () => set({ [s.dataset.quick]: s.valueAsNumber }));
  }
  buttons.forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.do;
    if (k === 'csv') download(data, values, result);
    else if (k === 'placement50') set({ placementShare: 50 });
    else if (k === 'placement60') set({ placementShare: 60 });
    else if (k === 'recognitionExample') set({ recognisedNurses: 1000 });
    else if (k === 'reviewExample') set({ reviewCases: 100000, digitalMinutes: 3, aideMinutes: 4, supervisionMinutes: 1, rosterShare: 50 });
    else if (k === 'resetReviews') set({ reviewCases: 0, digitalMinutes: 0, aideMinutes: 0, supervisionMinutes: 1, rosterShare: 0 });
    else if (k === 'savings') set(data.savingsExample);
    else if (k === 'zero') set({ bedDays: 0, edVisits: 0, duplicates: 0, extraHours: 0 });
    else if (k === 'staffFull') set({ staffed: 1283 });
    else if (k === 'staffAll') set({ staffed: data.observed.plannedClinics });
    else if (k === 'nohome') set({ coverage: 0 });
    else if (k === 'fullhome') set({ coverage: 100 });
    else if (k === 'halfhome') set({ coverage: 50 });
    else if (k === 'noltc') set({ ltcUsers: 0 });
    else if (k === 'ltc') set({ ltcUsers: reference.ltcUsers, ltcMonths: 12, ltcFee: 2000, ltcCap: 2000, refund: 75 });
    else if (k === 'ltchigh') set({ ltcUsers: reference.ltcUsers, ltcMonths: 12, ltcFee: 3000, ltcCap: 2000, refund: 75 });
    else if (k === 'convert') set({ redirect: 20 });
    else if (k === 'cash') set({ redirect: 0 });
    else if (k === 'home') set(Object.fromEntries(Object.entries(reference)
      .filter(([id]) => data.parameters[id].group === 'home')));
    else set(scenario(data, +k));
  }));
  document.addEventListener('click', e => {
    const switchingPage = e.target.closest('[data-reform-link]');
    const target = switchingPage ? lang : e.target.closest('.language-switch button')?.dataset.lang;
    if (!target || (!switchingPage && target === lang)) return;
    try { sessionStorage.setItem(storageKey, JSON.stringify({values, lang: target, time: Date.now()})); } catch {}
  }, true);
  set(values);
  status.hidden = true;
  root.classList.add('rs-loaded');
}

loadData().then(init).catch(() => {
  status.textContent = t('Simulatore non disponibile. Restano visibili i risultati dello scenario intermedio.',
    'The simulator is unavailable. The reference case is still shown.');
  const retry = element('button', t('Riprova', 'Retry'));
  retry.type = 'button';
  retry.addEventListener('click', () => window.location.reload());
  status.append(' ', retry);
});
