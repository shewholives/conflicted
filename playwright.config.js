const {defineConfig} = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests/browser',
  timeout: 30000,
  workers: 1,
  reporter: [['list'], ['html', {open: 'never'}]],
  use: {baseURL: 'http://127.0.0.1:8095', viewport: {width: 1440, height: 900}, trace: 'retain-on-failure'},
  webServer: {command: 'python3 scripts/serve.py --port 8095', url: 'http://127.0.0.1:8095', reuseExistingServer: false},
});
