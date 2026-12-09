// The accessible table is also the local data source. This comparison does not
// change any of the national assumptions used by the calculator.
(() => {
  const panel = document.querySelector('.rs-region');
  if (!panel) return;
  const it = document.documentElement.lang === 'it';
  const labels = {
    full: it ? 'Case della Comunità con tutti i servizi obbligatori, in percentuale delle sedi programmate.'
      : 'Community health centres with all required services as a share of planned sites.',
    any: it ? 'Case della Comunità con almeno un servizio obbligatorio, in percentuale delle sedi programmate.'
      : 'Community health centres with at least one required service as a share of planned sites.',
    standard: it ? 'Cure palliative a domicilio. Lo standard è un’unità ogni 100.000 abitanti. Il dato nazionale è la media dei 21 territori, ciascuno con un massimo del 100%.'
      : 'Home palliative care. The target is one unit per 100,000 people. The national figure averages the 21 areas, each capped at 100%.'
  };
  const rows = [...panel.querySelectorAll('tbody tr')].map(tr => {
    const [label, planned, any, full, standard] = [...tr.cells].map(cell => cell.textContent);
    return { label, planned: +planned, any: +any, full: +full, standard: +standard };
  });
  const metric = panel.querySelector('[data-territory-metric]');
  const fields = [...panel.querySelectorAll('[data-territory]')];
  const bars = [...panel.querySelectorAll('.rs-regbars li')];
  const format = (v, d = 0) => v.toLocaleString(it ? 'it-IT' : 'en-GB',
    { useGrouping: 'always', minimumFractionDigits:d, maximumFractionDigits:d });
  function render() {
    const key = metric.value;
    const standard = key === 'standard';
    panel.querySelector('.rs-region-summary').textContent = labels[key];
    const areas = fields.map(f => rows.find(r => r.label === f.selectedOptions[0].textContent));
    areas.push(rows.find(r => r.label === (it ? 'Italia' : 'Italy')));
    areas.forEach((r, i) => {
      const percent = standard ? r.standard : 100 * r[key] / r.planned;
      const bar = bars[i];
      bar.querySelector('span').textContent = r.label;
      bar.querySelector('b').textContent = format(percent, standard ? 0 : 1) + '%';
      bar.querySelector('i').style.width = percent + '%';
      bar.querySelector('small').textContent = standard ? ''
        : format(r[key]) + (it ? ' su ' : ' of ') + format(r.planned);
    });
  }
  panel.querySelector('.rs-regcontrols').hidden = false;
  panel.addEventListener('change', render);
  render();
})();

