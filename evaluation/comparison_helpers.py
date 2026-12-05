"""Shared rubric and validation for the two-prompt experiment."""
import json
from urllib.parse import urlsplit, unquote
from rubric import INSTRUCTIONS, CRITERIA

COMMON = dict(CRITERIA)

COMMON["Completeness"] = COMMON["Completeness"].replace("40–65 word budget", "short summary budget (at most 65 words)")

COMMON["Relevance"] += (" Input specifies scope, not an exhaustive list of permitted facts or people. "
    "Cross-border developments involving the country can be relevant. A report published "
    "during the period can legitimately discuss older events or retrospective statistics; "
    "do not confuse publication dates with event dates. Do not assess sentence format here.")

COMMON["Instruction Adherence"] = ("Assess the published prose against input's version-specific writing instructions. "
    "Use the supplied measured word count and sentence-object count for length checks. "
    "Do not demand visible citations, JSON formatting, or repetition of the date range. "
    "Do not judge article selection here.")

COMMON["Faithfulness"] += " Never reduce this score solely for omitted details, missing context, or lack of coverage."

COMMON["Neutrality"] += " Missing detail or visible citations alone is not political bias."

COMMON["Coherence"] += " Missing factual detail alone is not a coherence defect."

def canonical(url):
    u = urlsplit(unquote(url))
    path = u.path.replace('/amp/', '/').rstrip('/')
    if u.hostname == 'apnews.com':
        path = '/article/' + path.rsplit('-', 1)[-1].rsplit('/', 1)[-1]
    return u.hostname, path

def validation(case, minimum_words, minimum_sentences):
    sentences = json.loads(case['summary_sources_json'])
    count = len(case['summary'].split())
    articles = case['articles']
    refs = {a['display_order'] for a in articles}
    return {
        'word_count': count, 'sentence_objects': len(sentences),
        'word_count_ok': minimum_words <= count <= 65,
        'sentence_count_ok': minimum_sentences <= len(sentences) <= 4,
        'citation_indexes_ok': bool(sentences) and all(
            1 <= len(s.get('citations', [])) <= 2 and all(type(n) is int and n in refs for n in s['citations']) for s in sentences),
        'dates_ok': all(case['week'] <= a['publication_date'] <= case['end'] for a in articles),
        'unique_urls': len({canonical(a['url']) for a in articles}) == len(articles),
        'article_count_ok': len(articles) <= 5,
    }
