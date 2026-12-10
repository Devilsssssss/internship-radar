"""Build a factual, source-linked AI research and engineering news snapshot."""

from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import html
import json
from pathlib import Path
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "ai_news.json"
USER_AGENT = "internship-radar-ai-news/1.0"
MAX_AGE = timedelta(days=60)
ATOM = "{http://www.w3.org/2005/Atom}"

KEYWORDS = [
    ("RSI", re.compile(r"recursive self[- ]improv|self[- ]improv(?:ing|ement) agent", re.I)),
    ("Agent 与工具", re.compile(r"agent|tool use|computer use|mcp|browser use", re.I)),
    ("后训练与强化学习", re.compile(r"reinforcement learning|\bgrpo\b|\bppo\b|\brlvr\b|post[- ]training|\bsft\b|reward model|preference optim", re.I)),
    ("多模态与具身", re.compile(r"multimodal|vision.language|vision-language-action|embodied|robot|\bvla\b|world model|video generation", re.I)),
    ("模型与工程", re.compile(r"large language model|\bllm\b|inference|serving|quantization|attention|transformer", re.I)),
]

ARXIV_QUERIES = [
    'all:"recursive self-improvement" OR all:"self-improving agent" OR all:"recursive self improvement"',
    'all:"agentic reinforcement learning" OR all:GRPO OR all:RLVR OR all:"tool use"',
    'all:"vision language action" OR all:embodied OR all:multimodal',
    'all:"large language model" OR all:"post-training" OR all:LLM',
]

RELEASE_REPOS = {
    "vllm-project/vllm": "模型与工程",
    "huggingface/trl": "后训练与强化学习",
    "verl-project/verl": "后训练与强化学习",
    "huggingface/lerobot": "多模态与具身",
    "QwenLM/Qwen3-VL": "多模态与具身",
    "langchain-ai/langgraph": "Agent 与工具",
}


def fetch(url, accept="application/json, application/atom+xml, application/rss+xml, application/xml"):
    request = Request(url, headers={"User-Agent": USER_AGENT, "Accept": accept})
    with urlopen(request, timeout=25) as response:
        return response.read()


