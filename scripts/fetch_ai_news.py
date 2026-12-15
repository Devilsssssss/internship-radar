"""Collect and rank source-linked entries for the daily AI brief."""

from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
import json
import os
from pathlib import Path
import re
from urllib.error import HTTPError
from urllib.parse import urlencode, urljoin, urlsplit
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "ai_news.json"
ATOM = "{http://www.w3.org/2005/Atom}"
WINDOW_DAYS = 14
LIMIT = 20
PAPER, BLOG, RELEASE = "研究论文", "官方博客", "开源发布"
RSI, AGENT, RL, MULTI, ENGINE = "RSI", "Agent 与工具", "后训练与强化学习", "多模态与具身", "模型与工程"

# Each match gives readers a concrete topic and a Chinese description grounded in the source.
SIGNALS = {
    RSI: [
        ("RSI", r"recursive self[- ]improv|\bRSI\b|递归自我改进", "递归自我改进"),
        ("Agent 自改进", r"self[- ]improving agents?|harness evolut|self[- ]evolving agents?", "智能体自我改进与执行框架演化"),
    ],
    AGENT: [
        ("Context Engineering", r"context engineering|context manag|context compaction|上下文工程", "智能体上下文组织与管理"),
        ("Sandbox", r"sandbox(?:ing|ed)?|沙箱", "智能体运行环境隔离"),
        ("Tool Calling", r"tool[- ](?:calling|use)|function calling|工具调用", "模型调用工具的训练、执行或评测"),
        ("MCP", r"\bMCP\b|model context protocol", "模型上下文协议与工具接入"),
        ("Agent 评测", r"agent(?:ic)? benchmark|evaluat\w* (?:language model |coding |AI )?agents|agent evaluat", "智能体任务评测"),
        ("Agent", r"\bagentic\b|\b(?:coding|tool-using|research|llm|language model|AI|computer[- ]use) agents?\b|智能体", "智能体的任务执行与工作流"),
    ],
    RL: [
        ("GRPO", r"\bGRPO\b|group relative policy optimization", "组相对策略优化"),
        ("RLVR", r"\bRLVR\b|verifiable reward", "基于可验证奖励的强化学习"),
        ("PPO", r"\bPPO\b|proximal policy optimization", "近端策略优化"),
        ("奖励模型", r"reward model|process reward|奖励模型", "奖励模型与训练反馈"),
        ("偏好优化", r"preference optim|\bDPO\b|偏好优化", "利用偏好数据优化模型"),
        ("SFT / LoRA", r"\bsupervised fine[- ]tuning\b|\bSFT\b|\b(?:Q)?LoRA\b|监督微调", "监督微调或低秩适配"),
        ("后训练", r"post[- ]train|agentic reinforcement learning|(?:LLM|language model).{0,45}reinforcement learning|后训练", "语言模型或智能体的后训练"),
    ],
    MULTI: [
        ("VLA", r"\bVLA\b|vision[- ]language[- ]action", "视觉、语言与动作的联合建模"),
        ("具身策略", r"embodied (?:AI|agent|intelligence)|robot(?:ic)? manipulation|robot learning|robot policies|具身智能", "机器人策略学习与任务执行"),
        ("视觉语言模型", r"vision[- ]language model|\bVLM\b|multimodal (?:language|large|foundation) model|多模态大模型", "视觉语言模型的训练、推理或评测"),
        ("世界模型", r"\bworld models?\b|世界模型", "世界模型对环境变化的建模"),
        ("视频生成", r"video generation|视频生成", "视频生成与时序建模"),
    ],
    ENGINE: [
        ("KV-Cache", r"\bKV[- ]cach|key[- ]value cach", "推理中的键值缓存管理"),
        ("推理服务", r"speculative decoding|continuous batching|pagedattention|(?:LLM|model) serving|inference (?:engine|serving|efficiency)|vLLM|SGLang|推理服务", "大模型推理服务与效率优化"),
        ("量化", r"\bquantiz(?:ation|ed|ing)\b|\bFP[48]\b|\bINT[48]\b|量化", "模型低精度量化"),
        ("注意力机制", r"flashattention|efficient attention|linear attention|sparse attention|attention mechanism|注意力机制", "注意力机制与计算效率"),
        ("大模型", r"large language models?|\bLLMs?\b|foundation model|\b(?:Gemini|Claude|Qwen|GPT-[\w.]+)\b|大语言模型", "大模型能力、训练或评测"),
    ],
}

