/* Help, publication metadata and a keyboard-accessible alternative to the map. */
(() => {
  const $ = id => document.getElementById(id);
  for (const [button, dialog] of [['open-methodology', 'methodology-dialog']]) {
    $(button).onclick = () => {
      $(dialog).showModal();
    };
    $(dialog).addEventListener('close', () => $(button).focus({preventScroll: true}));
  }
  function showFreshness(freshness) {
    const value = freshness?.publishedAt;
    const date = value ? new Date(value.replace(' ', 'T') + (/Z$|[+-]\d\d:\d\d$/.test(value) ? '' : 'Z')) : null;
    $('data-freshness').textContent = date && !Number.isNaN(date.valueOf())
      ? `Dataset updated: ${new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeStyle: 'short', hour12: true}).format(date)} (local time)`
      : 'Dataset update time unavailable';

  }
  window.ConflictedHelp = {showFreshness};
})();
