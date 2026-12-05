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
  await page.route('**/api/dashboard', route => route.fulfill({status: 503, body: '{}'}));
  await page.goto('/');
  await expect(page.getByRole('heading', {name: 'Unable to load dashboard'})).toBeVisible();
  await expect(page.locator('#overview')).toBeHidden();
  await page.unroute('**/api/dashboard');
  await page.route('**/api/dashboard', route => route.fulfill({contentType: 'application/json', body: '{}'}));
  await page.getByRole('button', {name: 'Retry loading data'}).click();
  await expect(page.getByRole('button', {name: 'Retry loading data'})).toBeVisible();
  await page.unroute('**/api/dashboard');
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
  await page.route('**/api/dashboard', () => {});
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
test('global trends follows timeline and highlights a listed country', async ({page}) => {
  await ready(page);
  await page.getByRole('button',{name:'Global Trends',exact:true}).click();
  await expect(page.locator('#trends-panel')).toBeVisible();
  await expect(page.locator('#trends-panel h3')).toHaveCount(4);
  for (const section of await page.locator('.trend-section').all()) expect(await section.locator('li').count()).toBeLessThanOrEqual(3);
  await expect(page.locator('#trends-panel')).not.toContainText('sufficient comparable records');
  await accessibility(page);
  const entry=page.locator('.trend-country').first();
  if(await entry.count()) {
    const name=await entry.locator('strong').textContent();
    await entry.click();
    await expect(page.locator('#tooltip')).toContainText(name);
    await page.keyboard.press('Escape');
  }
  await page.locator('#week-slider').focus();await page.keyboard.press('Home');
  await expect(page.locator('#trends-panel')).toContainText('Insufficient data');
  await page.getByRole('button',{name:'Weekly Overview',exact:true}).click();
  await expect(page.locator('#overview-content')).toBeVisible();
});