OFF_TOPIC = re.compile(
    r"anti[- ]spoof|spoofing detection|speaker verification|phonolog|morphosynt|"
    r"reconfigurable CAM|logic circuit|physical design for|standard cells?|systemverilog|testbench|"
    r"analog (?:circuit|accelerator)|\bCMOS\b|transistor[- ]level|"
    r"funding round|strategic partnership|acquisition of|speech generation|speaker recognition|"
    r"linguistic variation|language typology|syntax of|scans? for vulnerabilities|"
    r"漏洞利用|exploit generation|vulnerability exploit|offensive cyber",
    re.I,
)
BLOGS = {
    "OpenAI": "https://openai.com/news/rss.xml",
    "Google DeepMind": "https://deepmind.google/blog/rss.xml",
    "Qwen": "https://qwenlm.github.io/blog/index.xml",
    "Hugging Face Blog": "https://huggingface.co/blog/feed.xml",
}
REPOSITORIES = {
    "vllm-project/vllm": ENGINE, "sgl-project/sglang": ENGINE,
    "huggingface/trl": RL, "verl-project/verl": RL, "huggingface/lerobot": MULTI,
    "langchain-ai/langgraph": AGENT,
}
ARXIV_QUERY = (
    '(ti:"recursive self-improvement" OR ti:"self-improving agent" OR ti:"harness evolution"'
    ' OR ti:GRPO OR ti:RLVR OR ti:"tool calling" OR ti:"vision-language-action"'
    ' OR ti:"KV cache" OR ti:"LLM inference" OR ti:"post-training")'
    ' AND (cat:cs.AI OR cat:cs.CL OR cat:cs.LG OR cat:cs.CV OR cat:cs.RO OR cat:cs.DC)'
)


def fetch(url, headers=None):
    request = Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; internship-radar-brief/2.0)", **(headers or {})})
    with urlopen(request, timeout=14) as response:
        return response.read(6_000_000)


def clean(value):
    text = unescape(re.sub(r"<[^>]+>", " ", value or ""))
    text = re.sub(r"!\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)", r"\1", text)
    text = re.sub(r"\*\*|__|~~|`{1,3}|(?<!\w)\*(?!\w)|(?<!\w)_(?!\w)", "", text)
    text = re.sub(r"(?<!\w)#{1,6}\s+", "", text)
    text = re.sub(r"\s*\(#\d+(?:,\s*#\d+)*\)", "", text)
    text = re.sub(r"(?:\s*,?\s*)#\d+\b", "", text)
    return re.sub(r"\s+", " ", text).strip()


def clean_release_markdown(value):
    text = unescape(value or "")
    text = re.sub(r"<details\b[^>]*>.*?</details>", " ", text, flags=re.I | re.S)
    text = re.sub(r"<summary\b[^>]*>(.*?)</summary>", r"\1", text, flags=re.I | re.S)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"!\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)", r"\1", text)
    text = re.sub(r"\*\*|__|~~|`{1,3}|(?<!\w)\*(?!\w)|(?<!\w)_(?!\w)", "", text)
    text = re.sub(r"^\s{0,3}#{1,6}\s*", "", text, flags=re.M)
    text = re.sub(r"\s*\(#\d+(?:,\s*#\d+)*\)", "", text)
    text = re.sub(r"(?:\s*,?\s*)#\d+\b", "", text)
    lines = [re.sub(r"^\s*(?:[-*+]\s+|\d+\.\s+)", "", line).strip() for line in text.splitlines()]
    lines = [line for line in lines if line and not MAINTENANCE.search(line)]
    return "\n\n".join(lines)


