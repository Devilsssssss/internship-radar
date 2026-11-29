#!/usr/bin/env python3
"""Collect public JobPosting JSON-LD pages and merge them into the site data."""

from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from html import unescape
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
KEYWORDS = re.compile(
    r"大模型|语言模型|llm|agent|智能体|后训练|post.training|强化学习|rlhf|grpo|具身|机器人|多模态",
    re.IGNORECASE,
)


def read_json(path: Path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def jsonld_blocks(page: str):
    for match in re.finditer(
        r'<script\b[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script\s*>',
        page,
        re.IGNORECASE | re.DOTALL,
    ):
        try:
            yield json.loads(unescape(match.group(1)))
        except json.JSONDecodeError:
            continue


def walk(value):
    if isinstance(value, list):
        for item in value:
            yield from walk(item)
    elif isinstance(value, dict):
        types = value.get("@type", [])
        if isinstance(types, str):
            types = [types]
        if "JobPosting" in types:
            yield value
        for key in ("@graph", "itemListElement", "mainEntity"):
            if key in value:
                yield from walk(value[key])


def plain_text(value):
    if isinstance(value, dict):
        value = value.get("name", "")
    return re.sub(r"\s+", " ", str(value or "")).strip()


def location_name(posting):
    locations = posting.get("jobLocation", [])
    if isinstance(locations, dict):
        locations = [locations]
    cities = []
    for location in locations:
        address = location.get("address", {}) if isinstance(location, dict) else {}
        city = plain_text(address.get("addressLocality")) if isinstance(address, dict) else ""
        region = plain_text(address.get("addressRegion")) if isinstance(address, dict) else ""
        place = city or region
        if place and place not in cities:
            cities.append(place)
    return "、".join(cities)


def normalized_job(posting, source):
    title = plain_text(posting.get("title")) or source["name"]
    description = re.sub(r"<[^>]+>", " ", str(posting.get("description", "")))
    description = re.sub(r"\s+", " ", unescape(description)).strip()
    org = posting.get("hiringOrganization", {})
    company = plain_text(org.get("name")) if isinstance(org, dict) else ""
    url = plain_text(posting.get("url")) or source["url"]
    return {
        "id": re.sub(r"[^a-zA-Z0-9]+", "-", url).strip("-").lower(),
        "title": title,
        "company": company or source["platform"],
        "city": location_name(posting),
        "direction": "AI 算法 / 大模型",
        "platform": source["platform"],
        "url": url,
        "summary": description[:360],
        "requirements": "请查看招聘方原页面。",
        "postedAt": plain_text(posting.get("datePosted")),
        "validThrough": plain_text(posting.get("validThrough")),
        "checkedAt": datetime.now(timezone.utc).date().isoformat(),
        "sourceType": "公开结构化招聘数据",
    }


def fetch(source):
    request = Request(
        source["url"],
        headers={"User-Agent": "InternRadar/1.0 (+public job listing monitor)"},
    )
    with urlopen(request, timeout=20) as response:
        page = response.read().decode(response.headers.get_content_charset() or "utf-8", errors="replace")
    return [posting for block in jsonld_blocks(page) for posting in walk(block)]


def main():
    sources = read_json(ROOT / "sources.json", [])
    jobs = read_json(ROOT / "data" / "jobs.json", [])
    statuses = []
    by_url = {job.get("url"): job for job in jobs if job.get("url")}
    today = datetime.now(timezone.utc).date().isoformat()

    for source in sources:
        status = {"name": source["name"], "url": source["url"], "checkedAt": today, "ok": False, "jobsFound": 0}
        try:
            postings = fetch(source)
            relevant = [posting for posting in postings if KEYWORDS.search(plain_text(posting.get("title")) + " " + plain_text(posting.get("description")))]
            for posting in relevant:
                job = normalized_job(posting, source)
                by_url[job["url"]] = job
            status.update({"ok": True, "jobsFound": len(relevant)})
            if not postings:
                status["note"] = "页面未提供可识别的 JobPosting 结构化数据"
        except (HTTPError, URLError, TimeoutError, UnicodeError, ValueError) as error:
            status["error"] = f"{type(error).__name__}: {error}"
            print(f"Failed: {source['url']} — {status['error']}", file=sys.stderr)
        statuses.append(status)

    merged = list(by_url.values())
    merged.sort(key=lambda job: ("上海" not in job.get("city", ""), job.get("checkedAt", ""), job.get("title", "")))
    (ROOT / "data" / "jobs.json").write_text(json.dumps(merged, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (ROOT / "data" / "source_status.json").write_text(json.dumps(statuses, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Saved {len(merged)} jobs from {len(sources)} sources")


if __name__ == "__main__":
    main()
