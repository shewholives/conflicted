/* Conflicted — weekly map, statistics, and country news. */
(() => {
  "use strict";
  const D = window.ACLED_DATA,
    R = window.ACLED_REGIONS || {},
    M = window.ConflictedMetrics,
    DM = window.ConflictedDisplayMetrics;
  const $ = (id) => document.getElementById(id);
  if (!D || !window.d3 || !window.ConflictedUI || !M || !DM) {
    $("week-title").textContent =
      "Map assets unavailable. Check the assets folder.";
    return;
  }
  const UI = window.ConflictedUI;
  const {
    formatCount: fmt,
    weekLabel,
    changeClass,
    percent,
    comparisonText,
    element: el,
  } = UI;
  // CSS theme tokens supply the map palette.
  const theme = getComputedStyle(document.documentElement);
  const themeColor = (name) => theme.getPropertyValue(name).trim();
  const colors = [
    "--map-none",
    "--map-very-low",
    "--map-low",
    "--map-moderate",
    "--map-high",
    "--map-very-high",
    "--map-extreme",
  ].map(themeColor);
  const bins = UI.FATALITY_BINS;
  const intensity = [
    "None",
    "Very low",
    "Low",
    "Moderate",
    "High",
    "Very high",
    "Extreme",
  ];
  const color = d3
    .scaleThreshold()
    .domain(UI.FATALITY_THRESHOLDS)
    .range(colors);
  let index = D.weeks.length - 1;
  const svg = d3.select("#world-map");
  const mapWidth = 1000;
  let mapHeight = 500;
  const findDuration = 500, highlightDuration = 2200;
  const pattern = svg
    .append("defs")
    .append("pattern")
    .attr("id", "no-data")
    .attr("width", 5)
    .attr("height", 5)
    .attr("patternUnits", "userSpaceOnUse")
    .attr("patternTransform", "rotate(35)");
  pattern
    .append("rect")
    .attr("width", 5)
    .attr("height", 5)
    .attr("fill", themeColor("--map-missing-bg"));
  pattern
    .append("line")
    .attr("x1", 0)
    .attr("x2", 0)
    .attr("y1", 0)
    .attr("y2", 5)
    .attr("stroke", themeColor("--map-missing-line"))
    .attr("stroke-width", 0.7);
  const projection = d3.geoNaturalEarth1().fitExtent(
    [
      [18, 20],
      [982, 490],
    ],
    D.geo,
  );
  // Keep a small inset above the geography without changing its scale.
  const projectedTop = d3.geoPath(projection).bounds(D.geo)[0][1];
  const projectedOffset = projection.translate();
  projection.translate([projectedOffset[0], projectedOffset[1] - projectedTop + 10]);
  mapHeight = Math.ceil(d3.geoPath(projection).bounds(D.geo)[1][1] + 10);
  svg.attr("viewBox", `0 0 ${mapWidth} ${mapHeight}`);
  document.querySelector(".map-wrap").style.aspectRatio = `${mapWidth} / ${mapHeight}`;
  const path = d3.geoPath(projection),
    layer = svg.append("g");
  layer
    .append("path")
    .datum(d3.geoGraticule10())
    .attr("class", "graticule")
    .attr("d", path);
  const countries = layer
    .selectAll(".country-shape")
    .data(D.geo.features)
    .join("path")
    .attr("class", "country-shape")
    .attr("d", path);
  const points = layer
    .selectAll(".territory-marker")
    .data(D.markers)
    .join("circle")
    .attr("class", "territory-marker")
    .attr("cx", (d) => projection(d.coordinates)[0])
    .attr("cy", (d) => projection(d.coordinates)[1])
    .attr("r", 3.1);
  // Anchor each label to its largest land polygon, avoiding offshore centroids.
  const labelByName = new Map();
  for (const feature of D.geo.features) {
    const parts = feature.geometry.type === "MultiPolygon"
      ? feature.geometry.coordinates.map(coordinates => ({ type: "Polygon", coordinates }))
      : [feature.geometry];
    for (const geometry of parts) {
      const area = path.area(geometry), name = feature.properties.name;
      if (labelByName.has(name) && labelByName.get(name).area >= area) continue;
      labelByName.set(name, { name, area, anchor: path.centroid(geometry), bounds: path.bounds(geometry) });
    }
  }
  const labels = svg.append("g")
    .attr("class", "country-labels")
    .attr("aria-hidden", "true")
    .selectAll("text")
    .data([...labelByName.values()].sort((a, b) => b.area - a.area))
    .join("text")
    .attr("class", "country-label")
    .text(d => d.name);
  // Measure all labels together, outside the animation loop. Interleaving text
  // measurements and position writes during zoom forces repeated SVG layout.
  function measureLabels() {
    const rect = svg.node().getBoundingClientRect();
    const scale = rect.width && rect.height ? Math.min(rect.width / mapWidth, rect.height / mapHeight) : 1;
    // Keep labels readable in screen pixels even when the SVG shrinks on mobile.
    labels.style("font-size", `${11 / scale}px`);
    labels.each(function (d) {
      d.textWidth = this.getComputedTextLength();
      d.textHeight = 13 / scale;
    });
  }
  measureLabels();
  function positionLabels(transform) {
    const occupied = [];
    labels.each(function (d) {
      const [x, y] = transform.apply(d.anchor);
      const width = d.textWidth, height = d.textHeight;
      const landWidth = (d.bounds[1][0] - d.bounds[0][0]) * transform.k;
      const landHeight = (d.bounds[1][1] - d.bounds[0][1]) * transform.k;
      const box = [x - width / 2 - 4, y - height / 2 - 3, x + width / 2 + 4, y + height / 2 + 3];
      const visible = Number.isFinite(x + y)
        && landWidth >= width * 0.7 && landHeight >= height
        && box[0] >= 0 && box[2] <= mapWidth && box[1] >= 0 && box[3] <= mapHeight
        && !occupied.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
      d3.select(this).attr("x", x).attr("y", y).attr("visibility", visible ? "visible" : "hidden");
      if (visible) occupied.push(box);
    });
  }
  let pinnedTip = false, highlightTimer;
  function clearHighlight() {
    clearTimeout(highlightTimer);
    countries.classed("find-highlight", false);
    points.classed("find-highlight", false);
  }
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  let zoomFrame = null, pendingTransform = d3.zoomIdentity;
  let paintedScale = 1, zooming = false;
  function paintZoom() {
    zoomFrame = null;
    const transform = pendingTransform;
    layer.attr("transform", transform);
    if (transform.k !== paintedScale) {
      points.attr("r", 3.1 / Math.sqrt(transform.k));
      paintedScale = transform.k;
    }
    positionLabels(transform);
  }
  const zoom = d3
    .zoom()
    .filter(UI.allowMapGesture)
    .scaleExtent([1, 8])
    .translateExtent([
      [-50, -50],
      [1050, 580],
    ])
    .on("start", () => {
      zooming = true;
      hideTip();
    })
    .on("zoom", (e) => {
      pendingTransform = e.transform;
      if (zoomFrame === null) zoomFrame = requestAnimationFrame(paintZoom);
    })
    .on("end", () => {
      if (zoomFrame !== null) cancelAnimationFrame(zoomFrame);
      paintZoom();
      zooming = false;
    });
  svg.call(zoom);
  positionLabels(d3.zoomIdentity);
  document.fonts.ready.then(() => {
    measureLabels();
    positionLabels(d3.zoomTransform(svg.node()));
  });
  if (window.ResizeObserver) new ResizeObserver(() => {
    measureLabels();
    positionLabels(d3.zoomTransform(svg.node()));
  }).observe(svg.node());
  function zoomBy(factor) {
    svg
      .interrupt()
      .transition()
      .duration(reducedMotion ? 0 : 160)
      .ease(d3.easeCubicOut)
      .call(zoom.scaleBy, factor);
  }
  $("zoom-in").onclick = () => zoomBy(1.5);
  $("zoom-out").onclick = () => zoomBy(1 / 1.5);
  $("reset-map").onclick = () => {
    clearHighlight();
    hideTip();
    selector.value = "";
    svg
      .interrupt()
      .transition()
      .duration(reducedMotion ? 0 : 160)
      .ease(d3.easeCubicOut)
      .call(zoom.transform, d3.zoomIdentity);
  };
  const getRecord = (id) => (id == null ? null : D.records[index][id]);
  const previousRecord = (id) =>
    id == null || index === 0 ? null : D.records[index - 1][id];
  function breakdown(record, host) {
    if (!record) return;
    record[2].forEach((value, i) => {
      if (value === null || value === 0) return;
      const row = el("span", "");
      row.append(el("span", D.types[i]), el("b", fmt(value)));
      host.append(row);
    });
  }
  function unknownText(id) {
    return id != null && D.observed[index].includes(id)
      ? "Other event types have records this week, but the selected political-violence categories do not. Their fatalities remain unknown."
      : "Missing records do not confirm zero fatalities or an absence of violence.";
  }
  function hideTip() {
    pinnedTip = false;
    $("tooltip").hidden = true;
  }
  function hideHoverTip() {
    if (!pinnedTip) hideTip();
  }
  function tooltip(event, name, id, pinned = false) {
    if (zooming) return;
    pinnedTip = pinned;
    const tip = $("tooltip"),
      record = getRecord(id);
    tip.classList.toggle("is-pinned", pinned);
    tip.setAttribute("role", pinned ? "dialog" : "tooltip");
    tip.setAttribute("aria-label", `${name} details`);
    tip.replaceChildren(el("strong", name));
    if (pinned) {
      const close = el("button", "×", "tooltip-close");
      close.type = "button";
      close.setAttribute("aria-label", "Close country details");
      close.onclick = hideTip;
      tip.append(close);
    }
    if (record) {
      const c = M.comparison(record, previousRecord(id));
      const value = el("div", "", "tip-value");
      value.append(
        el("span", fmt(record[0]) + " fatalities", "tip-count"),
        el("span", `· ${c.percent === null ? c.reason : percent(c)}`, "tip-change " + changeClass(c)),
      );
      tip.append(value);
      const types = el("div", "", "type-breakdown");
      breakdown(record, types);
      tip.append(types);
    } else {
      tip.append(
        el("div", "No records / coverage unknown"),
        el("div", unknownText(id), "tip-note"),
      );
    }
    tip.hidden = false;
    const b = tip.getBoundingClientRect();
    tip.style.left =
      Math.max(
        8,
        Math.min(event.clientX + 15, window.innerWidth - b.width - 10),
      ) + "px";
    tip.style.top =
      Math.max(
        8,
        Math.min(event.clientY + 15, window.innerHeight - b.height - 10),
      ) + "px";
  }
  countries
    .on("pointermove", (e, d) => tooltip(e, d.properties.name, d.properties.id))
    .on("pointerleave", hideHoverTip);
  points
    .on("pointermove", (e, d) => tooltip(e, d.name, d.id))
    .on("pointerleave", hideHoverTip);
  const selector = document.createElement("select");
  selector.setAttribute("aria-label", "Find a country or territory");
  selector.append(new Option("Find a country…", ""));
  D.countries.forEach((name, id) =>
    selector.append(new Option(name, String(id))),
  );
  selector.className = "country-selector";
  selector.onchange = () => {
    if (selector.value === "") return hideTip();
    if (!$("news-panel").hidden) {
      if (getRecord(+selector.value)) return openNews(+selector.value, null);
      closeNews();
    }
    focusCountry(+selector.value);
  };
  function focusCountry(id, showPopup = true) {
    selector.value = String(id);
    const name = D.countries[id];
    const land = labelByName.get(name);
    const marker = D.markers.find(d => d.id === id);
    const anchor = land ? land.anchor : marker ? projection(marker.coordinates) : null;
    if (!anchor || !anchor.every(Number.isFinite)) return;
    clearHighlight();
    hideTip();
    const width = land ? land.bounds[1][0] - land.bounds[0][0] : 20;
    const height = land ? land.bounds[1][1] - land.bounds[0][1] : 20;
    const scale = Math.min(8, Math.max(1, Math.min(780 / width, 360 / height)));
    const target = d3.zoomIdentity.translate(mapWidth / 2, mapHeight / 2).scale(scale).translate(-anchor[0], -anchor[1]);
    function showFoundCountry() {
      countries.classed("find-highlight", d => d.properties.name === name);
      points.classed("find-highlight", d => d.id === id);
      highlightTimer = setTimeout(clearHighlight, highlightDuration);
      const point = svg.node().createSVGPoint();
      point.x = mapWidth / 2; point.y = mapHeight / 2;
      const screen = point.matrixTransform(svg.node().getScreenCTM());
      if (showPopup) tooltip({ clientX: screen.x, clientY: screen.y }, name, id, true);
    }
    svg.interrupt();
    if (reducedMotion) {
      svg.call(zoom.transform, target);
      showFoundCountry();
    } else {
      svg.transition().duration(findDuration).call(zoom.transform, target).on("end", showFoundCountry);
    }
  }
  $("country-select-wrap").append(selector);
  const mobileMap = window.matchMedia("(max-width: 850px)");
  function placeCountrySearch() {
    const wrap = document.querySelector(".map-wrap"), search = $("country-select-wrap");
    if (mobileMap.matches) wrap.before(search);
    else wrap.prepend(search);
  }
  mobileMap.addEventListener("change", placeCountrySearch);
  placeCountrySearch();
  bins.forEach((label, i) => {
    const item = el("div", "", "legend-bin"),
      swatch = el("i", "");
    swatch.style.background = colors[i];
    item.append(
      swatch,
      el("span", intensity[i], "intensity-label"),
      el("span", label, "intensity-range"),
    );
    $("legend-bins").append(item);
  });
  $("latest-week").textContent = weekLabel(D.weeks.at(-1));
  const timeline = UI.createTimeline(D.weeks, {
    getIndex: () => index,
    setIndex: (value) => {
      index = value;
      render();
    },
  });
  let newsTrigger = null, suppressRankTip = false, trendsActive = false;
  function syncSidebarLabels() {
    const countryOpen = !$("news-panel").hidden;
    const name = countryOpen ? "country overview" : trendsActive ? "global trends" : "weekly overview";
    document.querySelector(".intelligence").setAttribute("aria-label", name + " sidebar");
    $("brief-content").setAttribute("aria-label", "Scrollable " + name);
    const label = ($("brief-content").hidden ? "Expand " : "Collapse ") + "Sidebar";
    $("sidebar-toggle").setAttribute("aria-label", label);
    $("sidebar-toggle").title = label;
    const collapsed = $("brief-content").hidden;
    $("sidebar-toggle").textContent = window.matchMedia("(min-width: 851px)").matches
      ? (collapsed ? "›" : "‹") : (collapsed ? "⌄" : "⌃");
    $("overview-restore").setAttribute("aria-label", "Expand Sidebar");
    $("overview-restore").firstChild.textContent = "Sidebar ";
    requestAnimationFrame(updateScrollHint);
  }
  function updateScrollHint() {
    const body = $("brief-content"), hint = $("sidebar-scroll-hint");
    hint.hidden = body.hidden || body.scrollHeight <= body.clientHeight + 2;
    const atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 3;
    hint.textContent = atEnd ? "Back to top ↑" : "More below ↓";
    hint.dataset.atEnd = String(atEnd);
  }
  function closeNews(restoreFocus = false) {
    const wasNewsOpen = !$("news-panel").hidden;
    $("news-panel").hidden = true;
    $("overview-content").hidden = trendsActive;
    $("trends-panel").hidden = !trendsActive;
    if (wasNewsOpen) $("brief-content").scrollTop = 0;
    $("sidebar-title").textContent = trendsActive ? "Global Trends" : "Weekly Overview";
    countries.classed("news-highlight", false);
    points.classed("news-highlight", false);
    if (restoreFocus && newsTrigger?.isConnected) {
      suppressRankTip = true;
      newsTrigger.focus({preventScroll: true});
      suppressRankTip = false;
    }
    hideTip();
    syncSidebarLabels();
  }
  function openNews(id, trigger) {
    focusCountry(id, false);
    const news = window.CONFLICTED_NEWS?.byWeek?.[D.weeks[index]] || window.CONFLICTED_NEWS;
    const name = D.countries[id];
    const entry = news?.week === D.weeks[index] ? news.countries?.[name] : null;
    newsTrigger = trigger;
    hideTip();
    const panel = $("news-panel");
    panel.replaceChildren();
    const back = el("button", "← Weekly overview", "news-back");
    back.type = "button";
    back.onclick = () => closeNews(true);
    const heading = el("h3", name, "news-country");
    heading.tabIndex = -1;
    panel.append(back, heading, el("p", weekLabel(D.weeks[index]), "news-meta"));
    const stats = el("div", "", "news-stats");
    [ ["Reported fatalities", D.records[index][id][0]] ].forEach(([label, value]) => {
      const stat = el("div", "");
      stat.append(el("span", label), el("strong", fmt(value)));
      stats.append(stat);
    });
    const weeklyTotal = Object.values(D.records[index]).reduce((sum, record) => sum + record[0], 0);
    const weeklyShare = DM.fatalityShare(D.records[index][id][0], weeklyTotal);
    const shareStat = el("div", "", "news-share-stat");
    shareStat.append(
      el("span", "Weekly fatality share"),
      el("strong", weeklyShare === null ? "NA" : `${weeklyShare.toFixed(1)}%`),
    );
    shareStat.querySelector("strong").classList.toggle("stat-unavailable", weeklyShare === null);
    stats.append(shareStat);
    panel.append(stats);
    const eventStats = el("section", "", "news-event-stats");
    const eventBreakdown = el("div", "", "type-breakdown");
    breakdown(getRecord(id), eventBreakdown);
    if (eventBreakdown.childElementCount) {
      eventStats.append(el("h4", "Fatalities by event type"), eventBreakdown);
      panel.append(eventStats);
    }
    if (entry) {
      const title = el("div", "", "news-heading");
      title.append(el("h4", "News brief"), el("span", "AI-generated", "news-badge"));
      panel.append(title);
      const safeLink = (url, text) => {
        const link = el("a", text);
        if (/^https:\/\//.test(url)) link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        return link;
      };
      const brief = el("p", entry.summary.map(sentence => sentence.text).join(" "), "news-summary");
      panel.append(brief);
      if (!entry.articles.length) panel.append(el("p", "No verified reporting available for this week.", "news-meta"));
      else panel.append(el("h4", "Selected articles", "news-list-title"));
      const list = el("ol", "", "news-articles");
      list.tabIndex = 0;
      list.setAttribute("aria-label", "Selected articles");
      entry.articles.forEach((article, i) => {
        const li = el("li", "");
        const link = safeLink(article.url, article.title + " ↗");
        link.setAttribute("aria-label", `${article.title} (opens in new tab)`);
        const body = el("div", "");
        body.append(link, el("p", `${article.publisher} · ${UI.fullDate(article.date)}`, "news-meta"));
        li.append(el("span", String(i + 1).padStart(2, "0"), "news-number"), body);
        list.append(li);
      });
      panel.append(list, el("p", `Updated ${UI.fullDate(news.updated)} · News provides context, not verification of ACLED totals.`, "news-meta news-note"));
    } else {
      panel.append(el("h4", "Historical news", "news-list-title historical-title"));
      panel.append(el("p", "No news brief has been published for this country and week. Briefs and selected articles are added for the top five countries by fatalities as reporting weeks are processed.", "news-summary"));
      const search = el("a", "Search Google for news from this period ↗", "historical-search");
      search.href = UI.historicalNewsUrl(name, D.weeks[index]);
      search.target = "_blank";
      search.rel = "noopener noreferrer";
      search.setAttribute("aria-label", "Search Google for news from this period (opens in new tab)");
      panel.append(search);
    }
    $("overview-content").hidden = true;
    $("trends-panel").hidden = true;
    panel.hidden = false;
    $("brief-content").scrollTop = 0;
    $("sidebar-title").textContent = "Country Overview";
    syncSidebarLabels();
    countries.classed("news-highlight", d => d.properties.id === id);
    points.classed("news-highlight", d => d.id === id);
    heading.focus({preventScroll: true});
    if (window.matchMedia("(max-width: 850px)").matches) panel.scrollIntoView({block: "start", behavior: reducedMotion ? "instant" : "smooth"});
  }
  function renderSidebar(records, top) {
    const list = $("top-five");
    list.replaceChildren();
    const total = Object.values(records).reduce((sum, r) => sum + r[0], 0);
    top.forEach(([id, record], rank) => {
      const li = el("li", ""),
        button = el("button", "", "rank-button");
      button.type = "button";
      button.setAttribute(
        "aria-label",
        `${D.countries[id]}: ${fmt(record[0])} fatalities. Show event-type fatalities.`,
      );
      const fatalityValue = el("span", fmt(record[0]) + " ", "rank-value");
      fatalityValue.append(el("span", "fatalities", "rank-unit"));
      button.append(
        el("span", String(rank + 1), "rank-number"),
        el("span", D.countries[id], "rank-name"),
        fatalityValue,
      );
      button.append(el("span", "News →", "news-indicator"));
      button.setAttribute("aria-label", `${D.countries[id]}: ${fmt(record[0])} fatalities. Open country overview and news.`);
      button.onclick = () => openNews(+id, button);
      button.onpointermove = (event) => {
        if (event.target.closest(".news-indicator")) {
          hideTip();
          return;
        }
        tooltip(event, D.countries[id], +id);
      };
      button.onpointerleave = hideTip;
      button.onfocus = () => {
        if (suppressRankTip) return;
        const r = button.getBoundingClientRect();
        tooltip(
          { clientX: r.left - 285, clientY: r.top },
          D.countries[id],
          +id,
        );
        button.setAttribute("aria-describedby", "tooltip");
      };
      button.onblur = () => {
        hideTip();
        button.removeAttribute("aria-describedby");
      };
      const share = DM.fatalityShare(record[0], total);
      const bar = el("div", "", "fatality-share-bar"),
        fill = el("i", "");
      fill.style.width = (share === null ? 0 : share) + "%";
      bar.append(fill);
      const description =
        share === null
          ? "Share unavailable: zero total fatalities"
          : `${share.toFixed(1)}% of all reported fatalities this week`;
      bar.setAttribute("role", "img");
      bar.setAttribute("aria-label", description);
      bar.title = description;
      button.title = description;
      li.append(button, bar);
      list.append(li);
    });
    if (!top.length)
      list.append(
        el("li", "No selected-type records this week.", "empty-state"),
      );
    else if (top.length < 5)
      list.append(
        el(
          "li",
          `Only ${top.length} locations have selected-type records.`,
          "empty-state",
        ),
      );
    const host = $("regional-overview");
    host.replaceChildren();
    const groups = M.regions(records, D.countries, R),
      max = d3.max(groups, (g) => g.total) || 1;
    groups.forEach((g) => {
      const row = el("div", "", "region-row"),
        heading = el("div", "", "region-label");
      heading.append(
        el("span", g.name),
        el("strong", g.observed ? fmt(g.total) : "—"),
      );
      const bar = el("span", "", "region-bar"),
        fill = el("i", "");
      fill.style.width = (g.total / max) * 100 + "%";
      bar.append(fill);
      row.append(heading, bar);
      row.title = g.observed
        ? `${g.observed} ${g.observed === 1 ? "location" : "locations"} with records`
        : "No selected-type records / coverage unknown";
      host.append(row);
    });
  }
  function renderChangeKpi(host, change) {
    host.replaceChildren();
    if (change.delta === null) {
      host.textContent = "NA";
      return;
    }
    host.append(
      el(
        "span",
        change.percent === null ? "NA" : percent(change),
        "kpi-percent",
      ),
    );
  }
  function render() {
    closeNews();
    hideTip();
    const records = D.records[index],
      values = Object.values(records),
      previous = index > 0 ? D.records[index - 1] : {};
    $("week-title").textContent = weekLabel(D.weeks[index]);
    $("viewing-week").textContent =
      "Viewing week: " + weekLabel(D.weeks[index]);
    $("fatality-total").textContent = values.length
      ? fmt(values.reduce((s, r) => s + r[0], 0))
      : "—";
    $("event-total").textContent = values.length
      ? fmt(values.reduce((sum, record) => sum + record[1], 0))
      : "—";
    $("affected-total").textContent = values.length
      ? fmt(values.filter((r) => r[0] > 0).length)
      : "—";
    const c = M.cohort(records, previous),
      change = $("weekly-change");
    renderChangeKpi(change, c);
    change.className = changeClass(c);
    change.title = comparisonText(c);
    change.title += ` · ${c.count} countries/territories with records in both weeks`;
    const top = Object.entries(records)
      .sort(
        (a, b) =>
          b[1][0] - a[1][0] ||
          D.countries[a[0]].localeCompare(D.countries[b[0]], "en"),
      )
      .slice(0, 5);
    const affected = DM.affectedChange(records, previous),
      affectedValue = $("affected-change");
    renderChangeKpi(affectedValue, affected);
    affectedValue.className = changeClass(affected);
    affectedValue.title =
      affected.delta === null
        ? "Records required in both weeks"
        : `Countries/territories with fatalities: ${affected.current} this week vs ${affected.previous} last week, among ${affected.count} with records in both weeks.`;
    document.querySelectorAll(".kpi strong, .news-stats strong").forEach(value => {
      value.classList.toggle("stat-unavailable", /^(—|NA|N\/A)$/.test(value.textContent.trim()));
    });
    timeline.update();
    countries.attr("fill", (d) => {
      const r = getRecord(d.properties.id);
      return r ? color(r[0]) : "url(#no-data)";
    });
    points.attr("fill", (d) => {
      const r = getRecord(d.id);
      return r ? color(r[0]) : themeColor("--map-missing-point");
    });
    renderSidebar(records, top);
    if (trendsActive) renderTrends();
  }
  function renderTrends() {
    $("trend-tooltip").hidden = true;
    const panel=$("trends-panel"), result=window.ConflictedTrends.calculate(D,index);
    panel.replaceChildren();
    const titles={escalating:"Escalating",deescalating:"De-escalating",patterns:"Changing patterns",widening:"Widening geographic activity"};
    for (const [key, title] of Object.entries(titles)) {
      const entries=result.groups[key], section=el("section","","trend-section");
      section.classList.add(`trend-${key}`);
      const heading=el("h3", ""), icon=el("span", {escalating:"↗",deescalating:"↘",patterns:"⇄",widening:"⤢"}[key], "trend-icon");
      icon.setAttribute("aria-hidden","true");
      heading.append(icon,document.createTextNode(title));
      section.append(heading);
      const eligible=result.eligible[key==='escalating'||key==='deescalating'?'fatalities':key];
      if (!entries.length) section.append(el("p",eligible ? "No countries meet this criterion." : "Insufficient data for this period.","news-meta"));
      const list=el("ul","","trend-list");
      entries.slice(0,3).forEach((entry, rank)=>{
        const row=el("li",""), button=el("button","","trend-country");
        let metric, detail;
        if(key==='patterns') {
          metric=entry.percent===null ? 'NA' : `${entry.percent>=0?'↑':'↓'} ${Math.abs(entry.percent).toFixed(1)}%`;
          detail=`${entry.type} share: ${entry.recentShare.toFixed(1)}%, previously ${entry.baselineShare.toFixed(1)}%${entry.percent===null?' · Zero baseline':''}`;
        } else if(key==='widening') {
          metric=entry.percent===null ? 'NA' : `↑ ${entry.percent.toFixed(1)}%`;
          detail=`${entry.recent} administrative areas, previously ${entry.previous}${entry.percent===null?' · Zero baseline':''}`;
        } else {
          metric=entry.percent===null ? 'NA' : `${entry.percent>=0?'↑':'↓'} ${Math.abs(entry.percent).toFixed(1)}%`;
          detail=entry.percent===null ? `Above a zero baseline · ${entry.recent.toFixed(1)} fatalities/week` : `${entry.percent>=0?'Above':'Below'} baseline · ${entry.recent.toFixed(1)} vs ${entry.baseline.toFixed(1)} fatalities/week`;
        }
        const content=el("span","","trend-country-content"), headline=el("span","","trend-country-headline");
        const name=el("strong",entry.name), description=el("span",detail,"visually-hidden");
        description.id=`trend-description-${key}-${rank}`;
        button.setAttribute("aria-describedby",description.id);
        const showDetail=()=>{
          hideTip();
          const box=name.getBoundingClientRect();
          UI.floatingLabel($("trend-tooltip"),detail,box.left+box.width/2,box.top);
        };
        name.onpointerenter=showDetail;
        name.onpointerleave=()=>{$("trend-tooltip").hidden=true;};
        button.onfocus=showDetail;
        button.onblur=()=>{$("trend-tooltip").hidden=true;};
        button.onkeydown=(event)=>{if(event.key==='Escape') $("trend-tooltip").hidden=true;};
        headline.append(name,el("span",metric,"trend-metric"));
        content.append(headline,description);
        button.append(el("span",String(rank+1),"trend-rank"),content);
        button.onclick=()=>{$("trend-tooltip").hidden=true;selector.value=String(entry.id);selector.dispatchEvent(new Event("change"));};
        row.className = "trend-row";
        const info = el("button", "ⓘ", "trend-info");
        info.type = "button";
        info.setAttribute("aria-label", `${entry.name}: ${title} details`);
        info.setAttribute("aria-expanded", "false");
        const expanded = el("p", detail, "trend-expanded-detail");
        expanded.id = `trend-expanded-${key}-${rank}`;
        expanded.hidden = true;
        info.setAttribute("aria-controls", expanded.id);
        info.onclick = () => {
          $("trend-tooltip").hidden = true;
          expanded.hidden = !expanded.hidden;
          info.setAttribute("aria-expanded", String(!expanded.hidden));
          requestAnimationFrame(updateScrollHint);
        };
        row.append(button, info, expanded);list.append(row);
      });
      section.append(list);
      panel.append(section);
    }
    requestAnimationFrame(updateScrollHint);
  }
  function switchOverview(showTrends) {
    $("trend-tooltip").hidden=true;
    if ($("brief-content").hidden) setOverviewCollapsed(false);
    trendsActive=showTrends;
    $("show-overview").setAttribute("aria-pressed",String(!showTrends));
    $("show-trends").setAttribute("aria-pressed",String(showTrends));
    closeNews();
    if(showTrends) renderTrends();
    $("brief-content").scrollTop=0;
  }
  $("show-overview").onclick=()=>switchOverview(false);
  $("show-trends").onclick=()=>switchOverview(true);
  const desktopOverview = window.matchMedia("(min-width: 851px)");
  function focusOverviewControl() {
    const collapsedOnDesktop = $("brief-content").hidden && desktopOverview.matches;
    const control = collapsedOnDesktop ? $("overview-restore") : $("sidebar-toggle");
    control.focus({ preventScroll: true });
  }
  function setOverviewCollapsed(collapsed) {
    hideTip();
    $("trend-tooltip").hidden = true;
    $("brief-content").hidden = collapsed;
    document
      .querySelector(".dashboard")
      .classList.toggle("brief-collapsed", collapsed);
    const panel = document.querySelector(".intelligence");
    panel.getAnimations().forEach(animation => animation.cancel());
    if (!collapsed && !reducedMotion) {
      panel.animate(
        [{ transform: "translateX(4px)" }, { transform: "translateX(0)" }],
        { duration: 180, easing: "ease-out" },
      );
    }
    $("sidebar-toggle").setAttribute("aria-expanded", String(!collapsed));
    $("overview-restore").setAttribute("aria-expanded", String(!collapsed));
    syncSidebarLabels();
    focusOverviewControl();
  }
  $("sidebar-toggle").onclick = () => setOverviewCollapsed(!$("brief-content").hidden);
  $("overview-restore").onclick = () => setOverviewCollapsed(false);
  desktopOverview.addEventListener("change", () => {
    syncSidebarLabels();
    if (!$("brief-content").hidden) return;
    const active = document.activeElement;
    if (active === $("sidebar-toggle") || active === $("overview-restore")) {
      syncSidebarLabels();
      focusOverviewControl();
    }
  });
  function hideFloatingTips() {
    hideTip();
    $("trend-tooltip").hidden = true;
    $("week-preview").hidden = true;
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hideFloatingTips();
  });
  document.addEventListener("scroll", hideFloatingTips, {capture: true, passive: true});
  window.addEventListener("resize", hideFloatingTips);
  $("brief-content").addEventListener("scroll", updateScrollHint, {passive: true});
  $("sidebar-scroll-hint").onclick = () => {
    const body = $("brief-content");
    body.scrollTo({top: $("sidebar-scroll-hint").dataset.atEnd === "true" ? 0 : body.scrollTop + body.clientHeight * 0.75, behavior: reducedMotion ? "instant" : "smooth"});
  };
  if (window.ResizeObserver) {
    const sidebarObserver = new ResizeObserver(updateScrollHint);
    [$("brief-content"), $("overview-content"), $("news-panel")].forEach(node => sidebarObserver.observe(node));
  }
  render();
  window.CONFLICTED_READY = true;
})();