def truncate(value, limit):
    return value if len(value) <= limit else value[:limit - 1].rstrip() + "…"


def parse_date(value):
    if not value:
        return None
    for parser in (datetime.fromisoformat, parsedate_to_datetime, lambda date: datetime.strptime(date, "%b %d, %Y")):
        try:
            result = parser(value.replace("Z", "+00:00"))
            return result.replace(tzinfo=result.tzinfo or timezone.utc).astimezone(timezone.utc)
        except (ValueError, TypeError, OverflowError):
            continue
    return None


def relevance(title, summary):
    if OFF_TOPIC.search(title):
        return None, [], 0
    title_matches = []
    summary_matches = []
    for topic, signals in SIGNALS.items():
        for tag, pattern, explanation in signals:
            in_title = re.search(pattern, title, re.I)
            in_summary = re.search(pattern, summary, re.I)
            if in_title or in_summary:
                # Generic terms in an abstract alone are weak evidence of direct relevance.
                if not in_title and tag in {"大模型", "Agent", "SFT / LoRA", "量化"}:
                    continue
                specificity = 4 if topic == RSI else 0 if tag in {"大模型", "Agent"} else 2
                match = (int(bool(in_title)) * 5 + specificity, topic, tag, explanation)
                (title_matches if in_title else summary_matches).append(match)
    matches = title_matches or summary_matches
    if not matches:
        return None, [], 0
    matches.sort(key=lambda match: match[0], reverse=True)
    score, topic, _, _ = matches[0]
    # When the title already identifies the subject, avoid tagging incidental
    # mentions from a long abstract as if they were the paper's main method.
    tag_matches = title_matches or [match for match in summary_matches if match[2] not in {"大模型", "Agent", "SFT / LoRA", "量化"}]
    return topic, [(tag, description) for _, _, tag, description in tag_matches], score


