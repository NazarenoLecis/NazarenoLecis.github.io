(function () {
  "use strict";

  var DATA_URL = "https://data.nazarenolecis.com/pensioni-italia/dashboard.json?v=20261213-1";
  var GEOJSON_URL = "../../data/crisi-abitativa/italy-regions.geojson";
  var MISSING = "ND";
  var COLORS = ["#ff5a1f", "#4e79a7", "#76b7b2", "#f2a541", "#e15759", "#b07aa1", "#59a14f"];
  var MAP_CATEGORY_LABELS = {
    totale: "Totale",
    ivs: "IVS",
    vecchiaia: "Vecchiaia",
    invalidita: "Invalidità previdenziale",
    superstiti: "Superstiti",
    indennitaria: "Indennitarie",
    assistenziale: "Assistenziali totali"
  };
  var MAP_CATEGORY_ORDER = ["totale", "ivs", "vecchiaia", "invalidita", "superstiti", "indennitaria", "assistenziale"];

  var state = {
    payload: null,
    geojson: null,
    mapMetric: "pensionati",
    mapYear: null,
    mapCategory: "totale",
    distributionYear: null,
    distributionSex: "Totale",
    distributionScope: "pensioni",
    distributionMetric: "count",
    ageDistributionYear: null,
    ageDistributionSex: "Totale",
    ageDistributionMetric: "count",
    professionMeasure: "pensioni_vigenti",
    europeCountries: ["Germania", "Francia", "Spagna"],
    transferComponents: [],
    replacementSeries: "eurostat_aggregate",
    replacementSex: "T",
    replacementWorker: "dipendenti_privati",
    replacementCoverage: "obbligatoria",
    replacementMeasure: "lordo",
    systemSeriesMetric: "funding",
    retirementAgeManagement: "fondo_pensioni_lavoratori_dipendenti",
    retirementAgeSex: "Totale",
    retirementAgeMetric: "eta_media_decorrenza_pensione",
    retirementDistributionYear: null,
    retirementDistributionSex: "Totale",
    axisPrefs: {}
  };

  var AXIS_CONTROLLED_CHARTS = {
    piEuropeChart: true,
    piReplacementRateChart: true,
    piSystemSeriesChart: true,
    piTransferComponentsChart: true,
    piRateChart: true,
    piContributionCoverageChart: true,
    piProfessionChart: true,
    piRetirementAgeChart: true
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function toArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function toNumber(value) {
    if (value == null || (typeof value === "string" && !value.trim())) return null;
    var parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function optionalInputNumber(node) {
    if (!node || String(node.value || "").trim() === "") return null;
    return toNumber(node.value);
  }

  function text(value, fallback) {
    if (value === null || value === undefined || value === "") return fallback || MISSING;
    return String(value);
  }

  function italianDate(value) {
    if (!value) return MISSING;
    var parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return text(value);
    return parsed.toLocaleDateString("it-IT", { day: "2-digit", month: "long", year: "numeric" });
  }

  function cssVar(name, fallback) {
    var value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  }

  function fmt(value, digits) {
    var n = toNumber(value);
    if (n === null) return MISSING;
    return n.toLocaleString("it-IT", {
      maximumFractionDigits: Number.isFinite(digits) ? digits : 0,
      minimumFractionDigits: 0
    });
  }

  function euroBn(value) {
    var n = toNumber(value);
    if (n === null) return MISSING;
    return (n / 1000000000).toLocaleString("it-IT", { maximumFractionDigits: 1 }) + " mld";
  }

  function euro(value) {
    var n = toNumber(value);
    if (n === null) return MISSING;
    return n.toLocaleString("it-IT", { maximumFractionDigits: 0 }) + " euro";
  }

  function clear(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function setStatus(message, isError) {
    var node = byId("piStatus");
    if (!node) return;
    node.textContent = message;
    node.style.color = isError ? "#e15759" : "";
  }

  function showEmpty(id, message) {
    var node = byId(id);
    if (!node) return;
    if (window.Plotly) {
      try { window.Plotly.purge(node); } catch (error) {}
    }
    node.innerHTML = "";
    var empty = document.createElement("div");
    empty.className = "pi-empty";
    empty.textContent = message || "Nessun dato disponibile";
    node.appendChild(empty);
  }

  function baseLayout(extra) {
    var textColor = cssVar("--text", "#f5f2ed");
    var muted = cssVar("--muted", "#b9b2aa");
    var line = cssVar("--line", "#303030");
    var panel = cssVar("--panel", "#090909");
    return Object.assign({
      autosize: true,
      separators: ",.",
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { color: textColor, family: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", size: 12 },
      margin: { t: 24, r: 18, b: 58, l: 62 },
      hoverlabel: { bgcolor: panel, bordercolor: line, font: { color: textColor } },
      legend: { orientation: "h", x: 0, xanchor: "left", y: -0.22, font: { color: muted } },
      dragmode: false,
      xaxis: { fixedrange: true, gridcolor: line, zerolinecolor: line, tickfont: { color: muted }, automargin: true },
      yaxis: { fixedrange: true, gridcolor: line, zerolinecolor: line, tickfont: { color: muted }, automargin: true }
    }, extra || {});
  }

  function numericXExtent(traces) {
    var values = [];
    toArray(traces).forEach(function (trace) {
      toArray(trace.x).forEach(function (value) {
        var parsed = toNumber(value);
        if (parsed !== null) values.push(parsed);
      });
    });
    return values.length ? { min: Math.min.apply(null, values), max: Math.max.apply(null, values) } : null;
  }

  function axisState(id) {
    state.axisPrefs[id] = state.axisPrefs[id] || { yAxisMode: "zero", xAxisStart: null };
    return state.axisPrefs[id];
  }

  function axisYears(traces) {
    var values = [];
    toArray(traces).forEach(function (trace) {
      toArray(trace.x).forEach(function (value) {
        var parsed = toNumber(value);
        if (parsed !== null && Number.isInteger(parsed)) values.push(parsed);
      });
    });
    return Array.from(new Set(values)).sort(function (a, b) { return a - b; });
  }

  function ensureAxisControls(id, traces) {
    if (!AXIS_CONTROLLED_CHARTS[id]) return;
    var chart = byId(id);
    if (!chart || !toArray(traces).some(isCartesianTrace)) return;
    var prefs = axisState(id);
    var controls = chart.parentNode.querySelector('[data-pi-axis-for="' + id + '"]');
    var ySelect;
    var xSelect;
    if (!controls) {
      controls = document.createElement("div");
      controls.className = "pi-inline-filters pi-axis-inline";
      controls.setAttribute("data-pi-axis-for", id);

      var yLabel = document.createElement("label");
      var yText = document.createElement("span");
      ySelect = document.createElement("select");
      yText.textContent = "Asse Y";
      [["zero", "Includi lo zero"], ["fit", "Adatta ai dati"]].forEach(function (optionData) {
        var option = document.createElement("option");
        option.value = optionData[0];
        option.textContent = optionData[1];
        ySelect.appendChild(option);
      });
      yLabel.appendChild(yText);
      yLabel.appendChild(ySelect);

      var xLabel = document.createElement("label");
      var xText = document.createElement("span");
      xSelect = document.createElement("select");
      xText.textContent = "Anno iniziale";
      xLabel.appendChild(xText);
      xLabel.appendChild(xSelect);

      controls.appendChild(yLabel);
      controls.appendChild(xLabel);
      chart.parentNode.insertBefore(controls, chart);
      ySelect.addEventListener("change", function () {
        axisState(id).yAxisMode = ySelect.value;
        renderAll();
      });
      xSelect.addEventListener("change", function () {
        axisState(id).xAxisStart = optionalInputNumber(xSelect);
        renderAll();
      });
    }
    ySelect = controls.querySelector("select");
    xSelect = controls.querySelectorAll("select")[1];
    if (ySelect) ySelect.value = prefs.yAxisMode;
    if (xSelect) {
      var years = axisYears(traces);
      var current = prefs.xAxisStart;
      clear(xSelect);
      var allOption = document.createElement("option");
      allOption.value = "";
      allOption.textContent = "Tutti gli anni";
      xSelect.appendChild(allOption);
      years.forEach(function (year) {
        var option = document.createElement("option");
        option.value = year;
        option.textContent = "Dal " + year;
        xSelect.appendChild(option);
      });
      if (current !== null && years.indexOf(current) < 0) {
        prefs.xAxisStart = null;
        current = null;
      }
      xSelect.value = current === null ? "" : String(current);
    }
  }

  function isCartesianTrace(trace) {
    return trace && trace.type !== "choropleth" && toArray(trace.x).length && toArray(trace.y).length;
  }

  function applyAxisPreferences(chartLayout, traces, id) {
    if (!AXIS_CONTROLLED_CHARTS[id] || !toArray(traces).some(isCartesianTrace)) return chartLayout;
    var prefs = axisState(id);
    chartLayout.xaxis = Object.assign({}, chartLayout.xaxis || {});
    chartLayout.yaxis = Object.assign({}, chartLayout.yaxis || {});
    chartLayout.xaxis.fixedrange = true;
    chartLayout.yaxis.fixedrange = true;
    chartLayout.dragmode = false;

    var extent = numericXExtent(traces);
    if (extent && prefs.xAxisStart !== null) {
      var start = prefs.xAxisStart;
      var end = extent.max;
      if (start <= end) {
        // Plotly usa indici di categoria per le barre, non gli anni di calendario.
        if (chartLayout.xaxis.type === "category") {
          var years = axisYears(traces);
          chartLayout.xaxis.range = [years.indexOf(start) - 0.5, years.length - 0.5];
        } else {
          var padding = start === end ? 0.5 : (end - start) * 0.02;
          chartLayout.xaxis.range = [start - padding, end + padding];
          if (start === end) chartLayout.xaxis.dtick = 1;
        }
        chartLayout.xaxis.autorange = false;
      }
    }

    if (prefs.yAxisMode === "fit") {
      delete chartLayout.yaxis.rangemode;
      delete chartLayout.yaxis.range;
      chartLayout.yaxis.autorange = true;
    } else {
      delete chartLayout.yaxis.range;
      delete chartLayout.yaxis.autorange;
      chartLayout.yaxis.rangemode = "tozero";
    }
    return chartLayout;
  }

  function plot(id, traces, layout) {
    var node = byId(id);
    if (!node) return;
    if (!window.Plotly) {
      showEmpty(id, "Plotly non caricato");
      return;
    }
    if (!traces || !traces.length) {
      showEmpty(id, "Nessun dato disponibile");
      return;
    }
    ensureAxisControls(id, traces);
    window.Plotly.react(node, traces, applyAxisPreferences(baseLayout(layout), traces, id), {
      responsive: true,
      displayModeBar: false,
      displaylogo: false,
      modeBarButtonsToRemove: ["lasso2d", "select2d", "toImage"],
      scrollZoom: false,
      doubleClick: false
    })["catch"](function () {
      showEmpty(id, "Errore nella costruzione del grafico");
    });
  }

  function tableRows(key) {
    return toArray(state.payload && state.payload.tables && state.payload.tables.final && state.payload.tables.final[key] && state.payload.tables.final[key].rows);
  }

  function latest(rows, predicate) {
    return toArray(rows)
      .filter(predicate || function () { return true; })
      .sort(function (a, b) { return (toNumber(b.anno) || 0) - (toNumber(a.anno) || 0); })[0] || null;
  }

  function rowsByIndicator(rows, indicator) {
    return toArray(rows).filter(function (row) { return row.indicatore_id === indicator; });
  }

  function makeKpi(label, value, year, note) {
    var item = document.createElement("div");
    item.className = "pi-kpi";
    var labelNode = document.createElement("span");
    var valueNode = document.createElement("strong");
    var yearNode = document.createElement("em");
    var noteNode = document.createElement("small");
    labelNode.textContent = label;
    valueNode.textContent = value;
    yearNode.textContent = year ? "Anno " + year : "";
    noteNode.textContent = note || "";
    item.appendChild(labelNode);
    item.appendChild(valueNode);
    item.appendChild(yearNode);
    item.appendChild(noteNode);
    return item;
  }

  function labelGroup(value) {
    var labels = {
      ex_dipendenti_privati: "Ex dipendenti privati",
      ex_dipendenti_pubblici: "Ex dipendenti pubblici",
      ex_imprenditori_autonomi: "Artigiani e commercianti",
      ex_autonomi_agricoli: "Ex autonomi agricoli",
      ex_partite_iva_parasubordinati: "Autonomi e parasubordinati",
      altre_gestioni: "Altre gestioni",
      prestazioni_assistenziali: "Prestazioni assistenziali"
    };
    return labels[value] || text(value).replace(/_/g, " ");
  }

  function renderKpis() {
    var annual = tableRows("annual_pensions");
    var node = byId("piKpis");
    clear(node);

    var totalPensions = latest(annual, function (row) { return row.indicatore_id === "pensioni_vigenti" && row.area === "Italia - complessivi"; });
    var totalRatio = latest(annual, function (row) { return row.indicatore_id === "trattamenti_per_pensionato" && row.area === "Italia - complessivi"; });
    var pensioni = latest(annual, function (row) { return row.indicatore_id === "pensioni_vigenti" && row.area === "Italia - INPS"; });
    var pensionati = latest(annual, function (row) { return row.indicatore_id === "pensionati" && row.area === "Italia - complessivi"; });
    var pensionatiInps = latest(annual, function (row) { return row.indicatore_id === "pensionati" && row.area === "Italia - INPS"; });
    var reddito = latest(annual, function (row) { return row.indicatore_id === "reddito_pensionistico_totale" && row.area === "Italia - complessivi"; });
    var ratio = latest(annual, function (row) { return row.indicatore_id === "trattamenti_per_pensionato" && row.area === "Italia - INPS"; });
    var redditoInps = latest(annual, function (row) { return row.indicatore_id === "reddito_pensionistico_totale" && row.area === "Italia - INPS"; });
    var contributi = latest(annual, function (row) { return row.indicatore_id === "entrate_contributive_inps"; });
    var medio = latest(annual, function (row) { return row.indicatore_id === "reddito_pensionistico_medio_mensile" && row.area === "Italia - complessivi"; });

    node.appendChild(makeKpi("Reddito pensionistico lordo", euroBn(reddito && reddito.valore), reddito && reddito.anno, "Pensionati INPS (rapporto annuale) " + euroBn(redditoInps && redditoInps.valore)));
    node.appendChild(makeKpi("Contributi INPS", euroBn(contributi && contributi.valore), contributi && contributi.anno, "Entrate contributive complessive INPS"));
    node.appendChild(makeKpi("Pensioni complessive", fmt(totalPensions && totalPensions.valore), totalPensions && totalPensions.anno, "Prestazioni INPS " + fmt(pensioni && pensioni.valore)));
    node.appendChild(makeKpi("Pensionati complessivi", fmt(pensionati && pensionati.valore), pensionati && pensionati.anno, "Pensionati INPS (rapporto annuale) " + fmt(pensionatiInps && pensionatiInps.valore)));
    node.appendChild(makeKpi("Pensioni per pensionato", fmt(totalRatio && totalRatio.valore, 2), totalRatio && totalRatio.anno, "Nel perimetro INPS " + fmt(ratio && ratio.valore, 2)));
    node.appendChild(makeKpi("Reddito medio lordo", euro(medio && medio.valore), medio && medio.anno, "Equivalente mensile del reddito annuo"));
  }

  function denseYears(rows) {
    var ordered = toArray(rows).slice().sort(function (a, b) { return a.anno - b.anno; });
    if (!ordered.length) return { years: [], values: [], areas: [] };
    var byYear = {};
    ordered.forEach(function (row) { byYear[row.anno] = row; });
    var years = [];
    var values = [];
    var areas = [];
    for (var year = ordered[0].anno; year <= ordered[ordered.length - 1].anno; year += 1) {
      years.push(year);
      values.push(byYear[year] ? toNumber(byYear[year].valore) : null);
      areas.push(byYear[year] ? byYear[year].area : "Dato non disponibile");
    }
    return { years: years, values: values, areas: areas };
  }

  function renderContributionsChart() {
    var rows = rowsByIndicator(tableRows("annual_pensions"), "entrate_contributive_inps");
    var series = denseYears(rows);
    plot("piContributionsChart", [{
      type: "scatter",
      mode: "lines+markers",
      name: "Entrate contributive INPS",
      x: series.years,
      y: series.values.map(function (value) { return value === null ? null : value / 1000000000; }),
      connectgaps: false,
      line: { color: COLORS[1], width: 3 },
      marker: { size: 7 },
      hovertemplate: "%{x}<br>%{y:.1f} miliardi di euro<extra></extra>"
    }], { showlegend: false, xaxis: { dtick: 1, fixedrange: true, gridcolor: cssVar("--line", "#303030") }, yaxis: { title: "miliardi di euro", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") } });
  }

  function renderSpendingChart() {
    var rows = rowsByIndicator(tableRows("annual_pensions"), "reddito_pensionistico_totale")
      .filter(function (row) { return row.area === "Italia - complessivi" && toNumber(row.anno) >= 2018; });
    var series = denseYears(rows);
    plot("piSpendingChart", [{
      type: "scatter",
      mode: "lines+markers",
      name: "Reddito pensionistico lordo complessivo",
      x: series.years,
      y: series.values.map(function (value) { return value === null ? null : value / 1000000000; }),
      connectgaps: false,
      line: { color: COLORS[0], width: 3 },
      marker: { size: 7 },
      hovertemplate: "%{x}<br>%{y:.1f} miliardi di euro<extra></extra>"
    }], { showlegend: false, xaxis: { dtick: 1, fixedrange: true, gridcolor: cssVar("--line", "#303030") }, yaxis: { title: "miliardi di euro", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") } });
  }

  function valuesByYear(rows, years, scale) {
    var byYear = {};
    toArray(rows).forEach(function (row) { byYear[toNumber(row.anno)] = toNumber(row.valore); });
    return years.map(function (year) {
      return byYear[year] === undefined || byYear[year] === null ? null : byYear[year] / (scale || 1);
    });
  }

  function rowYears(rows) {
    return Array.from(new Set(toArray(rows).map(function (row) { return toNumber(row.anno); }))).filter(function (year) { return year !== null; });
  }

  function commonYears(rowGroups) {
    var groups = toArray(rowGroups).map(function (rows) { return rowYears(rows); }).filter(function (years) { return years.length; });
    if (!groups.length) return [];
    return groups[0].filter(function (year) {
      return groups.every(function (years) { return years.indexOf(year) >= 0; });
    }).sort(function (a, b) { return a - b; });
  }

  function latestContinuousYears(years) {
    var sorted = Array.from(new Set(toArray(years).map(toNumber).filter(function (year) { return year !== null; }))).sort(function (a, b) { return a - b; });
    if (!sorted.length) return [];
    var available = {};
    sorted.forEach(function (year) { available[year] = true; });
    var block = [sorted[sorted.length - 1]];
    for (var year = block[0] - 1; available[year]; year -= 1) block.unshift(year);
    return block;
  }

  function fundingSeries() {
    var annual = tableRows("annual_pensions");
    var transfers = rowsByIndicator(tableRows("state_transfers"), "trasferimenti_stato_inps");
    var contributions = rowsByIndicator(annual, "entrate_contributive_inps");
    var spending = rowsByIndicator(annual, "reddito_pensionistico_totale").filter(function (row) {
      return row.area === "Italia - complessivi";
    });
    var inpsSpending = rowsByIndicator(annual, "reddito_pensionistico_totale").filter(function (row) {
      return row.area === "Italia - INPS";
    });
    var years = commonYears([contributions, spending, inpsSpending, transfers])
      .filter(function (year) { return year >= 2018; });

    return {
      years: years,
      traces: [
        { type: "scatter", mode: "lines+markers", name: "Contributi INPS", x: years, y: valuesByYear(contributions, years, 1000000000), connectgaps: false, line: { color: COLORS[1], width: 3 }, marker: { size: 7 }, hovertemplate: "%{x}<br>%{y:.1f} miliardi di euro<extra></extra>" },
        { type: "scatter", mode: "lines+markers", name: "Reddito pensionistico complessivo", x: years, y: valuesByYear(spending, years, 1000000000), connectgaps: false, line: { color: COLORS[0], width: 3 }, marker: { size: 7 }, hovertemplate: "%{x}<br>%{y:.1f} miliardi di euro<extra></extra>" },
        { type: "scatter", mode: "lines+markers", name: "Pensionati INPS (rapporto annuale)", x: years, y: valuesByYear(inpsSpending, years, 1000000000), connectgaps: false, line: { color: COLORS[0], width: 2, dash: "dot" }, marker: { size: 6 }, hovertemplate: "%{x}<br>%{y:.1f} miliardi di euro<extra></extra>" },
        { type: "scatter", mode: "lines+markers", name: "Trasferimenti Stato all'INPS", x: years, y: valuesByYear(transfers, years, 1000000000), connectgaps: false, line: { color: COLORS[3], width: 3 }, marker: { size: 7 }, hovertemplate: "%{x}<br>%{y:.1f} miliardi di euro<extra></extra>" }
      ]
    };
  }

  function updateSystemSeriesCopy(metric) {
    var title = byId("piSystemSeriesTitle");
    var tag = byId("piSystemSeriesTag");
    var note = byId("piSystemSeriesNote");
    var copy = {
      funding: {
        title: "Reddito pensionistico, contributi e trasferimenti complessivi all'INPS",
        tag: "flussi lordi",
        note: "Le serie confrontano grandezze aggregate con perimetri differenti. I trasferimenti dello Stato finanziano il complesso delle attività INPS e comprendono pensioni, assistenza, sostegno al reddito, famiglia, sgravi e altre voci. Le linee non costituiscono un'identità contabile e non vanno sommate tra loro."
      },
      spending: {
        title: "Reddito pensionistico lordo",
        tag: "intero sistema e pensionati INPS",
        note: "Il reddito complessivo somma le pensioni di tutti i beneficiari. La seconda serie riguarda chi riceve almeno una prestazione INPS. Per il 2024 e il 2025 i totali nazionali derivano dal Casellario aggiornato dopo i rapporti annuali."
      },
      contributions: {
        title: "Entrate contributive accertate dall’INPS",
        tag: "entrate contributive",
        note: "L’INPS registra queste entrate quando accerta il credito contributivo. L’incasso può avvenire in un altro esercizio."
      },
      pensions_pensioners: {
        title: "Pensioni e pensionati",
        tag: "trattamenti e persone",
        note: "Ogni persona può ricevere più pensioni. Le linee continue riguardano l’intero sistema, quelle tratteggiate il perimetro INPS. La serie delle prestazioni dell’intero sistema è disponibile qui per il 2024 e il 2025."
      },
      income: {
        title: "Reddito pensionistico medio lordo",
        tag: "annuo / 12",
        note: "Equivalente mensile del reddito annuo: somma annua lorda dei trattamenti divisa per pensionati e per 12. Non coincide necessariamente con una singola rata mensile."
      }
    }[metric] || {};
    if (title) title.textContent = copy.title || "Serie storiche del sistema";
    if (tag) tag.textContent = copy.tag || "seleziona misura";
    if (note) note.textContent = copy.note || "";
  }

  function renderFundingChart() {
    var series = fundingSeries();
    plot("piFundingChart", series.traces, {
      xaxis: { dtick: 1, fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      yaxis: { title: "miliardi di euro", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      legend: { orientation: "h", x: 0, y: -0.24, font: { color: cssVar("--muted", "#b9b2aa") } }
    });
  }

  function renderSystemSeriesChart() {
    var metric = state.systemSeriesMetric;
    updateSystemSeriesCopy(metric);
    var annual = tableRows("annual_pensions");
    var traces = [];
    var layout = {
      xaxis: { dtick: 1, fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      yaxis: { title: "miliardi di euro", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      legend: { orientation: "h", x: 0, y: -0.24, font: { color: cssVar("--muted", "#b9b2aa") } }
    };

    if (metric === "funding") {
      traces = fundingSeries().traces;
    } else if (metric === "spending") {
      var spending = denseYears(rowsByIndicator(annual, "reddito_pensionistico_totale").filter(function (row) { return row.area === "Italia - complessivi" && toNumber(row.anno) >= 2018; }));
      var spendingInps = denseYears(rowsByIndicator(annual, "reddito_pensionistico_totale").filter(function (row) { return row.area === "Italia - INPS" && toNumber(row.anno) >= 2018; }));
      traces = [
        { type: "scatter", mode: "lines+markers", name: "Totale complessivo", x: spending.years, y: spending.values.map(function (value) { return value === null ? null : value / 1000000000; }), connectgaps: false, line: { color: COLORS[0], width: 3 }, marker: { size: 7 }, hovertemplate: "%{x}<br>%{y:.1f} miliardi di euro<extra></extra>" },
        { type: "scatter", mode: "lines+markers", name: "Pensionati INPS (rapporto annuale)", x: spendingInps.years, y: spendingInps.values.map(function (value) { return value === null ? null : value / 1000000000; }), connectgaps: false, line: { color: COLORS[2], width: 2.5, dash: "dot" }, marker: { size: 7 }, hovertemplate: "%{x}<br>%{y:.1f} miliardi di euro<extra></extra>" }
      ];
    } else if (metric === "contributions") {
      var contributions = denseYears(rowsByIndicator(annual, "entrate_contributive_inps"));
      traces = [{ type: "scatter", mode: "lines+markers", name: "Contributi INPS", x: contributions.years, y: contributions.values.map(function (value) { return value === null ? null : value / 1000000000; }), connectgaps: false, line: { color: COLORS[1], width: 3 }, marker: { size: 7 }, hovertemplate: "%{x}<br>%{y:.1f} miliardi di euro<extra></extra>" }];
      layout.showlegend = false;
    } else if (metric === "pensions_pensioners") {
      traces = [
        ["pensioni_vigenti", "Pensioni complessive", COLORS[0], false],
        ["pensionati", "Pensionati complessivi", COLORS[2], false],
        ["pensioni_vigenti", "Pensioni INPS", COLORS[0], true],
        ["pensionati", "Pensionati INPS", COLORS[2], true]
      ].map(function (item) {
        var series = denseYears(rowsByIndicator(annual, item[0]).filter(function (row) {
          return row.area === (item[3] ? "Italia - INPS" : "Italia - complessivi") && toNumber(row.anno) >= 2018;
        }));
        return {
          type: "scatter", mode: "lines+markers", name: item[1], x: series.years,
          y: series.values.map(function (n) { return n === null ? null : n / 1000000; }),
          customdata: series.values.map(function (n) { return fmt(n); }),
          line: { color: item[2], width: 3, dash: item[3] ? "dash" : "solid" }, marker: { size: 7 },
          hovertemplate: item[1] + "<br>%{x} · %{customdata}<extra></extra>"
        };
      });
      layout.yaxis.title = "milioni";
    } else if (metric === "income") {
      var income = denseYears(rowsByIndicator(annual, "reddito_pensionistico_medio_mensile").filter(function (row) { return row.area === "Italia - complessivi" && toNumber(row.anno) >= 2018; }));
      traces = [{ type: "scatter", mode: "lines+markers", name: "Reddito pensionistico medio mensile", x: income.years, y: income.values, connectgaps: false, line: { color: COLORS[3], width: 3 }, marker: { size: 8 }, hovertemplate: "%{x}<br>%{y:,.0f} euro al mese<extra></extra>" }];
      layout.yaxis.title = "euro al mese";
      layout.showlegend = false;
    }
    plot("piSystemSeriesChart", traces, layout);
  }

  function renderTransferComponentsChart() {
    var rows = rowsByIndicator(tableRows("state_transfers"), "trasferimenti_stato_inps_per_componente");
    var years = Array.from(new Set(rows.map(function (row) { return toNumber(row.anno); }))).filter(Boolean).sort();
    var available = Array.from(new Set(rows.map(function (row) { return row.categoria_analitica; })));
    var selected = state.transferComponents.length ? state.transferComponents : available;
    var labels = {};
    rows.forEach(function (row) { labels[row.categoria_analitica] = row.voce_nome; });
    var traces = selected.map(function (component, index) {
      var byYear = {};
      rows.filter(function (row) { return row.categoria_analitica === component; }).forEach(function (row) { byYear[toNumber(row.anno)] = toNumber(row.valore); });
      return {
        type: "bar",
        name: labels[component] || text(component),
        x: years.map(String),
        y: years.map(function (year) { return byYear[year] === undefined ? null : byYear[year] / 1000000000; }),
        marker: { color: COLORS[index % COLORS.length] },
        hovertemplate: "%{x}<br>%{fullData.name}: %{y:.1f} miliardi di euro<extra></extra>"
      };
    });
    plot("piTransferComponentsChart", traces, {
      barmode: "stack",
      xaxis: { type: "category", fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      yaxis: { title: "miliardi di euro", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      legend: { orientation: "h", x: 0, y: -0.32, font: { color: cssVar("--muted", "#b9b2aa") } },
      margin: { t: 18, r: 18, b: 100, l: 72 }
    });
  }

  function renderContributionCoverageChart() {
    var rows = rowsByIndicator(tableRows("demography_work"), "rapporto_contributi_reddito_pensionistico_inps");
    if (!rows.length) rows = rowsByIndicator(tableRows("demography_work"), "copertura_spesa_contributi");
    rows = rows
      .sort(function (a, b) { return toNumber(a.anno) - toNumber(b.anno); });
    plot("piContributionCoverageChart", [{
      type: "scatter",
      mode: "lines+markers",
      name: "Contributi / reddito pensionistico INPS",
      x: rows.map(function (row) { return row.anno; }),
      y: rows.map(function (row) { return toNumber(row.valore); }),
      line: { color: COLORS[3], width: 3 },
      marker: { size: 8 },
      hovertemplate: "%{x}<br>Entrate contributive pari al %{y:.1f}% del reddito pensionistico del perimetro INPS<extra></extra>"
    }], {
      showlegend: false,
      xaxis: { dtick: 1, fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      yaxis: { title: "% del reddito pensionistico INPS", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") }
    });
  }

  function renderPensionIncomeChart() {
    var rows = rowsByIndicator(tableRows("annual_pensions"), "reddito_pensionistico_medio_mensile")
      .filter(function (row) { return row.area === "Italia - complessivi" && toNumber(row.anno) >= 2018; });
    var series = denseYears(rows);
    plot("piPensionIncomeChart", [{
      type: "scatter",
      mode: "lines+markers",
      name: "Reddito pensionistico medio mensile",
      x: series.years,
      y: series.values,
      connectgaps: false,
      line: { color: COLORS[3], width: 3 },
      marker: { size: 8 },
      hovertemplate: "%{x}<br>%{y:,.0f} euro al mese<extra></extra>"
    }], { showlegend: false, xaxis: { dtick: 1, fixedrange: true, gridcolor: cssVar("--line", "#303030") }, yaxis: { title: "euro al mese", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") } });
  }

  function renderCountChart(id, indicator, preferredArea, label, color) {
    var allRows = rowsByIndicator(tableRows("annual_pensions"), indicator).filter(function (row) {
      return row.area === preferredArea && toNumber(row.anno) >= 2018;
    });
    var rows = [];
    Array.from(new Set(allRows.map(function (row) { return row.anno; }))).sort().forEach(function (year) {
      var candidates = allRows.filter(function (row) { return row.anno === year; });
      var selected = candidates.filter(function (row) { return row.area === preferredArea; })[0] || candidates[0];
      if (selected) rows.push(selected);
    });
    var traces = [{
        type: "scatter",
        mode: "lines+markers",
        name: label,
        x: rows.map(function (row) { return row.anno; }),
        y: rows.map(function (row) { return toNumber(row.valore) / 1000000; }),
        text: rows.map(function (row) { return row.area; }),
        line: { color: color, width: 3 },
        marker: { size: 7 },
        hovertemplate: "%{x}<br>%{y:.2f} milioni<br>%{text}<extra></extra>"
      }];
    plot(id, traces, {
      showlegend: false,
      xaxis: { dtick: 1, fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      yaxis: { title: "milioni", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") }
    });
  }

  function renderPensionsChart() {
    renderCountChart("piPensionsChart", "pensioni_vigenti", "Italia - INPS", "Pensioni vigenti", COLORS[0]);
  }

  function renderPensionersChart() {
    renderCountChart("piPensionersChart", "pensionati", "Italia - complessivi", "Pensionati", COLORS[2]);
  }

  function renderRateChart() {
    var rows = tableRows("system_parameters")
      .filter(function (row) { return row.parametro_id === "aliquota_ivs_fpld_totale_fine_anno"; })
      .sort(function (a, b) { return a.anno - b.anno; });
    var current = tableRows("system_parameters").filter(function (row) { return row.parametro_id === "aliquota_ivs_standard_ago_corrente"; });
    var traces = [{
      type: "scatter",
      mode: "lines",
      name: "FPLD totale a fine anno",
      x: rows.map(function (row) { return row.anno; }),
      y: rows.map(function (row) { return row.valore; }),
      line: { color: COLORS[0], width: 3 }
    }];
    if (current.length) {
      traces.push({
        type: "scatter",
        mode: "markers",
        name: "Riferimento corrente AGO/FPLD",
        x: current.map(function (row) { return row.anno; }),
        y: current.map(function (row) { return row.valore; }),
        marker: { color: COLORS[2], size: 11, symbol: "diamond" }
      });
    }
    plot("piRateChart", traces, { yaxis: { title: "%", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") } });
  }

  function renderEuropeChart() {
    var comparison = tableRows("european_comparison");
    var rows = rowsByIndicator(comparison, "spesa_pensionistica_pil_esspros");
    var countries = ["Italia", "Unione europea (27)"].concat(state.europeCountries);
    var colors = { "Italia": COLORS[0], "Unione europea (27)": COLORS[2] };
    var traces = countries.map(function (country, index) {
      var countryRows = rows.filter(function (row) { return row.paese === country; })
        .sort(function (a, b) { return toNumber(a.anno) - toNumber(b.anno); });
      if (!countryRows.length) return null;
      return {
        type: "scatter",
        mode: country === "Italia" ? "lines+markers" : "lines",
        name: country,
        x: countryRows.map(function (row) { return row.anno; }),
        y: countryRows.map(function (row) { return row.valore; }),
        line: { color: colors[country] || COLORS[(index + 1) % COLORS.length], width: country === "Italia" ? 4 : 2.2, dash: country === "Unione europea (27)" ? "dash" : "solid" },
        marker: { size: 6 },
        hovertemplate: country + "<br>%{x}: %{y:.1f}% del PIL<extra></extra>"
      };
    }).filter(Boolean);
    plot("piEuropeChart", traces, {
      xaxis: { dtick: 2, fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      yaxis: { title: "% del PIL", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      legend: { orientation: "h", x: 0, y: -0.24, font: { color: cssVar("--muted", "#b9b2aa") } }
    });
  }

  function renderReplacementRateChart() {
    var title = byId("piReplacementTitle");
    var tag = byId("piReplacementTag");
    var note = byId("piReplacementNote");
    var credit = byId("piReplacementCredit");
    if (state.replacementSeries === "eurostat_aggregate") {
      var rows = rowsByIndicator(tableRows("european_comparison"), "tasso_sostituzione_aggregato_eurostat")
        .filter(function (row) { return row.paese === "Italia" && row.definizione === "aggregato|" + state.replacementSex; })
        .sort(function (a, b) { return toNumber(a.anno) - toNumber(b.anno); });
      if (title) title.textContent = "Tasso di sostituzione aggregato";
      if (tag) tag.textContent = "Eurostat, " + (rows[0] ? rows[0].anno : "") + "-" + (rows[rows.length - 1] ? rows[rows.length - 1].anno : "");
      if (note) note.textContent = "Rapporto aggregato tra pensione individuale mediana lorda delle persone 65-74 e reddito individuale mediano lordo da lavoro delle persone 50-59. E' annuale e osservato, ma non coincide con il tasso RGS di un profilo tipo.";
      if (credit) credit.textContent = "Fonte: Eurostat, dataset ilc_pnp3. Elaborazione di Nazareno Lecis.";
      plot("piReplacementRateChart", [{
        type: "scatter",
        mode: "lines+markers",
        name: "Italia",
        x: rows.map(function (row) { return row.anno; }),
        y: rows.map(function (row) { return row.valore; }),
        line: { color: COLORS[0], width: 3 },
        marker: { size: 8 },
        hovertemplate: "%{x}<br>%{y:.1f}%<extra>Tasso aggregato</extra>"
      }], {
        showlegend: false,
        xaxis: { dtick: 1, fixedrange: true, gridcolor: cssVar("--line", "#303030") },
        yaxis: { title: "%", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") }
      });
      return;
    }

    var target = [state.replacementWorker, state.replacementCoverage, state.replacementMeasure].join("|");
    var rgsRows = rowsByIndicator(tableRows("european_comparison"), "tasso_sostituzione_rgs")
      .filter(function (row) { return row.definizione === target; })
      .sort(function (a, b) { return toNumber(a.anno) - toNumber(b.anno); });
    var observed = rgsRows.filter(function (row) { return toNumber(row.anno) <= 2020; });
    var projections = rgsRows.filter(function (row) { return toNumber(row.anno) >= 2030; });
    var bridge = [];
    var ref2020 = observed.filter(function (row) { return toNumber(row.anno) === 2020; })[0];
    var proj2030 = projections.filter(function (row) { return toNumber(row.anno) === 2030; })[0];
    if (ref2020 && proj2030) bridge = [ref2020, proj2030];
    if (title) title.textContent = "Tasso di sostituzione: profilo RGS e proiezioni";
    if (tag) tag.textContent = "scenario RGS";
    if (note) note.textContent = "Rapporto tra prima pensione e ultima retribuzione o reddito del profilo selezionato. I punti 2010 e 2020 sono valori di riferimento della tavola RGS; il segmento tratteggiato collega 2020 al primo scenario futuro, mentre i valori dal 2030 sono proiezioni dello scenario nazionale base.";
    if (credit) credit.textContent = "Fonte: MEF-RGS, Rapporto n. 26/2025, Tavola 6.4. Elaborazione di Nazareno Lecis.";
    plot("piReplacementRateChart", [
      { type: "scatter", mode: "lines+markers", name: "Valori di riferimento", x: observed.map(function (row) { return row.anno; }), y: observed.map(function (row) { return row.valore; }), line: { color: COLORS[0], width: 3 }, marker: { size: 8 }, hovertemplate: "%{x}<br>%{y:.1f}%<extra>Valore di riferimento</extra>" },
      { type: "scatter", mode: "lines", name: "Collegamento 2020-2030", x: bridge.map(function (row) { return row.anno; }), y: bridge.map(function (row) { return row.valore; }), line: { color: COLORS[3], width: 2.5, dash: "dash" }, hoverinfo: "skip", showlegend: false },
      { type: "scatter", mode: "lines+markers", name: "Proiezione RGS", x: projections.map(function (row) { return row.anno; }), y: projections.map(function (row) { return row.valore; }), line: { color: COLORS[3], width: 3, dash: "dash" }, marker: { size: 8, symbol: "diamond" }, hovertemplate: "%{x}<br>%{y:.1f}%<extra>Proiezione RGS</extra>" }
    ], {
      xaxis: { dtick: 10, fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      yaxis: { title: "% dell'ultima retribuzione o reddito", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      legend: { orientation: "h", x: 0, y: -0.24, font: { color: cssVar("--muted", "#b9b2aa") } }
    });
  }

  // Una riga per fascia, anno, sesso e misura. Gli estremi appartengono alla
  // fonte: nessuna suddivisione di una classe aperta o di una classe più larga.
  function distributionBand(row) {
    var min = toNumber(row.classe_importo_min);
    var max = toNumber(row.classe_importo_max);
    if (min === null || (max !== null && max < min)) return null;
    if (max === null) return fmt(min, 2) + " e oltre";
    return (min === 0 ? "Fino a " : fmt(min, 2) + "–") + fmt(max, 2);
  }

  function distributionPopulation(row) {
    // Il pacchetto storico 1988 era codificato come sottoinsieme INPS.
    return row.misura_distribuzione === "reddito_pensionistico_mensile_complessivo" ? "pensionati" : row.popolazione;
  }

  function distributionMeasures(scope) {
    if (scope === "pensioni") return {
      count: { indicator: "pensioni_per_classe_importo", label: "Numero di pensioni", title: "Pensioni per importo mensile lordo" },
      total: { indicator: "spesa_per_classe_importo", label: "Spesa annua lorda", title: "Spesa annua per importo della pensione" },
      average: { indicator: "importo_medio_pensione_mensile_classe", label: "Importo medio lordo mensile", title: "Importo medio lordo per pensione" }
    };
    var measures = {
      count: { indicator: "pensionati_per_classe_reddito_pensionistico", label: "Numero di pensionati", title: "Pensionati per reddito mensile lordo" },
      total: { indicator: "reddito_pensionistico_totale", label: "Reddito annuo lordo totale", title: "Reddito pensionistico annuo per fascia" },
      average: { indicator: "reddito_pensionistico_medio_mensile_classe", label: "Reddito medio lordo mensile", title: "Reddito medio lordo per pensionato" }
    };
    if (scope === "pensionati_inps") {
      measures.net_average = { indicator: "reddito_pensionistico_netto_stimato_medio_mensile_classe", label: "Netto medio mensile simulato", title: "Reddito netto mensile simulato" };
      measures.net_total = { indicator: "reddito_pensionistico_netto_stimato_totale", label: "Netto annuo totale simulato", title: "Reddito netto annuo simulato per fascia" };
    }
    return measures;
  }

  function distributionRows() {
    var measure = distributionMeasures(state.distributionScope)[state.distributionMetric];
    return tableRows("pensioner_distribution").filter(function (row) {
      return distributionPopulation(row) === state.distributionScope && row.indicatore_id === measure.indicator &&
        toNumber(row.valore) !== null && distributionBand(row) !== null;
    });
  }

  function distributionSummary(rows, noun) {
    if (state.distributionMetric !== "count" || !rows.length || toNumber(rows[0].classe_importo_min) !== 0) return "";
    function countFrom(min) {
      return rows.reduce(function (sum, row) {
        return sum + (toNumber(row.classe_importo_min) >= min ? toNumber(row.valore) : 0);
      }, 0);
    }
    var total = countFrom(0);
    if (!total) return "";
    var parts = [fmt(total) + " " + noun];
    [3000, 5000].forEach(function (min) {
      if (!rows.some(function (r) { return toNumber(r.classe_importo_min) === min; })) return;
      var count = countFrom(min);
      parts.push(fmt(count) + " da " + fmt(min) + " € in su (" + fmt(100 * count / total, 1) + "%)");
    });
    return parts.join(" · ");
  }

  function renderDistributions() {
    var scope = state.distributionScope;
    var year = state.distributionYear;
    var metric = state.distributionMetric;
    var measure = distributionMeasures(scope)[metric];
    var isPensions = scope === "pensioni";
    var subset = scope === "pensionati_inps";
    var noun = isPensions ? "pensioni" : "pensionati";
    var count = metric === "count";
    var average = metric === "average" || metric === "net_average";
    var net = metric === "net_average" || metric === "net_total";
    var rows = distributionRows().filter(function (row) {
      return toNumber(row.anno) === year && row.sesso === state.distributionSex;
    }).sort(function (a, b) { return a.classe_importo_min - b.classe_importo_min; });
    var summary = byId("piDistributionSummary");
    summary.textContent = distributionSummary(rows, noun);
    summary.hidden = !summary.textContent;
    byId("piDistributionTitle").textContent = measure.title;
    byId("piDistributionTag").textContent = [year, state.distributionSex].filter(Boolean).join(" · ");
    var note = byId("piDistributionNote");
    var credit = byId("piDistributionCredit");
    if (!rows.length) {
      note.textContent = credit.textContent = "";
      showEmpty("piDistributionChart");
      return;
    }
    var description = isPensions
      ? "Ogni pensione rientra nella fascia del suo importo mensile lordo in euro. Chi riceve due pensioni compare due volte."
      : "Ogni persona compare una sola volta nella fascia che corrisponde alla somma mensile lorda delle sue pensioni, in euro.";
    var source;
    if (subset) {
      description += " La tavola INPS comprende chi riceve almeno una prestazione dall’Istituto.";
      var last = rows[rows.length - 1];
      if (toNumber(last.classe_importo_max) === null) {
        description += " L’ultima fascia raggruppa i redditi da " + fmt(last.classe_importo_min, 2) + " euro in su.";
      }
      source = "INPS, appendice statistica del Rapporto annuale, tavola 3.4";
    } else if (year <= 2017) {
      source = "INPS, Open Data, dataset " + (isPensions ? "1650" : "1988");
      if (isPensions) {
        description += " La serie storica disponibile parte da 250 euro. Il numero di pensioni è una stima ricavata dagli importi annui e dalle medie mensili pubblicate.";
      }
    } else {
      source = "INPS, Casellario centrale dei pensionati, tavola " + (isPensions ? "6" : "7");
      if (!count) description += " L’INPS arrotonda gli importi annui di ciascuna fascia al milione di euro.";
    }
    if (average) description += " La media mensile equivale al totale annuo della fascia diviso per il numero di " + noun + " e per 12.";
    if (net) {
      description += " La simulazione calcola l’IRPEF sul reddito medio della fascia, con la detrazione per pensione. Se resta IRPEF dovuta, stima anche le addizionali locali";
      description += (year === 2023 ? " al 2%" : year === 2024 || year === 2025 ? " al 2,1%" : "") + ". Esclude altri redditi e agevolazioni personali. Il netto individuale può variare.";
    }
    note.textContent = description;
    credit.textContent = "Fonte: " + source + ", " + year + ". Elaborazione di Nazareno Lecis.";

    var scale = count ? 1000000 : (average ? 1 : 1000000000);
    var unit = count ? "milioni di " + noun : (average ? "euro al mese" : "miliardi di euro annui");
    var values = rows.map(function (row) { return toNumber(row.valore) / scale; });
    var labels = rows.map(distributionBand);
    plot("piDistributionChart", [{
      type: "bar",
      orientation: "h",
      name: measure.label,
      x: values,
      y: labels,
      text: rows.map(function (row) {
        return count ? fmt(row.valore) : (average ? fmt(row.valore) + " €" : fmt(row.valore / scale, 3) + " mld");
      }),
      textposition: "outside",
      cliponaxis: false,
      textfont: { color: cssVar("--text", "#f5f2ed"), size: 12 },
      customdata: rows.map(function (row) {
        return count ? fmt(row.valore) + " " + noun : (average ? fmt(row.valore, 2) + " €/mese" : fmt(row.valore) + " €/anno");
      }),
      marker: { color: isPensions ? COLORS[0] : COLORS[2] },
      hovertemplate: "%{y} € lordi al mese<br>%{customdata}<extra></extra>"
    }], {
      showlegend: false,
      height: Math.max(375, 66 + 34 * rows.length),
      xaxis: { title: unit, rangemode: "tozero", fixedrange: true, nticks: 5, gridcolor: cssVar("--line", "#303030") },
      yaxis: { type: "category", categoryorder: "array", categoryarray: labels, autorange: "reversed", fixedrange: true, ticks: "outside", ticklen: 5, tickcolor: "transparent", tickfont: { size: 12 }, automargin: true },
      margin: { t: 10, r: 82, b: 56, l: 110 }
    });
  }

  function ageSortValue(label) {
    var value = text(label).toLowerCase();
    if (value.indexOf("fino") >= 0) return 0;
    if (value.indexOf("20") >= 0) return 1;
    if (value.indexOf("40") >= 0) return 2;
    if (value.indexOf("60 a 64") >= 0) return 3;
    if (value.indexOf("65 a 69") >= 0) return 4;
    if (value.indexOf("70") >= 0) return 5;
    if (value.indexOf("80") >= 0) return 6;
    return 99;
  }

  function rowsForAgeDistribution(indicator, year, sex) {
    var base = tableRows("pensioner_distribution").filter(function (row) {
      return row.popolazione === "pensionati_inps" && row.indicatore_id === indicator && toNumber(row.anno) === year;
    });
    return base.filter(function (row) { return row.sesso === sex; })
      .sort(function (a, b) { return ageSortValue(a.classe_eta) - ageSortValue(b.classe_eta); });
  }

  function renderAgeDistributionChart() {
    var isAverage = state.ageDistributionMetric === "average";
    var rows = rowsForAgeDistribution(isAverage ? "reddito_pensionistico_medio_mensile_eta" : "pensionati_per_classe_eta", state.ageDistributionYear, state.ageDistributionSex);
    if (!rows.length) return showEmpty("piAgeDistributionChart");
    var averages = rowsForAgeDistribution("reddito_pensionistico_medio_mensile_eta", state.ageDistributionYear, state.ageDistributionSex);
    var avgByAge = {};
    averages.forEach(function (row) { avgByAge[row.classe_eta] = toNumber(row.valore); });
    var tag = byId("piAgeDistributionTag");
    var note = byId("piAgeDistributionNote");
    if (tag) tag.textContent = state.ageDistributionYear + " · " + state.ageDistributionSex;
    if (note) {
      note.textContent = isAverage ? "Per ogni classe di età il reddito annuo lordo è diviso per il numero di pensionati e per 12 mesi." : "Le barre contano i pensionati INPS per classe di età. Seleziona una barra per leggere anche il reddito medio mensile lordo.";
      var classified = rowsForAgeDistribution("pensionati_per_classe_eta", state.ageDistributionYear, state.ageDistributionSex);
      var reported = tableRows("pensioner_distribution").filter(function (r) {
        return r.popolazione === "pensionati_inps" && r.indicatore_id === "pensionati_per_classe_reddito_pensionistico" &&
          r.anno === state.ageDistributionYear && r.sesso === state.ageDistributionSex;
      });
      function sumCounts(list) { return list.reduce(function (n, r) { return n + toNumber(r.valore); }, 0); }
      var gap = sumCounts(reported) - sumCounts(classified);
      if (reported.length && gap > 0) note.textContent += " La tavola per età comprende " + fmt(gap) + " persone in meno rispetto alla tavola per reddito dello stesso anno.";
    }
    plot("piAgeDistributionChart", [{
      type: "bar",
      name: isAverage ? "Reddito medio" : "Pensionati",
      x: rows.map(function (row) { return row.classe_eta; }),
      y: rows.map(function (row) { return toNumber(row.valore) / (isAverage ? 1 : 1000000); }),
      customdata: rows.map(function (row) { return avgByAge[row.classe_eta]; }),
      marker: { color: COLORS[5] },
      hovertemplate: isAverage ? "%{x}<br>%{y:,.0f} euro al mese<extra>annuo / 12</extra>" : "%{x}<br>%{y:.2f} mln pensionati<br>equivalente mensile: %{customdata:,.0f} euro<extra></extra>"
    }], {
      yaxis: { title: isAverage ? "euro al mese" : "milioni di pensionati", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      margin: { t: 18, r: 18, b: 88, l: 72 }
    });
  }

  function retirementManagementLabel(value) {
    return {
      fondo_pensioni_lavoratori_dipendenti: "Fondo lavoratori dipendenti",
      gestioni_lavoratori_autonomi: "Gestioni lavoratori autonomi"
    }[value] || text(value).replace(/_/g, " ");
  }

  function retirementMetricConfig(metric) {
    return {
      eta_media_decorrenza_pensione: {
        title: "Età media alla decorrenza",
        tag: "anni",
        axis: "anni",
        suffix: " anni",
        scale: 1,
        color: COLORS[0],
        note: "Età media alla decorrenza delle pensioni di vecchiaia, anzianità/anticipate e prepensionamenti vigenti al 31.12.2025, classificate per anno di decorrenza. Non è la media di tutti i pensionamenti liquidati nell'anno."
      },
      pensioni_decorrenza_vecchiaia_anticipate_vigenti: {
        title: "Pensioni vigenti per anno di decorrenza",
        tag: "trattamenti",
        axis: "migliaia di pensioni",
        suffix: " mila pensioni",
        scale: 1000,
        color: COLORS[2],
        note: "Numero di pensioni di vecchiaia, anzianità/anticipate e prepensionamenti ancora vigenti al 31.12.2025, per anno di decorrenza."
      },
      importo_medio_pensione_mensile_decorrenza: {
        title: "Importo lordo medio per anno di decorrenza",
        tag: "euro al mese",
        axis: "euro al mese",
        suffix: " euro al mese",
        scale: 1,
        color: COLORS[3],
        note: "Importo lordo medio mensile al 31.12.2025 delle pensioni vigenti, classificate per anno di decorrenza."
      }
    }[metric];
  }

  function renderRetirementAgeChart() {
    var config = retirementMetricConfig(state.retirementAgeMetric);
    var rows = tableRows("retirement_flows").filter(function (row) {
      return row.misura === "eta_decorrenza_pensioni_vigenti" &&
        row.indicatore_id === state.retirementAgeMetric &&
        row.gestione_id === state.retirementAgeManagement &&
        row.sesso === state.retirementAgeSex;
    }).sort(function (a, b) { return toNumber(a.anno) - toNumber(b.anno); });
    var title = byId("piRetirementAgeTitle");
    var tag = byId("piRetirementAgeTag");
    var note = byId("piRetirementAgeNote");
    if (title) title.textContent = config.title;
    if (tag) tag.textContent = retirementManagementLabel(state.retirementAgeManagement) + " - " + config.tag;
    if (note) note.textContent = config.note + " Fonte: Appendice statistica INPS, tavole 3.15a e 3.15b; natura del dato: osservato amministrativo, con perimetro dichiarato.";
    plot("piRetirementAgeChart", [{
      type: "scatter",
      mode: "lines+markers",
      name: retirementManagementLabel(state.retirementAgeManagement),
      x: rows.map(function (row) { return row.anno; }),
      y: rows.map(function (row) { return toNumber(row.valore) / config.scale; }),
      line: { color: config.color, width: 3 },
      marker: { size: 7 },
      hovertemplate: "%{x}<br>%{y:,.2f}" + config.suffix + "<extra>Dato osservato INPS</extra>"
    }], {
      showlegend: false,
      xaxis: { dtick: 1, fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      yaxis: { title: config.axis, rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") }
    });
  }

  function ageBandSort(label) {
    var n = text(label).match(/\d+/);
    if (!n) return 999;
    return Number(n[0]);
  }

  function renderRetirementAgeDistributionChart() {
    var base = tableRows("retirement_flows").filter(function (row) {
      return row.indicatore_id === "pensioni_liquidate_per_classe_eta" && toNumber(row.anno) === state.retirementDistributionYear &&
        !/^totale/i.test(text(row.classe_eta)) && Number.isInteger(toNumber(row.valore));
    });
    var grouped = {};
    base.filter(function (row) {
      return state.retirementDistributionSex === "Totale" ? row.sesso !== "Totale" : row.sesso === state.retirementDistributionSex;
    }).forEach(function (row) {
      grouped[row.classe_eta] = (grouped[row.classe_eta] || 0) + (toNumber(row.valore) || 0);
    });
    var rows = Object.keys(grouped).map(function (age) { return { classe_eta: age, valore: grouped[age] }; })
      .sort(function (a, b) { return ageBandSort(a.classe_eta) - ageBandSort(b.classe_eta); });
    var note = byId("piRetirementDistributionNote");
    var tag = byId("piRetirementDistributionTag");
    if (tag) tag.textContent = state.retirementDistributionYear + " · " + state.retirementDistributionSex;
    if (note) note.textContent = "Il grafico comprende le pensioni liquidate dalla Gestione dipendenti pubblici per cui è disponibile la classe di età. L’anno indica la decorrenza delle pensioni incluse nella rilevazione.";
    plot("piRetirementDistributionChart", [{
      type: "bar",
      name: "Pensioni liquidate",
      x: rows.map(function (row) { return row.classe_eta; }),
      y: rows.map(function (row) { return row.valore; }),
      marker: { color: COLORS[5] },
      hovertemplate: "%{x}<br>%{y:,.0f} pensioni liquidate<extra>Dato osservato INPS</extra>"
    }], {
      showlegend: false,
      yaxis: { title: "pensioni liquidate", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      margin: { t: 18, r: 18, b: 88, l: 72 }
    });
  }

  function renderProfessionChart() {
    var rows = tableRows("managements");
    var note = byId("piProfessionNote");
    var tag = byId("piProfessionTag");
    if (state.professionMeasure === "importo_medio_pensione") {
      rows = rows.filter(function (row) { return text(row.fonte_id).indexOf("inps_appendice") === 0; });
      if (note) note.textContent = "Importo lordo medio mensile per prestazione. Le appendici statistiche coprono il 2022–2025. I dati precedenti si riferiscono a un insieme diverso di prestazioni.";
      if (tag) tag.textContent = "appendici 2022-2025";
    } else {
      if (note) note.textContent = "I punti pieni indicano i dati osservati. I punti vuoti indicano le stime ottenute per interpolazione lineare dal 2019 al 2021 per i dipendenti pubblici e dal 2018 al 2021 per le altre gestioni.";
      if (tag) tag.textContent = "2010-2025";
    }
    var counts = {};
    rows.filter(function (row) { return row.indicatore_id === "pensioni_vigenti"; }).forEach(function (row) {
      counts[row.anno + "|" + row.gestione_id] = toNumber(row.valore) || 0;
    });
    var grouped = {};
    rows.filter(function (row) { return row.indicatore_id === state.professionMeasure; }).forEach(function (row) {
      var key = (row.gruppo_gestione || "altre_gestioni") + "|" + row.anno;
      var value = toNumber(row.valore) || 0;
      var weight = state.professionMeasure === "importo_medio_pensione" ? (counts[row.anno + "|" + row.gestione_id] || 0) : 1;
      grouped[key] = grouped[key] || { total: 0, weight: 0, interpolated: false };
      grouped[key].total += state.professionMeasure === "importo_medio_pensione" ? value * weight : value;
      grouped[key].weight += weight;
      grouped[key].interpolated = grouped[key].interpolated || text(row.fonte_id) === "elaborazione_repo" && text(row.note).toLowerCase().indexOf("interpolazione") >= 0;
    });
    var categories = Array.from(new Set(Object.keys(grouped).map(function (key) { return key.split("|")[0]; }))).sort();
    var observedYears = Array.from(new Set(Object.keys(grouped).map(function (key) { return Number(key.split("|")[1]); }))).sort();
    var years = [];
    if (observedYears.length) {
      for (var year = observedYears[0]; year <= observedYears[observedYears.length - 1]; year += 1) years.push(year);
    }
    function professionValue(cell) {
      if (!cell) return null;
      return state.professionMeasure === "importo_medio_pensione" ? cell.total / cell.weight : cell.total / 1000000;
    }
    var traces = [];
    categories.forEach(function (category, index) {
      var color = COLORS[index % COLORS.length];
      var values = years.map(function (year) {
        var cell = grouped[category + "|" + year];
        if (!cell || cell.interpolated) return null;
        return professionValue(cell);
      });
      traces.push({
        type: "scatter",
        mode: "lines+markers",
        name: labelGroup(category),
        legendgroup: category,
        x: years,
        y: values,
        line: { color: color, width: 2.5 },
        marker: { size: 7 },
        connectgaps: false,
        hovertemplate: labelGroup(category) + "<br>%{x}: %{y:,.2f}" + (state.professionMeasure === "importo_medio_pensione" ? " euro al mese" : " mln prestazioni") + "<extra>Dato osservato</extra>"
      });
      if (state.professionMeasure !== "importo_medio_pensione") {
        var bridgeYears = years.filter(function (year) {
          if (!grouped[category + "|" + year]) return false;
          return [year - 1, year, year + 1].some(function (y) {
            var cell = grouped[category + "|" + y];
            return cell && cell.interpolated;
          });
        });
        if (bridgeYears.length > 1) {
          traces.push({
            type: "scatter",
            mode: "lines+markers",
            name: labelGroup(category) + " - interpolazione",
            legendgroup: category,
            x: bridgeYears,
            y: bridgeYears.map(function (year) { return professionValue(grouped[category + "|" + year]); }),
            customdata: bridgeYears.map(function (year) { return grouped[category + "|" + year].interpolated ? "Stima interpolata" : "Dato osservato"; }),
            line: { color: color, width: 2, dash: "dash" },
            marker: { size: 8, symbol: bridgeYears.map(function (year) { return grouped[category + "|" + year].interpolated ? "circle-open" : "circle"; }) },
            showlegend: false,
            hovertemplate: labelGroup(category) + "<br>%{x}: %{y:,.2f} mln prestazioni<extra>%{customdata}</extra>"
          });
        }
      }
    });
    plot("piProfessionChart", traces, {
      margin: { t: 18, r: 18, b: 70, l: 72 },
      legend: { orientation: "h", x: 0, y: -0.24, font: { color: cssVar("--muted", "#b9b2aa") } },
      xaxis: { dtick: 1, fixedrange: true, gridcolor: cssVar("--line", "#303030") },
      yaxis: { title: state.professionMeasure === "importo_medio_pensione" ? "euro al mese" : "milioni di prestazioni", rangemode: "tozero", fixedrange: true, gridcolor: cssVar("--line", "#303030") }
    });
  }

  function categoryLabel(category) {
    return MAP_CATEGORY_LABELS[category || "totale"] || text(category);
  }

  function rowCategory(row) {
    return text(row.categoria_pensione || "totale") || "totale";
  }

  function mapDataMetric(metric, category) {
    if ((category || "totale") !== "totale" && metric === "pensionati") return "pensioni_vigenti";
    return metric;
  }

  function metricLabel(metric, category) {
    var isCategory = (category || "totale") !== "totale";
    if (metric === "pensionati") return isCategory ? "Numero di pensioni" : "Numero di pensionati";
    if (metric === "pensionati_percentuale_popolazione") return isCategory ? "Pensioni ogni 100 residenti" : "Pensionati ogni 100 residenti";
    return {
      importo_medio_pensione_mensile_regionale: "Importo medio lordo della pensione",
      spesa_pensionistica_regionale: "Spesa pensionistica complessiva lorda",
      spesa_pensionistica_percentuale_pil: "Spesa pensionistica sul PIL regionale"
    }[metric] || metric;
  }

  function metricUnit(metric, category) {
    if (metric === "pensionati") return (category || "totale") === "totale" ? "pensionati" : "pensioni";
    if (metric === "spesa_pensionistica_regionale") return "miliardi di euro";
    if (metric === "importo_medio_pensione_mensile_regionale") return "euro al mese";
    if (metric === "pensionati_percentuale_popolazione") return (category || "totale") === "totale" ? "pensionati per 100 residenti" : "pensioni per 100 residenti";
    return "%";
  }

  function regionName(name) {
    var value = text(name);
    if (value.indexOf("Valle d'Aosta") === 0 || value.indexOf("Valle D'Aosta") === 0) return "Valle d'Aosta";
    if (value.indexOf("Trentino") === 0) return "Trentino-Alto Adige";
    if (value.indexOf("Friuli") === 0) return "Friuli Venezia Giulia";
    if (value.indexOf("Emilia") === 0) return "Emilia-Romagna";
    return value;
  }

  function regionSlug(name) {
    var value = regionName(name);
    if (value === "Valle d'Aosta") return "valle_d_aosta_vallee_d_aoste";
    if (value === "Trentino-Alto Adige") return "trentino_alto_adige_sudtirol";
    return value.toLowerCase().replace(/'/g, "").replace(/-/g, "_").replace(/\s+/g, "_");
  }

  function regionRowsAllYears(metric, category) {
    var dataMetric = mapDataMetric(metric, category);
    var allowed = new Set(toArray(state.geojson && state.geojson.features).map(function (f) { return f.properties.slug; }));
    return tableRows("territorial").filter(function (row) {
      return row.livello_territoriale === "regione" && row.indicatore_id === dataMetric && rowCategory(row) === category &&
        allowed.has(regionSlug(row.nome_territorio)) && toNumber(row.valore) !== null;
    });
  }

  function regionRows(metric) {
    var category = state.mapCategory || "totale";
    var rows = regionRowsAllYears(metric, category);
    var year = state.mapYear || Math.max.apply(null, rows.map(function (row) { return toNumber(row.anno) || 0; }));
    return rows.filter(function (row) { return toNumber(row.anno) === year; });
  }

  function regionMapValue(row, metric) {
    var value = toNumber(row.valore);
    return metric === "spesa_pensionistica_regionale" ? value / 1000000000 : value;
  }

  function renderRegionalMap() {
    var metric = state.mapMetric;
    var category = state.mapCategory || "totale";
    var rows = regionRows(metric);
    if (!rows.length) {
      showEmpty("piRegionalMap", "Dati regionali non disponibili");
      return;
    }
    var values = rows.map(function (row) { return regionMapValue(row, metric); });
    var allValues = regionRowsAllYears(metric, category).map(function (row) { return regionMapValue(row, metric); }).filter(function (value) { return Number.isFinite(value); });
    var minValue = Math.min.apply(null, allValues);
    var maxValue = Math.max.apply(null, allValues);
    var subtitle = byId("piMapSubtitle");
    var note = byId("piMapNote");
    if (subtitle) subtitle.textContent = metricLabel(metric, category) + " - " + categoryLabel(category) + " - " + rows[0].anno;
    if (note) {
      var limited = category === "totale" && rows[0].anno >= 2017 && rows[0].anno <= 2019;
      note.textContent = "La scala dei colori resta fissa per tutti gli anni della serie. ";
      if (limited) {
        note.textContent += "Nel 2017–2019 i conteggi riguardano i soli pensionati INPS residenti. Il confronto con gli altri anni risente della diversa copertura.";
      } else if (metric === "pensionati" || metric === "pensionati_percentuale_popolazione") {
        note.textContent += category === "totale" ? "Ogni pensionato residente è contato una sola volta." : "Il grafico conta le singole prestazioni della categoria selezionata. Una persona può riceverne più di una.";
      } else if (metric === "importo_medio_pensione_mensile_regionale") {
        note.textContent += "L’importo mensile equivale all’importo medio annuo della singola prestazione diviso per 12.";
      }
    }
    plot("piRegionalMap", [{
      type: "choropleth",
      geojson: state.geojson,
      featureidkey: "properties.slug",
      locations: rows.map(function (row) { return regionSlug(row.nome_territorio); }),
      z: values,
      text: rows.map(function (row) { return regionName(row.nome_territorio); }),
      customdata: rows.map(function (row) {
        if (metric === "spesa_pensionistica_regionale") return euroBn(row.valore) + " lordi";
        if (metric === "importo_medio_pensione_mensile_regionale") return euro(row.valore) + " lordi al mese";
        if (metric === "pensionati_percentuale_popolazione" && category !== "totale") return fmt(row.valore, 1) + " pensioni ogni 100 residenti";
        if (metric === "pensionati_percentuale_popolazione") return fmt(row.valore, 1) + "% della popolazione";
        if (metric === "spesa_pensionistica_percentuale_pil") return fmt(row.valore, 1) + "% del PIL regionale";
        return fmt(row.valore) + (category === "totale" ? " pensionati" : " pensioni");
      }),
      colorscale: [[0, "#fff2df"], [0.35, "#ffb15f"], [0.7, "#f26a21"], [1, "#7a1f0c"]],
      zmin: minValue,
      zmax: maxValue,
      marker: { line: { color: "rgba(255,255,255,.55)", width: 0.55 } },
      colorbar: { title: metricUnit(metric, category), tickfont: { color: cssVar("--muted", "#b9b2aa") } },
      hovertemplate: "<b>%{text}</b><br>%{customdata}<extra></extra>"
    }], {
      margin: { t: 8, r: 8, b: 8, l: 8 },
      showlegend: false,
      geo: {
        fitbounds: "locations",
        visible: false,
        showland: true,
        landcolor: "rgba(255,255,255,0.02)",
        bgcolor: "rgba(0,0,0,0)"
      }
    });
  }

  function updateReplacementControls() {
    var isRgs = state.replacementSeries === "rgs_profile";
    ["piReplacementWorker", "piReplacementCoverage", "piReplacementMeasure"].forEach(function (id) {
      var control = byId(id);
      if (control && control.parentNode) control.parentNode.style.display = isRgs ? "" : "none";
    });
    var sex = byId("piReplacementSex");
    if (sex && sex.parentNode) sex.parentNode.style.display = isRgs ? "none" : "";
  }

  function setupControls() {
    var metric = byId("piMapMetric");
    var mapYear = byId("piMapYear");
    var mapCategory = byId("piMapCategory");
    function updateMapMetricOptionLabels() {
      if (!metric) return;
      var category = state.mapCategory || "totale";
      var countOption = metric.querySelector('option[value="pensionati"]');
      var ratioOption = metric.querySelector('option[value="pensionati_percentuale_popolazione"]');
      if (countOption) countOption.textContent = metricLabel("pensionati", category);
      if (ratioOption) ratioOption.textContent = metricLabel("pensionati_percentuale_popolazione", category);
    }
    function mapCategoryAvailable(category) {
      var dataMetric = mapDataMetric(state.mapMetric, category);
      return tableRows("territorial").some(function (row) {
        return row.livello_territoriale === "regione" && row.indicatore_id === dataMetric && rowCategory(row) === category;
      });
    }
    function fillMapCategories() {
      if (!mapCategory) return;
      var present = {};
      tableRows("territorial").forEach(function (row) {
        if (row.livello_territoriale === "regione") present[rowCategory(row)] = true;
      });
      var categories = MAP_CATEGORY_ORDER.filter(function (category) {
        return present[category] && mapCategoryAvailable(category);
      });
      if (categories.indexOf("totale") < 0) categories.unshift("totale");
      clear(mapCategory);
      categories.forEach(function (category) {
        var option = document.createElement("option");
        option.value = category;
        option.textContent = categoryLabel(category);
        mapCategory.appendChild(option);
      });
      state.mapCategory = categories.indexOf(state.mapCategory) >= 0 ? state.mapCategory : "totale";
      mapCategory.value = state.mapCategory;
      updateMapMetricOptionLabels();
    }
    function fillMapYears() {
      var category = state.mapCategory || "totale";
      var dataMetric = mapDataMetric(state.mapMetric, category);
      var years = Array.from(new Set(tableRows("territorial").filter(function (row) {
        return row.livello_territoriale === "regione" && row.indicatore_id === dataMetric && rowCategory(row) === category;
      }).map(function (row) { return toNumber(row.anno); }))).filter(Boolean).sort();
      clear(mapYear);
      years.forEach(function (year) {
        var option = document.createElement("option"); option.value = year; option.textContent = year; mapYear.appendChild(option);
      });
      state.mapYear = years.indexOf(state.mapYear) >= 0 ? state.mapYear : years[years.length - 1];
      mapYear.value = state.mapYear;
    }
    if (metric) {
      metric.value = state.mapMetric;
      metric.addEventListener("change", function () {
        state.mapMetric = metric.value;
        updateMapMetricOptionLabels();
        fillMapCategories();
        fillMapYears();
        renderRegionalMap();
      });
    }
    if (mapCategory) {
      fillMapCategories();
      mapCategory.addEventListener("change", function () {
        state.mapCategory = mapCategory.value;
        updateMapMetricOptionLabels();
        fillMapYears();
        renderRegionalMap();
      });
    }
    if (mapYear) {
      fillMapYears();
      mapYear.addEventListener("change", function () { state.mapYear = toNumber(mapYear.value); renderRegionalMap(); });
    }

    var distributionYear = byId("piDistributionYear");
    var distributionSex = byId("piDistributionSex");
    var distributionScope = byId("piDistributionScope");
    var distributionMetric = byId("piDistributionMetric");

    function fillDistributionSex() {
      var available = new Set(distributionRows().filter(function (row) {
        return toNumber(row.anno) === state.distributionYear;
      }).map(function (row) { return row.sesso; }));
      Array.from(distributionSex.options).forEach(function (option) {
        option.disabled = !available.has(option.value);
      });
      if (!available.has(state.distributionSex)) {
        state.distributionSex = available.has("Totale") ? "Totale" : Array.from(available)[0];
      }
      distributionSex.value = state.distributionSex || "";
      distributionSex.disabled = available.size <= 1;
    }

    function fillDistributionYears() {
      var years = rowYears(distributionRows()).sort(function (a, b) { return a - b; });
      clear(distributionYear);
      years.forEach(function (year) { distributionYear.add(new Option(year, year)); });
      if (years.indexOf(state.distributionYear) < 0) state.distributionYear = years[years.length - 1];
      distributionYear.value = state.distributionYear || "";
      fillDistributionSex();
    }

    function fillDistributionMetrics() {
      var measures = distributionMeasures(state.distributionScope);
      clear(distributionMetric);
      Object.keys(measures).forEach(function (key) {
        distributionMetric.add(new Option(measures[key].label, key));
      });
      if (!measures[state.distributionMetric]) state.distributionMetric = "count";
      distributionMetric.value = state.distributionMetric;
      fillDistributionYears();
    }

    distributionScope.value = state.distributionScope;
    fillDistributionMetrics();
    distributionScope.addEventListener("change", function () {
      state.distributionScope = distributionScope.value;
      fillDistributionMetrics();
      renderDistributions();
    });
    distributionMetric.addEventListener("change", function () {
      state.distributionMetric = distributionMetric.value;
      fillDistributionYears();
      renderDistributions();
    });
    distributionYear.addEventListener("change", function () {
      state.distributionYear = toNumber(distributionYear.value);
      fillDistributionSex();
      renderDistributions();
    });
    distributionSex.addEventListener("change", function () {
      state.distributionSex = distributionSex.value;
      renderDistributions();
    });

    var ageYear = byId("piAgeDistributionYear");
    var ageSex = byId("piAgeDistributionSex");
    var ageMetric = byId("piAgeDistributionMetric");
    function fillAgeYears() {
      if (!ageYear) return;
      var years = Array.from(new Set(tableRows("pensioner_distribution").filter(function (row) {
        return row.indicatore_id === "pensionati_per_classe_eta";
      }).map(function (row) { return toNumber(row.anno); }))).filter(Boolean).sort();
      clear(ageYear);
      years.forEach(function (year) {
        var option = document.createElement("option");
        option.value = year;
        option.textContent = year;
        ageYear.appendChild(option);
      });
      state.ageDistributionYear = years.indexOf(state.ageDistributionYear) >= 0 ? state.ageDistributionYear : years[years.length - 1];
      ageYear.value = state.ageDistributionYear;
    }
    if (ageYear) {
      fillAgeYears();
      ageYear.addEventListener("change", function () {
        state.ageDistributionYear = toNumber(ageYear.value);
        renderAgeDistributionChart();
      });
    }
    if (ageMetric) {
      ageMetric.value = state.ageDistributionMetric;
      ageMetric.addEventListener("change", function () {
        state.ageDistributionMetric = ageMetric.value;
        renderAgeDistributionChart();
      });
    }
    if (ageSex) {
      ageSex.value = state.ageDistributionSex;
      ageSex.addEventListener("change", function () {
        state.ageDistributionSex = ageSex.value;
        renderAgeDistributionChart();
      });
    }

    var retirementManagement = byId("piRetirementAgeManagement");
    var retirementSex = byId("piRetirementAgeSex");
    var retirementMetric = byId("piRetirementAgeMetric");
    [
      [retirementManagement, "retirementAgeManagement", renderRetirementAgeChart],
      [retirementSex, "retirementAgeSex", renderRetirementAgeChart],
      [retirementMetric, "retirementAgeMetric", renderRetirementAgeChart]
    ].forEach(function (item) {
      var control = item[0];
      if (!control) return;
      control.value = state[item[1]];
      control.addEventListener("change", function () {
        state[item[1]] = control.value;
        item[2]();
      });
    });

    var retirementDistributionYear = byId("piRetirementDistributionYear");
    var retirementDistributionSex = byId("piRetirementDistributionSex");
    function fillRetirementDistributionYears() {
      if (!retirementDistributionYear) return;
      var years = Array.from(new Set(tableRows("retirement_flows").filter(function (row) {
        return row.indicatore_id === "pensioni_liquidate_per_classe_eta";
      }).map(function (row) { return toNumber(row.anno); }))).filter(Boolean).sort(function (a, b) { return a - b; });
      clear(retirementDistributionYear);
      years.forEach(function (year) {
        var option = document.createElement("option");
        option.value = year;
        option.textContent = year;
        retirementDistributionYear.appendChild(option);
      });
      state.retirementDistributionYear = years.indexOf(state.retirementDistributionYear) >= 0 ? state.retirementDistributionYear : years[years.length - 1];
      retirementDistributionYear.value = state.retirementDistributionYear;
    }
    fillRetirementDistributionYears();
    if (retirementDistributionYear) {
      retirementDistributionYear.addEventListener("change", function () {
        state.retirementDistributionYear = toNumber(retirementDistributionYear.value);
        renderRetirementAgeDistributionChart();
      });
    }
    if (retirementDistributionSex) {
      retirementDistributionSex.value = state.retirementDistributionSex;
      retirementDistributionSex.addEventListener("change", function () {
        state.retirementDistributionSex = retirementDistributionSex.value;
        renderRetirementAgeDistributionChart();
      });
    }

    var systemSeries = byId("piSystemSeriesMetric");
    if (systemSeries) {
      systemSeries.value = state.systemSeriesMetric;
      systemSeries.addEventListener("change", function () {
        state.systemSeriesMetric = systemSeries.value;
        renderSystemSeriesChart();
      });
    }

    var profession = byId("piProfessionMeasure");
    profession.value = state.professionMeasure;
    profession.addEventListener("change", function () { state.professionMeasure = profession.value; renderProfessionChart(); });

    var transferComponents = byId("piTransferComponents");
    if (transferComponents) {
      var transferRows = rowsByIndicator(tableRows("state_transfers"), "trasferimenti_stato_inps_per_componente");
      var components = {};
      transferRows.forEach(function (row) { components[row.categoria_analitica] = row.voce_nome; });
      state.transferComponents = Object.keys(components);
      clear(transferComponents);
      state.transferComponents.forEach(function (component) {
        var option = document.createElement("option");
        option.value = component;
        option.textContent = components[component];
        option.selected = true;
        transferComponents.appendChild(option);
      });
      transferComponents.addEventListener("change", function () {
        state.transferComponents = Array.from(transferComponents.selectedOptions).map(function (option) { return option.value; });
        renderTransferComponentsChart();
      });
    }

    [
      ["piReplacementSeries", "replacementSeries"],
      ["piReplacementSex", "replacementSex"],
      ["piReplacementWorker", "replacementWorker"],
      ["piReplacementCoverage", "replacementCoverage"],
      ["piReplacementMeasure", "replacementMeasure"]
    ].forEach(function (item) {
      var control = byId(item[0]);
      if (!control) return;
      control.value = state[item[1]];
      control.addEventListener("change", function () {
        state[item[1]] = control.value;
        updateReplacementControls();
        renderReplacementRateChart();
      });
    });
    updateReplacementControls();

    var europe = byId("piEuropeCountries");
    var countries = Array.from(new Set(rowsByIndicator(tableRows("european_comparison"), "spesa_pensionistica_pil_esspros").map(function (row) { return row.paese; })))
      .filter(function (country) { return country !== "Italia" && country !== "Unione europea (27)"; }).sort();
    countries.forEach(function (country) {
      var label = document.createElement("label");
      var input = document.createElement("input");
      var textNode = document.createElement("span");
      input.type = "checkbox";
      input.value = country;
      input.checked = state.europeCountries.indexOf(country) >= 0;
      textNode.textContent = country;
      label.appendChild(input);
      label.appendChild(textNode);
      europe.appendChild(label);
      input.addEventListener("change", function () {
        state.europeCountries = Array.from(europe.querySelectorAll("input:checked")).map(function (node) { return node.value; });
        renderEuropeChart();
      });
    });
  }

  function renderAll() {
    renderKpis();
    renderSystemSeriesChart();
    renderTransferComponentsChart();
    renderRateChart();
    renderContributionCoverageChart();
    renderEuropeChart();
    renderReplacementRateChart();
    renderDistributions();
    renderAgeDistributionChart();
    renderRetirementAgeChart();
    renderRetirementAgeDistributionChart();
    renderProfessionChart();
    renderRegionalMap();
  }

  function load() {
    Promise.all([
      fetch(DATA_URL, { cache: "no-store" }),
      fetch(GEOJSON_URL, { cache: "force-cache" }).then(function (response) {
        return response.ok ? response.json() : null;
      }).catch(function () { return null; })
    ])
      .then(function (responses) {
        if (!responses[0].ok) throw new Error("Payload HTTP " + responses[0].status);
        return Promise.all([responses[0].json(), responses[1]]);
      })
      .then(function (results) {
        state.payload = results[0];
        state.geojson = results[1];
        setupControls();
        renderAll();
        var meta = state.payload.meta || {};
        var status = "Dati elaborati il " + italianDate(meta.prepared_at || meta.updated_at);
        if (meta.updated_at && meta.updated_at !== meta.prepared_at) status += " · Ultima revisione del " + italianDate(meta.updated_at);
        setStatus(status);
      })
      ["catch"](function (error) {
        setStatus("Dati temporaneamente non disponibili: " + error.message, true);
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", load);
  } else {
    load();
  }
})();
