"""Local, resumable summary evaluation. No production writes or cloud judge calls."""
from __future__ import annotations

from datetime import datetime, timezone
from hashlib import sha256
import importlib.metadata
import json
import os
from pathlib import Path
import time

# Set before importing DeepEval: do not load the project's OpenAI credentials.
os.environ["DEEPEVAL_TELEMETRY_OPT_OUT"] = "YES"
os.environ["DEEPEVAL_DISABLE_DOTENV"] = "1"
os.environ["DEEPEVAL_FILE_SYSTEM"] = "READ_ONLY"

import httpx
from rubric import CRITERIA, INSTRUCTIONS, SOURCE_METRICS, VERSION, steps

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CACHE = HERE / ".cache" / "articles"
RESULTS = HERE / "results.json"
HOST = "http://127.0.0.1:11434"
MODEL = "qwen3:8b"
CONTEXT = 16384
OUTPUT_TOKENS = 768


def now():
    return datetime.now(timezone.utc).isoformat()


def digest(value):
    return sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")
    temporary.replace(path)


def cache_path(url):
    return CACHE / (digest(url) + ".json")


def evidence(case):
    sources, texts = [], []
    for article in case["articles"]:
        path = cache_path(article["url"])
        record = json.loads(path.read_text()) if path.exists() else {"status": "not_fetched"}
        sources.append({**article, **{k: v for k, v in record.items() if k != "text"}})
        if record["status"] == "retrieved":
            texts.append(f"Article {article['display_order']}: {article['headline']}\n"
                         f"{article['publisher']} | {article['publication_date']} | {article['url']}\n"
                         + record["text"])
    complete = bool(sources) and all(s["status"] == "retrieved" for s in sources)
    return sources, texts, complete


def make_judge(model=MODEL):
    from deepeval.models import DeepEvalBaseLLM
    from tokenizers import Tokenizer

    class LocalJudge(DeepEvalBaseLLM):
        """Explicit local-only adapter; no log probabilities or remote fallback."""
        def load_model(self):
            self.tokenizer = Tokenizer.from_file(str(HERE / ".runtime/tokenizer.json"))
            self.last_usage = {}
            return self

        def get_model_name(self):
            return model

        def generate(self, prompt, schema=None):
            tokens = len(self.tokenizer.encode(prompt).ids)
            # Reserve chat-template/system tokens plus the entire output budget.
            if tokens + OUTPUT_TOKENS + 512 > CONTEXT:
                raise ValueError(f"Context limit: {tokens} input tokens; no text was truncated")
            response = httpx.post(HOST + "/api/chat", timeout=300, json={
                "model": model, "stream": False, "think": False, "keep_alive": "10m",
                "messages": [{"role": "user", "content": prompt}],
                "format": schema.model_json_schema() if schema else "json",
                "options": {"temperature": 0, "seed": 42, "num_ctx": CONTEXT,
                            "num_predict": OUTPUT_TOKENS},
            })
            response.raise_for_status()
            payload = response.json()
            if payload.get("done_reason") == "length":
                raise ValueError("Judge output exceeded token budget")
            self.last_usage = {k: payload.get(k) for k in
                               ("prompt_eval_count", "eval_count", "total_duration")}
            content = payload["message"]["content"]
            return schema.model_validate_json(content) if schema else content

        async def a_generate(self, prompt, schema=None):
            # Runner deliberately evaluates one metric at a time.
            return self.generate(prompt, schema)

    return LocalJudge(model=model)


def model_info(model):
    response = httpx.get(HOST + "/api/tags", timeout=5)
    response.raise_for_status()
    installed = next((m for m in response.json()["models"] if m["name"] == model), None)
    if installed is None:
        raise ValueError(f"Model missing: run ollama pull {model}")
    version = httpx.get(HOST + "/api/version", timeout=5).json()["version"]
    return {"model": model, "digest": installed["digest"], "ollama_version": version,
            "details": installed.get("details"), "num_ctx": CONTEXT, "think": False,
            "temperature": 0, "seed": 42, "output_tokens": OUTPUT_TOKENS}


def run(cases, batch, limit=None):
    from deepeval.metrics import GEval
    from deepeval.test_case import LLMTestCase, SingleTurnParams

    info = model_info(MODEL)
    config = {"judge": info, "rubric_version": VERSION, "criteria": CRITERIA,
              "instructions": INSTRUCTIONS, "deepeval": importlib.metadata.version("deepeval"),
              "tokenizer_hash": sha256((HERE / ".runtime/tokenizer.json").read_bytes()).hexdigest(),
              "code_hash": digest([Path(__file__).read_text(), (HERE / "rubric.py").read_text()])}
    old = json.loads(RESULTS.read_text()) if RESULTS.exists() else {}
    previous = {c["key"]: c for c in old.get("cases", [])}
    report = {"created_at": now(), "batch_id": batch["id"], "reporting_week": batch["reporting_week"],
              "config": config, "cases": []}
    # Register every current case, so pilot reports show pending rows honestly.
    for case in cases:
        sources, _, complete = evidence(case)
        key = digest([case["summary"], case["country"], case["week"], sources, config])
        report["cases"].append(previous.get(key, {
            "key": key, "country": case["country"], "week": case["week"],
            "summary": case["summary"], "summary_hash": case["summary_hash"],
            "generator_model": case["model"], "generated_at": case["generated_at"],
            "word_count": len(case["summary"].split()), "sources": sources,
            "evidence_complete": complete, "metrics": {},
        }))
    save(RESULTS, report)
    judge = make_judge()
    for case, result in list(zip(cases, report["cases"]))[:limit]:
        _, texts, complete = evidence(case)
        test = LLMTestCase(input=INSTRUCTIONS.format(**case), actual_output=case["summary"],
                           retrieval_context=texts)
        for name in CRITERIA:
            if result["metrics"].get(name, {}).get("status") == "scored":
                continue
            record = {"status": "incomplete", "score": None, "evaluated_at": now()}
            if not case["summary"].strip():
                record["reason"] = "No published summary"
            elif name in SOURCE_METRICS and not complete:
                record["reason"] = "One or more selected article bodies unavailable; not scored"
            else:
                params = [SingleTurnParams.ACTUAL_OUTPUT]
                if name not in {"Coherence", "Faithfulness", "Neutrality"}:
                    params.insert(0, SingleTurnParams.INPUT)
                if name in SOURCE_METRICS:
                    params.append(SingleTurnParams.RETRIEVAL_CONTEXT)
                metric = GEval(name=name, evaluation_steps=steps(name), evaluation_params=params,
                               model=judge, async_mode=False, threshold=None)
                started = time.monotonic()
                try:
                    metric.measure(test, _show_indicator=False)
                    score = float(metric.score)
                    if not 0 <= score <= 1:
                        raise ValueError("Judge score outside 0–1")
                    record.update(status="scored", score=score, reason=metric.reason,
                                  seconds=round(time.monotonic() - started, 2), usage=judge.last_usage)
                except Exception as exc:
                    record.update(status="error", reason=f"{type(exc).__name__}: {exc}")
            result["metrics"][name] = record
            save(RESULTS, report)
            print(f"{case['country']} {case['week']} | {name}: {record['status']} {record['score']}", flush=True)
    return report
