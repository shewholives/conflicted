/* Shared presentation utilities. No measurement transformations or network calls. */
(function (root) {
  "use strict";
  const dayFormat = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const parseDate = (value) => new Date(`${value}T00:00:00Z`);
  const formatCount = (value) => value.toLocaleString("en-US");
  const fullDate = (value) => dayFormat.format(parseDate(value));
  const signed = (value) =>
    (value > 0 ? "+" : value < 0 ? "−" : "") + formatCount(Math.abs(value));
  const changeClass = (change) =>
    change.delta === null
      ? ""
      : change.delta > 0
        ? "increase"
        : change.delta < 0
          ? "decrease"
          : "stable";
  function weekLabel(value) {
    const end = parseDate(value);
    end.setUTCDate(end.getUTCDate() + 6);
    return `${fullDate(value)} – ${dayFormat.format(end)}`;
  }
  function percent(change) {
    return change.percent === null
      ? "NA"
      : `${change.percent > 0 ? "↑ " : change.percent < 0 ? "↓ " : ""}${Math.abs(change.percent).toFixed(1)}%`;
  }
  function comparisonText(change) {
    return change.delta === null
      ? change.reason
      : change.percent === null
        ? `${signed(change.delta)} fatalities · zero prior baseline`
        : `${percent(change)} · ${signed(change.delta)} fatalities vs prior week`;
  }
  // Page scrolling must not accidentally zoom the map. Pinch gestures emit Ctrl+wheel.
  function allowMapGesture(event) {
    return event.type === "wheel" ? event.ctrlKey || event.metaKey : !event.button;
  }
  function historicalNewsUrl(country, week) {
    const before = parseDate(week), after = parseDate(week);
    before.setUTCDate(before.getUTCDate() + 7);
    after.setUTCDate(after.getUTCDate() - 1);
    const query = `"${country}" (conflict OR violence OR clashes) after:${after.toISOString().slice(0, 10)} before:${before.toISOString().slice(0, 10)}`;
    return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
  }
  function element(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function floatingLabel(node, text, x, y) {
    node.textContent = text;
    node.hidden = false;
    const box = node.getBoundingClientRect();
    node.style.left = `${Math.max(8, Math.min(x - box.width / 2, root.innerWidth - box.width - 8))}px`;
    node.style.top = `${y >= box.height + 12 ? y - box.height - 10 : y + 20}px`;
  }

  function createTimeline(
    weeks,
    { getIndex, setIndex, document: doc = root.document, clock = root },
  ) {
    const slider = doc.getElementById("week-slider"),
      input = doc.getElementById("week-date"),
      play = doc.getElementById("play"),
      speed = doc.getElementById("speed");
    const preview = doc.getElementById("week-preview");
    function showPreview(index) {
      if (!preview) return;
      const box = slider.getBoundingClientRect();
      const track = Math.max(1, box.width - 16);
      floatingLabel(preview, fullDate(weeks[index]),
        box.left + 8 + track * index / Math.max(1, weeks.length - 1), box.top);
    }
    let dragging = false;
    function pointerIndex(event) {
      const box = slider.getBoundingClientRect();
      const fraction = Math.max(0, Math.min(1, (event.clientX - box.left - 8) / Math.max(1, box.width - 16)));
      return Math.round(fraction * (weeks.length - 1));
    }
    function selectAtPointer(event) {
      slider.value = pointerIndex(event);
      slider.oninput();
    }
    // Use the same coordinate mapping for previews and selection. Native range
    // rounding can otherwise differ by a week on a densely populated timeline.
    slider.onpointerdown = (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      slider.focus({preventScroll: true});
      slider.setPointerCapture(event.pointerId);
      dragging = true;
      selectAtPointer(event);
    };
    slider.onpointermove = (event) => {
      if (dragging) selectAtPointer(event);
      else showPreview(pointerIndex(event));
    };
    slider.onpointerup = (event) => {
      if (!dragging) return;
      selectAtPointer(event);
      dragging = false;
      slider.releasePointerCapture(event.pointerId);
    };
    slider.onlostpointercapture = slider.onpointercancel = () => { dragging = false; };
    slider.onfocus = () => showPreview(getIndex());
    slider.onpointerleave = slider.onblur = () => { if (preview) preview.hidden = true; };
    slider.onkeydown = (event) => { if (event.key === "Escape" && preview) preview.hidden = true; };
    let timer = null;
    slider.max = weeks.length - 1;
    input.min = weeks[0];
    input.max = weeks.at(-1);
    doc.getElementById("first-week").textContent = fullDate(weeks[0]);
    doc.getElementById("last-week").textContent = fullDate(weeks.at(-1));
    function stop() {
      if (timer !== null) clock.clearInterval(timer);
      timer = null;
      play.innerHTML = "▶ <span>Play</span>";
      play.setAttribute("aria-label", "Play weekly animation");
    }
    function move(index) {
      setIndex(Math.max(0, Math.min(weeks.length - 1, index)));
    }
    function toggle() {
      if (timer !== null) {
        stop();
        return;
      }
      if (getIndex() === weeks.length - 1) move(0);
      play.innerHTML = "Ⅱ <span>Pause</span>";
      play.setAttribute("aria-label", "Pause weekly animation");
      timer = clock.setInterval(() => {
        if (getIndex() < weeks.length - 1) move(getIndex() + 1);
        if (getIndex() === weeks.length - 1) stop();
      }, +speed.value);
    }
    play.onclick = toggle;
    speed.onchange = () => {
      if (timer !== null) {
        stop();
        toggle();
      }
    };
    slider.oninput = () => {
      stop();
      move(+slider.value);
      showPreview(getIndex());
    };
    doc.getElementById("previous").onclick = () => {
      stop();
      move(getIndex() - 1);
    };
    doc.getElementById("next").onclick = () => {
      stop();
      move(getIndex() + 1);
    };
    input.onchange = () => {
      if (!input.value || !input.checkValidity()) {
        input.value = weeks[getIndex()];
        return;
      }
      stop();
      move(
        Math.floor((parseDate(input.value) - parseDate(weeks[0])) / 604800000),
      );
    };
    doc.addEventListener("visibilitychange", () => {
      if (doc.hidden) stop();
    });
    return {
      update() {
        const index = getIndex();
        slider.value = index;
        slider.setAttribute("aria-valuetext", weekLabel(weeks[index]));
        input.value = weeks[index];
        doc.getElementById("week-position").textContent =
          `Week ${formatCount(index + 1)} / ${formatCount(weeks.length)}`;
        doc.getElementById("previous").disabled = index === 0;
        doc.getElementById("next").disabled = index === weeks.length - 1;
      },
    };
  }
  const api = {
    formatCount,
    parseDate,
    fullDate,
    weekLabel,
    signed,
    changeClass,
    percent,
    comparisonText,
    element,
    createTimeline,
    allowMapGesture,
    historicalNewsUrl,
    floatingLabel,
    FATALITY_BINS: Object.freeze([
      "0",
      "1–9",
      "10–49",
      "50–99",
      "100–499",
      "500–999",
      "1,000+",
    ]),
    FATALITY_THRESHOLDS: Object.freeze([1, 10, 50, 100, 500, 1000]),
  };
  root.ConflictedUI = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