BRIEF_RULES = [
    (r"does prof fix what it claims", "复现 PROF-GRPO 并检查过程一致性过滤是否真的改善 RLVR 训练，重点比较过滤前后的推理正确率与轨迹质量。", "RLVR 诊断"),
    (r"defect: query.calibrated mixed.precision kv cache", "按查询校准 KV 缓存的混合精度压缩，在控制长上下文显存占用的同时，尽量保住生成质量。", "KV-Cache 压缩"),
    (r"evaluating recursive self.improvement for agent token efficiency", "评估递归改进能否减少 Agent 完成同一任务的总 token 成本，并区分工作流改进与单纯缩短回答。", "Agent 成本评测"),
    (r"coda: efficient long.context llm serving", "将长上下文 KV 缓存卸载到主存以降低 GPU 显存压力，同时保持缓存数据无损。", "KV-Cache 卸载"),
    (r"resource.constrained sampling for long.tailed multi.domain rlvr", "在长尾多领域 RLVR 训练中分配有限采样预算，提升稀缺领域获得有效训练样本的机会。", "RLVR 采样"),
    (r"rsi.audit: measuring frontier agents", "用基准评估前沿 Agent 是否能发现并审计 RL 环境奖励漏洞，检验 RSI 依赖的自动评测是否可信。", "奖励环境审计"),
    (r"driversi: recursive self.improvement of world action models", "让自动驾驶世界动作模型根据预测与执行反馈迭代更新，评估递归改进对闭环驾驶轨迹的作用。", "世界动作模型"),
    (r"cp.vla: coding prior.guided visual token pruning", "用代码先验筛除 VLA 输入中的冗余视觉 token，降低机器人操作推理开销。", "VLA Token 剪枝"),
    (r"progress.aware visual token pruning", "根据操作进度动态保留视觉 token，减少 VLA 每一步重复处理整幅图像的成本。", "VLA Token 剪枝"),
    (r"plan before you deploy: simulating kv.cache management", "通过部署前仿真比较调度、并行策略和 KV 缓存配置，减少线上试错并估计服务吞吐。", "推理服务仿真"),
    (r"rsi.drift: do recursively self.improving agents", "测试环境变化后递归自改进 Agent 是否仍朝正确方向优化，并追踪能力提升与目标漂移。", "RSI 稳定性"),
    (r"clover: verifying recursive self.improvement", "为开放式问答设计可验证反馈，检验 Agent 的递归改进是否带来可复现的答案质量提升。", "RSI 验证"),
    (r"rsi.icd: recursive self.improvement of multi.agent workflows", "研究多 Agent 临床编码工作流如何依据任务反馈迭代改进，并评估流程变化对编码质量的影响。", "多 Agent 工作流"),
    (r"building robust and domain.adapted tabular foundation models", "研究表格基础模型如何适配不同领域数据，并在分布变化和噪声条件下保持预测鲁棒性。", "表格基础模型"),
    (r"welcome qwen 4.*on.device", "Qwen 4 发布端侧运行方案，关注设备内推理时的模型能力、延迟与资源占用。", "端侧推理"),
    (r"langgraph.*1\.3\.3|1\.3\.3.*langgraph", "LangGraph 1.3.3 弃用 v3 事件流接口，升级前需检查现有流式调用的迁移影响。", "Agent 状态与事件流"),
    (r"recursive self-improvement.*meta-analysis", "汇总不同模型的递归自训练实验，比较多轮改进的收益和差异。", "实验对照"),
    (r"harnessworld", "用世界模型预测 Agent 执行框架的修改效果，减少逐个运行候选方案的成本。", "世界模型"),
    (r"search agents.*harness evolution", "研究搜索 Agent 如何迭代执行框架，分析搜索结果难验证时的归因问题。", "Agent Harness"),
    (r"real.world RL post.training.*\bOOD\b", "研究如何用真实环境的强化学习，让预训练机器人策略适应任务条件变化。", "分布外泛化"),
    (r"compression errors.*pruning", "修正大模型逐层剪枝时累积或互相影响的误差。", "模型剪枝"),
    (r"spatially guided group.relative", "将空间引导引入 GUI 智能体的 GRPO 采样，缓解组内奖励差异不足。", "GUI Agent"),
    (r"demographic fairness.*vision.language.action", "评测视觉语言动作模型在机器人适配后的群体公平性。", "模型评测"),
    (r"address.stable pooling", "复用共置式 RL 后训练的通信显存，减少采样与训练切换时的闲置缓冲。", "显存管理"),
    (r"geometric action decoding", "把显式几何信息引入 VLA 动作解码，帮助机械臂应对目标位姿变化。", "动作表示"),
    (r"memory.augmented.*long.horizon manipulation", "用情景记忆和循环状态补足 VLA 的记忆，改善长程操作。", "长程任务"),
    (r"multi.turn grpo.*visual self.reflection", "构建可验证视觉题，并用多轮 GRPO 训练模型检查和修正自己的回答。", "视觉推理"),
    (r"semantic.guided online memory", "按语义挑选关键历史事件存入在线记忆，辅助 VLA 完成长程操作。", "Agent Memory"),
    (r"authority reversals.*kv.cache", "研究 KV 缓存压缩怎样影响模型遵循指令优先级，并提出缓解方法。", "指令层级"),
    (r"qwen 4.*on.device", "发布面向设备端运行的 Qwen 4 模型，重点关注端侧部署。", "端侧推理"),
    (r"document conversion", "用紧凑的视觉语言模型做端到端文档转换。", "文档理解"),
    (r"sharded safetensors checkpoints", "新增切分的 safetensors 检查点、Praxis-1 策略和远程 Lance 数据集配置。", "模型检查点"),
    (r"derive id.less input message ids", "用运行 ID 派生缺少标识的输入消息 ID。", "消息状态"),
    (r"asyncgrpo", "加入 AsyncGRPO 树状打包，并更新采样引擎兼容性与 FLOPs 统计。", "AsyncGRPO"),
    (r"kimi k3\.1 pro.*servable", "增加 Kimi K3.1 Pro 的推理支持，覆盖 Blackwell 和 AMD MI355X。", "模型部署"),
    (r"typed plans.*lightweight judges", "对比结构化工具调用计划与轻量评审器，研究如何验证 Agent 的行动计划。", "规划与验证"),
    (r"transcriptchannel", "LangGraph 新增 TranscriptChannel 并接入 Pregel 执行框架。", "状态管理"),
    (r"multi.scale decoupled latent actions", "从互联网视频学习多尺度解耦潜在动作，用于 VLA 预训练。", "动作表示"),
    (r"measurement sensitivity.*post.training", "研究评分标准、采样与评测模型的变化如何影响后训练和 Agent 的测量结果。", "评测可靠性"),
    (r"collateral regressions.*recursive self.improvement", "研究 Agent 自我改进过程中的能力退化及其评测问题。", "回归评测"),
    (r"loopros", "研究机器人动作改进时如何引入逻辑与物理约束。", "具身安全"),
    (r"flow model post.training.*representation distribution", "将流模型后训练描述为表示空间的分布匹配问题。", "生成模型"),
    (r"fastround.*quantization", "研究视觉 Transformer 的快速训练后量化与舍入优化。", "PTQ"),
    (r"visual token compression.*vision.language.action", "对 VLA 的视觉 token 做压缩，研究各视角中应保留哪些信息。", "Token 压缩"),
    (r"geometry.conditioned.*action refinement", "引入几何条件改进 VLA 的动作预测。", "动作预测"),
    (r"joint kv cache scheduling", "联合调度 KV Cache 与边缘计算资源，研究协作式大模型推理。", "资源调度"),
    (r"fleetRSI", "分析面向推理引擎优化的 Agent 自我改进实验及计算资源配置。", "推理引擎"),
    (r"enabled.*ascend PD", "verl 更新 Ascend 分离式推理、单节点多 PD 与 NPU 权重同步支持。", "分布式训练"),
    (r"fault.toleran", "围绕故障恢复，研究任务的中断与续跑。", "断点恢复"),
    (r"cache compression|cache eviction", "研究怎样压缩或淘汰推理缓存，减少长上下文的显存开销。", "缓存压缩"),
    (r"sim.to.real", "研究如何缩小仿真与真实机器人执行之间的差距。", "Sim-to-Real"),
]


