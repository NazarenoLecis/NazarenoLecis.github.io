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
  const national = Number(table.dataset.national);
  const decimal = value => value.toLocaleString('it-IT', {minimumFractionDigits: 1, maximumFractionDigits: 1});
  const shortShare = value => decimal(value) + '%';
  function showCities() {
    const metres = Number(active('sqm'));
    let highest = null;
    places.forEach(row => {
      const wage = Number(row.dataset.income);
      const monthly = Number((Number(row.dataset.rent) * metres).toFixed(6));
      const price = Number((Number(row.dataset.sale) * metres).toFixed(6));
      const share = 1200 * monthly / wage, forItaly = 1200 * monthly / national;
      if (!highest || share > highest.share) highest = {name:row.cells[0].textContent, share, forItaly};
      row.querySelector('.r-local strong').textContent = shortShare(share);
      row.querySelector('.s-local strong').textContent = decimal(price / wage);
      row.querySelector('.r-it').textContent = shortShare(forItaly);
      row.querySelector('.s-it').textContent = decimal(price / national);
      row.querySelector('.rent a').firstChild.nodeValue = money(monthly, 0);
      row.querySelector('.sale a').textContent = money(price, 0);
    });
    page.querySelector('#pay-summary').textContent = 'Per ' + metres + ' m² l’affitto stimato a ' +
      highest.name + ' equivale al ' + shortShare(highest.share) +
      ' del reddito medio comunale e al ' + shortShare(highest.forItaly) + ' di quello italiano.';
  }
  const headers = Array.from(table.querySelectorAll('th[data-order]'));
  function sortValue(row,field) {
    const data = row.dataset;
    if (field==='rentShare') return Number(data.rent) / Number(data.income);
    if (field==='saleShare') return Number(data.sale) / Number(data.income);
    if (field==='rentItaly') return Number(data.rent) / national;
    if (field==='saleItaly') return Number(data.sale) / national;
    return Number(data[field]);
  }
  const compareCity = (a,b) => a.cells[0].textContent.localeCompare(b.cells[0].textContent, 'it');
  headers.forEach(th => {
    const field = th.dataset.order;
    const button = document.createElement('button');
    button.type = 'button';
    button.title = 'Ordina per ' + th.dataset.title;
    button.setAttribute('aria-label', button.title);
    button.appendChild(th.firstElementChild);
    th.prepend(button);
    button.addEventListener('click', () => {
      const prior = th.getAttribute('aria-sort');
      const asc = prior ? prior === 'descending' : field === 'name';
      headers.forEach(h => h.removeAttribute('aria-sort'));
      th.setAttribute('aria-sort', asc ? 'ascending' : 'descending');
      places.sort((a,b) => {
        const d = field === 'name' ? compareCity(a,b) : sortValue(a,field) - sortValue(b,field);
        return (asc ? d : -d) || compareCity(a,b);
      });
      body.append(...places);
    });
  });

  function showVintage() {
    const chosen = active('vintage');
    page.querySelectorAll('[data-vintage]').forEach(panel => {
      panel.hidden = panel.dataset.vintage !== chosen;
    });
  }
  if (page.querySelector('[data-switch="vintage"]')) showVintage();

  page.querySelectorAll('[data-switch]').forEach(group => {
    group.hidden = false;
    group.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target || target.getAttribute('aria-pressed') === 'true') return;
      group.querySelectorAll('button').forEach(button => {
        button.setAttribute('aria-pressed', String(button === target));
      });
      if (group.dataset.switch === 'rent') showRents();
      else if (group.dataset.switch === 'sqm') showCities();
      else if (group.dataset.switch === 'vintage') showVintage();
      else showTowns();
    });
  });
})();
