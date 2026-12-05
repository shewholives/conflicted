'use strict';
const assert = require('node:assert/strict');
const {data: d, news: n} = require('./database_fixture.js');
assert.equal(n.week,d.weeks.at(-1));
const top=Object.entries(d.records.at(-1)).sort((a,b)=>b[1][0]-a[1][0] || d.countries[a[0]].localeCompare(d.countries[b[0]])).slice(0,5).map(([id])=>d.countries[id]);
assert.deepEqual(Object.keys(n.countries).sort(),top.sort());
for (const entry of Object.values(n.countries)) {
  assert(entry.articles.length<=5);
  assert.equal(new Set(entry.articles.map(a=>a.url)).size,entry.articles.length);
  for (const a of entry.articles) {
    assert(a.date>=n.week && a.date<=n.endDate);
    assert.equal(new URL(a.url).protocol,'https:');
    assert(a.title && a.publisher);
  }
  for (const s of entry.summary) {
    assert(s.text && s.citations.length);
    for (const i of s.citations) assert(Number.isInteger(i) && i>=1 && i<=entry.articles.length);
  }
}
console.log('PASS: latest-week top-five scope, dates, URLs, unique articles and summary citations.');
