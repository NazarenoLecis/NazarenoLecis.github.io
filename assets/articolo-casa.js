(() => {
  'use strict';
  const page = document.querySelector('.casa');
  if (!page) return;

  const money = (val, digits) => val.toLocaleString('it-IT', {
    minimumFractionDigits: digits, maximumFractionDigits: digits
  }) + ' €';
  const active = name => page.querySelector('[data-switch="' + name + '"] [aria-pressed=true]').value;

  function showRents() {
    const sqm = Number(active('rent'));
    const yearly = sqm === 1;
    page.querySelectorAll('#rents [data-price]').forEach(row => {
      const rate = Number(row.dataset.price);
      row.querySelector('b').textContent = yearly ? money(rate, 1) : money(rate * sqm / 12, 0);
    });
    page.querySelector('#rent-label').textContent = yearly
      ? 'Canone annuo medio per m²'
      : 'Esempio per ' + sqm + ' m², euro al mese';
  }

  function showTowns() {
    const metric = active('metric');
    const field = metric === 'rent_median' ? 'rent' : 'sale';
    const area = active('local');
    page.querySelectorAll('[data-area]').forEach(group => {
      group.hidden = group.dataset.area !== area;
      if (group.hidden) return;
      const rows = Array.from(group.querySelectorAll('.bar'));
      const max = Math.max(...rows.map(row => Number(row.dataset[field])));
      rows.forEach(row => {
        const value = Number(row.dataset[field]);
        const link = row.querySelector('a');
        const url = new URL(link.href);
        url.searchParams.set('misura', metric);
        link.href = url.href;
        row.querySelector('i').style.setProperty('--share', (value * 100 / max) + '%');
        row.querySelector('b').textContent = money(value, field === 'rent' ? 2 : 0);
      });
      page.querySelector('#local-label').textContent = group.dataset.name + ' e dintorni · ' +
        (field === 'rent' ? 'euro al mese per m²' : 'euro per m²');
    });
  }

  const table = page.querySelector('#cities');
  const body = table.tBodies[0];
  const places = Array.from(body.rows);
  const decimal = value => value.toLocaleString('it-IT', {minimumFractionDigits: 1, maximumFractionDigits: 1});
  function showCities() {
    const metres = Number(active('sqm'));
    const wage = Number(active('salary'));
    let expensive = 0;
    places.forEach(row => {
      const monthly = Number(row.dataset.rent) * metres;
      const price = Number(row.dataset.sale) * metres;
      const share = 1200 * monthly / wage;
      if (share > 30) expensive++;
      row.cells[1].querySelector('strong').textContent = decimal(share) + '%';
      row.cells[2].querySelector('strong').textContent = decimal(price / wage);
      row.cells[1].querySelector('a').textContent = money(monthly, 0) + '/mese';
      row.cells[2].querySelector('a').textContent = money(price, 0);
    });
    const suffix = expensive === 1 ? '1 capoluogo su 20.' : expensive + ' capoluoghi su 20.';
    const label = 'Per ' + metres + ' m² e ' + money(wage, 0) + ' netti l’anno, ';
    page.querySelector('#pay-summary').textContent = label +
      (expensive ? 'l’affitto supera il 30% dello stipendio in ' + suffix :
        'l’affitto resta entro il 30% dello stipendio in tutti i 20 capoluoghi.');
  }
  const headers = Array.from(table.querySelectorAll('th[data-order]'));
  headers.forEach(th => {
    const field = th.dataset.order;
    const button = document.createElement('button');
    button.type = 'button';
    button.title = 'Ordina per ' + th.firstChild.textContent.toLowerCase();
    button.appendChild(th.firstChild);
    th.prepend(button);
    button.addEventListener('click', () => {
      const prior = th.getAttribute('aria-sort');
      const asc = prior ? prior === 'descending' : field === 'name';
      headers.forEach(h => h.removeAttribute('aria-sort'));
      th.setAttribute('aria-sort', asc ? 'ascending' : 'descending');
      const compare = (a,b) => a.cells[0].textContent.localeCompare(b.cells[0].textContent, 'it');
      places.sort((a,b) => {
        const d = field === 'name' ? compare(a,b) : Number(a.dataset[field]) - Number(b.dataset[field]);
        return (asc ? d : -d) || compare(a,b);
      });
      body.append(...places);
    });
  });


  page.querySelectorAll('[data-switch]').forEach(group => {
    group.hidden = false;
    group.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target || target.getAttribute('aria-pressed') === 'true') return;
      group.querySelectorAll('button').forEach(button => {
        button.setAttribute('aria-pressed', String(button === target));
      });
      if (group.dataset.switch === 'rent') showRents();
      else if (group.dataset.switch === 'salary' || group.dataset.switch === 'sqm') showCities();
      else showTowns();
    });
  });
})();