// Both examples work independently of the 73 national simulation inputs.
// Keep the default values readable when JavaScript or the data CDN is unavailable.
(() => {
  const panel = document.querySelector('.rs-cardio');
  if (!panel) return;
  const it = document.documentElement.lang === 'it';
  const rows = JSON.parse(panel.querySelector('[data-cardio-series]').textContent);
  const month = panel.querySelector('[data-cardio-month]');
  const areas = ['a', 'b'].map(key => panel.querySelector('[data-cardio-' + key + ']'));
  const groups = panel.querySelectorAll('.rs-split');
  const decimal = new Intl.NumberFormat(it ? 'it-IT' : 'en-GB',
    { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const count = new Intl.NumberFormat(it ? 'it-IT' : 'en-GB', { useGrouping: 'always' });
  function render() {
    const pair = areas.map(area => rows.find(r => r[0] === +month.value && r[1] === area.value));
    if (pair.some(r => !r)) return;
    const max = Math.ceil(Math.max(10, ...pair.flatMap(r => [r[3], r[4]])) / 10) * 10;
    panel.querySelector('.rs-month').textContent = month.selectedOptions[0].textContent + ' 2026';
    pair.forEach(([, area, n, first, booked, firstPct, bookedPct], i) => {
      const group = groups[i];
      group.querySelector('strong').textContent = area;
      group.querySelector('strong + span').textContent = ' · ' + count.format(n)
        + (it ? ' prenotazioni' : ' bookings');
      group.querySelectorAll('li').forEach((bar, k) => {
        const days = k === 0 ? first : booked;
        bar.querySelector('i').style.width = (100 * days / max) + '%';
        bar.querySelector('b').textContent = decimal.format(days) + (it ? ' giorni' : ' days');
      });
      group.querySelector('p').textContent = (it ? 'Entro 10 giorni, rispettivamente ' : 'Within 10 days, respectively ')
        + decimal.format(firstPct) + '%' + (it ? ' e ' : ' and ') + decimal.format(bookedPct) + '%.';
    });
  }
  panel.querySelector('.rs-regcontrols').hidden = false;
  panel.addEventListener('change', render);
  render();
})();

(() => {
  const panel = document.querySelector('.rs-bill');
  if (!panel) return;
  const it = document.documentElement.lang === 'it';
  const read = key => Number(panel.querySelector('[data-bill-' + key + ']').value);
  const money = new Intl.NumberFormat(it ? 'it-IT' : 'en-GB', { useGrouping: 'always' });
  function render() {
    const visits = read('count');
    const price = visits * read('price');
    const eligible = Math.min(price, visits * 100);
    const insurer = eligible * read('rate') / 100;
    const ordinary = eligible - insurer;
    const limit = read('limit');
    const regular = limit < 0 ? ordinary : Math.min(ordinary, limit);
    const extra = price - eligible;
    const amounts = { price, insurer, aid: ordinary - regular, regular, extra, direct: regular + extra };
    for (const [key, value] of Object.entries(amounts)) {
      panel.querySelector('[data-bill-out="' + key + '"]').textContent =
        it ? money.format(value) + ' €' : '€' + money.format(value);
    }
  }
  panel.querySelector('.rs-regcontrols').hidden = false;
  panel.addEventListener('change', render);
  render();
})();

// A separate fixed-budget comparison, with the same charges for each post.
(() => {
  const panel = document.querySelector('.rs-posts');
  if (!panel) return;
  const it = document.documentElement.lang === 'it';
  const select = panel.querySelector('[data-posts]');
  const bar = panel.querySelector('li');
  function render() {
    const gross = 216000000 / Number(select.value);
    const value = gross.toLocaleString(it ? 'it-IT' : 'en-GB', { useGrouping: 'always' });
    bar.querySelector('span').textContent = select.selectedOptions[0].textContent + (it ? ' posti' : ' posts');
    bar.querySelector('b').textContent = it ? value + ' €' : '€' + value;
    bar.querySelector('i').style.width = (100 * gross / 18000) + '%';
  }
  panel.querySelector('.rs-regcontrols').hidden = false;
  select.addEventListener('change', render);
  render();
})();

// Hypothetical appointment dates, independent of the national budget model.
(() => {
  const panel = document.querySelector('.rs-booking');
  if (!panel) return;
  const it = document.documentElement.lang === 'it';
  const ranges = [...panel.querySelectorAll('input[type="range"]')];
  const alternative = panel.querySelector('[data-equivalent]');
  const bars = panel.querySelectorAll('li');
  const label = n => it ? n + (n === 1 ? ' giorno' : ' giorni') : n + (n === 1 ? ' day' : ' days');
  function render() {
    const [local, other] = ranges.map(field => field.valueAsNumber);
    const wait = alternative.checked ? Math.min(local, other) : local;
    const gain = local - wait;
    ranges.forEach(field => { field.previousElementSibling.textContent = field.value; });
    [local, wait].forEach((value, i) => {
      bars[i].querySelector('b').textContent = label(value);
      bars[i].querySelector('i').style.width = (100 * value / Math.max(1, local, other)) + '%';
    });
    let outcome = it ? 'La prima data utile resta quella del centro che segue il paziente.'
      : 'The earliest appointment is still at the treating centre.';
    if (!alternative.checked) outcome = it ? 'La seconda sede è esclusa dalla ricerca. Si mantiene la prenotazione presso il centro di cura.'
      : 'The second site is excluded. The appointment stays with the treating centre.';
    else if (gain > 0) outcome = it ? 'Nell’altra sede il paziente può fare l’esame ' + label(gain) + ' prima.'
      : 'The patient can have the test ' + label(gain) + ' earlier at the other site.';
    else if (local === other) outcome = it ? 'Le due sedi offrono la stessa data. Il paziente può scegliere quella più comoda.'
      : 'Both sites offer the same date. The patient can choose the more convenient site.';
    panel.querySelector('[data-booking-outcome]').textContent = outcome;
  }
  panel.addEventListener('input', render);
  render();
  panel.querySelector('[data-booking-inputs]').hidden = false;
})();

// Compare documentation on two shifts with the same duration and care workload.
(() => {
  const panel = document.getElementById('documentazione-turno');
  if (!panel) return;
  const italian = document.documentElement.lang === 'it';
  const format = new Intl.NumberFormat(italian ? 'it-IT' : 'en-GB', { maximumFractionDigits: 2 });
  const hourField = panel.querySelector('[data-doc="hours"]');
  const beforeField = panel.querySelector('[data-doc="before"]');
  const afterField = panel.querySelector('[data-doc="after"]');
  function render() {
    const shiftMinutes = hourField.valueAsNumber * 60;
    const change = beforeField.valueAsNumber - afterField.valueAsNumber;
    for (const field of [hourField, beforeField, afterField]) {
      field.labels[0].querySelector('output').textContent = format.format(field.valueAsNumber);
    }
    for (const field of [beforeField, afterField]) {
      const share = field.valueAsNumber;
      const key = field.dataset.doc;
      panel.querySelector('[data-doc-bar="' + key + '"]').style.width = share + '%';
      panel.querySelector('[data-doc-total="' + key + '"]').textContent = format.format(shiftMinutes * share / 100) + ' min';
    }
    const label = change < 0
      ? (italian ? 'Tempo aggiuntivo per turno' : 'Extra time required per shift')
      : (italian ? 'Tempo recuperato per turno' : 'Time gained per shift');
    panel.querySelector('[data-doc-caption]').textContent = label;
    const share = Math.abs(change);
    panel.querySelector('[data-doc-result]').textContent =
      format.format(shiftMinutes * share / 100) + ' min (' + format.format(share) + '%)';
  }
  panel.querySelector('[data-doc-example]').addEventListener('click', () => {
    hourField.value = 8;
    beforeField.value = 25;
    afterField.value = 20;
    render();
  });
  panel.addEventListener('input', render);
  render();
  panel.querySelector('[data-doc-controls]').hidden = false;
})();

// Annual savings for one contract, keeping quantities and specifications fixed.
(() => {
  const panel = document.getElementById('esempio-acquisti');
  if (!panel) return;
  const italian = document.documentElement.lang === 'it';
  const money = new Intl.NumberFormat(italian ? 'it-IT' : 'en-GB', {
    style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 2,
    useGrouping: 'always'
  });
  const controls = panel.querySelector('[data-purchase-controls]');
  const inputs = [...controls.querySelectorAll('input')];
  const grossOutput = panel.querySelector('[data-purchase-result="gross"]');
  const netOutput = panel.querySelector('[data-purchase-result="net"]');
  const error = panel.querySelector('[data-purchase-error]');
  const read = key => controls.querySelector('[data-purchase="' + key + '"]').valueAsNumber;
  function render() {
    const units = read('units');
    const oldPrice = Math.round(read('before') * 100);
    const newPrice = Math.round(read('after') * 100);
    const overhead = Math.round(read('costs') * 100);
    const gross = units * (oldPrice - newPrice);
    const net = gross - overhead;
    const valid = inputs.every(field => field.validity.valid)
      && [units, oldPrice, newPrice, overhead, gross, net].every(Number.isSafeInteger);
    grossOutput.textContent = valid ? money.format(gross / 100) : '—';
    netOutput.textContent = valid ? money.format(net / 100) : '—';
    error.hidden = valid;
  }
  controls.addEventListener('input', render);
  render();
  controls.hidden = false;
})();
