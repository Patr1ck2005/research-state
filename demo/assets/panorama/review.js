/* Card writes and research evidence share the retained graph's node identities. */
(() => {
'use strict';
const paradigms=['探索驱动','假设驱动','目标驱动'];
function el(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!=null)node.textContent=text;
  return node;
}
function button(label,handler){
  const b=el('button','btn',label);b.type='button';b.onclick=handler;return b;
}
function link(text,url){
  const a=el('a','',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
}
function disclosure(title,onOpen,cls=''){
  const section=el('details',cls);section.append(el('summary','',title));
  section.ontoggle=()=>{if(section.open)onOpen(section);};
  return section;
}
const imageFormat=k=>['image','.png','.jpg','.jpeg','.webp','.avif'].includes(k);
const authorEditable=n=>n?.editable||n?.author_editable;
function format(row){
  if(row.formats['.pptx']&&!row.paired)return '.pptx';
  return Object.keys(row.formats).find(k=>imageFormat(k)||['.pdf','.html','.htm'].includes(k))||Object.keys(row.formats)[0];
}
function family(row,rows){
  const seen=new Set();
  return rows.filter(x=>x.series===row.series&&x.role===row.role&&x.component===row.component)
    .sort((a,b)=>b.date.localeCompare(a.date)||b.version-a.version)
    .filter(x=>{
      const key=x.edition+'\n'+x.date;
      if(seen.has(key))return false;
      seen.add(key);return true;
    });
}
let pdfModule;
async function pdfjs(){
  if(!pdfModule)pdfModule=import('assets/vendor/pdfjs/pdf.min.mjs').then(lib=>{
    lib.GlobalWorkerOptions.workerSrc='assets/vendor/pdfjs/pdf.worker.min.mjs';return lib;
  }).catch(e=>{pdfModule=null;throw e;});
  return pdfModule;
}
async function pdfTask(url){
  const lib=await pdfjs(),base='assets/vendor/pdfjs/';
  return lib.getDocument({url,cMapUrl:base+'cmaps/',cMapPacked:true,standardFontDataUrl:base+'standard_fonts/',
    wasmUrl:base+'wasm/',isEvalSupported:false});
}
class Review{
  constructor(atlas){this.a=atlas;this.requests=new Map();this.covers=new Map();this.railJobs=[Promise.resolve(),Promise.resolve()];}
  async get(section,id){
    const key=section+'/'+id;
    if(!this.requests.has(key)){
      const request=fetch('/api/panorama/'+section+'?id='+encodeURIComponent(id),{signal:this.a.ab.signal})
        .then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error||'读取失败');return data;})
        .catch(error=>{this.requests.delete(key);throw error;});
      this.requests.set(key,request);
    }
    return this.requests.get(key);
  }
  roleSource(label,role){
    label.dataset.role=role;label.title='拖到课题或主线行';
    label.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      e.preventDefault();label.setPointerCapture(e.pointerId);
      this.drag={role,label,id:e.pointerId,x:e.clientX,y:e.clientY};
    });
  }
  dropTargets(){
    const a=this.a;
    a.root.addEventListener('pointermove',e=>{
      const drag=this.drag;if(!drag||drag.id!==e.pointerId)return;
      if(!drag.ghost){
        if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4)return;
        drag.ghost=drag.label.cloneNode(true);drag.ghost.classList.add('atlas-role-ghost');
        document.body.append(drag.ghost);a.legend.classList.add('is-dragging');
      }
      drag.ghost.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)';
    });
    a.root.addEventListener('pointerup',e=>{
      const drag=this.drag;if(!drag||drag.id!==e.pointerId)return;
      const hit=document.elementFromPoint(e.clientX,e.clientY);
      const moved=!!drag.ghost;this.endDrag();if(!moved||!hit)return;
      const member=hit.closest('[data-member]'),row=hit.closest('[data-row]');
      let target;
      if(member||row){
        const id=member?.dataset.member||(row.memberIds.length===1?row.memberIds[0]:null);
        if(!id){a.api.notify('请拖到该行的具体课题');return;}
        target=a.graph.byId.get(id);
      }else if(hit===a.canvas){
        const bounds=a.canvas.getBoundingClientRect();
        target=a.graph.hit(e.clientX-bounds.left,e.clientY-bounds.top);
      }
      if(authorEditable(target))this.write(target,'author_roles',{change:'add',role:drag.role});
    });
    a.root.addEventListener('pointercancel',()=>this.endDrag());
    a.root.addEventListener('lostpointercapture',()=>this.endDrag());
  }
  endDrag(){
    this.drag?.ghost?.remove();this.drag=null;this.a.legend.classList.remove('is-dragging');
  }
  async write(n,field,change,undo){
    const a=this.a;
    try{
      const revision=n.revision||(await a.detail(n)).node.revision;
      const result=await a.post({action:undo?'undo-author':'set-author',id:n.id,field,revision,...change,undo});
      if(a.ab.signal.aborted)return;
      this.apply(result.fields);
      if(undo)this.notice('已撤销');
      else if(result.undo)this.notice('已写回原卡','撤销',()=>this.write(result.fields,field,{},result.undo));
    }catch(error){
      if(!a.ab.signal.aborted)this.notice(error.message,'重新读取',async()=>{
        a.detailCache.delete(n.id);
        try{const info=await a.detail(n);this.apply(info.node);this.notice('已重新读取');}
        catch(e){this.notice(e.message);}
      });
    }
  }
  apply(fields){
    const a=this.a,n=a.graph.byId.get(fields.id),patch={};
    for(const k of ['revision','paradigm','paradigm_suggestion','author_roles','unsupported_fields'])patch[k]=fields[k];
    Object.assign(n,patch);
    for(const graph of new Set([a.data,a.state.panorama])){const raw=graph?.nodes.find(p=>p.id===n.id);if(raw)Object.assign(raw,patch);}
    n.shape=PanoramaModel.shapeOf(n);n.suggested=!n.paradigm?.length&&!!n.paradigm_suggestion;
    const detail=a.detailCache.get(n.id);detail?.then(info=>Object.assign(info.node,patch)).catch(()=>{});
    a.prepared=null;a.graph.labelVersion++;a.graph.paint();
    for(const member of a.editorial.rail.querySelectorAll('[data-member]'))if(member.dataset.member===n.id){
      member.querySelector('.atlas-rolebar')?.replaceWith(PanoramaEditorial.roles(n.author_roles,a.data.role_deck));
      const body=member.querySelector('.atlas-card-actions');if(body)this.editor(body,n);
      const section=member.querySelector('.atlas-rail-paradigm');
      if(section){section.hidden=!!n.paradigm?.length;if(section.hidden)section.open=false;}
    }
    if(a.graph.focused===n.id)a.showDetails(n);
  }
  notice(text,label,fn){
    clearTimeout(this.timer);this.toast?.remove();
    const box=this.toast=el('div','atlas-undo');box.setAttribute('role','status');box.append(el('span','',text));
    if(label)box.append(button(label,fn));
    this.a.frame.append(box);this.timer=setTimeout(()=>box.remove(),8000);
  }
  editor(box,n){
    box.replaceChildren();
    if(!authorEditable(n))return;
    const unsupported=n.unsupported_fields||[],suggest=n.paradigm_suggestion;
    if(suggest){
      box.append(el('p','','建议'+suggest.value+' · '+suggest.confidence+'置信度'));
      if(suggest.evidence)box.append(el('blockquote','',suggest.evidence));
      if(suggest.basis)box.append(el('small','',suggest.basis+' '));
      if(/^sources\/[0-9a-f]{64}\.[\w.]+$/.test(suggest.snapshot||''))box.append(link('来源 · 第 '+suggest.line+' 行','/archive/'+suggest.snapshot));
    }
    if(!unsupported.includes('paradigm')){
      const actions=el('div','atlas-edits');
      if(suggest)actions.append(button('确认'+suggest.value,()=>this.write(n,'paradigm',{values:[suggest.value]})));
      const select=el('select');select.setAttribute('aria-label','研究范式');
      select.append(new Option('选择范式',''));
      for(const value of paradigms)select.append(new Option(value,value));
      select.value=n.paradigm?.[0]||'';
      select.onchange=async()=>{
        const value=select.value;
        select.value=n.paradigm?.[0]||'';
        if(!value)return;
        select.disabled=true;
        try{await this.write(n,'paradigm',{values:[value]});}
        finally{select.disabled=false;}
      };
      actions.append(select);
      if(n.paradigm?.length)actions.append(button('清除范式',()=>this.write(n,'paradigm',{values:[]})));
      box.append(actions);
    }
    if(!unsupported.includes('author_roles'))for(const role of n.author_roles||[]){
      box.append(button('移除'+role,()=>this.write(n,'author_roles',{role,change:'remove'})));
    }
  }
  rail(member,n){
    const section=disclosure('待确认',async host=>{
      if(host.childElementCount>1)return;
      const body=el('div','atlas-card-actions');host.append(body);
      try{
        const info=await this.a.detail(n);this.editor(body,info.node);
      }catch(e){body.textContent=e.message;}
    },'atlas-rail-paradigm');
    section.hidden=!!n.paradigm?.length;
    member.append(section);
    const delivery=this.deliveries(n),history=this.lineage(n,true);
    member.append(delivery,history);delivery.hidden=history.hidden=true;
    // These two existing endpoints own the counts and presence. Reuse their
    // promises when a disclosure opens, including after rail reordering.
    const badge=(host,kind,count,title)=>{
      const summary=host.querySelector('summary'),icon=document.querySelector('.nav-link[data-kind="'+kind+'"] .ico');
      summary.replaceChildren();
      if(icon)summary.append(icon.cloneNode(true));else summary.append(title);
      if(count)summary.append(String(count));
      summary.title=title;summary.setAttribute('aria-label',title);host.hidden=false;
    };
    // Limit background index reads so foreground detail/image loads have available connections.
    const job=this.railJobs.shift().then(async()=>{
      if(!member.isConnected||this.a.ab.signal.aborted)return;
      const {items}=await this.get('deliveries',n.id);
      if(items.length){
        badge(delivery,'result',items.length,'最新交付（'+items.length+'）');
      }
      // Every catalogue item supplies a delivery event in the history projection.
      if(items.length||(await this.get('timeline',n.id)).events.length)badge(history,'history',0,'脉络');
    }).catch(()=>{}).finally(()=>{member.dataset.statusReady='true';});
    this.railJobs.push(job);
  }
  details(box,n){
    const editor=el('div','atlas-card-actions');this.editor(editor,n);box.append(editor,this.deliveries(n,this.a.graph.focused===n.id));
    box.append(this.lineage(n));
    if(n.links?.image)box.append(button({toc:'查看 TOC',fig1:'查看论文 Fig. 1'}[n.coverKind]||'查看首图',()=>this.open({title:n.name,date:'',formats:{image:{url:n.links.image}}},[])));
  }
  lineage(n,compact=false){
    return disclosure(compact?'脉络':'脉络 · '+n.name,async host=>{
      if(host.childElementCount>1)return;
      const list=el('ol','atlas-lineage-list');host.append(list);list.textContent='读取中…';
      try{
        const {events}=await this.get('timeline',n.id);list.replaceChildren();
        for(const e of events){
          const row=el('li');row.append(el('time','',e.date+' · '+e.kind),link(e.text,e.url));list.append(row);
        }
        if(!events.length)list.textContent='暂无来源记录';
      }catch(e){list.remove();this.a.api.notify(e.message);}
    },'atlas-lineage');
  }
  deliveries(n,opened=false){
    const host=disclosure('最新交付',async section=>{
      if(section.childElementCount>1)return;
      const body=el('div');section.append(body);body.textContent='读取中…';
      try{
        const {items}=await this.get('deliveries',n.id);
        body.replaceChildren();if(!items.length){body.textContent='暂无已识别交付';return;}
        const current=items.filter(item=>!item.historical);
        const first=current.slice(0,1);
        const fabrication=current.find(item=>item.role==='fabrication');
        if(fabrication&&!first.includes(fabrication))first.push(fabrication);
        for(const item of first)body.append(this.delivery(item,items));
        const rest=items.filter(item=>!first.includes(item));
        if(rest.length)body.append(disclosure('其他交付（'+rest.length+'）',more=>{
          if(more.childElementCount>1)return;
          for(const item of rest)more.append(this.delivery(item,items,false));
        }));
      }catch(e){body.remove();this.a.api.notify(e.message);}
    },'atlas-deliveries');
    host.open=opened;
    return host;
  }
  delivery(row,rows,thumb=true){
    const b=button('',()=>this.open(row,rows));b.className='atlas-delivery';
    const versions=family(row,rows),fmt=format(row),file=row.formats[fmt];
    if(thumb){
      const cover=el('span','atlas-delivery-thumb',fmt.replace('.','').toUpperCase());
      const paired=row.formats['.pptx'];
      const img=el('img');img.alt='';
      img.onload=()=>cover.replaceChildren(img);
      if(imageFormat(fmt))img.src=file.url;
      else if(fmt==='.html'||fmt==='.htm'||paired)img.src=(paired?.url||file.url)+'?panorama-cover=1';
      const pdfFallback=()=>{if(fmt==='.pdf')this.pdfCover(cover,file.url);};
      img.onerror=pdfFallback;
      if(!img.hasAttribute('src'))pdfFallback();
      b.append(cover);
    }
    const title=el('span','',file.name||row.title);title.append(el('small','',(file.date||row.date)+' · '+versions.length+' 版'));b.append(title);return b;
  }
  pdfCover(cover,url){
    // Only render a small page when the open entry is actually on screen.
    const observer=new IntersectionObserver(async entries=>{
      if(!entries.some(e=>e.isIntersecting))return;
      observer.disconnect();
      try{
        if(!this.covers.has(url))this.covers.set(url,this.pdfPoster(url).catch(e=>{this.covers.delete(url);throw e;}));
        const img=el('img');img.alt='';img.src=await this.covers.get(url);
        if(cover.isConnected)cover.replaceChildren(img);
      }catch{/* Keep the file format if the source has no readable page. */}
    });
    observer.observe(cover);this.a.ab.signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
  }
  async pdfPoster(url){
    const task=await pdfTask(url);
    try{
      const doc=await task.promise,page=await doc.getPage(1),base=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:Math.min(116/base.width,78/base.height)}),canvas=el('canvas');
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      await page.render({canvas,viewport}).promise;return canvas.toDataURL();
    }finally{await task.destroy();}
  }
  open(row,rows){this.reader?.close();this.reader=new Reader(row,rows);}
  destroy(){this.endDrag();clearTimeout(this.timer);this.toast?.remove();this.reader?.close();}
}

