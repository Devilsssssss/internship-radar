(() => {
  const root=document.querySelector("#library");
  const list=document.querySelector("#library-list");
  const dialog=document.querySelector("#library-dialog");
  const form=document.querySelector("#library-form");
  const error=document.querySelector("#library-error");
  const search=document.querySelector("#library-search");
  const kind=document.querySelector("#library-kind");
  const status=document.querySelector("#library-status");
  const direction=document.querySelector("#library-direction");
  const favorites=document.querySelector("#library-favorites");
  const count=document.querySelector("#library-count");
  const fileInput=document.querySelector("#library-file");
  const dropzone=document.querySelector("#library-dropzone");
  const fileStatus=document.querySelector("#library-file-status");
  const loading=document.querySelector("#library-load");
  const preview=document.querySelector("#library-preview");
  const previewMeta=document.querySelector("#preview-meta");
  const reader=document.querySelector("#library-reader-view");
  const readerTitle=document.querySelector("#library-reader-title");
  const readerContent=document.querySelector("#library-reader-content");
  const readerBody=document.querySelector("#library-reader-document-body");
  const readerToc=document.querySelector("#library-reader-toc");
  const readerProgress=document.querySelector("#library-reader-progress-fill");
  const readerPercent=document.querySelector("#reader-percent");
  const notesPanel=document.querySelector("#reading-notes");
  const noteInput=document.querySelector("#reader-note");
  const noteStatus=document.querySelector("#note-status");
  const statuses=["待读","在看","已整理"];
  const maxBytes=25*1024*1024,maxText=1000000;
  let editingId="",selectedFile=null,selectedFileName="",step="choose",activeReaderId="";
  let saveTimer=0,noteTimer=0,fileDb=null,parseGeneration=0,previousWindowScroll=0;

  function items(){return Array.isArray(state.personal.libraryItems)?state.personal.libraryItems:[]}
  function openDb(){
    if(!window.indexedDB)return Promise.reject(new Error("当前浏览器未开放本地文件存储。"));
    if(fileDb)return Promise.resolve(fileDb);
    return new Promise((resolve,reject)=>{
      const r=indexedDB.open("intern-radar-library-files",1);
      r.onupgradeneeded=()=>r.result.createObjectStore("files");
      r.onsuccess=()=>{fileDb=r.result;resolve(fileDb)};
      r.onerror=()=>reject(new Error("无法打开本地文件存储。"));
      r.onblocked=()=>reject(new Error("本地存储被另一标签页占用，请关闭重复页面后重试。"));
    });
  }
  async function readOriginal(id){
    const db=await openDb();
    return new Promise((resolve,reject)=>{
      const r=db.transaction("files","readonly").objectStore("files").get(id);
      r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);
    });
  }
  async function saveOriginal(id,file){
    const db=await openDb();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("files","readwrite");
      tx.objectStore("files").put({blob:file,name:file.name,type:file.type,savedAt:new Date().toISOString()},id);
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("原件保存失败。"));
      tx.onabort=()=>reject(tx.error||new Error("原件保存已取消。"));
    });
  }
  async function removeOriginal(id){
    const db=await openDb();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("files","readwrite");tx.objectStore("files").delete(id);
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });
  }
  function message(text,isError=false){showFeedback(text,isError)}
  function setStep(next){
    step=next;
    document.querySelector("#choose-step").hidden=next!=="choose";
    document.querySelector("#preview-step").hidden=next!=="preview";
    document.querySelector("#details-step").hidden=next!=="details";
    document.querySelector("#import-back").hidden=next==="choose";
    document.querySelector("#import-next").hidden=next!=="preview";
    document.querySelector("#library-save").hidden=next!=="details";
    document.querySelector("#library-dialog-title").textContent=next==="choose"?(editingId?"编辑资料":"导入资料"):next==="preview"?"检查提取内容":"整理并保存";
    const steps=["choose","preview","details"];
    document.querySelectorAll("#import-steps li").forEach((el,i)=>{
      el.classList.toggle("is-current",steps[i]===next);
      el.classList.toggle("is-done",i<steps.indexOf(next));
    });
  }
  function setFileMessage(text,tone=""){
    fileStatus.textContent=text;dropzone.classList.remove("is-loading","is-ready","has-error");
    if(tone)dropzone.classList.add(tone);
    loading.hidden=tone!=="is-loading";
  }
  function render(){
    const q=search.value.trim().toLocaleLowerCase();
    const rows=items().filter(x=>(!kind.value||x.kind===kind.value)&&(!status.value||x.status===status.value)&&
      (!direction.value||x.direction===direction.value)&&(!favorites.checked||x.favorite)&&
      (!q||[x.title,x.company,x.direction,x.kind,...(x.tags||[]),x.content,x.note].join(" ").toLocaleLowerCase().includes(q)))
      .sort((a,b)=>(b.updatedAt||b.createdAt).localeCompare(a.updatedAt||a.createdAt));
    count.textContent=rows.length===items().length?"共 "+rows.length+" 份资料":"显示 "+rows.length+" / "+items().length+" 份";
    list.innerHTML=rows.length?rows.map(item=>{
      const plain=item.content.replace(/^#{1,6}\s+/gm,"").replace(/[\x60*_~>|]/g,"").replace(/\n{3,}/g,"\n\n").trim();
      const pct=Math.round((item.readingProgress||0)*100);
      return '<article class="library-card"><div class="library-card-top"><div class="library-tags"><span>'+escapeHtml(item.kind)+'</span><span>'+escapeHtml(item.direction)+'</span>'+
        (item.fileName?'<span>'+(item.originalStored?"本机原件":"提取文字")+' · '+pct+'%</span>':"")+
        (item.company?'<span>'+escapeHtml(item.company)+'</span>':"")+(item.tags||[]).map(t=>'<span>'+escapeHtml(t)+'</span>').join("")+
        '</div><label class="select-wrap library-status"><span class="sr-only">资料状态</span><select data-library-status="'+escapeHtml(item.id)+'">'+statuses.map(s=>'<option'+(s===item.status?" selected":"")+'>'+s+'</option>').join("")+
        '</select></label></div><h2>'+escapeHtml(item.title)+'</h2>'+
        (item.fileName?'<p class="library-file-name">'+escapeHtml(item.fileName)+'</p>':"")+
        (plain?'<p class="library-content-preview">'+escapeHtml(plain.slice(0,300))+(plain.length>300?"…":"")+'</p>':"")+
        (item.note?'<p class="library-note"><strong>笔记</strong>'+escapeHtml(item.note)+'</p>':"")+
        '<div class="library-card-actions"><span>更新于 '+escapeHtml(formatDate(item.updatedAt||item.createdAt)||"—")+'</span>'+
        (item.content?'<button class="text-button" type="button" data-open-reader="'+escapeHtml(item.id)+'">继续阅读'+(pct?" · "+pct+"%":"")+'</button>':"")+
        '<button class="text-button" type="button" data-edit-library="'+escapeHtml(item.id)+'">编辑</button>'+
        '<button class="text-button library-delete" type="button" data-remove-library="'+escapeHtml(item.id)+'">删除</button></div></article>';
    }).join(""):'<div class="library-empty"><h2>'+ (items().length?"没有匹配资料":"从一份资料开始")+
      '</h2><p>'+ (items().length?"清空搜索词或放宽筛选条件。":"导入 Markdown、PDF、Word 或 PPT，整理成自己的学习资料库。")+'</p></div>';
  }
  function edit(item=null,manual=false){
    editingId=item?.id||"";selectedFileName=item?.fileName||"";selectedFile=null;fileInput.value="";
    form.reset();error.textContent="";document.querySelector("#file-summary").hidden=true;
    if(item){
      for(const k of ["title","kind","status","direction","company","url","content","note"])form.elements[k].value=item[k]||"";
      form.elements.tags.value=(item.tags||[]).join("、");
      document.querySelector("#library-excerpt").open=Boolean(item.content);
      document.querySelector("#file-summary").hidden=!item.fileName;
      document.querySelector("#file-summary span").textContent=(item.originalStored?"本机原件":"提取文字")+" · "+item.fileName;
    }else{
      form.elements.kind.value="个人笔记";form.elements.status.value="待读";form.elements.direction.value="其他";
      document.querySelector("#library-excerpt").open=false;
    }
    setStep(!item&&!manual?"choose":"details");
    setFileMessage(item?.fileName?item.fileName+" · "+(item.originalStored?"原件已保存在本机":"备份仅含提取文字"):"文件只在本机解析和保存。");
    dialog.showModal();
  }
  async function parseFile(file){
    if(file.size>maxBytes){selectedFile=null;setFileMessage("文件超过 25 MB，请拆分后重新选择。","has-error");return}
    if(!file.size){setFileMessage("文件为空，请重新选择。","has-error");return}
    const gen=++parseGeneration;
    selectedFile=null;setFileMessage("正在本机读取 "+file.name+"…","is-loading");
    try{
      const parsed=await libraryDocuments.extract(file,(page,total)=>{
        if(gen!==parseGeneration)return;loading.max=total;loading.value=page;
        fileStatus.textContent="正在读取第 "+page+" / "+total+" 页…";
      });
      if(gen!==parseGeneration)return;
      selectedFile=file;selectedFileName=file.name;form.elements.content.value=parsed.text;
      form.elements.title.value=file.name.replace(/\.[^.]+$/,"");
      const kinds={pdf:"论文",docx:"文章",pptx:"文章",md:"个人笔记",markdown:"个人笔记",txt:"个人笔记"};
      form.elements.kind.value=kinds[libraryDocuments.format(file.name)]||"个人笔记";
      previewMeta.textContent=file.name+"  /  "+(parsed.count?parsed.count+" 页  /  ":"")+parsed.text.length.toLocaleString()+" 字  /  本机解析";
      await libraryDocuments.layout(preview,parsed.text,file.name);
      setFileMessage("提取完成。请检查正文与章节顺序。","is-ready");
      document.querySelector("#file-summary").hidden=false;
      document.querySelector("#file-summary span").textContent=file.name+" · 保存后原件留在本机";
      setStep("preview");
    }catch(cause){
      if(gen!==parseGeneration)return;selectedFile=null;
      setFileMessage(cause.message||"解析失败，请重新选择文件。","has-error");
    }finally{if(gen===parseGeneration)loading.hidden=true}
  }
  function saveNote(){
    const item=items().find(x=>x.id===activeReaderId);if(!item)return;
    const rows=items().map(x=>x.id===item.id?{...x,note:noteInput.value,updatedAt:new Date().toISOString()}:x);
    if(savePersonalData({...state.personal,libraryItems:rows}))noteStatus.textContent="已保存到本机";
    else noteStatus.textContent="保存失败，请导出备份并检查浏览器存储空间";
  }
  function saveProgress(){
    const range=readerContent.scrollHeight-readerContent.clientHeight;
    const value=range>0?Math.max(0,Math.min(1,readerContent.scrollTop/range)):0;
    readerProgress.style.width=Math.round(value*100)+"%";readerPercent.textContent=Math.round(value*100)+"%";
    clearTimeout(saveTimer);saveTimer=setTimeout(()=>{
      const changed=items().map(item=>item.id===activeReaderId?{...item,readingProgress:value}:item);
      savePersonalData({...state.personal,libraryItems:changed});
    },250);
  }
  async function showReader(item){
    activeReaderId=item.id;readerTitle.textContent=item.title;reader.hidden=false;root.classList.add("is-reading");
    previousWindowScroll=window.scrollY;
    window.scrollTo(0,0);
    document.body.style.setProperty("--reader-topbar-height",document.querySelector(".topbar").getBoundingClientRect().height+"px");
    document.body.classList.add("library-reading-mode");readerContent.scrollTop=0;
    window.scrollTo(0,0);
    document.querySelector("#library-reader-download").hidden=!item.originalStored;
    document.querySelector("#library-reader-source").hidden=!item.url;
    if(item.url)document.querySelector("#library-reader-source").href=item.url;
    noteInput.value=item.note||"";noteStatus.textContent="";notesPanel.hidden=true;
    document.querySelector("#reader-notes").setAttribute("aria-expanded","false");
    const gen=++parseGeneration;
    try{
      // The extracted, backed-up text is the canonical reading copy. Keep opening
      // the reader fast and deterministic even when the local original is large.
      const text=item.content;
      if(gen!==parseGeneration)return;
      await libraryDocuments.layout(readerBody,text,item.fileName||"");
      if(gen!==parseGeneration)return;
      const headings=[...readerBody.querySelectorAll("h1,h2,h3,h4,h5,h6")];
      readerToc.replaceChildren(new Option("跳转到章节…",""));
      headings.forEach((h,i)=>readerToc.add(new Option("　".repeat(Math.min(4,Number(h.tagName.slice(1))-1))+h.textContent.trim(),String(i))));
      const max=readerContent.scrollHeight-readerContent.clientHeight;
      readerContent.scrollTop=Math.round((item.readingProgress||0)*Math.max(0,max));saveProgress();
    }catch(cause){readerBody.textContent=cause.message||"正文渲染失败。"}
    document.querySelector("#library-reader-download").hidden=!item.originalStored;
    document.querySelector("#library-reader-source").hidden=!item.url;
    if(item.url)document.querySelector("#library-reader-source").href=item.url;
    noteInput.value=item.note||"";
  }
  function exitReader(){
    clearTimeout(saveTimer);clearTimeout(noteTimer);
    if(!reader.hidden){
      const item=items().find(x=>x.id===activeReaderId);
      if(item&&noteInput.value!==(item.note||""))saveNote();
    }
    if(!readerContent.hidden){
      const range=readerContent.scrollHeight-readerContent.clientHeight;
      const value=range>0?readerContent.scrollTop/range:0;
      const rows=items().map(x=>x.id===activeReaderId?{...x,readingProgress:value}:x);
      savePersonalData({...state.personal,libraryItems:rows});
    }
    reader.hidden=true;root.classList.remove("is-reading");
    document.body.classList.remove("library-reading-mode");document.body.style.removeProperty("--reader-topbar-height");
    window.scrollTo(0,previousWindowScroll);
    render();
  }

  document.querySelector("#add-library-item").addEventListener("click",()=>edit());
  document.querySelector("#library-manual").addEventListener("click",()=>edit(null,true));
  document.querySelector("#library-file-browse").addEventListener("click",()=>fileInput.click());
  fileInput.addEventListener("change",()=>{const f=fileInput.files?.[0];if(f)void parseFile(f)});
  for(const event of ["dragenter","dragover"])dropzone.addEventListener(event,e=>{e.preventDefault();dropzone.classList.add("is-dragging")});
  for(const event of ["dragleave","dragend"])dropzone.addEventListener(event,()=>dropzone.classList.remove("is-dragging"));
  dropzone.addEventListener("drop",e=>{e.preventDefault();dropzone.classList.remove("is-dragging");const f=e.dataTransfer?.files?.[0];if(f)void parseFile(f)});
  document.querySelector("#replace-file").addEventListener("click",()=>setStep("choose"));
  document.querySelector("#import-next").addEventListener("click",async()=>{
    if(!selectedFile){setFileMessage("请重新选择要导入的资料。","has-error");setStep("choose");return}
    try{await libraryDocuments.layout(preview,form.elements.content.value,selectedFileName);setStep("details")}
    catch(cause){setFileMessage(cause.message,"has-error");setStep("choose")}
  });
  document.querySelector("#import-back").addEventListener("click",()=>setStep(step==="details"?(selectedFile?"preview":"choose"):"choose"));
  document.querySelector("#cancel-library").addEventListener("click",()=>dialog.close());
  dialog.querySelector(".dialog-close").addEventListener("click",()=>dialog.close());
  document.querySelector("#library-excerpt").addEventListener("toggle",e=>{if(e.target.open)form.elements.content.focus()});
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    const submit=document.querySelector("#library-save");
    if(submit.disabled)return;
    if(step!=="details"){setStep("details");return}
    const data=Object.fromEntries(new FormData(form)),url=data.url.trim();
    if(url&&!httpSource(url)){error.textContent="链接需使用 http 或 https 地址。";return}
    if(!data.content.trim()){error.textContent="正文为空。导入文件，或展开正文区域粘贴内容。";return}
    if(data.content.length>maxText){error.textContent="正文超过 100 万字符，请拆分资料再保存。";return}
    submit.disabled=true;error.textContent="";
    const previous=items().find(x=>x.id===editingId),id=previous?.id||"library-"+(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36));
    const now=new Date().toISOString();
    const item={id,title:data.title.trim(),kind:data.kind,status:data.status,direction:data.direction,company:data.company.trim(),url,
      content:data.content,note:data.note.trim(),fileName:selectedFileName,originalStored:Boolean(previous?.originalStored&&!selectedFile),
      readingProgress:previous?.readingProgress||0,reviewCards:previous?.reviewCards||[],
      tags:[...new Set(data.tags.split(/[，、,]/).map(t=>t.trim()).filter(Boolean))].slice(0,20),
      favorite:Boolean(previous?.favorite),createdAt:previous?.createdAt||now,updatedAt:now};
    let rows=previous?items().map(x=>x.id===id?item:x):[...items(),item];
    if(!savePersonalData({...state.personal,libraryItems:rows})){submit.disabled=false;return}
    if(selectedFile){
      try{await saveOriginal(id,selectedFile);item.originalStored=true}
      catch(cause){item.originalStored=false;message("正文已保存，原文件保存失败："+cause.message,true)}
      rows=items().map(x=>x.id===id?item:x);
      if(!savePersonalData({...state.personal,libraryItems:rows}))message("资料已保存，但原件状态未更新。",true);
    }
    selectedFile=null;dialog.close();render();submit.disabled=false;
  });
  list.addEventListener("change",e=>{
    const el=e.target.closest("[data-library-status]");if(!el)return;
    const rows=items().map(x=>x.id===el.dataset.libraryStatus?{...x,status:el.value,updatedAt:new Date().toISOString()}:x);
    if(savePersonalData({...state.personal,libraryItems:rows}))render();
  });
  list.addEventListener("click",e=>{
    const open=e.target.closest("[data-open-reader]");
    if(open){const item=items().find(x=>x.id===open.dataset.openReader);if(item)void showReader(item);return}
    const editButton=e.target.closest("[data-edit-library]");
    if(editButton){edit(items().find(x=>x.id===editButton.dataset.editLibrary));return}
    const remove=e.target.closest("[data-remove-library]");
    if(remove){
      const item=items().find(x=>x.id===remove.dataset.removeLibrary),rows=items().filter(x=>x.id!==remove.dataset.removeLibrary);
      if(savePersonalData({...state.personal,libraryItems:rows})){if(item?.originalStored)void removeOriginal(item.id).catch(c=>message(c.message,true));render()}
    }
  });
  document.querySelector("#library-reader-back").addEventListener("click",exitReader);
  document.querySelector("#main-tabs").addEventListener("click",e=>{
    const tab=e.target.closest('[role="tab"]');if(tab?.getAttribute("aria-controls")!=="library"&&!reader.hidden)exitReader();
  });
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!reader.hidden)exitReader()});
  document.querySelector("#reader-notes").addEventListener("click",()=>{
    const showing=notesPanel.hidden;notesPanel.hidden=!showing;
    document.querySelector("#reader-notes").setAttribute("aria-expanded",String(showing));
    if(showing)notesPanel.scrollIntoView({behavior:"smooth",block:"start"});else readerContent.focus({preventScroll:true});
  });
  document.querySelector("#note-return").addEventListener("click",()=>readerContent.focus({preventScroll:true}));
  noteInput.addEventListener("input",()=>{
    noteStatus.textContent="正在保存…";clearTimeout(noteTimer);noteTimer=setTimeout(saveNote,250);
  });
  readerContent.addEventListener("scroll",saveProgress,{passive:true});
  readerToc.addEventListener("change",()=>{
    const heading=readerBody.querySelectorAll("h1,h2,h3,h4,h5,h6")[Number(readerToc.value)];
    if(heading)heading.scrollIntoView({behavior:"smooth",block:"start"});
  });
  document.querySelector("#library-reader-download").addEventListener("click",async()=>{
    const item=items().find(x=>x.id===activeReaderId);if(!item?.originalStored)return;
    try{
      const file=await readOriginal(item.id);if(!file?.blob)throw new Error("未找到本机原件。");
      const url=URL.createObjectURL(file.blob),a=document.createElement("a");a.href=url;a.download=file.name||item.fileName;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(cause){message(cause.message,true)}
  });
  search.addEventListener("input",render);
  for(const el of [kind,status,direction,favorites])el.addEventListener("change",render);
  document.addEventListener("backup-imported",render);
  document.addEventListener("save-brief-to-library",e=>{
    const source=e.detail.item,existing=items().find(x=>x.url===source.url);
    edit(existing||{title:source.title,kind:source.kind==="研究论文"?"论文":source.kind==="开源发布"?"代码仓库":"文章",
      direction:source.category?.includes("Agent")?"Agent":source.category?.includes("多模态")?"多模态":"大模型",
      status:"待读",url:source.url,content:[source.tldr,source.summary].filter(Boolean).join("\n\n"),note:""});
    selectMainTab("library");
  });
  document.addEventListener("save-item-to-library",e=>{selectMainTab("library");edit({...e.detail,status:"待读"})});
  render();
})();
