# 实习雷达

一个轻量的 AI 算法实习岗位看板和公司投递作战台。岗位支持关键词搜索、城市筛选、方向筛选和收藏。公司清单按五类组织，支持城市、类别、投递状态筛选，单家公司可编辑投递入口、入口类型和个人状态。

## 本地预览

在项目目录运行：

```powershell
python -m http.server 8000
```

打开 `http://localhost:8000`。

## 每日采集

`.github/workflows/daily.yml` 配置为每天 12:00 UTC（上海时间 20:00）运行岗位采集。`.github/workflows/weekly-audit.yml` 每周一 20:15（上海时间）检查 53 家公司的官网或招聘入口，标记失效链接、关键词命中、页面内容变化和访问受限状态。页面及数据可通过 GitHub Pages 发布。

站点当前包含人工核验后录入的岗位线索，目标公司清单位于 `data/companies.json`，每周巡检结果写入 `data/company_checks.json`。投递状态和自定义入口链接保存在当前浏览器的本地存储中。

## 增加来源

在 `data/companies.json` 中增加目标公司及招聘入口。官网巡检使用标准 HTTP 请求和页面可见文本，不执行 JavaScript。使用动态渲染、登录保护或反爬的页面可能显示为访问受限或无法检测关键词。
