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
