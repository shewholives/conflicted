'use strict';
const assert = require('node:assert/strict');
const {data: d, news: n} = require('./database_fixture.js');
assert.equal(n.week,d.weeks.at(-1));
for (const bundle of Object.values(n.byWeek)) {
const index=d.weeks.indexOf(bundle.week);
assert(index>=0);
const top=Object.entries(d.records[index]).sort((a,b)=>b[1][0]-a[1][0] || d.countries[a[0]].localeCompare(d.countries[b[0]])).slice(0,5).map(([id])=>d.countries[id]);
assert.deepEqual(Object.keys(bundle.countries).sort(),top.sort());
for (const entry of Object.values(bundle.countries)) {
  assert(entry.articles.length<=5);
  assert.equal(new Set(entry.articles.map(a=>a.url)).size,entry.articles.length);
  for (const a of entry.articles) {
    assert(a.date>=bundle.week && a.date<=bundle.endDate);
    assert.equal(new URL(a.url).protocol,'https:');
    assert(a.title && a.publisher);
  }
  for (const s of entry.summary) {
    assert(s.text && s.citations.length);
    for (const i of s.citations) assert(Number.isInteger(i) && i>=1 && i<=entry.articles.length);
  }
}
}
console.log('PASS: all published weeks: top-five scope, dates, URLs, unique articles and summary citations.');