def parse_date(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        try:
            parsed = parsedate_to_datetime(value)
        except (TypeError, ValueError):
            return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def classify(text):
    for category, pattern in KEYWORDS:
        if pattern.search(text):
            return category
    return None


def clean_text(value, limit=900):
    value = re.sub(r"<[^>]+>", " ", value or "")
    value = html.unescape(re.sub(r"\s+", " ", value)).strip()
    if len(value) > limit:
        value = value[:limit].rsplit(" ", 1)[0] + "…"
    return value


def make_item(item_id, title, url, source, kind, date, summary, category):
    published = parse_date(date)
    if not published or datetime.now(timezone.utc) - published > MAX_AGE:
        return None
    return {
        "id": item_id,
        "title": clean_text(title, 220),
        "url": url,
        "source": source,
        "kind": kind,
        "category": category,
        "publishedAt": published.isoformat(timespec="seconds"),
        "summary": clean_text(summary),
    }


def collect_huggingface(items, errors):
    url = "https://huggingface.co/api/daily_papers?limit=100&sort=publishedAt"
    try:
        papers = json.loads(fetch(url))
        for entry in papers:
            paper = entry.get("paper", entry)
            paper_id = paper.get("id")
            title = paper.get("title") or entry.get("title")
            summary = paper.get("ai_summary") or paper.get("summary") or entry.get("summary", "")
            category = classify(f"{title} {summary} {' '.join(paper.get('ai_keywords') or [])}")
            if not category:
                continue
            date = entry.get("submittedOnDailyAt") or paper.get("submittedOnDailyAt") or entry.get("publishedAt") or paper.get("publishedAt")
            item = make_item(f"hf:{paper_id}", title, f"https://huggingface.co/papers/{paper_id}", "Hugging Face Daily Papers", "研究论文", date, summary, category)
            if item:
                items.append(item)
    except (HTTPError, URLError, TimeoutError, OSError, ValueError, TypeError) as error:
        errors.append(f"Hugging Face Daily Papers: {type(error).__name__}")


def collect_arxiv(items, errors):
    for query in ARXIV_QUERIES:
        params = urlencode({"search_query": query, "start": 0, "max_results": 40, "sortBy": "submittedDate", "sortOrder": "descending"})
        try:
            root = ET.fromstring(fetch(f"https://export.arxiv.org/api/query?{params}", "application/atom+xml"))
            for entry in root.findall(f"{ATOM}entry"):
                paper_url = entry.findtext(f"{ATOM}id", "").replace("http://arxiv.org/abs/", "https://arxiv.org/abs/")
                title = clean_text(entry.findtext(f"{ATOM}title", ""), 220)
                summary = entry.findtext(f"{ATOM}summary", "")
                category = classify(f"{title} {summary}")
                if not category:
                    continue
                published = entry.findtext(f"{ATOM}published") or entry.findtext(f"{ATOM}updated")
                item = make_item(f"arxiv:{paper_url.rsplit('/', 1)[-1]}", title, paper_url, "arXiv", "研究论文", published, summary, category)
                if item:
                    items.append(item)
            time.sleep(1)
        except (HTTPError, URLError, TimeoutError, OSError, ET.ParseError, ValueError) as error:
            errors.append(f"arXiv query: {type(error).__name__}")


def collect_releases(items, errors):
    for repository, category in RELEASE_REPOS.items():
        url = f"https://github.com/{repository}/releases.atom"
        try:
            feed = ET.fromstring(fetch(url, "application/atom+xml"))
            for release in feed.findall(f"{ATOM}entry"):
                title = release.findtext(f"{ATOM}title", "")
                link_element = release.find(f"{ATOM}link")
                release_url = link_element.get("href", "") if link_element is not None else ""
                release_id = release.findtext(f"{ATOM}id", release_url)
                summary = release.findtext(f"{ATOM}content") or release.findtext(f"{ATOM}summary") or ""
                item = make_item(
                    f"github:{repository}:{release_id}", title, release_url,
                    f"GitHub · {repository}", "开源发布", release.findtext(f"{ATOM}updated"), summary, category,
                )
                if item:
                    items.append(item)
        except (HTTPError, URLError, TimeoutError, OSError, ET.ParseError, ValueError, TypeError) as error:
            errors.append(f"GitHub {repository}: {type(error).__name__}")


def collect_rss(items, errors, feed_url, source):
    try:
        root = ET.fromstring(fetch(feed_url, "application/rss+xml, application/atom+xml, application/xml"))
        entries = root.findall(".//item") or root.findall(f".//{ATOM}entry")
        for entry in entries:
            title = entry.findtext("title") or entry.findtext(f"{ATOM}title") or ""
            link = entry.findtext("link") or ""
            if not link:
                link_element = entry.find(f"{ATOM}link")
                link = link_element.get("href", "") if link_element is not None else ""
            summary = entry.findtext("description") or entry.findtext("{http://www.w3.org/2005/Atom}summary") or ""
            category = classify(f"{title} {summary}")
            if not category:
                continue
            date = entry.findtext("pubDate") or entry.findtext("{http://www.w3.org/2005/Atom}published") or entry.findtext("{http://www.w3.org/2005/Atom}updated")
            guid = entry.findtext("guid") or link
            item = make_item(f"rss:{source}:{guid}", title, link, source, "官方动态", date, summary, category)
            if item:
                items.append(item)
    except (HTTPError, URLError, TimeoutError, OSError, ET.ParseError, ValueError) as error:
        errors.append(f"{source}: {type(error).__name__}")


def main():
    items = []
    errors = []
    collect_huggingface(items, errors)
    collect_arxiv(items, errors)
    collect_releases(items, errors)
    collect_rss(items, errors, "https://openai.com/news/rss.xml", "OpenAI 官方动态")
    collect_rss(items, errors, "https://huggingface.co/blog/feed.xml", "Hugging Face 官方动态")

    unique = {item["id"]: item for item in items if item["url"] and item["title"]}
    ordered = sorted(unique.values(), key=lambda item: item["publishedAt"], reverse=True)
    if not ordered:
        raise RuntimeError("All AI news sources returned no usable recent items. Existing snapshot was preserved.")

    counts = {}
    capped = []
    for item in ordered:
        count = counts.get(item["category"], 0)
        if count >= 12:
            continue
        counts[item["category"]] = count + 1
        capped.append(item)

    OUTPUT.write_text(
        json.dumps({
            "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "windowDays": 60,
            "sourceErrors": errors,
            "items": capped,
        }, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(capped)} recent items across {len(counts)} topics. Source errors: {len(errors)}")


if __name__ == "__main__":
    main()
