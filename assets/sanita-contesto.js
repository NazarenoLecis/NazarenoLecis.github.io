// These controls only explore observed data. They never write to the reform model.
(() => {
  const overview = document.getElementById('contesto');
  if (overview?.classList.contains('sc-overview')) {
    const nav = overview.querySelector('.sc-topics');
    const tabs = Array.from(nav.querySelectorAll('a'));
    const panels = tabs.map(tab => document.getElementById(tab.hash.slice(1)));
    if (!panels.length || panels.some(panel => !panel)) return;
    nav.setAttribute('role', 'tablist');
    function activate(index) {
      tabs.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
        panels[i].hidden = i !== index;
      });
    }
    function fromURL(initial) {
      const index = tabs.findIndex(tab => tab.hash === location.hash);
      if (index >= 0) {
        activate(index);
        if (!initial) panels[index].scrollIntoView({block: 'start'});
      } else if (initial) activate(0);
    }
    tabs.forEach((tab, i) => {
      const panel = panels[i];
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', panel.id);
      panel.setAttribute('role', 'tabpanel');
      panel.tabIndex = 0;
      tab.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
        event.preventDefault();
        activate(i);
        history.replaceState(history.state, '', tab.hash);
        const box = panel.getBoundingClientRect();
        if (box.top > window.innerHeight * .74 || box.top < 0) panel.scrollIntoView({block: 'start'});
      });
      tab.addEventListener('keydown', event => {
        const keys = {ArrowLeft: (i + tabs.length - 1) % tabs.length, ArrowRight: (i+1) % tabs.length,
          Home: 0, End: tabs.length - 1};
        if (event.key === ' ') { event.preventDefault(); tab.click(); }
        if (!Object.hasOwn(keys, event.key)) return;
        event.preventDefault();
        const next = keys[event.key];
        activate(next);
        history.replaceState(history.state, '', tabs[next].hash);
        tabs[next].focus();
      });
    });
    fromURL(true);
    window.addEventListener('hashchange', () => fromURL(false));

    // Reuse the published, accessible DM 77 table. A missing row is never a zero.
    const areas = new Map();
    let national;
    const area = overview.querySelector('.sc-area');
    const select = area.querySelector('select');
    const output = area.querySelector('output');
    const chart = panels[0].querySelector('.sc-data');
    const source = chart.href;
    const it = document.documentElement.lang === 'it';
    const percent = new Intl.NumberFormat(it ? 'it-IT' : 'en-GB',
      {minimumFractionDigits: 1, maximumFractionDigits: 1});
    for (const row of document.querySelectorAll('.rs-region tbody tr')) {
      const [name, planned, any, full] = Array.from(row.cells, cell => cell.textContent.trim());
      if (!name || !planned || !any || !full || !(+planned > 0 && +full >= 0 && +full <= +any && +any <= +planned)) continue;
      if (name === 'Italia' || name === 'Italy') {
        national = percent.format(100 * +full / +planned);
        continue;
      }
      areas.set(name, {planned: +planned, full: +full});
      select.add(new Option(name, name));
    }
    function updateArea() {
      const name = select.value;
      const record = areas.get(name);
      const url = new URL(source);
      if (record) {
        const {planned, full} = record;
        const share = percent.format(100 * full / planned);
        output.textContent = it
          ? name + ' · Tutti i servizi obbligatori in ' + full + ' sedi su ' + planned + ' (' + share + '%). Italia ' + national + '%.'
          : name + ' · All required services at ' + full + ' of ' + planned + ' sites (' + share + '%). Italy ' + national + '%.';
        url.searchParams.set('hs_community_geo', name);
      } else output.textContent = '';
      chart.href = url.href;
    }
    if (areas.size && national) {
      const selected = new URLSearchParams(location.search).get('territorio');
      if (areas.has(selected)) select.value = selected;
      area.hidden = false;
      select.addEventListener('change', () => {
        updateArea();
        const page = new URL(location.href);
        if (select.value) page.searchParams.set('territorio', select.value);
        else page.searchParams.delete('territorio');
        history.replaceState(history.state, '', page);
      });
      window.addEventListener('pageshow', updateArea);
      updateArea();
    }
  }

  // Carry back the same region if it was changed in the community chart.
  const returns = document.querySelectorAll('#ssn-sedi .sc-ssn-link');
  if (returns.length) {
    function linkRegion(name) {
      returns.forEach(link => {
        const url = new URL(link.href);
        if (name && name !== 'all' && name !== 'Italia') url.searchParams.set('territorio', name);
        else url.searchParams.delete('territorio');
        link.href = url.href;
      });
    }
    linkRegion(new URLSearchParams(location.search).get('hs_community_geo'));
    document.addEventListener('change', event => {
      if (event.target.id === 'hs_community_geo') linkRegion(event.target.value);
    }, true);
  }

  // Plotly and the two independent health datasets add height above deep links.
  // Keep the requested heading visible only until the reader starts navigating.
  const hash = location.hash;
  if (!hash.startsWith('#ssn-')) return;
  const target = document.getElementById(hash.slice(1));
  if (!target?.classList.contains('sc-ssn')) return;
  const controller = new AbortController();
  const opts = {signal: controller.signal, passive: true};
  let raf = 0;
  function align() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (location.hash !== hash || controller.signal.aborted) return;
      const top = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      if (Math.abs(target.getBoundingClientRect().top - top) > 2)
        target.scrollIntoView({block:'start', behavior:'instant'});
    });
  }
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(align) : null;
  function stop() {
    controller.abort();
    observer?.disconnect();
    cancelAnimationFrame(raf);
    clearTimeout(deadline);
  }
  const deadline = setTimeout(stop, 45000);
  for (const event of ['pointerdown','touchstart','wheel','keydown','hashchange','pagehide'])
    window.addEventListener(event, stop, opts);
  for (const event of ['load','sanita-extra-data-ready'])
    window.addEventListener(event, align, opts);
  observer?.observe(document.body);
  align();
})();