class Reader{
  constructor(item,rows){
    this.item=item;this.rows=rows;this.page=1;this.zoom=1;this.total=1;this.epoch=0;this.docs=new Map();this.painting=[];
    const versions=family(item,rows);
    this.previous=versions.find(r=>r!==item&&(r.date<item.date||r.date===item.date&&r.version<item.version));
    this.dialog=el('dialog','atlas-reader');this.dialog.setAttribute('aria-label','全屏交付审阅');
    this.bar=el('header','atlas-reader-bar');this.panes=el('div','atlas-panes');
    this.status=el('output');this.back=button('‹',()=>this.flip(-1));this.forward=button('›',()=>this.flip(1));
    this.back.setAttribute('aria-label','上一页');this.forward.setAttribute('aria-label','下一页');
    const fit=button('适配页面',()=>this.rescale(1)),minus=button('−',()=>this.rescale(this.zoom/1.35)),plus=button('+',()=>this.rescale(this.zoom*1.35));
    minus.setAttribute('aria-label','缩小交付');plus.setAttribute('aria-label','放大交付');
    this.split=button('上一版对照',()=>{this.compare=!this.compare;this.draw();});this.split.hidden=!this.previous;
    const close=button('关闭 Esc',()=>this.close());this.bar.append(el('strong','',item.title),this.back,this.status,this.forward,minus,fit,plus,this.split,close);
    if(item.paired&&item.formats['.pptx'])this.bar.insertBefore(link('PPTX 原件',item.formats['.pptx'].url),close);
    const fmt=format(item);
    if(fmt==='.html'||fmt==='.htm')this.bar.insertBefore(link('新标签打开',item.formats[fmt].url),close);
    this.dialog.append(this.bar,this.panes);this.opener=document.activeElement;
    this.dialog.addEventListener('keydown',e=>{
      const keys={ArrowLeft:()=>this.flip(-1),PageUp:()=>this.flip(-1),ArrowRight:()=>this.flip(1),PageDown:()=>this.flip(1),
        '-':()=>minus.click(),'+':()=>plus.click(),'=':()=>plus.click(),f:()=>fit.click(),F:()=>fit.click(),Escape:()=>this.close()};
      if(keys[e.key]){e.preventDefault();e.stopPropagation();keys[e.key]();}
    });
    this.dialog.addEventListener('close',()=>{
      this.epoch++;this.cancel();for(const doc of this.docs.values())doc.then(task=>task.destroy()).catch(()=>{});
      this.dialog.remove();if(this.opener?.isConnected)this.opener.focus({preventScroll:true});
    },{once:true});
    document.body.append(this.dialog);this.dialog.showModal();close.focus();this.draw();
  }
  close(){if(this.dialog.open)this.dialog.close();}
  cancel(){for(const task of this.painting)task.cancel();this.painting=[];}
  rescale(scale){this.zoom=Math.max(.25,Math.min(8,scale));this.draw();}
  flip(delta){
    const page=Math.max(1,Math.min(this.total,this.page+delta));
    if(page!==this.page){this.page=page;this.draw();}
  }
  async content(host,row,epoch){
    const fmt=format(row),file=row.formats[fmt];
    const pane=el('div','atlas-reader-content');host.append(pane);
    if(this.compare)host.prepend(el('small','',(file.date||row.date)+' · '+(file.name||row.title)));
    if(fmt==='.pdf'){
      if(!this.docs.has(file.url))this.docs.set(file.url,pdfTask(file.url));
      const doc=await (await this.docs.get(file.url)).promise;
      if(epoch!==this.epoch)return;
      this.total=Math.max(this.total,doc.numPages);
      if(this.page>doc.numPages){pane.textContent='本版共 '+doc.numPages+' 页';return;}
      const page=await doc.getPage(this.page);if(epoch!==this.epoch)return;
      const base=page.getViewport({scale:1}),box=pane.getBoundingClientRect();
      const scale=Math.min((box.width-20)/base.width,(box.height-20)/base.height)*this.zoom;
      // CSS zoom remains continuous; cap the backing canvas at the browser's practical texture size.
      const dpr=Math.min(devicePixelRatio||1,2,4096/(Math.max(base.width,base.height)*scale));
      const viewport=page.getViewport({scale:Math.max(.01,scale*dpr)}),canvas=el('canvas');
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      canvas.style.width=viewport.width/dpr+'px';canvas.style.height=viewport.height/dpr+'px';
      canvas.setAttribute('aria-label',row.title+' 第 '+this.page+' 页');pane.append(canvas);
      const task=page.render({canvas,viewport});this.painting.push(task);
      task.onContinue=resume=>requestAnimationFrame(resume);
      await task.promise;if(epoch===this.epoch)canvas.dataset.rendered=this.page;
    }else if(imageFormat(fmt)){
      const img=el('img');img.alt=row.title;img.src=file.url;await img.decode();if(epoch!==this.epoch)return;
      const box=pane.getBoundingClientRect(),s=Math.min(box.width/img.naturalWidth,box.height/img.naturalHeight)*this.zoom;
      img.style.width=img.naturalWidth*s+'px';img.style.height=img.naturalHeight*s+'px';pane.append(img);
    }else if(fmt==='.html'||fmt==='.htm'){
      // The server's /source response already sandboxes HTML deliveries to an
      // opaque origin (CSP `sandbox allow-scripts`). An extra iframe sandbox
      // attribute adds no isolation and leaves the frame blank in the desktop
      // app's embedded browser, so the response header is the single boundary.
      const frame=el('iframe'),wait=el('p','','正在载入图集…');frame.title=row.title;frame.src=file.url;
      frame.style.visibility='hidden';frame.addEventListener('load',()=>{wait.remove();frame.style.visibility='';},{once:true});
      pane.append(wait);
      frame.style.zoom=this.zoom;frame.style.width=frame.style.height=100/this.zoom+'%';pane.append(frame);
    }else{
      const note=el('p','',file.name||row.title);
      if(fmt==='.pptx')note.append(el('strong','',' · 需导出 PDF'));
      pane.append(note,link('打开原件',file.url));
    }
  }
  async draw(){
    this.cancel();const epoch=++this.epoch;this.panes.replaceChildren();this.total=1;
    this.split.setAttribute('aria-pressed',String(!!this.compare));
    try{
      await Promise.all((this.compare?[this.item,this.previous]:[this.item]).map(row=>{
        const host=el('section','atlas-reader-pane');this.panes.append(host);return this.content(host,row,epoch);
      }));
    }catch(e){if(epoch===this.epoch)this.panes.append(el('p','','读取失败 · '+e.message));}
    if(epoch!==this.epoch)return;
    this.status.textContent=format(this.item)==='.pdf'||(this.compare&&format(this.previous)==='.pdf')?this.page+' / '+this.total:'';
    this.back.disabled=this.page<=1;this.forward.disabled=this.page>=this.total;
  }
}
window.PanoramaReview=Review;
})();

