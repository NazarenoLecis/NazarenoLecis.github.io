import { formatted } from './riforma-innovazione-model.js?v=20261208-1';

// Two snapshots of a hypothetical care pathway. Official spending and disease
// projections are context, never multipliers on all medicines or on the SSN.
export function pathway(data, changes = {}) {
  const {series, example: base} = data;
  return [2025, 2050].map(year => {
    const p = year === 2025 ? base : {...base, ...changes};
    const growth = rate => (1 + rate / 100) ** (year - 2025);
    const residents = Math.round(series.residentsM[year] * 1e6);
    const older = Math.round(residents * series.age65Pct[year] / 100);
    const byAge = ((residents - older) * p.under65 + older * p.from65) / 100;
    const patients = Math.round(byAge * (1 + p.need / 100));
    const scans = Math.round(patients * p.exams);
    const machines = Math.ceil(scans / p.capacity);
    const hours = scans * p.minutes / 60;
    const installed = p.unit * growth(p.machineGrowth);
    const stockM = machines * installed / 1e6;
    const renewalM = stockM / p.life;
    const maintenanceM = machines * p.upkeep / 1e6;
    const labourM = hours * p.hourly / 1e6;
    const suppliesM = scans * p.materials / 1e6;
    const diagnosticsM = renewalM + maintenanceM + labourM + suppliesM;
    const drugsM = patients * p.medicine * growth(p.pharmaGrowth) / 1e6;
    const totalM = drugsM + diagnosticsM;
    const gdpM = series.gdpM[2025] * growth(p.gdp) * residents / (series.residentsM[2025] * 1e6);
    return {year, residents, older, patients, scans, machines, hours, installed, stockM,
      renewalM, maintenanceM, labourM, suppliesM, diagnosticsM, drugsM, totalM, gdpM,
      eurosPer10k: 10000 * totalM / gdpM};
  });
}

function measures(lang) {
  const t = (a,b) => lang === 'it' ? a : b;
  return [
    ['patients', t('Pazienti','Patients'), 0],
    ['scans', t('Esami','Scans'), 0],
    ['machines', t('Macchine equivalenti','Equivalent machines'), 0],
    ['hours', t('Ore di lavoro','Staff hours'), 0],
    ['renewalM', t('Rinnovo macchine','Machine renewal'), 1],
    ['maintenanceM', t('Manutenzione e software','Maintenance and software'), 1],
    ['labourM', t('Costo del personale','Staff costs'), 1],
    ['suppliesM', t('Materiali ed energia','Supplies and energy'), 1],
    ['diagnosticsM', t('Totale diagnostica','Total diagnostics'), 1],
    ['drugsM', t('Farmaci','Medicines'), 1],
    ['totalM', t('Spesa annua totale','Total annual cost'), 1],
    ['eurosPer10k', t('Euro ogni 10.000 di PIL','Euros per €10,000 of GDP'), 2]
  ];
}

