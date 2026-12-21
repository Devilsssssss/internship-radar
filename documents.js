// Document parsers only consume browser File objects. Never fetch embedded resources.
const libraryDocuments = (() => {
  const vendor = "./vendor/reader/";
  const scripts = new Map();
  function load(name, globalName) {
    if (!scripts.has(name)) scripts.set(name, new Promise((resolve, reject) => {
      const tag = document.createElement("script");
      tag.src = vendor + name + ".min.js";
      tag.onload = () => resolve(window[globalName]);
      tag.onerror = () => {
        scripts.delete(name);
        reject(new Error("阅读组件加载失败，请检查网络后重试。"));
      };
      document.head.append(tag);
    }));
    return scripts.get(name);
  }
  const format = name => name?.split(".").pop().toLowerCase() || "";
  const paged = /^(?:pdf|pptx)$/;
  const pageMarker = /^—— 第 (\d+) 页 ——[ \t]*$/gm;

  async function pdfText(file, report) {
    const pdfjs = await import("./vendor/reader/pdf.min.js");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(vendor + "pdf.worker.min.js", document.baseURI).href;
    const task = pdfjs.getDocument({
      data: await file.arrayBuffer(), isEvalSupported: false,
      cMapUrl: new URL(vendor + "cmaps/", document.baseURI).href, cMapPacked: true
    });
    try {
      const pdf = await task.promise;
      const pages = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        report(i, pdf.numPages);
        const page = await pdf.getPage(i);
        const { items } = await page.getTextContent();
        let text = "";
        for (const token of items) text += (token.str || "") + (token.hasEOL ? "\n" : "");
        pages.push(text.trim());
        page.cleanup();
      }
      return pages;
    } catch (cause) {
      if (cause.name === "PasswordException") throw new Error("PDF 需要密码，请选用可直接阅读的副本。");
      throw cause;
    } finally { await task.destroy(); }
  }

  const nodes = (xml, tag) => Array.from(xml.getElementsByTagNameNS("*", tag));
  const attr = (node, key) => node?.getAttribute("w:" + key) || node?.getAttribute(key) || "";
  async function xmlPart(zip, path) {
    const part = zip.file(path);
    if (!part) throw new Error("文档结构不完整，请检查文件后重新选择。");
    const xml = new DOMParser().parseFromString(await part.async("string"), "application/xml");
    if (nodes(xml, "parsererror").length) throw new Error("文档内容无法解析，请重新导出。");
    return xml;
  }
  function lineText(p) {
    return [...p.getElementsByTagName("*")].map(el => {
      if (el.localName === "t") return el.textContent;
      if (el.localName === "br") return "\n";
      if (el.localName === "tab") return "    ";
      return "";
    }).join("").trimEnd();
  }
  function tableText(el) {
    const rows = nodes(el, "tr").map(tr => nodes(tr, "tc").map(cell =>
      nodes(cell, "p").map(lineText).join(" ").replace(/\|/g, "\\|").replace(/\n/g, " ")));
    if (!rows.length || !rows[0].length) return "";
    rows.splice(1, 0, rows[0].map(() => "---"));
    return rows.map(row => "| " + row.join(" | ") + " |").join("\n");
  }
  async function wordText(zip) {
    const doc = await xmlPart(zip, "word/document.xml");
    const styles = new Map();
    if (zip.file("word/styles.xml")) {
      const xml = await xmlPart(zip, "word/styles.xml");
      for (const style of nodes(xml, "style")) {
        styles.set(attr(style, "styleId"), attr(nodes(style, "name")[0], "val"));
      }
    }
    const parts = [];
    let list = false;
    for (const block of nodes(doc, "body")[0].children) {
      if (block.localName === "tbl") {
        parts.push(tableText(block));
        list = false;
        continue;
      }
      const text = lineText(block);
      if (!text.trim()) continue;
      const style = attr(nodes(block, "pStyle")[0], "val");
      const name = styles.get(style) || style;
      const heading = name.match(/(?:heading|标题)\s*([1-6])/i);
      const bullet = nodes(block, "numPr").length || /list (?:bullet|number)/i.test(name);
      if (bullet && list) parts[parts.length - 1] += "\n- " + text;
      else if (/^(?:code|source code|代码)$/i.test(name)) parts.push("~~~\n" + text + "\n~~~");
      else parts.push((heading ? "#".repeat(Number(heading[1])) + " " : bullet ? "- " : "") + text);
      list = bullet;
    }
    return parts.join("\n\n");
  }
  async function slidesText(zip, report) {
    let names = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a,b) => a.localeCompare(b, "en", { numeric: true }));
    if (zip.file("ppt/presentation.xml") && zip.file("ppt/_rels/presentation.xml.rels")) {
      const doc = await xmlPart(zip, "ppt/presentation.xml");
      const rels = await xmlPart(zip, "ppt/_rels/presentation.xml.rels");
      const normalizeTarget = target => {
        const parts = [];
        for (const part of (target.startsWith("/") ? target.slice(1) : "ppt/" + target).split("/")) {
          if (!part || part === ".") continue;
          if (part === "..") parts.pop(); else parts.push(part);
        }
        return parts.join("/");
      };
      const paths = new Map(nodes(rels, "Relationship").map(el => [attr(el,"Id"), normalizeTarget(attr(el,"Target"))]));
      const order = nodes(doc, "sldId").map(el => paths.get(attr(el,"r:id")));
      if (order.length && order.every(n => names.includes(n))) names = order;
    }
    const pages = [];
    for (const [i, path] of names.entries()) {
      report(i + 1, names.length);
      const slide = await xmlPart(zip, path);
      const blocks = nodes(slide, "txBody").filter(el => !el.closest("tc") && el.parentNode.localName !== "tc")
        .map(box => nodes(box, "p").map(p => (nodes(p, "buChar").length ? "- " : "") + lineText(p)).join("\n"));
      pages.push([...blocks, ...nodes(slide, "tbl").map(tableText)].join("\n\n").trim());
    }
    return pages;
  }
  async function extract(file, report) {
    const ext = format(file.name);
    if (file.size > 25 * 1024 * 1024) throw new Error("文件超过 25 MB，请拆分后重新选择。");
    if (!file.size) throw new Error("文件为空，请重新选择。");
    if (!["txt","md","markdown","pdf","docx","pptx"].includes(ext))
      throw new Error("不支持此格式。旧版 Word 和 PPT 请先转换为 DOCX 和 PPTX。");
    let text, pages;
    try {
      if (ext === "pdf") pages = await pdfText(file, report);
      else if (ext === "pptx" || ext === "docx") {
        const Zip = await load("jszip", "JSZip");
        const zip = await Zip.loadAsync(await file.arrayBuffer());
        if (ext === "pptx") pages = await slidesText(zip, report);
        else text = await wordText(zip);
      } else text = await file.text();
    } catch (cause) {
      if (/[\u4e00-\u9fff]/.test(cause.message) || cause.name === "AbortError") throw cause;
      throw new Error("无法解析文件，请检查格式、加密状态或文件是否损坏，再重新选择。");
    }
    if (pages) {
      if (!pages.some(p => p.trim())) throw new Error("未提取到正文。扫描件或纯图片请先做文字识别（OCR），再导入。");
      text = pages.map((p, i) => "—— 第 " + (i + 1) + " 页 ——\n" + p).join("\n\n");
    }
    text = text.replace(/\0/g, "").replace(/\r\n?/g, "\n").trimEnd();
    if (!text.trim()) throw new Error("没有可阅读的文字，请检查文件或先做 OCR。");
    if (text.length > 1000000) throw new Error("正文超过 100 万字符，请拆分后导入。未截断或保存内容。");
    return { text, count: pages?.length, kind: ext === "pdf" ? "论文" : ext === "docx" ? "文章" : "个人笔记" };
  }

  // Parse math before Markdown emphasis consumes underscores. Keep code spans intact.
  function mathRule(level, regex, hint) {
    return {
      name: "formula" + level, level, start: src => src.search(hint),
      tokenizer(src) {
        const match = regex.exec(src);
        if (match) return { type: "formula" + level, raw: match[0], text: match.slice(1).find(x => x !== undefined) };
      },
      renderer(t) {
        const tag = level === "block" ? "div" : "span";
        return "<" + tag + ' class="math-source">' + escapeHtml(t.text) + "</" + tag + ">";
      }
    };
  }
  let parser;
  async function layout(target, text, fileName) {
    const ext = format(fileName);
    const markup = paged.test(ext) ? text.replace(pageMarker, "\n\n## 第 $1 页\n\n") : text;
    target.replaceChildren();
    if (ext === "txt") {
      target.textContent = text;
      target.classList.add("plain-copy");
      return;
    }
    target.classList.remove("plain-copy");
    const [marked, purifier] = await Promise.all([load("marked","marked"),load("purify","DOMPurify")]);
    parser ||= new marked.Marked({gfm: true, breaks: true, renderer: {
      html(t) { return escapeHtml(t.text); },
      image(t) { return escapeHtml(t.text || "〔图片〕"); }
    }, extensions: [
      mathRule("block", /^(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])(?:\n|$)/, /\$\$|\\\[/),
      mathRule("inline", /^(?:\$\$([\s\S]+?)\$\$|\$([^\n$]+?)\$|\\\((.+?)\\\)|\\\[([\s\S]+?)\\\])/, /\$|\\[([]/)
    ]});
    const clean = purifier.sanitize(parser.parse(markup), {
      ALLOWED_TAGS: "p div span strong em del br hr h1 h2 h3 h4 h5 h6 blockquote ol ul li a code pre table thead tbody tr th td".split(" "),
      ALLOWED_ATTR: ["class","href","start"], ALLOW_DATA_ATTR: false, RETURN_DOM_FRAGMENT: true
    });
    for (const link of clean.querySelectorAll("a[href]")) {
      if (link.getAttribute("href").startsWith("#")) continue;
      if (!httpSource(link.getAttribute("href"))) link.removeAttribute("href");
      else { link.target = "_blank"; link.rel = "noopener noreferrer"; }
    }
    if (clean.querySelector(".math-source")) {
      if (!document.getElementById("reader-math-css")) {
        const css = document.createElement("link");
        css.id = "reader-math-css";
        css.rel = "stylesheet";
        css.href = vendor + "katex.min.css";
        document.head.append(css);
        await new Promise(resolve => { css.onload = css.onerror = resolve; });
      }
      const katex = await load("katex", "katex");
      for (const el of clean.querySelectorAll(".math-source")) {
        katex.render(el.textContent, el, {displayMode: el.tagName === "DIV", trust:false, throwOnError:false, maxSize: 20});
      }
    }
    target.append(clean);
  }
  return { extract, layout, format };
})();


