"use strict";
const assert = require("node:assert/strict");
const UI = require("../app/src/js/ui.js"),
  DM = require("../app/src/js/display-metrics.js");
assert.match(UI.weekLabel("1996-12-28"), /3 Jan 1997$/);
assert.equal(UI.signed(-12), "−12");
assert.equal(UI.percent({ percent: null }), "NA");
assert.equal(UI.percent({ percent: -100 }), "↓ 100.0%");
assert.equal(DM.affectedChange({ 0: [10], 1: [100] }, { 0: [0] }).delta, 2);
assert.equal(DM.affectedChange({ 0: [0] }, { 0: [5] }).delta, -1);
assert.equal(DM.affectedChange({ 0: [1] }, { 1: [1] }).delta, 0);
assert.equal(DM.affectedChange({ 0: [0] }, { 0: [5] }).percent, -100);
assert.equal(DM.affectedChange({ 0: [1] }, { 0: [0] }).percent, null);
assert.equal(DM.affectedChange({ 0: [1] }, { 1: [1] }).percent, 0);
assert.equal(DM.fatalityShare(25, 100), 25);
assert.equal(DM.fatalityShare(0, 0), null);
function node() {
  return {
    value: "",
    attrs: {},
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    checkValidity() {
      return this.valid !== false;
    },
  };
}
const ids = [
  "week-slider",
  "week-date",
  "play",
  "speed",
  "first-week",
  "last-week",
  "previous",
  "next",
  "week-position",
];
const nodes = Object.fromEntries(ids.map((id) => [id, node()]));
nodes.speed.value = "1400";
const listeners = {},
  doc = {
    getElementById: (id) => nodes[id],
    addEventListener(name, fn) {
      listeners[name] = fn;
    },
    hidden: false,
  };
let tick = null,
  index = 2;
const clock = {
  setInterval(fn) {
    tick = fn;
    return 1;
  },
  clearInterval() {
    tick = null;
  },
};
const timeline = UI.createTimeline(["2026-09-12", "2026-09-19", "2026-09-26"], {
  getIndex: () => index,
  setIndex: (value) => {
    index = value;
    timeline.update();
  },
  document: doc,
  clock,
});
timeline.update();
assert(nodes.next.disabled);
assert.equal(nodes["week-date"].value, "2026-09-26");
nodes.play.onclick();
assert.equal(index, 0);
assert(nodes.previous.disabled);
assert.equal(nodes.play.attrs["aria-label"], "Pause weekly animation");
tick();
assert.equal(index, 1);
tick();
assert.equal(index, 2);
assert.equal(tick, null);
assert.equal(nodes.play.attrs["aria-label"], "Play weekly animation");
nodes.previous.onclick();
assert.equal(index, 1);
nodes.next.onclick();
assert.equal(index, 2);
nodes["week-date"].value = "2026-09-22";
nodes["week-date"].onchange();
assert.equal(index, 1);
nodes["week-date"].valid = false;
nodes["week-date"].value = "invalid";
nodes["week-date"].onchange();
assert.equal(nodes["week-date"].value, "2026-09-19");
nodes["week-slider"].value = "0";
nodes["week-slider"].oninput();
assert.equal(index, 0);
nodes.play.onclick();
doc.hidden = true;
listeners.visibilitychange();
assert.equal(tick, null);
console.log(
  "PASS: shared date formatting, weekly affected totals, shares, playback boundaries, stepping, date jumps, invalid input and hidden-tab pause.",
);

assert.equal(UI.allowMapGesture({type: "wheel", ctrlKey: false, metaKey: false}), false);
assert.equal(UI.allowMapGesture({type: "wheel", ctrlKey: true, metaKey: false}), true);
assert.equal(UI.allowMapGesture({type: "wheel", ctrlKey: false, metaKey: true}), true);
assert.equal(UI.allowMapGesture({type: "mousedown", button: 0}), true);
assert.equal(UI.allowMapGesture({type: "mousedown", button: 2}), false);

const searchUrl = new URL(UI.historicalNewsUrl('Sudan', '2026-12-26'));
assert.equal(searchUrl.origin, 'https://www.google.com');
assert.equal(searchUrl.searchParams.get('q'), '"Sudan" (conflict OR violence OR clashes) after:2026-12-25 before:2027-01-02');
console.log('PASS: dated historical news search.');

// Regression: changing country coverage must not hide a 54-to-50 decline.
const prior = Object.fromEntries(Array.from({length: 54}, (_, i) => [i, [1]]));
const next = Object.fromEntries(Array.from({length: 50}, (_, i) => [i, [1]]));
assert.equal(DM.affectedChange(next, prior).delta, -4);
assert.equal(UI.percent(DM.affectedChange(next, prior)), "↓ 7.4%");
assert.equal(DM.affectedChange(next, {}).percent, null);
assert.equal(DM.fatalityChange({0: [20]}, {1: [10], 2: [30]}).percent, -50);
assert.equal(DM.fatalityChange({}, prior).percent, null);
