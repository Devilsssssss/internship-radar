# 实习雷达

AI 算法实习求职工作台。投递作战台记录公司入口、状态历史和备注。面经库按公司归档个人复盘与收录内容。高频八股与手撕包含预置题卡、分阶段学习路线、到期复习和限时模拟面试，可补充自定义题卡、个人笔记与掌握度。题卡按专题提供课程、视频、官方文档和代码练习入口，并保留题目讲解与验证步骤。

## AI 前沿简报

`scripts/fetch_ai_news.py` 汇总 arXiv、Hugging Face Daily Papers、Anthropic Engineering、OpenAI、Google DeepMind、Qwen、Hugging Face Blog，以及 vLLM、SGLang 等项目的发布说明。脚本合并重复论文，按主题筛选，再从近 14 天挑选至多 20 条。候选不足时按实际数量发布。规则生成中文速览与标签，原文摘要节选默认折叠。每日北京时间 20:00 由 GitHub Actions 刷新并发布到 Pages。阅读状态、收藏及转存到题库的笔记纳入统一 JSON 备份。

## 本地预览

在项目目录运行：

```powershell
python -m http.server 8000
```

打开 `http://localhost:8000`。

## 本地记录与备份

三个模块的个人记录都保存在当前浏览器。题卡可标记复习结果，按 10 分钟、1 天、3 天和 7 天间隔安排复习。页面右上角提供统一 JSON 备份，兼容旧版作战台备份，并包含新增的复习次数与到期日期。导入按记录 ID 合并，备份中的同名字段会更新本地值。

## 公司入口巡检

目标公司和投递入口位于 `data/companies.json`。`.github/workflows/weekly-audit.yml` 每周一 20:15（北京时间）巡检公司入口和题库参考链接，将结果写入 `data/company_checks.json` 与 `data/source_checks.json` 并部署到 GitHub Pages。公司巡检会跟随重定向，扫描 HTTP 页面可见文本，并标注动态渲染或需人工确认的页面。题库来源可在题卡中查看最近检查日期和需复核的链接。
