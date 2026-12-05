/* Display display helpers. Never impute absent records as zero. */
(function (root) {
  "use strict";
  function affectedChange(current, previous) {
    const ids = Object.keys(current).filter((id) => previous[id]);
    if (!ids.length)
      return {
        delta: null,
        percent: null,
        count: 0,
        current: null,
        previous: null,
      };
    const a = ids.filter((id) => current[id][0] > 0).length;
    const b = ids.filter((id) => previous[id][0] > 0).length;
    return {
      delta: a - b,
      percent: b > 0 ? (100 * (a - b)) / b : null,
      count: ids.length,
      current: a,
      previous: b,
    };
  }
  function fatalityShare(value, total) {
    return total > 0 ? (100 * value) / total : null;
  }
  const api = { affectedChange, fatalityShare };
  root.ConflictedDisplayMetrics = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
