"use strict";
const assert = require("node:assert/strict");
const M = require("../app/src/js/metrics.js");
assert.equal(M.comparison([15], [10]).percent, 50);
assert.equal(M.comparison([0], [10]).percent, -100);
assert.equal(M.comparison([10], [0]).percent, null);
assert.equal(M.comparison([0], [0]).percent, null);
assert.equal(M.comparison(null, [10]).delta, null);
assert.equal(M.comparison([10], null).delta, null);
assert.equal(M.cohort({ 0: [10], 1: [100] }, { 0: [5] }).percent, 100);
assert.equal(M.cohort({ 0: [10] }, { 1: [10] }).count, 0);
const {data: D, regions: R} = require("./database_fixture.js");
assert.equal(Object.keys(R).length, D.countries.length);
for (let week = 0; week < D.weeks.length; week++) {
  const records = D.records[week],
    total = Object.values(records).reduce((s, r) => s + r[0], 0);
  const groups = M.regions(records, D.countries, R);
  assert.equal(
    groups.reduce((s, g) => s + g.total, 0),
    total,
  );
  assert.equal(
    groups.reduce((s, g) => s + g.observed, 0),
    Object.keys(records).length,
  );
  assert(groups.every((g) => g.name !== "Unmapped source region"));
  if (week) {
    const c = M.cohort(records, D.records[week - 1]);
    const ids = Object.keys(records).filter((id) => D.records[week - 1][id]);
    assert.equal(c.count, ids.length);
  }
}
// Derive comparison expectations independently so a new snapshot needs no stale constants.
for (let week = 1; week < D.weeks.length; week++) {
  const current = D.records[week], previous = D.records[week - 1];
  const ids = Object.keys(current).filter(id => previous[id]);
  const c = M.cohort(current, previous);
  if (!ids.length) {
    assert.equal(c.delta, null);
    continue;
  }
  const a = ids.reduce((sum, id) => sum + current[id][0], 0);
  const b = ids.reduce((sum, id) => sum + previous[id][0], 0);
  assert.equal(c.delta, a - b);
  assert.equal(c.percent, b > 0 ? 100 * (a - b) / b : null);
}
console.log(
  "PASS: null/zero baselines, matched-cohort comparisons, all-week region reconciliation, all-week comparison checks.",
);
