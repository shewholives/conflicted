/* Fetch one complete publication; failures never expose a partial dashboard. */
(() => {
  const $ = id => document.getElementById(id);
  const script = src => new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = src;
    const timer = setTimeout(() => { tag.remove(); reject(new Error('App load timed out')); }, 20000);
    tag.onload = () => { clearTimeout(timer); resolve(); };
    tag.onerror = () => { clearTimeout(timer); tag.remove(); reject(new Error('App unavailable')); };
    document.head.append(tag);
  });
  let startedApp = false;
  async function load() {
    $('retry-load').hidden = true;
    $('load-title').textContent = 'Loading dashboard';
    $('load-message').textContent = 'Fetching the latest published dataset…';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const dataUrl = document.querySelector('meta[name="dashboard-data"]')?.content || '/api/dashboard';
      const response = await fetch(dataUrl, {signal: controller.signal});
      if (!response.ok) throw new Error('Dataset unavailable');
      const payload = await response.json();
      if (!payload.data?.weeks?.length || !payload.data?.records?.length || !payload.data?.geo || !payload.regions || !payload.news) throw new Error('Incomplete dataset');
      window.ACLED_DATA = payload.data;
      window.ACLED_REGIONS = payload.regions;
      window.CONFLICTED_NEWS = payload.news;
      // Map measurements require a visible layout during initialization.
      $('overview').hidden = false;
      startedApp = true;
      await script('src/js/app.js');
      if (!window.CONFLICTED_READY) throw new Error('Dashboard initialization failed');
      window.ConflictedHelp.showFreshness(payload.freshness);
      $('overview').setAttribute('aria-busy', 'false');
      $('load-state').hidden = true;
    } catch (error) {
      $('overview').hidden = true;
      $('load-title').textContent = 'Unable to load dashboard';
      $('load-message').textContent = 'The dataset could not be loaded. Check your connection and try again.';
      $('retry-load').hidden = false;
      console.error('Dashboard could not load its dataset.');
    } finally {
      clearTimeout(timeout);
    }
  }
  $('retry-load').onclick = () => startedApp ? location.reload() : load();
  load();
})();
