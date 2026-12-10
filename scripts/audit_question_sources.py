"""Check public reference links attached to the interview question bank."""

from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import json
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]
QUESTIONS_FILE = ROOT / "data" / "questions.json"
OUTPUT_FILE = ROOT / "data" / "source_checks.json"


def check_url(source):
    original_url = source["url"]
    url = quote(original_url, safe=":/?&=%#@+;,$[]!*'()~-._")
    request = Request(
        url,
        headers={
            "User-Agent": "internship-radar-source-audit/1.0",
            "Range": "bytes=0-1023",
        },
    )
    try:
        with urlopen(request, timeout=18) as response:
            code = response.status
        status = "ok" if 200 <= code < 400 else "unavailable"
    except HTTPError as error:
        code = error.code
        status = "missing" if code == 404 else "unavailable"
    except (URLError, TimeoutError, OSError):
        code = None
        status = "unavailable"
    return {
        "label": source["label"],
        "url": original_url,
        "status": status,
        "statusCode": code,
    }


def main():
    questions = json.loads(QUESTIONS_FILE.read_text(encoding="utf-8"))
    checks = {}
    jobs = {}
    with ThreadPoolExecutor(max_workers=12) as executor:
        for question in questions:
            for source in question.get("sources", []):
                jobs[executor.submit(check_url, source)] = question["id"]
        for future in as_completed(jobs):
            question_id = jobs[future]
            try:
                result = future.result()
            except Exception as error:  # keep one bad URL from aborting the full audit
                result = {
                    "label": "来源链接",
                    "url": "",
                    "status": "unavailable",
                    "statusCode": None,
                    "error": type(error).__name__,
                }
            checks.setdefault(question_id, []).append(result)

    checked_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    output = {}
    for question in questions:
        sources = checks.get(question["id"], [])
        output[question["id"]] = {
            "checkedAt": checked_at,
            "ok": sum(source["status"] == "ok" for source in sources),
            "unavailable": sum(source["status"] != "ok" for source in sources),
            "sources": sorted(sources, key=lambda source: source["label"]),
        }
    OUTPUT_FILE.write_text(
        json.dumps(output, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
