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

  page.querySelectorAll('[data-switch]').forEach(group => {
    group.hidden = false;
    group.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target || target.getAttribute('aria-pressed') === 'true') return;
      group.querySelectorAll('button').forEach(button => {
        button.setAttribute('aria-pressed', String(button === target));
      });
      if (group.dataset.switch === 'rent') showRents();
      else showTowns();
    });
  });
})();
