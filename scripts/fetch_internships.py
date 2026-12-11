"""Build a small, source-linked daily internship shortlist from public SSR directories."""
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen
import json
import hashlib
import re
import time

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "internships.json"
BASE = "https://jobs.ultraai.site"
ROLE_PAGES = [
    "/jobs/internship/roles/algorithm",
    "/jobs/internship/roles/backend",
    "/jobs/internship/roles/data",
]
KEYWORDS = re.compile(r"大模型|LLM|Agent|智能体|后训练|强化学习|RLVR|GRPO|多模态|VLA|具身|机器人|视觉语言|生成模型|推理优化|模型评测|AI 算法|人工智能算法|MCP", re.I)
NOISE = re.compile(r"运营|销售|商务|产品经理|行政|法务|招聘|人力|财务|客服|市场|社区", re.I)


def fetch(url):
    for attempt in range(3):
        try:
            request = Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; InternshipRadar/1.0)", "Accept": "text/html,application/xhtml+xml"})
            with urlopen(request, timeout=18) as response:
                return response.read().decode("utf-8", "replace")
        except (URLError, TimeoutError):
            if attempt == 2:
                raise
            time.sleep(1 + attempt)


class ListingParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.jobs = []
        self.current = None
        self.capture = None
        self.text = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a" and attrs.get("href", "").startswith("/jobs/") and not attrs["href"].startswith(("/jobs/internship", "/jobs/campus", "/jobs/social", "/jobs/archive")):
            self.current = {"url": BASE + attrs["href"]}
            self.capture = "title"
            self.text = []
        elif self.current and tag == "strong" and self.capture is None:
            self.capture = "title"
            self.text = []
        elif self.current and tag == "span" and "theme-job__meta" in attrs.get("class", ""):
            self.capture = "meta"
            self.text = []
        elif self.current and tag == "time":
            self.current["date"] = attrs.get("datetime", "")
        elif self.current and tag == "span" and "theme-job__source" in attrs.get("class", ""):
            self.capture = "source"
            self.text = []

    def handle_data(self, data):
        if self.capture:
            self.text.append(data)

    def handle_endtag(self, tag):
        if tag == "strong" and self.capture == "title":
            self.current["title"] = " ".join("".join(self.text).split())
            self.capture = None
        elif tag == "span" and self.capture in ("meta", "source"):
            self.current["city"] = " ".join("".join(self.text).split()) if self.capture == "meta" else self.current.get("city", "")
            if self.capture == "source":
                self.current["sourceLabel"] = " ".join("".join(self.text).split())
            self.capture = None
        elif tag == "a" and self.current:
            if self.current.get("title"):
                self.jobs.append(self.current)
            self.current = None
            self.capture = None


class DetailParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.job = {}
        self.capture = None
        self.buffer = []
        self.requirements = []
        self.active_section = ""

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "section" and attrs.get("class", "").find("job-hero") >= 0:
            for key, target in [("data-job-status", "status"), ("data-job-type", "type"), ("data-job-title", "title"), ("data-job-source", "sourceId")]:
                if attrs.get(key): self.job[target] = attrs[key]
        if tag == "h1" and attrs.get("id") == "job-title": self.capture = "title"
        if tag == "p" and "job-company" in attrs.get("class", ""): self.capture = "company"
        if tag == "li" and "job-meta" in attrs.get("class", ""): self.capture = "city"
        if tag == "section" and attrs.get("id") == "job-requirements": self.active_section = "requirements"
        if self.active_section and tag in ("p", "li"): self.capture = "requirement"
        if tag == "a" and "官网投递" in attrs.get("class", ""): self.job["applyUrl"] = attrs.get("href", "")
        if tag == "a" and attrs.get("class") == "primary-action": self.job["applyUrl"] = attrs.get("href", "")

    def handle_data(self, data):
        if self.capture: self.buffer.append(data)

    def handle_endtag(self, tag):
        if self.capture and tag in ("h1", "p", "li"):
            text = " ".join("".join(self.buffer).split())
            if self.capture == "requirement" and text:
                self.requirements.append(text)
            elif self.capture == "title" and text:
                self.job["title"] = text
            elif self.capture == "company" and text:
                self.job["company"] = text
            elif self.capture == "city" and text and not self.job.get("city"):
                self.job["city"] = text
            self.capture = None
            self.buffer = []
        if tag == "section" and self.active_section:
            self.active_section = ""