def describe(title, summary, signals, topic, source, kind):
    tags = list(dict.fromkeys(tag for tag, _ in signals))[:4]
    evidence = f"{title} {summary}" if kind == RELEASE else title
    for pattern, tldr, tag in BRIEF_RULES:
        if re.search(pattern, evidence, re.I):
            return tldr, list(dict.fromkeys([tag, *tags]))[:4]
    if kind == RELEASE and summary:
        release_lines = release_features(summary)
        if release_lines:
            return truncate(release_lines[0], 150), tags or [topic]
    if summary:
        first_sentence = re.split(r"(?<=[.!?])\s+|(?<=[。！？])", summary, maxsplit=1)[0].strip()
        if first_sentence:
            return truncate(first_sentence, 150), tags or [topic]
    return truncate(title, 150), tags or [topic]


def make_item(item_id, title, url, source, kind, date, summary, forced_topic=None):
    published = parse_date(date)
    if not published or not title or urlsplit(url).scheme != "https" or "/customer-stories/" in url:
        return None
    title = clean(title)
    summary = clean_release_markdown(summary) if kind == RELEASE else clean(summary)
    topic, signals, score = relevance(title, summary)
    if forced_topic:
        topic = forced_topic
    elif re.search(r"post.training quantization|post.training pruning", title, re.I):
        topic = ENGINE
    if not topic:
        return None
    tldr, tags = describe(title, summary, signals, topic, source, kind)
    return {
        "id": item_id, "title": truncate(title, 240), "url": url, "source": source,
        "kind": kind, "category": topic, "publishedAt": published.isoformat(timespec="seconds"),
        "summary": summary, "tldr": truncate(tldr, 180), "tags": tags or [topic],
        "_score": score,
    }


