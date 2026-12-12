const {test, expect} = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
async function ready(page) {
  await page.goto('/');
  await expect(page.locator('#overview')).toHaveAttribute('aria-busy', 'false');
}
async function accessibility(page) {
  const result = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(result.violations).toEqual([]);
}
test('week navigation, playback, country search, news and historical coverage', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await ready(page);
  await expect(page.locator('#data-freshness')).toContainText('Dataset updated:');
  await page.locator('#top-five button').first().click();
  await expect(page.locator('#news-panel')).toContainText('News brief');
  await page.getByRole('button', {name: '← Weekly overview'}).click();
  await page.locator('#week-slider').focus();
  await page.keyboard.press('Home');
  await expect(page.locator('#previous')).toBeDisabled();
  await page.locator('#top-five button').first().click();
  await expect(page.locator('#news-panel')).toContainText('Historical news');
  await expect(page.locator('.historical-search')).toHaveAttribute('href', /google.com\/search\?q=/);
  await expect(page.locator('.historical-search')).toHaveAttribute('target', '_blank');
  await page.getByRole('button', {name: '← Weekly overview'}).click();
  await page.locator('#next').click();
  const week = await page.locator('#week-title').textContent();
  await page.locator('#play').click();
  await expect(page.locator('#week-title')).not.toHaveText(week);
  await page.locator('#play').click();
  const paused = await page.locator('#week-title').textContent();
  await page.waitForTimeout(1600);
  await expect(page.locator('#week-title')).toHaveText(paused);
  await page.getByRole('combobox', {name: 'Find a country or territory'}).selectOption({label: 'Sudan'});
  await expect(page.locator('#tooltip')).toContainText('Sudan');
  await page.keyboard.press('Escape');
  await expect(page.locator('#tooltip')).toBeHidden();
  expect(errors).toEqual([]);
});
test('loading failure, invalid response and retry recover', async ({page}) => {
  await page.route('**/dashboard-*.json', route => route.fulfill({status: 503, body: '{}'}));
  await page.goto('/');
  await expect(page.getByRole('heading', {name: 'Unable to load dashboard'})).toBeVisible();
  await expect(page.locator('#overview')).toBeHidden();
  await page.unroute('**/dashboard-*.json');
  await page.route('**/dashboard-*.json', route => route.fulfill({contentType: 'application/json', body: '{}'}));
  await page.getByRole('button', {name: 'Retry loading data'}).click();
  await expect(page.getByRole('button', {name: 'Retry loading data'})).toBeVisible();
  await page.unroute('**/dashboard-*.json');
  await page.getByRole('button', {name: 'Retry loading data'}).click();
  await expect(page.locator('#overview')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('.country-selector')).toHaveCount(1);
});
test('keyboard help dialog and accessibility', async ({page}) => {
  await ready(page);
  await accessibility(page);
  await page.getByRole('button', {name: 'Methodology & help'}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', {name: 'Methodology & help'})).toBeVisible();
  await accessibility(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', {name: 'Methodology & help'})).toBeFocused();
  await page.locator('#top-five button').first().click();
  await accessibility(page);
});
test('narrow layout does not overflow and supports country overview', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await ready(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.locator('#top-five button').first().click();
  await expect(page.locator('#news-panel')).toBeVisible();
  await accessibility(page);
});
test('loading status and timeout provide an accessible retry', async ({page}) => {
  await page.clock.install();
  await page.route('**/dashboard-*.json', () => {});
  await page.goto('/');
  await expect(page.getByRole('heading', {name: 'Loading dashboard'})).toBeVisible();
  await expect(page.locator('#overview')).toBeHidden();
  await page.clock.fastForward(21000);
  await expect(page.getByRole('button', {name: 'Retry loading data'})).toBeVisible();
  await accessibility(page);
});
test('map footer sits close to southern land and footer uses local time', async ({browser}) => {
  const context = await browser.newContext({timezoneId: 'Asia/Dubai', viewport: {width: 1440, height: 900}});
  const page = await context.newPage();
  await ready(page);
  await expect(page.locator('#data-freshness')).toContainText('(local time)');
  await expect(page.locator('#data-freshness')).toContainText(/(?:am|pm)/i);
  const gap = await page.evaluate(() => {
    const bottom = Math.max(...[...document.querySelectorAll('.country-shape')].map(node => node.getBoundingClientRect().bottom));
    return document.querySelector('#map-legend').getBoundingClientRect().top - bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(30);
  await context.close();
});
test('global trends follows timeline without changing the map', async ({page}) => {
  await ready(page);
  await page.getByRole('button',{name:'Global Trends',exact:true}).click();
  await expect(page.locator('#trends-panel')).toBeVisible();
  await expect(page.locator('#trends-panel h3')).toHaveCount(4);
  for (const section of await page.locator('.trend-section').all()) expect(await section.locator('li').count()).toBeLessThanOrEqual(3);
  await expect(page.locator('#trends-panel')).not.toContainText('sufficient comparable records');
  await accessibility(page);
  const entry=page.locator('.trend-country').first();
  if(await entry.count()) {
    const mapTransform = () => page.locator('#world-map').evaluate(node => String(window.d3.zoomTransform(node)));
    const before = await mapTransform();
    await entry.locator('strong').click();
    await entry.locator('.trend-metric').click();
    await entry.press('Enter');
    await expect(page.locator('.country-selector')).toHaveValue('');
    await expect(page.locator('#tooltip')).toBeHidden();
    expect(await mapTransform()).toBe(before);
  }
  await page.locator('#week-slider').focus();await page.keyboard.press('Home');
  await expect(page.locator('#trends-panel')).toContainText('Insufficient data');
  await page.getByRole('button',{name:'Weekly Overview',exact:true}).click();
  await expect(page.locator('#overview-content')).toBeVisible();
});

test('trend details appear on country hover and keyboard focus', async ({page}) => {
  await ready(page);
  await page.getByRole('button', {name: 'Global Trends', exact: true}).click();
  const row = page.locator('.trend-country').first();
  await expect(row).toBeVisible();
  await expect(page.locator('.trend-detail')).toHaveCount(0);
  const description = await row.getAttribute('aria-describedby');
  const detail = await page.locator(`#${description}`).textContent();
  await row.locator('strong').hover();
  await expect(page.locator('#trend-tooltip')).toHaveText(detail);
  await expect(page.locator('#trend-tooltip')).toBeVisible();
  await page.screenshot({path: 'test-results/trend-hover.png'});
  await row.locator('.trend-metric').hover();
  await expect(page.locator('#trend-tooltip')).toBeVisible();
  await expect(page.locator('#trend-tooltip')).toHaveText(detail);
  await page.mouse.move(10, 10);
  await expect(page.locator('#trend-tooltip')).toBeHidden();
  await row.focus();
  await expect(page.locator('#trend-tooltip')).toBeVisible();
  await accessibility(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#trend-tooltip')).toBeHidden();
});

test('timeline previews week start dates before selection on desktop and mobile', async ({page}) => {
  await ready(page);
  for (const width of [1440, 390]) {
    await page.setViewportSize({width, height: 900});
    const slider = page.locator('#week-slider');
    await slider.scrollIntoViewIfNeeded();
    const selected = await page.locator('#week-date').inputValue();
    const box = await slider.boundingBox();
    const target = await page.evaluate(() => {
      const weeks = window.ACLED_DATA.weeks;
      const index = Math.round((weeks.length - 1) * 0.42);
      return {index, total: weeks.length, date: weeks[index], label: window.ConflictedUI.fullDate(weeks[index])};
    });
    const x = box.x + 8 + (box.width - 16) * target.index / (target.total - 1);
    await page.mouse.move(x, box.y + box.height / 2);
    await expect(page.locator('#week-preview')).toHaveText(target.label);
    await expect(page.locator('#week-preview')).toBeVisible();
    await expect(page.locator('#week-date')).toHaveValue(selected);
    await page.screenshot({path: `test-results/timeline-preview-${width}.png`});
    await page.mouse.click(x, box.y + box.height / 2);
    await expect(page.locator('#week-date')).toHaveValue(target.date);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#week-preview')).toHaveText(await page.evaluate(() => window.ConflictedUI.fullDate(document.querySelector('#week-date').value)));
    await page.keyboard.press('Escape');
    await expect(page.locator('#week-preview')).toBeHidden();
    await page.mouse.move(x, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 8, box.y + box.height / 2, {steps: 4});
    await page.mouse.up();
    await expect(page.locator('#week-date')).toHaveValue(await page.evaluate(() => window.ACLED_DATA.weeks.at(-1)));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
});

test('map explains unavailable comparisons and news copy has no fixed window', async ({page}) => {
  await ready(page);
  const slider = page.locator('#week-slider');
  await slider.focus();
  await page.keyboard.press('Home');
  const country = await page.evaluate(() => Object.keys(window.ACLED_DATA.records[0])[0]);
  await page.getByRole('combobox', {name: 'Find a country or territory'}).selectOption(country);
  await expect(page.locator('#tooltip')).toContainText('Records required in both weeks');
  await expect(page.locator('#tooltip .tip-change')).not.toContainText('NA');
  await page.keyboard.press('Escape');
  await page.locator('#top-five button').first().click();
  await expect(page.locator('#news-panel')).toContainText('as reporting weeks are processed');
  await expect(page.locator('#news-panel')).not.toContainText(/(?:four|4) (?:reporting )?weeks/);
  await page.getByRole('button', {name: 'Methodology & help'}).click();
  await expect(page.getByRole('dialog')).toContainText('where briefs are available');
});

test('retained news weeks remain reachable through the timeline', async ({page}) => {
  await ready(page);
  const weeks = await page.evaluate(() => Object.keys(window.CONFLICTED_NEWS.byWeek).sort());
  for (const week of weeks) {
    await page.locator('#week-date').fill(week);
    await page.locator('#week-date').press('Tab');
    await expect(page.locator('#week-date')).toHaveValue(week);
    await page.locator('#top-five button').first().click();
    await expect(page.locator('#news-panel')).toContainText('News brief');
    await expect(page.locator('#news-panel')).toContainText('Selected articles');
    await expect(page.locator('#news-panel')).not.toContainText('No news brief has been published');
    if (week === weeks[0]) await page.screenshot({path: 'test-results/backfilled-news.png'});
    await page.getByRole('button', {name: '← Weekly overview'}).click();
  }
});

test('trend explanations appear on country hover and keyboard focus', async ({page}) => {
  await ready(page);
  await page.getByRole('button', {name: 'Global Trends', exact: true}).click();
  await expect(page.locator('.trend-info')).toHaveCount(0);
  const country = page.locator('.trend-country').first();
  const detail = await country.locator('.visually-hidden').textContent();
  await country.locator('strong').hover();
  await expect(page.locator('#trend-tooltip')).toBeVisible();
  await expect(page.locator('#trend-tooltip')).toHaveText(detail);
  await page.locator('#viewing-week').hover();
  await expect(page.locator('#trend-tooltip')).toBeHidden();
  await country.focus();
  await expect(page.locator('#trend-tooltip')).toBeVisible();
  await country.press('Escape');
  await expect(page.locator('#trend-tooltip')).toBeHidden();
  await expect(page.locator('.country-selector')).toHaveValue('');
});

test('country overview and map selection stay synchronized in both directions', async ({page}) => {
  await ready(page);
  const selector = page.locator('.country-selector');
  await selector.selectOption({label: 'Democratic Republic of Congo'});
  await page.locator('#top-five button').first().click();
  await expect(page.locator('.news-country')).toHaveText('Ukraine');
  await expect(selector.locator('option:checked')).toHaveText('Ukraine');
  await expect(page.locator('#tooltip')).toBeHidden();
  await selector.selectOption({label: 'Sudan'});
  await expect(page.locator('.news-country')).toHaveText('Sudan');
  await expect(page.locator('#tooltip')).toBeHidden();
});

test('mobile search clears map, legend stays compact, and help close remains reachable', async ({page}) => {
  await page.setViewportSize({width: 320, height: 700});
  await ready(page);
  const sizes = await page.evaluate(() => {
    const rect = s => document.querySelector(s).getBoundingClientRect();
    return {searchBottom: rect('.country-select-wrap').bottom, mapTop: rect('.map-wrap').top,
      mapHeight: rect('.map-wrap').height, legendHeight: rect('#map-legend').height,
      newsHeight: rect('.rank-button').height, sliderHeight: rect('#week-slider').height};
  });
  expect(sizes.searchBottom).toBeLessThanOrEqual(sizes.mapTop);
  expect(sizes.legendHeight).toBeLessThan(sizes.mapHeight);
  expect(sizes.newsHeight).toBeGreaterThanOrEqual(44);
  expect(sizes.sliderHeight).toBeGreaterThanOrEqual(44);
  await page.screenshot({path: 'test-results/mobile-fixed.png', fullPage: true});
  await page.getByRole('button', {name: 'Methodology & help'}).click();
  await page.locator('dialog').evaluate(e => e.scrollTop = e.scrollHeight);
  const close = await page.locator('.dialog-close').boundingBox();
  expect(close.y).toBeGreaterThanOrEqual(0);
  expect(close.y + close.height).toBeLessThanOrEqual(700);
  await page.screenshot({path: 'test-results/help-scrolled-fixed.png'});
  await page.getByRole('button', {name: 'Close methodology'}).click();
  await expect(page.locator('dialog')).toBeHidden();
  await accessibility(page);
});

test('closing news restores the previous map view after switching countries', async ({page}) => {
  await ready(page);
  const view = () => page.locator('#world-map').evaluate(node => {
    const {x, y, k} = window.d3.zoomTransform(node);
    return {x, y, k};
  });
  await page.locator('#zoom-in').click();
  await expect.poll(async () => (await view()).k).toBe(1.5);
  const before = await view();
  await page.locator('#top-five button').first().click();
  await expect.poll(async () => (await view()).k).not.toBe(before.k);
  await page.locator('.country-selector').selectOption({label: 'Sudan'});
  await page.getByRole('button', {name: '← Weekly overview'}).click();
  await expect.poll(view).toEqual(before);
  await expect(page.locator('.country-selector')).toHaveValue('');
  await expect(page.locator('#tooltip')).toBeHidden();
});

for (const width of [1440, 320]) {
  test(`zero-change KPI meets contrast requirements at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await ready(page);
    const week = await page.evaluate(() => {
      const d = window.ACLED_DATA;
      const count = rows => Object.values(rows).filter(r => r[0] > 0).length;
      const index = d.records.findIndex((rows, i) => i > 0 && count(rows) > 0 && count(rows) === count(d.records[i - 1]));
      return d.weeks[index];
    });
    expect(week).toBeTruthy();
    await page.locator('#week-date').fill(week);
    await page.locator('#week-date').press('Tab');
    await expect(page.locator('#affected-change')).toHaveClass('stable');
    await expect(page.locator('#affected-change .kpi-percent')).toHaveText('0.0%');
    await accessibility(page);
  });
}
