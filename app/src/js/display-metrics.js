/* Display display helpers. Never impute absent records as zero. */
(function (root) {
  "use strict";
  // Compare published weekly totals; missing individual records are not imputed.
  function totalChange(current, previous, measure) {
    const currentValues = Object.values(current || {});
    const previousValues = Object.values(previous || {});
    if (!currentValues.length || !previousValues.length)
      return { delta: null, percent: null, current: null, previous: null, reason: "Records required in both weeks" };
    const a = measure(currentValues), b = measure(previousValues);
    return {
      delta: a - b,
      percent: b > 0 ? (100 * (a - b)) / b : null,
      current: a,
      previous: b,
    };
  }
  function affectedChange(current, previous) {
    return totalChange(current, previous, values => values.filter(r => r[0] > 0).length);
  }
  function fatalityChange(current, previous) {
    return totalChange(current, previous, values => values.reduce((sum, r) => sum + r[0], 0));
  }
  function fatalityShare(value, total) {
    return total > 0 ? (100 * value) / total : null;
  }
  const api = { affectedChange, fatalityChange, fatalityShare };
  root.ConflictedDisplayMetrics = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
