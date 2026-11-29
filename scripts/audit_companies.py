#!/usr/bin/env python3
"""Check curated career links and scan visible text for hiring keywords."""

from __future__ import annotations

import hashlib
import json
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
KEYWORDS = [
    "实习", "intern", "agent", "智能体", "强化学习", "reinforcement learning",
    "后训练", "post-training", "sft", "grpo", "具身智能", "大模型", "algorithm",
]
USER_AGENT = "InternRadar-SourceAudit/1.0 (+public career-link checker)"


class VisibleText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.hidden_depth = 0
        self.in_title = False
        self.title = []

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "noscript", "svg"}:
            self.hidden_depth += 1
        if tag == "title":
            self.in_title = True

    def handle_endtag(self, tag):
        if tag in {"script", "style", "noscript", "svg"} and self.hidden_depth:
            self.hidden_depth -= 1
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        cleaned = re.sub(r"\s+", " ", data).strip()
        if not cleaned:
            return
        if self.in_title:
            self.title.append(cleaned)
        if not self.hidden_depth:
            self.parts.append(cleaned)


def parse_page(raw: bytes, charset: str):
    text = raw.decode(charset or "utf-8", errors="replace")
    parser = VisibleText()
    parser.feed(text)
    body = re.sub(r"\s+", " ", " ".join(parser.parts)).strip()
    return " ".join(parser.title), body


def check_company(company, previous, checked_at):
    result = {
        "id": company["id"],
        "name": company["name"],
        "url": company["url"],
        "checkedAt": checked_at,
    }
    parts = urlsplit(company["url"])
    check_url = urlunsplit((parts.scheme, parts.netloc, parts.path, parts.query, ""))
    request = Request(check_url, headers={"User-Agent": USER_AGENT})
    try:
        with urlopen(request, timeout=12) as response:
            status = response.status
            title, body = parse_page(response.read(2_000_000), response.headers.get_content_charset())
            result["httpStatus"] = status
            result["finalUrl"] = response.geturl()
    except HTTPError as error:
        result.update({"status": "invalid" if error.code in {404, 410} else "blocked", "httpStatus": error.code, "error": str(error.reason)})
        return result
    except (URLError, TimeoutError, ValueError, OSError) as error:
        result.update({"status": "error", "error": f"{type(error).__name__}: {error}"})
        return result

    lowered = body.lower()
    result["status"] = "ok" if 200 <= status < 400 else "blocked"
    result["title"] = title[:180]
    result["matchedKeywords"] = [word for word in KEYWORDS if word.lower() in lowered]
    digest = hashlib.sha256(body[:120_000].encode("utf-8")).hexdigest()
    result["contentHash"] = digest
    old = previous.get(company["id"], {})
    result["contentChanged"] = bool(old.get("contentHash") and old["contentHash"] != digest)
    old_matches = set(old.get("matchedKeywords", []))
    result["newKeywords"] = [word for word in result["matchedKeywords"] if word not in old_matches]
    return result


def main():
    companies = json.loads((ROOT / "data" / "companies.json").read_text(encoding="utf-8"))
    prior = json.loads((ROOT / "data" / "company_checks.json").read_text(encoding="utf-8"))
    previous = {row["id"]: row for row in prior}
    checked_at = datetime.now(timezone.utc).date().isoformat()
    results = []
    with ThreadPoolExecutor(max_workers=10) as pool:
        futures = {pool.submit(check_company, company, previous, checked_at): company for company in companies}
        for future in as_completed(futures):
            results.append(future.result())
    order = {company["id"]: index for index, company in enumerate(companies)}
    results.sort(key=lambda row: order[row["id"]])
    path = ROOT / "data" / "company_checks.json"
    path.write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    invalid = sum(row["status"] == "invalid" for row in results)
    keyword_hits = sum(bool(row.get("matchedKeywords")) for row in results)
    print(f"Checked {len(results)} links, {invalid} invalid, {keyword_hits} with hiring keywords")


if __name__ == "__main__":
    main()
