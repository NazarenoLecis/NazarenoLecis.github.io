(function () {
  "use strict";

  var DATA_URL = "https://data.nazarenolecis.com/debito-pubblico/data.json?v=20261213-1";
  var STATE = { payload: null, composition: "debt_by_instrument", debtMode: "nominal", maturityMode: "amount", costMode: "nominal", rateSeries: "btp_10y", timeRanges: {} };
  var COLORS = ["#ff5a1f", "#4e79a7", "#76b7b2", "#f2a541", "#e15759", "#b07aa1", "#59a14f", "#9c755f"];
  var PLOT_CONFIG = { responsive: true, displayModeBar: false, scrollZoom: false, doubleClick: false, showTips: false };
  var COMPOSITION_ORDER = [
    "debt_by_instrument",
    "debt_by_subsector",
    "debt_by_holder",
    "debt_by_residual_maturity",
    "debt_by_original_term",
    "debt_by_currency",
    "debt_by_residency"
  ];
  var SERIES_WINDOW_OPTIONS = [
    { id: "all", label: "Tutti gli anni", years: null },
    { id: "20", label: "Ultimi 20 anni", years: 20 },
    { id: "10", label: "Ultimi 10 anni", years: 10 },
    { id: "5", label: "Ultimi 5 anni", years: 5 }
  ];

  function local(it, en) { return document.documentElement.lang === "en" ? en : it; }
  function translated(value) {
    return window.SiteLanguage ? window.SiteLanguage.t(value) : value;
  }
  function byId(id) { return document.getElementById(id); }
  function toArray(value) { return Array.isArray(value) ? value : []; }
  function text(value, fallback) {
    if (value === null || value === undefined || value === "") return fallback || "ND";
    return String(value);
  }
  function num(value) {
    if (value == null || String(value).trim() === "") return null;
    var parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  function clear(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }
  function cssVar(name, fallback) {
    var value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  }
  function fmt(value, digits) {
    var n = num(value);
    if (n === null) return "ND";
    return n.toLocaleString(local("it-IT", "en-GB"), { maximumFractionDigits: digits || 0, minimumFractionDigits: digits || 0 });
  }
  function fmtLoose(value, digits) {
    var n = num(value);
    if (n === null) return "ND";
    return n.toLocaleString(local("it-IT", "en-GB"), { maximumFractionDigits: digits || 1, minimumFractionDigits: 0 });
  }
  function pct(value) { return num(value) === null ? "ND" : fmtLoose(value, Math.abs(value) < 0.1 ? 3 : 2) + "%"; }
  function mld(value) { return num(value) === null ? "ND" : fmtLoose(value, Math.abs(value) < 1 ? 3 : 1) + local(" mld", " bn"); }
  function localDate(value, monthly) {
    var date = new Date(String(value).slice(0, 10) + "T00:00:00Z");
    if (isNaN(date.getTime())) return "ND";
    return date.toLocaleDateString(document.documentElement.lang === "en" ? "en-GB" : "it-IT", {
      timeZone: "UTC", day: monthly ? undefined : "numeric", month: "long", year: "numeric"
    });
  }
  function dateYear(date) { return text(date).slice(0, 4) || "ND"; }
  function isMobile() { return window.matchMedia && window.matchMedia("(max-width: 640px)").matches; }
  function yearFromDate(date) {
    var year = Number(text(date).slice(0, 4));
    return Number.isFinite(year) ? year : null;
  }
  function uniqueLabels(labels) {
    var counts = {};
    return labels.map(function (label) {
      counts[label] = (counts[label] || 0) + 1;
      return counts[label] === 1 ? label : label + " (" + counts[label] + ")";
    });
  }
  function availableYearsFromPoints(points) {
    var seen = {};
    return toArray(points).map(function (point) {
      return yearFromDate(point.date);
    }).filter(function (year) {
      if (year === null || seen[year]) return false;
      seen[year] = true;
      return true;
    }).sort(function (a, b) { return a - b; });
  }
  function selectedTimeRange(chartId) {
    return STATE.timeRanges[chartId] || "20";
  }
  function timeRangeStart(chartId, years) {
    var selected = SERIES_WINDOW_OPTIONS.find(function (item) {
      return item.id === selectedTimeRange(chartId);
    });
    if (!selected || !selected.years || !years.length) return null;
    return Math.max.apply(null, years) - selected.years + 1;
  }
  function ensureTimeRangeControl(chartId, years) {
    var chart = byId(chartId);
    if (!chart || !chart.closest) return;
    var card = chart.closest(".dp-card");
    if (!card) return;
    var controlId = chartId + "TimeRange";
    var select = byId(controlId);
    if (!select) {
      var row = document.createElement("div");
      row.className = "dp-inline-controls";

      var label = document.createElement("label");
      label.className = "dp-filter-label";
      label.setAttribute("for", controlId);
      label.textContent = "Periodo";

      select = document.createElement("select");
      select.id = controlId;
      select.className = "dp-select dp-select-small";
      select.addEventListener("change", function () {
        STATE.timeRanges[chartId] = select.value;
        if (!STATE.payload) return;
        if (chartId === "dpDebtChart") renderMainCharts(STATE.payload);
        if (chartId === "dpRatesChart") renderRates(STATE.payload);
        if (chartId === "dpDebtCostChart") renderDebtCost(STATE.payload);
      });

      label.appendChild(select);
      row.appendChild(label);
      card.insertBefore(row, chart);
    }

    var current = selectedTimeRange(chartId);
    clear(select);
    SERIES_WINDOW_OPTIONS.forEach(function (option) {
      var item = document.createElement("option");
      item.value = option.id;
      item.textContent = option.label;
      item.disabled = option.years !== null && years.length > 0 && years[years.length - 1] - years[0] + 1 < option.years;
      select.appendChild(item);
    });
    if (!Array.prototype.some.call(select.options, function (option) {
      return option.value === current && !option.disabled;
    })) {
      current = "all";
      STATE.timeRanges[chartId] = current;
    }
    select.value = current;
  }
  function filterPointsByTimeRange(chartId, points) {
    var years = availableYearsFromPoints(points);
    ensureTimeRangeControl(chartId, years);
    var start = timeRangeStart(chartId, years);
    if (start === null) return points;
    return toArray(points).filter(function (point) {
      var year = yearFromDate(point.date);
      return year !== null && year >= start;
    });
  }

  function showEmpty(id, message) {
    var node = byId(id);
    if (!node) return;
    if (window.Plotly) {
      try { window.Plotly.purge(node); } catch (error) {}
    }
    node.innerHTML = "";
    var empty = document.createElement("div");
    empty.className = "dp-empty";
    empty.textContent = message || "Nessun dato disponibile";
    node.appendChild(empty);
  }

  function baseLayout(extra) {
    var textColor = cssVar("--text", "#f5f2ed");
    var muted = cssVar("--muted", "#b9b2aa");
    var line = cssVar("--line", "#303030");
    var panel = cssVar("--panel", "#090909");
    var layout = Object.assign({
      autosize: true,
      separators: local(",.", ".,"),
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { color: textColor, family: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", size: 12 },
      margin: { t: 20, r: 22, b: 54, l: 62 },
      hoverlabel: { bgcolor: panel, bordercolor: line, font: { color: textColor } },
      legend: { orientation: "h", x: 0, y: -0.22, font: { color: muted } },
      dragmode: false,
      xaxis: { fixedrange: true, gridcolor: line, zerolinecolor: line, tickfont: { color: muted }, automargin: true },
      yaxis: { fixedrange: true, gridcolor: line, zerolinecolor: line, tickfont: { color: muted }, automargin: true }
    }, extra || {});
    if (extra && extra.xaxis) layout.xaxis = Object.assign({}, baseLayout().xaxis, extra.xaxis);
    if (extra && extra.yaxis) layout.yaxis = Object.assign({}, baseLayout().yaxis, extra.yaxis);
    return layout;
  }

  function plot(id, traces, layout) {
    var node = byId(id);
    if (!node) return;
    if (!window.Plotly) return showEmpty(id, "Plotly non caricato");
    if (!traces || !traces.length) return showEmpty(id, "Nessun dato disponibile");
    return window.Plotly.react(node, traces, baseLayout(layout), PLOT_CONFIG).catch(function () {
      showEmpty(id, "Errore nella costruzione del grafico");
    });
  }

  function seriesPoints(record, usePercent) {
    return toArray(record && record.points).map(function (point) {
      return { date: point[0], value: usePercent ? num(point[1]) : num(point[2]) };
    }).filter(function (point) {
      return point.date && point.value !== null;
    });
  }

  function makeKpi(item) {
    var node = document.createElement("div");
    node.className = "dp-kpi";
    var label = document.createElement("span");
    var value = document.createElement("strong");
    var date = document.createElement("em");
    label.textContent = item.id === "btp_10y_yield" ? "BTP a 10 anni all’emissione" : item.label;
    var annual = item.id === "debt_cost" || item.id === "debt_to_gdp";
    var rate = item.id === "btp_10y_yield";
    var unit = item.unit === "mld euro" ? local(" mld €", " bn €") : item.unit === "% PIL" || rate ? "%" : " " + (item.unit === "anni" ? local("anni", "years") : item.unit);
    value.textContent = num(item.value) === null ? "ND" : fmt(item.value, rate ? 2 : 1) + unit;
    date.textContent = annual ? dateYear(item.date) : localDate(item.date, rate);
    node.appendChild(label);
    node.appendChild(value);
    node.appendChild(date);
    return node;
  }

  function renderKpis(payload) {
    var node = byId("dpKpis");
    clear(node);
    toArray(payload.kpis).forEach(function (item) { node.appendChild(makeKpi(item)); });
  }

  function setDebtButtons() {
    document.querySelectorAll("[data-debt-mode]").forEach(function (button) {
      button.classList.toggle("is-active", button.getAttribute("data-debt-mode") === STATE.debtMode);
      button.setAttribute("aria-pressed", String(button.classList.contains("is-active")));
    });
  }

  function renderMainCharts(payload) {
    var total = payload.main_series && payload.main_series.total_debt;
    var debtGdp = payload.main_series && payload.main_series.debt_to_gdp;
    var isNominal = STATE.debtMode === "nominal";
    var selected = isNominal ? total : debtGdp;
    var points = filterPointsByTimeRange("dpDebtChart", seriesPoints(selected, !isNominal));
    var unitNode = byId("dpDebtUnit");
    if (unitNode) unitNode.textContent = isNominal
      ? local("Miliardi di euro · fine mese", "Billion euros · end of month")
      : local("Percentuale del PIL · fine anno", "Share of GDP · end of year");
    setDebtButtons();
    plot("dpDebtChart", [{
      type: "scatter",
      mode: isNominal ? "lines" : "lines+markers",
      name: isNominal ? "Debito pubblico" : "Debito/PIL",
      x: points.map(function (point) { return isNominal ? point.date : dateYear(point.date); }),
      y: points.map(function (point) { return point.value; }),
      line: { color: isNominal ? cssVar("--orange", COLORS[0]) : COLORS[1], width: 2.5 },
      marker: { size: 5, color: isNominal ? cssVar("--orange", COLORS[0]) : COLORS[1] },
      hovertemplate: isNominal ? "%{x|%d/%m/%Y}<br>%{y:.1f}" + local(" mld €", " bn €") + "<extra></extra>" : "%{x}<br>%{y:.1f}% " + local("PIL", "GDP") + "<extra></extra>"
    }], {
      yaxis: { title: isNominal ? local("Miliardi di euro", "Billion euros") : local("% PIL", "% GDP"), ticksuffix: isNominal ? "" : "%" },
      xaxis: { title: "", type: isNominal ? "date" : "category", nticks: isMobile() ? 5 : 10 },
      showlegend: false
    });
  }

  function compositionRows(payload, key) {
    var section = payload.sections && payload.sections[key];
    return toArray(section && section.composition).slice().sort(function (a, b) {
      return (num(b.value_bln_eur) || 0) - (num(a.value_bln_eur) || 0);
    });
  }


  function tableRows(tbody, rows) {
    clear(tbody);
    if (!tbody) return;
    if (!rows.length) {
      var tr = document.createElement("tr");
      var td = document.createElement("td");
      td.colSpan = 4;
      td.textContent = "Nessun dato disponibile";
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }
    rows.forEach(function (row) {
      var tr = document.createElement("tr");
      [text(row.label), text(row.date).split("-").reverse().join("/"), mld(row.value_bln_eur), row.share_percent === undefined ? "ND" : pct(row.share_percent)].forEach(function (value) {
        var td = document.createElement("td");
        td.textContent = value;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  function wrapLabel(label, maxLength) {
    var lines = [""];
    text(label).split(" ").forEach(function (word) {
      var last = lines.length - 1;
      if (lines[last] && lines[last].length + 1 + word.length > maxLength) lines.push(word);
      else lines[last] += (lines[last] ? " " : "") + word;
    });
    return lines.join("<br>");
  }

  function renderHorizontalBar(id, rows, valueKey, unit, title, useShare) {
    if (!rows.length) return showEmpty(id, "Nessun dato disponibile");
    var mobile = isMobile();
    var labels = uniqueLabels(rows.map(function (row) { return wrapLabel(translated(row.label), mobile ? 15 : 34); })).reverse();
    var values = rows.map(function (row) { return num(row[valueKey]); }).reverse();
    var numericValues = values.filter(function (value) { return value !== null; });
    var maxValue = numericValues.length ? Math.max.apply(null, numericValues) : 1;
    plot(id, [{
      type: "bar",
      orientation: "h",
      x: values,
      y: labels,
      marker: { color: rows.map(function (_, index) { return COLORS[index % COLORS.length]; }).reverse() },
      text: values.map(function (value) { return useShare ? pct(value) : mld(value); }),
      textposition: "outside",
      cliponaxis: false,
      customdata: rows.map(function (row) { return [translated(row.label), localDate(row.date), mld(row.value_bln_eur), pct(row.share_percent)]; }).reverse(),
      hovertemplate: "%{customdata[0]}<br>%{customdata[1]}<br>%{customdata[2]} · %{customdata[3]}<extra></extra>"
    }], {
      title: { text: title || "", font: { size: 13 } },
      margin: { t: title ? 34 : 20, r: mobile ? 50 : 64, b: 48, l: mobile ? 100 : 229 },
      xaxis: { title: local(unit, "Share of debt"), ticksuffix: useShare ? "%" : "", nticks: mobile ? 3 : 8, range: [0, maxValue * 1.12] },
      yaxis: { title: "", tickfont: { size: mobile ? 11 : 12 } },
      showlegend: false
    });
  }

  function populateCompositionSelect(payload) {
    var select = byId("dpCompositionSelect");
    clear(select);
    COMPOSITION_ORDER.forEach(function (key) {
      var section = payload.sections && payload.sections[key];
      if (!section || !toArray(section.composition).length) return;
      var option = document.createElement("option");
      option.value = key;
      option.textContent = section.label || key;
      select.appendChild(option);
    });
    if (!STATE.composition || !payload.sections[STATE.composition]) STATE.composition = COMPOSITION_ORDER[0];
    select.value = STATE.composition;
  }

  function renderComposition(payload) {
    populateCompositionSelect(payload);
    var rows = compositionRows(payload, STATE.composition);
    var section = payload.sections && payload.sections[STATE.composition];
    var title = byId("dpCompositionTitle");
    if (title) title.textContent = section && section.label ? section.label : "Composizione";
    var asOf = byId("dpCompositionDate");
    var total = rows.reduce(function (sum, r) { return sum + num(r.value_mln_eur); }, 0) / 1000;
    var sum = rows.reduce(function (sum, r) { return sum + num(r.share_percent); }, 0);
    if (!rows.length || Math.abs(sum - 100) > 0.001 || rows.some(function (r) {
      return r.date !== rows[0].date || num(r.share_percent) === null || num(r.value_mln_eur) === null;
    })) {
      if (asOf) asOf.textContent = "Composizione in aggiornamento";
      tableRows(byId("dpCompositionRows"), []);
      return showEmpty("dpCompositionChart", "Ripartizione incompleta");
    }
    if (asOf) asOf.textContent = localDate(rows[0].date) + " · " + mld(total) + "\u00a0€";
    renderHorizontalBar("dpCompositionChart", rows, "share_percent", "Quota sul debito", "", true);
    tableRows(byId("dpCompositionRows"), rows);
  }


  function maturityShare(row, total) {
    var direct = num(row && row.share_percent);
    if (direct !== null) return direct;
    var amount = num(row && row.amount_bln_eur_revalued);
    return amount !== null && total ? amount / total * 100 : null;
  }

  function setMaturityButtons() {
    document.querySelectorAll("[data-maturity-mode]").forEach(function (button) {
      button.classList.toggle("is-active", button.getAttribute("data-maturity-mode") === STATE.maturityMode);
      button.setAttribute("aria-pressed", String(button.classList.contains("is-active")));
    });
  }

  function renderProfileTable(rows, totalAmount) {
    var tbody = byId("dpRedemptionProfileRows");
    clear(tbody);
    if (!tbody) return;
    if (!rows.length) {
      var tr = document.createElement("tr");
      var td = document.createElement("td");
      td.colSpan = 4;
      td.textContent = "Nessun dato disponibile";
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }
    rows.forEach(function (row) {
      var tr = document.createElement("tr");
      [text(row.year), text(row.quarter), mld(row.amount_bln_eur_revalued), pct(maturityShare(row, totalAmount))].forEach(function (value) {
        var td = document.createElement("td");
        td.textContent = value;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  function renderRedemptionProfile(payload) {
    var profile = payload.maturity_profile || {};
    if (!profile.outstanding_only) profile = {};
    var yearly = toArray(profile.yearly);
    var quarterly = toArray(profile.quarterly);
    var meta = byId("dpMaturityProfileMeta");
    var duration = byId("dpMaturityProfileDuration");
    if (meta) meta.textContent = profile.snapshot_date ? localDate(profile.snapshot_date) + " · " + mld(profile.total_amount_bln_eur_revalued) + "\u00a0€" : "MEF";
    var yearlyTotal = yearly.reduce(function (total, row) {
      return total + (num(row.amount_bln_eur_revalued) || 0);
    }, 0);
    var weightedYears = num(profile.weighted_average_residual_years);
    if (duration) duration.textContent = weightedYears === null ? "Vita media ND" : local("Vita residua dei titoli · ", "Average remaining life of securities · ") + fmt(weightedYears, 2) + local(" anni", " years");
    setMaturityButtons();
    renderProfileTable(quarterly, yearlyTotal);
    if (!yearly.length) return showEmpty("dpRedemptionProfileChart", "Nessun dato disponibile");

    var isShare = STATE.maturityMode === "share";
    var years = yearly.map(function (row) { return Number(row.year); });
    var amounts = yearly.map(function (row) { return num(row.amount_bln_eur_revalued); });
    var shares = yearly.map(function (row) { return maturityShare(row, yearlyTotal); });
    var values = isShare ? shares : amounts;
    plot("dpRedemptionProfileChart", [{
      type: "bar",
      name: isShare ? "Quota in scadenza" : "Ammontare in scadenza",
      x: years,
      y: values,
      marker: {
        color: values,
        colorscale: [[0, "#ffd1c3"], [0.45, "#ff5a1f"], [1, "#b9123b"]],
        line: { color: "rgba(255,255,255,.08)", width: 1 }
      },
      customdata: yearly.map(function (row) {
        return [mld(row.amount_bln_eur_revalued), pct(maturityShare(row, yearlyTotal))];
      }),
      hovertemplate: "%{x:.0f}<br>%{customdata[0]} · %{customdata[1]}<extra></extra>"
    }], {
      margin: { t: 22, r: 24, b: 86, l: 72 },
      xaxis: { title: local("Anno di scadenza", "Maturity year"), tickangle: -90, type: "linear", tickformat: "d", tick0: years[0], dtick: isMobile() ? 5 : 2 },
      yaxis: { title: isShare ? local("% dei titoli", "% of securities") : local("Miliardi di euro", "Billion euros"), ticksuffix: isShare ? "%" : "" },
      showlegend: false
    });
  }


  function securityYieldSeries(payload) {
    return toArray(payload.security_yields && payload.security_yields.series);
  }

  function populateRateSelect(payload) {
    var select = byId("dpRateSeriesSelect");
    if (!select) return;
    clear(select);
    var series = securityYieldSeries(payload);
    series.forEach(function (item) {
      var option = document.createElement("option");
      option.value = item.id || item.series_key;
      option.textContent = item.label || item.id || item.series_key;
      select.appendChild(option);
    });
    var hasSelected = series.some(function (item) { return (item.id || item.series_key) === STATE.rateSeries; });
    if (!hasSelected && series.length) STATE.rateSeries = series[0].id || series[0].series_key;
    select.value = STATE.rateSeries;
  }

  function selectedRateSeries(payload) {
    return securityYieldSeries(payload).find(function (item) {
      return (item.id || item.series_key) === STATE.rateSeries;
    });
  }

  function renderRates(payload) {
    populateRateSelect(payload);
    var series = selectedRateSeries(payload);
    if (!series) return showEmpty("dpRatesChart", "Nessun dato disponibile");
    var rows = filterPointsByTimeRange("dpRatesChart", toArray(series.points).map(function (point) {
      return { date: point[0], value: num(point[1]) };
    }).filter(function (point) {
      return point.date && point.value !== null;
    }));
    var meta = byId("dpRatesMeta");
    if (meta) meta.textContent = local(series.rate_kind || "Rendimento lordo all'emissione",
      STATE.rateSeries === "bot_12m" ? "Gross auction rate" : "Gross yield at issue") + " · " +
      (rows.length ? localDate(rows[rows.length - 1].date, true) + " · " + fmt(rows[rows.length - 1].value, 2) + "%" : "ND");
    if (!rows.length) return showEmpty("dpRatesChart");
    // Una serie di aste può avere mesi senza collocamenti.
    var calendar = [];
    rows.forEach(function (row, i) {
      if (i && Date.parse(row.date) - Date.parse(rows[i - 1].date) > 32 * 86400000) {
        calendar.push({ date: row.date, value: null });
      }
      calendar.push(row);
    });
    rows = calendar;
    plot("dpRatesChart", [{
      type: "scatter",
      mode: "lines+markers",
      name: series.label || "Rendimento",
      x: rows.map(function (row) { return row.date; }),
      y: rows.map(function (row) { return row.value; }),
      line: { color: cssVar("--orange", COLORS[0]), width: 2.2 },
      marker: { size: 4, color: cssVar("--orange", COLORS[0]) },
      hovertemplate: "%{x|%m/%Y}<br>%{y:.3f}%<extra></extra>"
    }], { yaxis: { title: "%", ticksuffix: "%" }, xaxis: { title: "" }, showlegend: false });
  }

  function setCostButtons() {
    document.querySelectorAll("[data-cost-mode]").forEach(function (button) {
      button.classList.toggle("is-active", button.getAttribute("data-cost-mode") === STATE.costMode);
      button.setAttribute("aria-pressed", String(button.classList.contains("is-active")));
    });
  }

  function renderDebtCost(payload) {
    var cost = payload.debt_cost || {};
    var measures = cost.measures || {};
    var measure = measures[STATE.costMode];
    if (!measure) return showEmpty("dpDebtCostChart", "Nessun dato disponibile");

    var isNominal = STATE.costMode === "nominal";
    var points = toArray(measure.points).map(function (point) {
      return { date: point[0], value: isNominal ? num(point[2]) : num(point[1]) };
    }).filter(function (point) {
      return point.date && point.value !== null;
    });
    points = filterPointsByTimeRange("dpDebtCostChart", points);
    var unitNode = byId("dpDebtCostUnit");
    if (unitNode) unitNode.textContent = isNominal ? local("Miliardi di euro all’anno", "Billion euros per year") : local("Percentuale del PIL annuo", "Share of annual GDP");
    setCostButtons();
    plot("dpDebtCostChart", [{
      type: "scatter",
      mode: "lines+markers",
      name: isNominal ? "Interessi passivi" : "Interessi passivi/PIL",
      x: points.map(function (point) { return dateYear(point.date); }),
      y: points.map(function (point) { return point.value; }),
      fill: "tozeroy",
      line: { color: cssVar("--orange", COLORS[0]), width: 2.6 },
      marker: { size: 5, color: cssVar("--orange", COLORS[0]) },
      hovertemplate: isNominal ? "%{x}<br>%{y:.1f}" + local(" mld €", " bn €") + "<extra></extra>" : "%{x}<br>%{y:.1f}% " + local("PIL", "GDP") + "<extra></extra>"
    }], {
      yaxis: { title: isNominal ? local("Miliardi di euro", "Billion euros") : local("% PIL", "% GDP"), ticksuffix: isNominal ? "" : "%" },
      xaxis: { title: "", type: "category", nticks: isMobile() ? 5 : 10 },
      showlegend: false
    });
  }

  function renderNotes(payload) {
    var notes = byId("dpNotes");
    var sources = byId("dpSources");
    clear(notes);
    clear(sources);
    toArray(payload.notes).forEach(function (item) {
      var li = document.createElement("li");
      li.textContent = item;
      notes.appendChild(li);
    });
    toArray(payload.sources).forEach(function (source) {
      var li = document.createElement("li");
      var link = document.createElement("a");
      link.href = source.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = source.name + " - " + source.dataset;
      li.appendChild(link);
      sources.appendChild(li);
    });
  }

  function renderMeta(payload) {
    var status = byId("dpStatus");
    var meta = byId("dpSourceMeta");
    var data = payload.meta || {};
    if (status) {
      var dates = seriesPoints(payload.main_series && payload.main_series.total_debt, false);
      var last = dates[dates.length - 1];
      var prev = dates[dates.length - 2];
      status.textContent = local("Debito delle amministrazioni pubbliche al ", "General government debt at ") +
        localDate(data.latest_bankitalia_date);
      if (last && prev && Date.parse(last.date) - Date.parse(prev.date) <= 32 * 86400000) {
        var change = last.value - prev.value;
        status.textContent += " · " + (change > 0 ? "+" : "") + mld(change) +
          local(" € rispetto al mese precedente", " € compared with the previous month");
      }
    }
    if (meta) meta.textContent = local("Dati elaborati il ", "Data processed on ") + localDate(data.generated_at) + local(". Aggiornamento mensile previsto il 16.", ". Monthly update scheduled for the 16th.");
  }

  function renderAll(payload) {
    renderMeta(payload);
    renderKpis(payload);
    renderMainCharts(payload);
    renderComposition(payload);
    renderRedemptionProfile(payload);
    renderDebtCost(payload);
    renderRates(payload);
    renderNotes(payload);
  }

  function initControls() {
    var select = byId("dpCompositionSelect");
    if (select) {
      select.addEventListener("change", function () {
        STATE.composition = select.value;
        if (STATE.payload) renderComposition(STATE.payload);
      });
    }
    document.querySelectorAll("[data-debt-mode]").forEach(function (button) {
      button.addEventListener("click", function () {
        STATE.debtMode = button.getAttribute("data-debt-mode") || "nominal";
        if (STATE.payload) renderMainCharts(STATE.payload);
      });
    });
    document.querySelectorAll("[data-maturity-mode]").forEach(function (button) {
      button.addEventListener("click", function () {
        STATE.maturityMode = button.getAttribute("data-maturity-mode") || "amount";
        if (STATE.payload) renderRedemptionProfile(STATE.payload);
      });
    });
    document.querySelectorAll("[data-cost-mode]").forEach(function (button) {
      button.addEventListener("click", function () {
        STATE.costMode = button.getAttribute("data-cost-mode") || "nominal";
        if (STATE.payload) renderDebtCost(STATE.payload);
      });
    });
    var rateSelect = byId("dpRateSeriesSelect");
    if (rateSelect) {
      rateSelect.addEventListener("change", function () {
        STATE.rateSeries = rateSelect.value;
        if (STATE.payload) renderRates(STATE.payload);
      });
    }
  }

  function initThemeObserver() {
    if (!window.MutationObserver) return;
    var observer = new MutationObserver(function () {
      if (!STATE.payload) return;
      window.clearTimeout(window.__dpThemeTimer);
      window.__dpThemeTimer = window.setTimeout(function () { renderAll(STATE.payload); }, 120);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }

  function load() {
    initControls();
    initThemeObserver();
    window.addEventListener("site-language-change", function () {
      if (STATE.payload) renderAll(STATE.payload);
    });
    fetch(DATA_URL, { cache: "no-store", mode: "cors" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (payload) {
        STATE.payload = payload;
        renderAll(payload);
      })
      .catch(function (error) {
        var status = byId("dpStatus");
        if (status) status.textContent = "Errore nel caricamento dei dati: " + error.message;
        ["dpDebtChart", "dpCompositionChart", "dpRedemptionProfileChart", "dpDebtCostChart", "dpRatesChart"].forEach(function (id) {
          showEmpty(id, "Dati non caricati");
        });
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", load);
  } else {
    load();
  }
})();