export function careHTML(data, params, lang) {
  const t = (a,b) => lang === 'it' ? a : b;
  const n = formatted(lang);
  const [a,b] = pathway(data, params);
  const pct = key => {
    const change = 100 * (b[key] / a[key] - 1);
    return (change >= .05 ? '+' : '') + n(change) + '%';
  };
  const rows = measures(lang);
  const table = (start, end, caption) => '<table class="tx-table"><caption>' + caption
    + '</caption><thead><tr><th scope="col">' + t('Voce','Item')
    + '</th><th scope="col">2025</th><th scope="col">2050</th></tr></thead><tbody>'
    + rows.slice(start,end).map(([key,label,dp]) =>
      '<tr' + (['diagnosticsM','totalM'].includes(key) ? ' class="tx-sum"' : '') + '><th scope="row">'
      + label + '</th><td>' + n(a[key],dp) + '</td><td>' + n(b[key],dp) + '</td></tr>').join('') + '</tbody></table>';
  const bar = r => '<div class="tx-bar"><span>' + r.year + '</span><div aria-hidden="true">'
    + ['drugsM','diagnosticsM'].map(k => '<i style="width:' + (100 * r[k] / Math.max(a.totalM,b.totalM)).toFixed(3) + '%"></i>').join('')
    + '</div><b>' + n(r.totalM) + '</b></div>';
  const larger = b.machines - a.machines;
  const delta = larger === 0 ? t('La capacità richiesta equivale allo stesso numero di macchine nei due anni.',
    'The same number of machines covers both years.') : t('Nel 2050 servirebbe una capacità equivalente a '
      + n(Math.abs(larger),0) + (Math.abs(larger) === 1 ? ' macchina' : ' macchine') + (larger > 0 ? ' in più.' : ' in meno.'),
    'Capacity in 2050 would be equivalent to ' + n(Math.abs(larger),0) + (larger > 0 ? ' more' : ' fewer') + (Math.abs(larger) === 1 ? ' machine.' : ' machines.'));
  return '<div class="tx-head" aria-live="polite" aria-atomic="true">'
    + [['patients',t('Pazienti','Patients')],['totalM',t('Spesa reale','Real spending')],['eurosPer10k',t('Peso sul PIL','Share of GDP')]]
      .map(([k,label]) => '<div><span>' + label + '</span><strong>' + pct(k) + '</strong></div>').join('') + '</div>'
    + '<figure class="tx-graph"><div class="rs-figtitle">' + t('Quanto costa il percorso in un anno','Annual cost of this care pathway') + '</div>'
    + '<p class="rs-hint">' + t('Milioni di euro a prezzi del 2025','€ million at 2025 prices') + '</p>'
    + '<div class="tx-legend"><span>' + t('Farmaci','Medicines') + '</span><span>' + t('Diagnostica e personale','Diagnostics including staff')
    + '</span></div>' + bar(a) + bar(b)
    + '<figcaption class="rs-hint">' + t('Simulazione di Nazareno Lecis su dati demografici Istat. Variazioni percentuali dal 2025 al 2050.',
      'Simulation by Nazareno Lecis using Istat demographics. Percentage changes from 2025 to 2050.') + '</figcaption></figure>'
    + table(0,4,t('Pazienti e risorse necessarie ogni anno','Patients and resources needed each year'))
    + '<p>' + delta + ' ' + t('Prima di acquistarne altre verificherei quante ore restano disponibili sulle macchine già in uso e in quali sedi ci sono tecnici e medici per coprirle.',
      'Before buying equipment I would check for spare capacity on existing machines and for staff to cover those hours at each site.') + '</p>'
    + table(4,11,t('Costi annui in milioni di euro del 2025','Annual costs in millions of 2025 euros'))
    + '<p class="rs-hint">' + t('Acquistare e installare tutte le macchine del 2050 costerebbe ' + n(b.stockM)
       + ' milioni di euro. Nel totale annuo entra la sola quota di rinnovo. Le prime quattro righe formano il totale della diagnostica. Possibili scarti per arrotondamento.',
       'Buying and installing the entire 2050 fleet would cost €' + n(b.stockM)
       + ' million. Only the annual replacement allowance enters the total. The first four items make up diagnostics. Figures may differ due to rounding.') + '</p>'
    + '<p class="tx-income">' + t('Per ogni 10.000 euro di PIL il percorso assorbirebbe <strong>' + n(a.eurosPer10k,2)
       + ' euro nel 2025</strong> e <strong>' + n(b.eurosPer10k,2) + ' nel 2050</strong>. A parità di spesa nel 2050, con una crescita reale annua del PIL per abitante dello 0% servirebbero '
       + n(b.eurosPer10k * (1 + params.gdp / 100) ** 25,2) + ' euro. Con una crescita del 2% ne servirebbero '
       + n(b.eurosPer10k * ((1 + params.gdp / 100) / 1.02) ** 25,2) + '.',
       'For every €10,000 of GDP the pathway would cost <strong>€' + n(a.eurosPer10k,2) + ' in 2025</strong> and <strong>€' + n(b.eurosPer10k,2)
       + ' in 2050</strong>. With the same spending in 2050, the cost would be €' + n(b.eurosPer10k * (1 + params.gdp / 100) ** 25,2)
       + ' with flat real GDP per person and €' + n(b.eurosPer10k * ((1 + params.gdp / 100) / 1.02) ** 25,2) + ' with 2% annual growth.') + '</p>';
}

export function careCSV(data, params, lang) {
  const it = lang === 'it';
  const sep = it ? ';' : ',';
  const fmt = n => String(+n.toFixed(7)).replace('.', it ? ',' : '.');
  const [a,b] = pathway(data, params);
  const labels = measures(lang);
  const parts = [it ? ['Variabile','Voce','2025','2050'] : ['Variable','Item','2025','2050']];
  for (const [k,v] of Object.entries(a)) {
    if (k === 'year') continue;
    const label = labels.find(row => row[0] === k)?.[1] || k;
    parts.push([k, '"' + label + (k.endsWith('M') ? (it ? ' (mln EUR 2025)' : ' (million 2025 EUR)') : '') + '"',fmt(v),fmt(b[k])]);
  }
  for (const [k,v] of Object.entries(data.example)) {
    const rate = ['gdp','machineGrowth','pharmaGrowth'].includes(k);
    parts.push(['input.' + k, it ? 'Ipotesi' : 'Assumption',rate ? '' : fmt(v),fmt(params[k] ?? v)]);
  }
  return '\uFEFF' + parts.map(r => r.join(sep)).join('\r\n') + '\r\n';
}
