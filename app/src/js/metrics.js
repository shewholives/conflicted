/* Display-only comparisons over the existing, unchanged country-week records. */
(function (root) {
  "use strict";
  function comparison(current, previous) {
    if (!current || !previous)
      return {
        delta: null,
        percent: null,
        reason: "Records required in both weeks",
      };
    const delta = current[0] - previous[0];
    return {
      delta,
      percent: previous[0] > 0 ? (100 * delta) / previous[0] : null,
      reason: previous[0] === 0 ? "Prior week has zero fatalities" : null,
    };
  }
  function cohort(current, previous) {
    const ids = Object.keys(current).filter((id) => previous[id]);
    if (!ids.length)
      return {
        delta: null,
        percent: null,
        count: 0,
        reason: "No comparable country records",
      };
    const a = ids.reduce((s, id) => s + current[id][0], 0),
      b = ids.reduce((s, id) => s + previous[id][0], 0);
    return {
      ...comparison([a], [b]),
      count: ids.length,
      current: a,
      previous: b,
    };
  }
  function regions(records, countries, lookup) {
    const groups = new Map(
      Object.values(lookup).map((name) => [
        name,
        { name, total: 0, observed: 0 },
      ]),
    );
    for (const [id, r] of Object.entries(records)) {
      const name = lookup[countries[id]] || "Unmapped source region";
      if (!groups.has(name)) groups.set(name, { name, total: 0, observed: 0 });
      const g = groups.get(name);
      g.total += r[0];
      g.observed++;
    }
    return [...groups.values()].sort(
      (a, b) => b.total - a.total || a.name.localeCompare(b.name, "en"),
    );
  }
  const api = { comparison, cohort, regions };
  root.ConflictedMetrics = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