def parse_listing(url):
    parser = ListingParser()
    parser.feed(fetch(BASE + url))
    return parser.jobs


def parse_detail(row):
    html = fetch(row["url"])
    parser = DetailParser()
    parser.feed(html)
    job = parser.job
    if not job.get("title") or not job.get("company"):
        return None
    title = job["title"]
    req = " ".join(parser.requirements)
    if not KEYWORDS.search(title + " " + req): return None
    if NOISE.search(title) and not re.search(r"算法|模型|AI Agent|大模型", title, re.I): return None
    locations = row.get("city", "") or job.get("city", "")
    location_aliases = {"Shanghai": "上海", "Beijing": "北京", "Hangzhou": "杭州", "Shenzhen": "深圳", "Guangzhou": "广州", "Chengdu": "成都", "Suzhou": "苏州"}
    for alias, localized in location_aliases.items():
        locations = locations.replace(alias, localized)
    city = "上海" if "上海" in locations else next((name for name in ("北京", "杭州", "深圳", "广州", "成都", "苏州") if name in locations), "其他")
    return {
        "id": hashlib.sha256(row["url"].encode("utf-8")).hexdigest()[:20],
        "company": job["company"], "title": title, "city": city, "locations": locations,
        "direction": classify(title + " " + req),
        "requirements": truncate(req, 900), "publishedAt": row.get("date", ""),
        "status": "招聘中" if job.get("status") == "active" else "状态未核实",
        "source": "职先机（官方招聘页聚合）", "sourceUrl": row["url"],
        "applyUrl": job.get("applyUrl", ""), "lastCheckedAt": datetime.now(timezone.utc).isoformat()
    }


def classify(text):
    if re.search(r"具身|机器人|VLA|世界模型", text, re.I): return "具身智能"
    if re.search(r"多模态|VLM|视觉语言", text, re.I): return "多模态"
    if re.search(r"Agent|智能体|MCP", text, re.I): return "Agent"
    if re.search(r"后训练|强化学习|RLVR|GRPO|PPO|SFT", text, re.I): return "后训练 / RL"
    if re.search(r"工程|推理|部署|服务", text, re.I): return "AI 工程"
    return "大模型"


def truncate(text, limit):
    return text if len(text) <= limit else text[:limit - 1].rstrip() + "…"


def main():
    rows = {}
    errors = []
    with ThreadPoolExecutor(max_workers=3) as pool:
        futures = {pool.submit(parse_listing, path): path for path in ROLE_PAGES}
        for future in as_completed(futures):
            try:
                for row in future.result(): rows[row["url"]] = row
            except Exception as error:
                message = f"列表暂不可用 {futures[future]}：{error}"
                print(message)
                errors.append(message)
    results = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(parse_detail, row) for row in rows.values()]
        for future in as_completed(futures):
            try:
                job = future.result()
                if job: results.append(job)
            except Exception as error:
                message = f"岗位详情暂不可用：{error}"
                print(message)
                errors.append(message)
    results.sort(key=lambda job: job["publishedAt"] or "", reverse=True)
    results.sort(key=lambda job: job["city"] != "上海")
    generated_at = datetime.now(timezone.utc).isoformat()
    if not results and OUTPUT.exists():
        previous = json.loads(OUTPUT.read_text(encoding="utf-8"))
        snapshot = {**previous, "sourceErrors": errors[:10] or ["本次公开来源未返回可展示岗位，继续保留上次有效数据。"], "lastAttemptAt": generated_at}
    else:
        snapshot = {"generatedAt": generated_at, "sourceCount": len(ROLE_PAGES), "sourceErrors": errors[:10], "items": results[:80]}
    OUTPUT.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(snapshot['items'])} relevant internships from {len(rows)} public listings")


if __name__ == "__main__": main()