def collect_huggingface():
    items = json.loads(fetch("https://huggingface.co/api/daily_papers?limit=100&sort=publishedAt"))
    for entry in items:
        paper = entry["paper"]
        paper_id = paper["id"]
        yield make_item(f"paper:{paper_id}", paper.get("title"), f"https://arxiv.org/abs/{paper_id}",
                        "Hugging Face Daily Papers", PAPER, paper.get("publishedAt") or entry.get("publishedAt"),
                        paper.get("summary") or entry.get("summary"))


def collect_arxiv():
    query = urlencode({"search_query": ARXIV_QUERY, "max_results": 65,
                       "sortBy": "submittedDate", "sortOrder": "descending"})
    root = ET.fromstring(fetch(f"https://export.arxiv.org/api/query?{query}"))
    for entry in root.findall(f"{ATOM}entry"):
        identifier = entry.findtext(f"{ATOM}id", "").split("/abs/")[-1]
        paper_id = re.sub(r"v\d+$", "", identifier)
        if not re.fullmatch(r"\d{4}\.\d{4,5}", paper_id):
            continue
        yield make_item(f"paper:{paper_id}", entry.findtext(f"{ATOM}title"), f"https://arxiv.org/abs/{paper_id}",
                        "arXiv", PAPER, entry.findtext(f"{ATOM}published"), entry.findtext(f"{ATOM}summary"))


def collect_blog(source, feed):
    root = ET.fromstring(fetch(feed))
    for entry in root.findall(".//item"):
        link = (entry.findtext("link") or entry.findtext("guid") or "").strip()
        summary = entry.findtext("description") or ""
        yield make_item(f"blog:{link}", entry.findtext("title"), link, source, BLOG,
                        entry.findtext("pubDate"), summary)


def collect_anthropic():
    url = "https://www.anthropic.com/engineering"
    page = fetch(url).decode("utf-8")
    articles = re.findall(r"<article\b[^>]*>(.*?)</article>", page, re.S)
    parsed = False
    for article in articles:
        date = re.search(r"<time\b[^>]*>(.*?)</time>", article, re.S)
        title = re.search(r"<h[23]\b[^>]*>.*?<a\b[^>]*href=\"(/(?:engineering|research|news)/[^\"]+)\"[^>]*>(.*?)</a>.*?</h[23]>", article, re.S)
        if date and title:
            parsed = True
            link = urljoin(url, unescape(title[1]))
            summary = ""
            for paragraph in re.findall(r"<p\b[^>]*>(.*?)</p>", article, re.S):
                if len(clean(paragraph)) > 45:
                    summary = paragraph
                    break
            yield make_item(f"blog:{link}", title[2], link, "Anthropic Engineering", BLOG, clean(date[1]), summary)
    if not parsed:
        raise ValueError("No engineering articles")


MAINTENANCE = re.compile(r"^(?:chore|bump|ci|test|build|docs|refactor|style|fix)(?:\b|[\s(:])|^update dependencies", re.I)
FEATURE = re.compile(r"\bfeat(?:ure)?(?:\([^)]*\))?[!:]|^(?:add(?:s|ed)?(?: support for)?|introduc\w+|support(?:s|ed)?|enable(?:s|d)?)\s", re.I)


def release_features(content):
    rows = re.findall(r"<li\b[^>]*>(.*?)</li>", content, re.S) or content.splitlines()
    lines = [clean(row).lstrip("-*• ") for row in rows]
    return [line for line in lines if not MAINTENANCE.search(line) and FEATURE.search(line)]


