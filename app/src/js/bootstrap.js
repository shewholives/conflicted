/* Load one complete, published SQLite snapshot before starting the dashboard. */
(async () => {
  const script = src => new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = src; tag.onload = resolve; tag.onerror = reject;
    document.head.append(tag);
  });
  try {
    const response = await fetch('/api/dashboard');
    if (!response.ok) throw new Error('Dataset request failed');
    const payload = await response.json();
    window.ACLED_DATA = payload.data;
    window.ACLED_REGIONS = payload.regions;
    window.CONFLICTED_NEWS = payload.news;
    await script('src/js/app.js');
  } catch (error) {
    document.getElementById('week-title').textContent = 'Unable to load data. Please refresh to retry.';
    console.error('Dashboard could not load its dataset.');
  }
})();
