"""Retain event counts and observed administrative activity, without imputing missing weeks."""
import unicodedata

def trend_records(selected, types, ids, week_ids):
    result = [{} for _ in week_ids]
    for (week, country), rows in selected.groupby(['WEEK', 'COUNTRY']):
        counts = rows.groupby('_CATEGORY').EVENTS.sum()
        active = rows.loc[rows.EVENTS > 0]
        complete = active.ADMIN1.notna().all() and active.ADMIN1.astype(str).str.strip().ne('').all()
        provinces = {}
        if complete:
            for name, group in active.groupby('ADMIN1'):
                key = unicodedata.normalize('NFKC', str(name)).strip().casefold()
                provinces[key] = provinces.get(key, 0) + int(group.EVENTS.sum())
        result[week_ids[week.strftime('%Y-%m-%d')]][str(ids[country])] = {
            'events': [int(counts.get(t, 0)) for t in types],
            'provinces': provinces if complete else None,
        }
    return result