def collect_releases(repository, topic):
    headers = {"Accept": "application/vnd.github+json"}
    if token := os.environ.get("GH_TOKEN"):
        headers["Authorization"] = f"Bearer {token}"
    releases = json.loads(fetch(f"https://api.github.com/repos/{repository}/releases?per_page=6", headers))
    for release in releases:
        if release.get("prerelease") or release.get("draft"):
            continue
        tag = release["tag_name"]
        version = re.fullmatch(r"(?:langgraph==)?v?(\d+)\.(\d+)\.(\d+)", tag)
        if not version:
            continue
        title = clean(release.get("name")) or tag
        if MAINTENANCE.search(title):
            continue
        content = release.get("body") or ""
        features = release_features(content)
        # A patch needs an explicit feature. A minor/major version still needs meaningful release notes.
        highlights = re.search(r"^#{1,6}\s+[^\n]*(?:highlights?|features?|新增|breaking changes)[^\n]*\n(.*?)(?:^#{1,6}\s|\Z)", content, re.I | re.S | re.M)
        if not features and (int(version[3]) != 0 or not highlights or len(clean(highlights[1])) < 45):
            continue
        summary = clean_release_markdown(content)
        if not summary and highlights:
            summary = clean_release_markdown(highlights[1])
        yield make_item(f"release:{repository}:{version[1]}.{version[2]}.{version[3]}", f"{repository.split('/')[-1]} · {title}", release["html_url"],
                        f"GitHub · {repository}", RELEASE,
                        release.get("published_at"), summary, topic)


def collect(source, loader):
    try:
        return list(filter(None, loader())), None
    except HTTPError as error:
        return [], f"{source} · HTTP {error.code}"
    except (OSError, ValueError, KeyError, TypeError, ET.ParseError) as error:
        return [], f"{source} · {type(error).__name__}"


def select_items(items, now):
    recent = [item for item in items if now - timedelta(days=WINDOW_DAYS) <= datetime.fromisoformat(item["publishedAt"]) <= now]
    ranked = sorted(recent, key=lambda item: (item["publishedAt"][:10], item["_score"], item["publishedAt"]), reverse=True)
    seen = set()
    kind_counts, topic_counts, source_counts = Counter(), Counter(), Counter()
    selected = []
    for item in ranked:
        keys = (item["id"], re.sub(r"[\W_]+", "", item["title"].casefold()))
        if seen.intersection(keys):
            continue
        if topic_counts[item["category"]] >= 6 or kind_counts[item["kind"]] >= {PAPER: 13, BLOG: 8, RELEASE: 5}[item["kind"]]:
            continue
        if item["kind"] != PAPER and source_counts[item["source"]] >= 3:
            continue
        seen.update(keys)
        topic_counts[item["category"]] += 1
        kind_counts[item["kind"]] += 1
        source_counts[item["source"]] += 1
        selected.append({key: value for key, value in item.items() if key != "_score"})
        if len(selected) == LIMIT:
            break
    return sorted(selected, key=lambda item: item["publishedAt"], reverse=True)


def main():
    sources = {"Hugging Face Daily Papers": collect_huggingface, "arXiv": collect_arxiv,
               "Anthropic Engineering": collect_anthropic}
    for source, url in BLOGS.items():
        sources[source] = lambda source=source, url=url: collect_blog(source, url)
    for repo, topic in REPOSITORIES.items():
        sources[repo] = lambda repo=repo, topic=topic: collect_releases(repo, topic)
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda source: collect(source, sources[source]), sources))
    now = datetime.now(timezone.utc)
    items = select_items([item for entries, _ in results for item in entries], now)
    if not items:
        raise RuntimeError("No eligible items. The existing brief was preserved.")
    errors = [error for _, error in results if error]
    snapshot = {"generatedAt": now.isoformat(timespec="seconds"), "windowDays": WINDOW_DAYS,
                "sourceErrors": errors, "items": items}
    temporary = OUTPUT.with_suffix(".tmp")
    temporary.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(OUTPUT)
    print(f"Selected {len(items)} items. Source errors: {errors}")


if __name__ == "__main__":
    main()
