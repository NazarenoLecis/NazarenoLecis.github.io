// Independent sensitivity analysis. All growth assumptions are annual percentages.
// Real spending and GDP use the same price base. The population cancels in
// their ratio. Euro totals normalise population to its initial size.
export function project(data, { basket, gdp, cost, volume }) {
  const base = data.baskets[basket];
  const annualGDP = 1 + gdp / 100;
  const annualSpend = (1 + cost / 100) * (1 + volume / 100);
  const initialShare = 10000 * base.spendM / data.gdpM[base.year];
  return Array.from({ length: data.scenario.endYear - base.year + 1 }, (_, years) => {
    const income = annualGDP ** years;
    const spend = annualSpend ** years;
    const spendingM = base.spendM * spend;
    const fixedShareM = base.spendM * income;
    return {
      year: base.year + years,
      gdpIndex: 100 * income, costIndex: 100 * spend,
      spendingM, fixedShareM, gapM: spendingM - fixedShareM,
      eurosPer10k: initialShare * spend / income,
      relativeChange: 100 * (spend / income - 1)
    };
  });
}

// Numeric SVG paths scale with the panel. Axis text stays at its CSS size.
function chart(rows) {
  const low = Math.min(100, rows.at(-1).gdpIndex, rows.at(-1).costIndex);
  const high = Math.max(100, rows.at(-1).gdpIndex, rows.at(-1).costIndex);
  const step = [5, 10, 20, 25, 50, 100, 200, 500, 1000].find(n => (high - low) / n <= 4.8);
  const floor = Math.max(0, Math.floor(low / step) * step - (low % step < .15 * step ? step : 0));
  const top = Math.ceil(high / step) * step + (Math.ceil(high / step) * step - high < .15 * step ? step : 0);
  const y = number => (100 * (top - number) / (top - floor)).toFixed(3);
  const x = i => (100 * i / (rows.length - 1)).toFixed(3);
  const path = name => rows.map((row, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(row[name])).join(' ');
  let grid = '';
  for (let tick = floor; tick <= top; tick += step) {
    grid += '<span class="rx-grid" style="top:' + y(tick) + '%"><b>' + tick + '</b></span>';
  }
  const years = rows.map((row, i) => i && (row.year % 5 || i < 4) ? '' :
    '<span class="rx-tick' + (i && (row.year === 2030 || row.year === 2045) ? ' rx-minor' : '')
      + '" style="left:' + x(i) + '%">' + row.year + '</span>').join('');
  return '<div class="rx-chart" aria-hidden="true">' + grid + years
    + '<svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">'
    + '<path class="rx-cost" d="' + path('costIndex') + '"/>'
    + '<path class="rx-gdp" d="' + path('gdpIndex') + '"/></svg></div>';
}

export function formatted(lang) {
  const formatters = [0, 1, 2].map(n => new Intl.NumberFormat(lang === 'it' ? 'it-IT' : 'en-GB', {
    minimumFractionDigits: n, maximumFractionDigits: n, useGrouping: 'always'
  }));
  return (value, n = 1) => formatters[n].format(Math.abs(value) < .5 * 10 ** -n ? 0 : value);
}

// Used for the static initial view as well as browser updates. Only numeric
// values from the scenario enter the generated HTML.
export function resultsHTML(data, params, lang) {
  const t = (it, en) => lang === 'it' ? it : en;
  const fmt = formatted(lang);
  const change = n => (n >= .05 ? '+' : '') + fmt(n) + '%';
  const euro = n => t(fmt(n, 2) + ' €', '€' + fmt(n, 2));
  const rows = project(data, params);
  const first = rows[0], end = rows.at(-1);
  const base = first.year;
  const amount = fmt(Math.abs(end.gapM));
  const comparison = Math.abs(end.gapM) < .05
    ? t('La quota di PIL necessaria resta invariata.', 'The required share of GDP stays the same.')
    : end.gapM > 0
      ? t('Per finanziare le cure servirebbero ' + amount + ' milioni di euro in più rispetto a questa cifra.',
          'Funding this care would take an extra €' + amount + ' million above that amount.')
      : t('Il costo delle cure sarebbe inferiore di ' + amount + ' milioni di euro rispetto a questa cifra.',
          'The cost of care would be €' + amount + ' million below that amount.');
  const summary = t(
    'Mantenendo la stessa quota di PIL del ' + base + ', nel 2050 avremmo a disposizione ' + fmt(end.fixedShareM)
      + ' milioni di euro. La spesa simulata sarebbe di ' + fmt(end.spendingM) + ' milioni. ',
    'Holding the ' + base + ' share of GDP constant would provide €' + fmt(end.fixedShareM)
      + ' million in 2050. Simulated spending would be €' + fmt(end.spendingM) + ' million. ');
  const metric = (label, number) => '<div><dt>' + label + '</dt><dd>' + number + '</dd></div>';
  const benchmarks = [...new Set([...data.scenario.comparisons, params.gdp])].sort((a,b) => a - b);
  const table = benchmarks.map(gdp => {
    const z = project(data, { ...params, gdp }).at(-1);
    const chosen = gdp === params.gdp;
    return '<tr' + (chosen ? ' class="rs-picked" aria-current="true"' : '') + '><th scope="row">'
      + fmt(gdp, Number.isInteger(gdp) ? 0 : 1) + '%</th><td>' + euro(z.eurosPer10k)
      + '</td><td>' + change(z.relativeChange) + '</td></tr>';
  }).join('');
  return '<p class="rx-base">' + t('Spesa di partenza nel ', 'Starting expenditure in ') + base
    + t(' di <b>' + fmt(first.spendingM) + ' milioni di euro</b>.', ' was <b>€' + fmt(first.spendingM) + ' million</b>.') + '</p>'
    + '<div class="rx-stats" aria-live="polite" aria-atomic="true"><dl>'
    + metric(t('Euro ogni 10.000 di PIL, ', 'Per €10,000 of GDP in ') + base, euro(first.eurosPer10k))
    + metric(t('Euro ogni 10.000 di PIL, 2050', 'Per €10,000 of GDP in 2050'), euro(end.eurosPer10k))
    + metric(t('Variazione del peso sul PIL', 'Change in the share of GDP'), change(end.relativeChange)) + '</dl></div>'
    + '<figure class="rx-trend"><div class="rs-figtitle">' + t('Spesa e PIL per abitante fino al 2050', 'Spending and GDP per person to 2050') + '</div>'
    + '<p class="rs-caption">' + t('Valori reali, indice ', 'Real terms, index ') + base + ' = 100</p>'
    + '<div class="rx-legend"><span>' + t('Spesa nel 2050', 'Spending in 2050') + ' <b>' + fmt(end.costIndex) + '</b></span>'
    + '<span>' + t('PIL nel 2050', 'GDP in 2050') + ' <b>' + fmt(end.gdpIndex) + '</b></span></div>'
    + chart(rows)
    + '<figcaption>' + t('Elaborazione di Nazareno Lecis. Quando le due linee coincidono, la spesa assorbe la stessa quota di PIL dell’anno iniziale.',
        'Calculations by Nazareno Lecis. When the lines coincide, spending takes the same share of GDP as in the starting year.') + '</figcaption></figure>'
    + '<p class="rx-summary">' + summary + comparison + '</p>'
    + '<p class="rs-hint">' + t('Importi annui a prezzi e popolazione del ', 'Annual figures hold prices and population at ') + base
    + t('. La differenza mostra quanto cambierebbe la spesa rispetto a una quota di PIL costante. Il bilancio effettivo del SSN dipende dalle scelte di finanziamento.',
        ' levels. The difference is measured against a constant share of GDP. Actual public health budgets depend on funding decisions.') + '</p>'
    + '<table class="rx-compare"><caption>' + t('Se cambia solo la crescita del PIL per abitante', 'Changing only GDP growth per person') + '</caption>'
    + '<thead><tr><th scope="col">' + t('Crescita annua del PIL pro capite', 'GDP per person, annual growth') + '</th>'
    + '<th scope="col">' + t('Euro ogni 10.000 di PIL nel 2050', 'Per €10,000 of GDP in 2050') + '</th>'
    + '<th scope="col">' + t('Variazione del peso dal ', 'Change in share since ') + base
    + '</th></tr></thead><tbody>' + table + '</tbody></table>';
}

export function projectionCSV(data, params, lang) {
  const it = lang === 'it';
  const header = it
    ? ['Voce','Anno base','Anno','PIL reale pro capite % annuo','Costo reale per trattamento % annuo','Trattamenti per abitante % annuo','Indice PIL pro capite','Indice spesa pro capite','Euro ogni 10000 euro di PIL','Variazione relativa della quota %','Spesa simulata mln','Spesa a quota PIL costante mln','Differenza mln']
    : ['Series','Base year','Year','Real GDP per person annual %','Real cost per treatment annual %','Treatments per person annual %','GDP per person index','Spending per person index','EUR per EUR 10000 of GDP','Relative share change %','Simulated spending EUR million','Fixed GDP share EUR million','Difference EUR million'];
  const num = n => String(+n.toFixed(7)).replace('.', it ? ',' : '.');
  const rates = [...new Set([params.gdp, ...data.scenario.comparisons])];
  const rows = rates.flatMap(gdp => project(data, { ...params, gdp }).map(row =>
    [params.basket, ...[data.baskets[params.basket].year, row.year, gdp, params.cost, params.volume,
      row.gdpIndex, row.costIndex, row.eurosPer10k, row.relativeChange,
      row.spendingM, row.fixedShareM, row.gapM].map(num)]));
  return '\ufeff' + [header, ...rows].map(row => row.join(it ? ';' : ',')).join('\r\n') + '\r\n';
}

