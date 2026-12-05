/* Transparent descriptive screening rules, not statistical significance or forecasts. */
(function(root) {
  'use strict';
  const RULES = Object.freeze({recentWeeks:4, baselineWeeks:12, percent:25, absolute:10, sharePoints:15, minEvents:50, provinces:2});
  function calculate(data, index) {
    const groups = {escalating:[], deescalating:[], patterns:[], widening:[]};
    const eligible = {fatalities:0, patterns:0, widening:0};
    const avg = rows => rows.reduce((s,r) => s+r[0],0)/rows.length;
    data.countries.forEach((name,id) => {
      if (index >= 15) {
        const rows = data.records.slice(index-15,index+1).map(w => w[id]);
        if (rows.every(Boolean)) {
          eligible.fatalities++;
          const baseline=avg(rows.slice(0,12)), recent=avg(rows.slice(12)), delta=recent-baseline;
          const percent=baseline>0 ? delta/baseline*100 : null;
          const entry={id,name,baseline,recent,percent,score:Math.abs(delta)};
          if (delta>=RULES.absolute && (percent===null || percent>=RULES.percent) && rows.slice(12).filter(r=>r[0]>baseline).length>=3) groups.escalating.push(entry);
          if (-delta>=RULES.absolute && percent!==null && percent<=-RULES.percent && rows.slice(12).filter(r=>r[0]<baseline).length>=3) groups.deescalating.push(entry);
        }
        const types=data.trendRecords?.slice(index-15,index+1).map(w=>w[id]);
        if (types?.length===16 && types.every(Boolean)) {
          const sums=rows=>data.types.map((_,t)=>rows.reduce((s,r)=>s+r.events[t],0));
          const before=sums(types.slice(0,12)), after=sums(types.slice(12));
          const b=before.reduce((a,b)=>a+b,0), a=after.reduce((a,b)=>a+b,0);
          if (b>=RULES.minEvents && a>=RULES.minEvents) {
            eligible.patterns++;
            const shifts=after.map((n,t)=>({type:data.types[t],points:100*(n/a-before[t]/b),baselineShare:100*before[t]/b,recentShare:100*n/a,percent:before[t]>0?100*((n/a)/(before[t]/b)-1):null})).sort((a,b)=>{const difference=Math.abs(b.points)-Math.abs(a.points);return Math.abs(difference)>1e-9?difference:a.type.localeCompare(b.type);});
            if (Math.abs(shifts[0].points)>=RULES.sharePoints) groups.patterns.push({id,name,...shifts[0],score:Math.abs(shifts[0].points)});
          }
        }
      }
      if (index>=7) {
        const rows=data.trendRecords?.slice(index-7,index+1).map(w=>w[id]);
        if (rows?.length===8 && rows.every(r=>r && r.provinces!==null)) {
          eligible.widening++;
          const count=rows=>new Set(rows.flatMap(r=>Object.keys(r.provinces))).size;
          const previous=count(rows.slice(0,4)), recent=count(rows.slice(4));
          if(recent-previous>=RULES.provinces) groups.widening.push({id,name,recent,previous,percent:previous>0?100*(recent-previous)/previous:null,score:recent-previous});
        }
      }
    });
    Object.values(groups).forEach(rows=>rows.sort((a,b)=>{
      if(a.percent===null && b.percent!==null) return 1;
      if(b.percent===null && a.percent!==null) return -1;
      const difference=Math.abs(b.percent ?? 0)-Math.abs(a.percent ?? 0);
      return (Math.abs(difference)>1e-9?difference:0)||b.score-a.score||a.name.localeCompare(b.name,'en');
    }));
    return {groups,eligible};
  }
  const api={RULES,calculate};root.ConflictedTrends=api;
  if(typeof module!=='undefined') module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
