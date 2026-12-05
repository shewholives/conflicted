/* Help, publication metadata and a keyboard-accessible alternative to the map. */
(() => {
  const $ = id => document.getElementById(id);
  for (const [button, dialog] of [['open-methodology', 'methodology-dialog'], ['open-data-table', 'data-table-dialog']]) {
    $(button).onclick = () => {
      if (dialog === 'data-table-dialog') renderTable();
      $(dialog).showModal();
    };
    $(dialog).addEventListener('close', () => $(button).focus({preventScroll: true}));
  }
  function renderTable() {
    const data = window.ACLED_DATA, index = window.CONFLICTED_CURRENT_WEEK;
    if (!data || index === undefined) return;
    $('data-table-week').textContent = window.ConflictedUI.weekLabel(data.weeks[index]);
    const rows = data.countries.map((name, id) => ({name, record: data.records[index][id]})).sort((a, b) => a.name.localeCompare(b.name, 'en'));
    $('country-data-rows').replaceChildren(...rows.map(({name, record}) => {
      const row = document.createElement('tr');
      const heading = document.createElement('th');
      heading.scope = 'row'; heading.textContent = name; row.append(heading);
      for (const value of record ? record.slice(0, 2) : [null, null]) {
        const cell = document.createElement('td');
        cell.textContent = value === null ? 'No records / coverage unknown' : window.ConflictedUI.formatCount(value);
        row.append(cell);
      }
      return row;
    }));
  }
  document.addEventListener('conflicted:weekchange', () => {
    if ($('data-table-dialog').open) renderTable();
  });
  function showFreshness(freshness) {
    const value = freshness?.publishedAt;
    const date = value ? new Date(value.replace(' ', 'T') + (/Z$|[+-]\d\d:\d\d$/.test(value) ? '' : 'Z')) : null;
    $('data-freshness').textContent = date && !Number.isNaN(date.valueOf())
      ? `Dataset updated: ${new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'}).format(date)} UTC`
      : 'Dataset update time unavailable';
    const week = freshness?.reportingWeek;
    const age = week ? (Date.now() - Date.parse(week + 'T00:00:00Z')) / 86400000 : 0;
    $('data-age').hidden = age <= 14;
    $('data-age').textContent = 'Latest reporting week is over 14 days old';
  }
  window.ConflictedHelp = {showFreshness};
})();
