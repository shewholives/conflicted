const assert=require('node:assert/strict');
const {calculate}=require('../app/src/js/trends.js');
function data(values=Array(16).fill(20)) {
 return {countries:['Test'],types:['Battles','Other'],records:values.map(v=>v===null?{}:{0:[v,100,[]]}),trendRecords:values.map((_,i)=>({0:{events:i<12?[100,0]:[50,50],provinces:i<12?{a:100}:{a:40,b:30,c:30}}}))};
}
let d=data([...Array(12).fill(20),...Array(4).fill(40)]);
assert.equal(calculate(d,15).groups.escalating[0].percent,100);
assert.equal(calculate(d,15).groups.patterns[0].score,50);
assert.equal(calculate(d,15).groups.widening[0].recent,3);
d.records[4]={};assert.equal(calculate(d,15).groups.escalating.length,0);
d=data([...Array(12).fill(40),...Array(4).fill(20)]);assert.equal(calculate(d,15).groups.deescalating.length,1);
d=data([...Array(12).fill(0),...Array(4).fill(20)]);assert.equal(calculate(d,15).groups.escalating[0].percent,null);
d=data([...Array(12).fill(1),...Array(4).fill(2)]);assert.equal(calculate(d,15).groups.escalating.length,0);
d=data([...Array(12).fill(20),0,0,0,200]);assert.equal(calculate(d,15).groups.escalating.length,0);
d=data();d.trendRecords[14]={};assert.equal(calculate(d,15).eligible.widening,0);assert.equal(calculate(d,15).eligible.patterns,0);
assert.equal(calculate(data(),6).eligible.widening,0);assert.equal(calculate(data(),14).eligible.fatalities,0);
d=data();d.trendRecords.forEach(w=>w[0].events=[1,0]);assert.equal(calculate(d,15).eligible.patterns,0);
console.log('PASS: trend windows, sustained thresholds, zero baseline, missing coverage, event shares and province unions.');
