(() => {
'use strict';
const names={terrain:'领域地形',network:'合作网络',river:'进度河流',time:'时间轴',semantic:'语义地图',controllers:'主控'};
const kinds={category:'研究大类',group:'研究组',topic:'课题',institution:'合作单位',team:'团队',person:'个人'};
const labels={category:'研究大类',domain:'细分领域',type:'类型',stage:'进度',reach:'取向',institution:'合作单位',person:'人员',tag:'标签',author:'作者处理'};
const U='待核';
const idle=fn=>window.requestIdleCallback?requestIdleCallback(fn,{timeout:120}):setTimeout(fn,0);
const cancelIdle=id=>window.cancelIdleCallback?cancelIdleCallback(id):clearTimeout(id);
function projection(raw){
  // The compact allowlist carries numeric dot geometry alongside the coordinates.
  // Keep it out of lens availability, graph identity and structural refreshes.
  const {activity,...data}=raw;
  const {_activity,_people,_covers,_stages,_clusters,...coordinates}=data.semantic||{};
  data.semantic=coordinates;
  // Stage changes from Git and text clusters are read by the progress and semantic lenses.
  data.stageHistory=_stages&&typeof _stages==='object'?_stages:{};
  data.clusters=Array.isArray(_clusters)?_clusters:[];
  // Each category may bring the style of its terrain field (short name, inks, place).
  PanoramaModel.setFields(data.categories);
  // Cross-domain reach and collaborator profiles ride the same reserved channel.
  if(_people&&typeof _people==='object')data.nodes=data.nodes.map(n=>_people[n.id]?{...n,..._people[n.id]}:n);
  // So does where a topic's representative picture comes from (TOC, Fig. 1, gallery).
  if(_covers&&typeof _covers==='object')data.nodes=data.nodes.map(n=>_covers[n.id]?.kind?{...n,coverKind:_covers[n.id].kind}:n);
  return {data,activity:activity||_activity};
}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
// Small marks for the layer rows, drawn in the row's own ink. Design value: Specimen shapes.
const layerMarks=Object.fromEntries(Object.entries({
  'research-groups':'<circle cx="10" cy="10" r="7.2" fill="none" stroke="currentColor" stroke-width="1.1"/><circle cx="10" cy="10" r="2.4"/><circle cx="6.2" cy="8" r="1.3"/><circle cx="13.6" cy="12.6" r="1.3"/>',
  partners:'<circle cx="10" cy="7" r="3.2"/><path d="M3.8 17.2c.8-3.6 3.3-5.4 6.2-5.4s5.4 1.8 6.2 5.4z"/>',
  units:'<path d="M2.6 7.4 10 3.2l7.4 4.2v1.4H2.6zM4.2 10h2.4v5.2H4.2zm4.6 0h2.4v5.2H8.8zm4.6 0h2.4v5.2h-2.4zM2.6 16.2h14.8v1.6H2.6z"/>',
  relations:'<path d="M5 14 15 6" stroke="currentColor" stroke-width="1.2"/><circle cx="5" cy="14" r="2.4"/><circle cx="15" cy="6" r="2.4"/>',
  'field-wash':'<ellipse cx="10" cy="10" rx="8.4" ry="6.2" opacity=".28"/><ellipse cx="10" cy="10" rx="4.6" ry="3.4" opacity=".32"/>',
  activity:'<rect x="3" y="6.4" width="14" height="7.2" rx="1" fill="none" stroke="currentColor" stroke-width="1"/><path d="M3 6.4h1.8v7.2H3z"/>',
  roles:'<rect x="3" y="8" width="4" height="4" rx=".5"/><rect x="8" y="8" width="4" height="4" rx=".5" opacity=".6"/><rect x="13" y="8" width="4" height="4" rx=".5" opacity=".35"/>',
  clusters:'<circle cx="7" cy="9" r="5.4" opacity=".25"/><circle cx="13" cy="11" r="5.4" opacity=".25"/><circle cx="6" cy="8" r="1.3"/><circle cx="9" cy="11" r="1.3"/><circle cx="14" cy="10" r="1.3"/>',
  flows:'<path d="M4 15C6 7 12 6 16 9" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="4" cy="15" r="1.7" fill="none" stroke="currentColor"/><circle cx="16" cy="9" r="2.4"/>',
  cards:'<rect x="3" y="4.5" width="14" height="11" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M5.4 8h9.2M5.4 11h6" stroke="currentColor" stroke-width="1.1"/>'
}).map(([k,v])=>[k,'<svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor" aria-hidden="true">'+v+'</svg>']));
function button(text,fn,cls='btn'){const b=el('button',cls,text);b.type='button';b.addEventListener('click',fn);return b;}
function zoomReadout(control,signal){
  // The live counter has its own small surface. Changing its text in the DOM
  // on every frame also invalidates the dock during a wheel gesture.
  const canvas=el('canvas','atlas-zoom-readout');canvas.setAttribute('aria-hidden','true');control.append(canvas);
  const ctx=canvas.getContext('2d',{desynchronized:true});
  let value='1×',w=0,h=0,font,ink,hoverInk,hover=false;
  function draw(){
    if(!w||!h)return;
    const dpr=window.devicePixelRatio||1,pw=Math.round(w*dpr),ph=Math.round(h*dpr);
    if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;}
    ctx.setTransform(pw/w,0,0,ph/h,0,0);ctx.clearRect(0,0,w,h);
    ctx.font=font;ctx.fillStyle=hover?hoverInk:ink;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(value,w/2,h/2);
  }
  function style(){
    const css=getComputedStyle(control);
    font=css.font;ink=css.getPropertyValue('--atlas-muted').trim();hoverInk=css.getPropertyValue('--atlas-review').trim();draw();
  }
  const size=new ResizeObserver(([entry])=>{w=entry.contentRect.width;h=entry.contentRect.height;style();});
  size.observe(canvas,{box:'device-pixel-content-box'});
  const theme=new MutationObserver(style);theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  for(const event of ['pointerenter','pointerleave'])control.addEventListener(event,()=>{hover=event==='pointerenter';draw();},{signal});
  signal.addEventListener('abort',()=>{size.disconnect();theme.disconnect();},{once:true});
  return k=>{const next=Number(k.toFixed(2))+'×';if(value!==next){value=next;draw();}};
}
function option(s,v){const o=el('option','',s);o.value=v;return o;}
function anchor(text,url){
  if(!url)return el('span','atlas-unavailable',text+' · 缺来源');
  const a=el('a','',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
}
function promptDialog(title,body,submit,field){
  const d=el('dialog','dialog atlas-dialog'),form=el('form','dialog-inner');form.method='dialog';
  form.append(el('h2','',title),body);
  const actions=el('div','actions');
  const cancel=button('取消',()=>d.close());
  const confirm=el('button','btn primary',submit);confirm.value='confirm';confirm.type='submit';
  actions.append(cancel,confirm);form.append(actions);d.append(form);document.body.append(d);
  return new Promise(resolve=>{d.addEventListener('close',()=>{const yes=d.returnValue==='confirm';d.remove();resolve(yes);},{once:true});d.showModal();(field||cancel).focus();});
}
window.ResearchPanorama=class {
  constructor(root,state,api,memory={}){
    this.root=root;this.state=state;this.api=api;this.memory=memory;this.ab=new AbortController();
    // The stylesheet times its transitions from the same motion tokens as the scripts.
    for(const [k,v] of Object.entries(PanoramaModel.motion))root.style.setProperty('--motion-'+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),v+'ms');
    const initial=projection(state.panorama||{nodes:[],edges:[]});
    this.data=initial.data;this.activity=initial.activity;
    this.layout=structuredClone(state.layout||{lens:'terrain',views:{},positions:{},groups:{},tags:{}});
    this.selected=new Set();this.criteria={...memory.criteria};this.query=memory.query||'';this.live=api.writable;
    this.writes=memory.writes||={pending:Promise.resolve(),waiting:new Set(),owner:null};
    this.writes.owner=this;this.detailCache=new Map();this.detailSeq=0;this.review=new PanoramaReview(this);this.build();
  }
  get chain(){return this.writes.pending;}
  build(){
    const d=this.data,head=el('header','atlas-header'),title=el('h1','','科研全景');
    const subtitle=el('em','','Research Atlas');subtitle.lang='en';title.append(subtitle);
    const edition=el('time','atlas-edition',(d.captured_at||'').slice(0,10).replaceAll('-',' / '));
    const mast=el('div','atlas-mast');mast.append(edition,title);
    this.titleRow=el('div','atlas-title-row');this.titleRow.append(mast);
    this.counts=el('div','atlas-counts');this.counts.setAttribute('aria-label','全部课题阶段分布');
    head.append(this.titleRow,this.counts);
    this.editorial=new PanoramaEditorial.Editorial(this);
    this.toolbar=el('div','atlas-strip');const lenses=el('div','atlas-lenses');
    lenses.setAttribute('role','group');lenses.setAttribute('aria-label','布局镜头');this.toolbar.append(lenses);
    this.lensButtons={};
    for(const [v,label] of Object.entries(names)){
      const b=button(label,()=>{
        this.graph.setLens(v);if(v!=='controllers')this.layout.lens=v;this.graph.saveView();
      },'atlas-lens');b.dataset.lens=v;this.lensButtons[v]=b;lenses.append(b);
      b.hidden=v==='semantic'&&!Object.keys(d.semantic||{}).length;
    }
    this.filterBtn=button('筛选',()=>this.toggle(this.filters,this.filterBtn),'btn');
    this.legendBtn=button('☷ 图层',()=>this.toggle(this.legend,this.legendBtn),'atlas-legend-key');
    this.legendBtn.setAttribute('aria-label','图层与图例');
    this.guideBtn=button('? 导览',()=>this.guide?.toggle(),'atlas-legend-key atlas-guide-key');
    this.guideBtn.setAttribute('aria-pressed','false');this.guideBtn.title='在地图上标出每种标记的含义';
    for(const b of [this.filterBtn,this.legendBtn])b.setAttribute('aria-expanded','false');
    this.frame=el('div','atlas-frame');this.canvas=el('canvas');this.canvas.id='atlas-canvas';this.canvas.tabIndex=0;
    this.canvas.setAttribute('aria-label','科研全景画布。可拖动、缩放；按 / 搜索并用键盘选择节点。');
    this.frame.append(this.canvas);this.filters=el('section','atlas-popup atlas-filters');this.filters.hidden=true;
    this.legend=el('section','atlas-popup atlas-legend');this.legend.hidden=true;
    // Layers lead the panel. Each row's mark is the legend entry for what it switches,
    // so the panel stays the one shared key outside the plate.
    this.layerList=el('div','atlas-layers');this.layerList.setAttribute('role','group');this.layerList.setAttribute('aria-label','当前镜头的图层');
    this.legend.append(el('h2','','图层'),this.layerList,el('h2','atlas-legend-title','图例'));
    this.swatches=el('div','atlas-swatches');this.legend.append(this.swatches);
    const G=PanoramaGuide,keys=el('div','atlas-keys'),sections={};
    // The legend is the index of the concepts every tip and guide label reads.
    for(const id of ['tiers','dot','type','edge','arc','paradigm','field','track','author','state','controller','card','callout','lock']){
      const c=G.concepts[id],group=el('section','atlas-key-concept'),h=el('h3');
      h.append(G.icon(id),G.term(id));group.append(h,G.render(el('p'),c.text));keys.append(group);sections[id]=group;
      if(id==='type'||id==='edge')group.append(G.specimens(id));
    }
    const states=el('div','atlas-key-states');
    for(const [key,label] of Object.entries(PanoramaModel.stateNames)){
      const item=G.trigger(el('span','atlas-key-role pdx-term',label),'state'),dot=el('i','near-dot '+key);
      item.dataset.status=key;
      dot.style.background=key==='steady'?'var(--atlas-neutral)':'var(--near-'+key+')';item.prepend(dot);states.append(item);
    }
    sections.state.append(states);
    const roleRow=el('div','atlas-key-states');sections.author.append(roleRow);
    for(const role of d.role_deck||[]){
      const label=el('span','atlas-key-role',role.name);label.prepend(PanoramaEditorial.roles([role.name],[role]));roleRow.append(label);
      if(this.live)this.review.roleSource(label,role.name);
    }
    keys.prepend(el('p','atlas-key-hint','悬停带虚下划线的词看解释；提示底边细线走满或按中键即可稳住，继续往里看。'));
    this.legend.append(keys,button('关闭图层与图例',()=>this.toggle(this.legend,this.legendBtn)));
    this.updateSwatches();
    this.results=el('div','atlas-results');this.results.hidden=true;this.results.setAttribute('aria-label','匹配节点');
    this.details=el('aside','atlas-detail');this.details.hidden=true;this.details.inert=true;this.details.setAttribute('aria-label','节点详情');
    const detailHead=el('div','atlas-detail-head');
    this.detailKind=el('small');const close=button('×',()=>this.graph.focus(null),'iconbtn');
    close.setAttribute('aria-label','退出聚焦');detailHead.append(this.detailKind,close);
    this.detailTitle=el('h2');this.detailSubtitle=el('p','atlas-subtitle');this.detailSummary=el('p','atlas-excerpt');
    this.detailLinks=el('div');this.attributes=el('dl','atlas-attributes');
    this.attributeValues=['类型','研究大类','细分领域','进度','合作深度','七日动态','作者处理','更新时间','研究范式','作者角色','取向'].map(label=>{
      const value=el('dd','',U);this.attributes.append(el('dt','',label),value);return value;
    });
    this.detailBody=el('div','atlas-detail-body');
    this.details.append(detailHead,this.detailTitle,this.detailSubtitle,this.detailSummary,this.detailLinks,this.attributes,this.detailBody);
    const dock=el('div','atlas-dock');
    this.trayBtn=button('',()=>{
      if(this.graph.trayOpen&&this.trayList.hidden)this.updateCounts();
      else this.graph.setTrayOpen(!this.graph.trayOpen);
    },'atlas-unfiled');
    this.trayList=el('div','atlas-tray-list');this.trayList.id='plate-unfiled';this.trayList.hidden=true;
    this.trayBtn.setAttribute('aria-controls',this.trayList.id);
    const tray=el('div','atlas-tray');tray.append(this.trayBtn,this.trayList);
    this.selectionBar=el('div','atlas-selection');this.selectionBar.hidden=true;
    const zoom=el('div','atlas-zoom');this.zoomValue=button('',()=>this.graph.fit(true));this.zoomValue.title='适配画布';
    this.zoomValue.setAttribute('aria-label','适配全图');
    const minus=button('−',()=>this.graph.zoom(1/1.35)),plus=button('+',()=>this.graph.zoom(1.35));
    minus.setAttribute('aria-label','缩小');plus.setAttribute('aria-label','放大');
    zoom.append(minus,this.zoomValue,plus);this.utilities=el('div','atlas-utilities');
    this.motionBtn=button('动效',()=>this.toggle(this.motionPanel,this.motionBtn),'btn atlas-motion-button');
    this.motionBtn.setAttribute('aria-expanded','false');
    this.utilities.append(this.filterBtn,this.motionBtn,button('今日工作',()=>this.api.drawer('today'),'atlas-work'));
    dock.append(tray,this.legendBtn,this.guideBtn,this.selectionBar,this.utilities,zoom);
    this.motionPanel=el('section','atlas-popup atlas-motion');this.motionPanel.hidden=true;this.motionPanel.setAttribute('aria-label','动效实验台');
    this.frame.append(this.editorial.layer,this.filters,this.legend,this.details,this.motionPanel);
    this.toolbar.append(this.results);
    const map=el('div','atlas-map');map.append(this.toolbar,this.frame,dock);
    this.root.append(head,map,this.editorial.rail);
    const updateReadout=zoomReadout(this.zoomValue,this.ab.signal);
    let zoomBoundary;
    this.graph=new PanoramaGraph(this.canvas,{...d,activity:this.activity},this.layout,{
      writable:this.live,covered:()=>!!this.api.covered?.(),zoom:(k,min,max)=>{
        updateReadout(k);
        const boundary=k<=min?-1:k>=max?1:0;
        if(min!==undefined&&zoomBoundary!==boundary){
          minus.disabled=boundary<0;plus.disabled=boundary>0;zoomBoundary=boundary;
        }
        if(this.graph&&k!==1&&!this.proofData)this.edgeSources();
        if(this.graph&&k>=2.55)this.loadControllers(this.state);
      },
      measureRail:()=>this.editorial.cacheEndpoints(),
      // A band head toggles one filter value; the filter panel's select follows it.
      filter:(key,value)=>{
        if(this.criteria[key]===value)delete this.criteria[key];else this.criteria[key]=value;
        const s=this.filters.querySelector(`select[data-dimension="${key}"]`);if(s)s.value=this.criteria[key]||'';
        this.search(this.query,false);return this.criteria[key]===value;
      },
      filtered:(key,value)=>this.criteria?.[key]===value,
      focus:n=>{if(n)this.edgeSources();this.showDetails(n);},prefetch:n=>this.prefetch(n),lens:name=>{
        for(const [v,b] of Object.entries(this.lensButtons))b.setAttribute('aria-pressed',String(v===name));
        this.updateCounts();if(this.graph)this.renderLayers();
        if(this.graph&&(name==='controllers'||name==='network'))this.loadControllers(this.state);
        if(this.graph)this.edgeSources();
      },tray:()=>{this.updateCounts();this.editorial.render();},trackDrop:(n,x,y)=>this.editorial.drop(n,x,y),
      selection:ids=>this.selection(ids),pin:(n,p,target)=>this.pin(n,p,target),pins:(nodes,points)=>this.pinGroup(nodes,points),tag:ids=>this.nameAction('tag',ids),
      view:(lens,camera)=>{if(this.live&&lens!=='controllers')this.operation({op:'view',lens,camera});},
      layers:(lens,set)=>{this.renderLayers();if(this.live)this.operation({op:'layers',lens,layers:set});},error:m=>this.api.notify(m),notice:m=>this.api.notify(m)
    });
    this.updateCounts();this.editorial.render();this.buildMotion();this.search(this.query,false);this.renderLayers();
    this.loadControllers(this.state);
    // The fitted overview can render the compact projection immediately.
    // Inspect the original-card provenance once a reader enters the map.
    if(this.graph.lens!=='terrain'||this.graph.camera[2]!==1)this.edgeSources();
    this.canvas.addEventListener('pointerenter',()=>this.edgeSources(),{once:true,signal:this.ab.signal});
    this.detailSizing=new ResizeObserver(()=>{
      // The hidden preloaded detail keeps its layout, so a subsequent focus
      // can reuse this rectangle even if showing the panel does not resize it.
      const rect=this.details.getBoundingClientRect(),canvas=this.canvas.getBoundingClientRect();
      this.graph.detailBox={x:rect.left-canvas.left,y:rect.top-canvas.top,w:rect.width,h:rect.height};
      if(this.graph.focused)this.graph.paint();
    });
    this.detailSizing.observe(this.details);this.detailSizing.observe(this.frame);
    if(this.live)this.review.dropTargets();
    this.guide=new PanoramaGuide.Guide(this);this.graph.guide=this.guide;
    document.addEventListener('pointerdown',e=>{
      if(!this.trayList.hidden&&!e.target.closest('.atlas-tray'))this.trayList.hidden=true;
    },{signal:this.ab.signal});
    if(this.memory.focus&&this.graph.byId.has(this.memory.focus))this.graph.focus(this.graph.byId.get(this.memory.focus));
    document.addEventListener('keydown',e=>{
      if(document.querySelector('dialog[open]')||this.api.covered())return;
      const isText=/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName||'');
      if(e.key==='Escape'){
        if(!this.graph?.controllerFocus&&this.details.hidden&&this.results.hidden&&this.filters.hidden&&this.legend.hidden&&this.motionPanel.hidden&&this.trayList.hidden)return;
        if(!this.trayList.hidden)this.graph.setTrayOpen(false);
        e.stopImmediatePropagation();this.graph.focus(null);this.results.hidden=this.filters.hidden=this.legend.hidden=this.motionPanel.hidden=true;
        for(const b of [this.filterBtn,this.legendBtn,this.motionBtn])b.setAttribute('aria-expanded','false');
        this.canvas.focus();return;
      }
      if(e.key==='Enter'&&document.activeElement?.id==='q'&&!this.results.hidden){e.preventDefault();this.results.querySelector('button')?.click();}
      if(!isText&&!e.ctrlKey&&!e.metaKey&&e.key.toLowerCase()==='t'&&this.live){
        const ids=this.selected.size?[...this.selected]:[this.graph.hovered?.id||this.graph.focused].filter(Boolean);
        if(ids.length&&ids.every(id=>this.graph.byId.has(id))){e.preventDefault();this.nameAction('tag',ids);}
      }
    },{signal:this.ab.signal,capture:true});
  }
  updateCounts(){
    const g=this.graph;if(!g)return;
    if(this.summaryData!==this.data){
      PanoramaEditorial.summary(this.counts,this.data);this.summaryData=this.data;
    }
    this.trayBtn.textContent='未归类 '+g.trayNodes.size;
    this.trayBtn.hidden=!g.trayNodes.size||!['terrain','network'].includes(g.lens);
    this.trayBtn.setAttribute('aria-expanded',String(g.trayOpen));
    this.trayList.hidden=!g.trayOpen||this.trayBtn.hidden;
    if(!this.trayList.hidden){
      this.trayList.replaceChildren(...Array.from(g.trayNodes,id=>{
        const n=g.byId.get(id);return button(n.name,()=>{this.trayList.hidden=true;g.reveal(n);},'atlas-result');
      }));
    }
  }
  renderLayers(){
    // A layer with nothing to switch in this lens stays out of the list.
    const g=this.graph,list=g&&g.lens!=='controllers'?g.layerList().filter(l=>l.count!==0):[];
    if(!list.length){this.layerList.replaceChildren(el('p','atlas-layer-empty','这个视图没有可切换的图层。'));return;}
    const rows=list.map(l=>{
      const row=el('label','atlas-layer'),input=el('input');input.type='checkbox';input.setAttribute('role','switch');
      input.checked=l.on;input.dataset.layer=l.id;input.addEventListener('change',()=>g.setLayer(l.id,input.checked));
      const mark=el('i','atlas-layer-mark');mark.innerHTML=layerMarks[l.id]||'';
      row.append(input,mark,el('span','',l.name));if(l.count!=null)row.append(el('small','',String(l.count)));
      return row;
    });
    this.layerList.replaceChildren(...rows);
  }
  updateSwatches(){
    this.swatches.replaceChildren();
    for(const family of this.data.categories||[]){
      const row=el('div'),dot=el('i');
      dot.style.setProperty('--day',family.color||'var(--atlas-neutral)');
      dot.style.setProperty('--night',family.nightColor||'var(--atlas-neutral)');
      const emblem=PanoramaIcons.svg('field-'+family.id);
      if(emblem){dot.className='atlas-field-emblem';dot.innerHTML=emblem;}
      row.append(dot,el('span','',family.name));this.swatches.append(row);
    }
  }
  loadControllers(s,retry=0,refresh=false){
    // Keep initial controller data lazy. Revalidate a pending numeric snapshot
    // on subsequent refreshes or when there is no cached geometry at all.
    const key=s.generated_at||s.panorama.captured_at;
    const pending=this.activity?.pending&&(!this.activity.at||refresh);
    if(s.panorama.controllers&&!pending&&!retry){
      this.graph.portraits=PanoramaModel.portraits(s.panorama);
      this.controllerStamp=key;this.controllerData=s.panorama.controllers;return;
    }
    const online=(s.mode||this.state.mode)==='live'&&/^https?:$/.test(location.protocol);
    if(!online||!retry&&(this.controllerStamp===key||!pending&&this.graph.lens!=='controllers'&&this.graph.lens!=='network'&&this.graph.camera[2]<2.55))return;
    this.controllerStamp=key;
    const graph=this.graph;
    const request=PanoramaModel.readControllers(this.ab.signal).then(data=>{
      if(this.ab.signal.aborted||this.controllerStamp!==key||key!==(this.state.generated_at||this.state.panorama.captured_at))return;
      if(data.activity&&(!this.activity||data.activity.at>=this.activity.at)){
        this.activity=data.activity;
        PanoramaModel.setActivity(graph,this.activity,this.activityDays);
      }
      graph.portraits=data.portraits;
      this.controllerData=data.controllers;
      if(this.controllerData)this.graph.setControllers(this.controllerData);
      if(data.activity?.pending&&retry<3)setTimeout(()=>{
        if(!this.ab.signal.aborted&&this.controllerStamp===key)this.loadControllers(s,retry+1);
      },1000*(retry+1));
    }).catch(()=>{if(this.controllerStamp===key)this.controllerStamp=null;}).finally(()=>{
      if(graph.controllerRequest===request){graph.controllerRequest=null;graph.paint();}
    });
    graph.controllerRequest=request;
  }
  async update(s,requestRevision){
    // A locally queued mutation wins over a late GET initiated before the write.
    await this.chain;if(this.ab.signal.aborted)return;
    const revised=requestRevision===this.layout.revision&&s.layout&&s.layout.revision!==this.layout.revision;
    if(requestRevision===this.layout.revision&&s.layout){
      this.layout=s.layout;this.graph.layout=s.layout;
    }
    this.state={...this.state,...s,layout:this.layout};
    const {data,activity}=projection(s.panorama);
    if(activity&&(!this.activity||activity.at>=this.activity.at)){
      this.activity=activity;PanoramaModel.setActivity(this.graph,activity,this.activityDays);
    }
    this.loadControllers(s,0,this.projectionSeen);
    this.projectionSeen=true;
    if(revised&&s.layout.motion)this.changeMotion(s.layout.motion,false,false);
    if(JSON.stringify(this.data)===JSON.stringify(data)){
      this.data=data;this.graph.data=data;
      if(revised){this.editorial.render();this.graph.setLens(this.layout.lens||'terrain',false);if(!this.filters.hidden)this.populateFilters();this.search(this.query,!this.results.hidden);}
      return;
    }
    this.data=data;this.detailCache.clear();this.prepared=null;this.graph.update({...this.data,activity:this.activity});
    if(this.activityDays!==7)PanoramaModel.setActivity(this.graph,this.activity,this.activityDays);
    if(!s.panorama.controllers&&this.controllerData)this.graph.setControllers(this.controllerData);
    if(this.proofData)this.edgeSources();
    this.updateCounts();this.editorial.render();this.updateSwatches();this.lensButtons.semantic.hidden=!Object.keys(data.semantic).length;this.renderLayers();
    if(!this.filters.hidden)this.populateFilters();else this.filters.replaceChildren();
    this.search(this.query,!this.results.hidden);
  }
  buildMotion(){
    const panel=this.motionPanel,switches=el('div','atlas-presets'),head=el('div','atlas-motion-head');
    head.append(el('h2','','动效实验台'),button('关闭',()=>this.toggle(panel,this.motionBtn),'atlas-panel-close'));
    panel.append(head,switches);this.presets={};this.sliders={};
    for(const [key,name] of [['quiet','安静'],['lively','灵动'],['bold','大胆']]){
      const b=button(name,()=>this.changeMotion({preset:key,...panoramaMotionPresets[key]},true,true),'atlas-preset');
      b.dataset.preset=key;this.presets[key]=b;switches.append(b);
    }
    for(const [key,label,min,max,step,unit] of [
      ['velocityDecay','速度衰减',.1,.85,.01,''],['linkStrength','连线弹力',.02,.60,.01,''],
      ['repulsion','节点斥力',4,140,1,''],['opening','开场',.15,1.8,.01,' s']
    ]){
      const row=el('label','atlas-control'),input=el('input'),value=el('output');
      input.type='range';input.min=min;input.max=max;input.step=step;input.dataset.parameter=key;
      input.oninput=()=>this.changeMotion({...this.graph.motion,[key]:Number(input.value)},false,false);
      input.onchange=()=>this.changeMotion({...this.graph.motion,[key]:Number(input.value)},true,false);
      row.append(el('span','',label),input,value);panel.append(row);this.sliders[key]={input,value,unit};
    }
    this.motionReplay=button('重播开场',()=>this.graph.replay(),'btn atlas-replay');panel.append(this.motionReplay);
    // Design value: Reuse the existing motion presets for the week/month switch.
    const period=el('div','atlas-presets'),row=el('div','atlas-motion-head');
    period.setAttribute('role','group');period.setAttribute('aria-label','近期交互密度');
    this.activityDays=7;
    for(const [days,title] of [[7,'周'],[30,'月']]){
      const b=button(title,()=>{
        if(this.activityDays===days)return;
        this.activityDays=days;
        for(const child of period.children)child.setAttribute('aria-pressed',String(child===b));
        PanoramaModel.setActivity(this.graph,null,days);
      },'atlas-preset atlas-lens');
      b.dataset.activityDays=days;b.setAttribute('aria-pressed',String(days===this.activityDays));period.append(b);
    }
    row.append(el('span','','近期交互密度'),period);panel.append(row);
    this.changeMotion(this.graph.motion,false,false);
  }
  changeMotion(m,save,preview){
    this.graph.setMotion(m,preview);
    for(const [key,b] of Object.entries(this.presets))b.setAttribute('aria-pressed',String(m.preset===key));
    for(const [key,{input,value,unit}] of Object.entries(this.sliders)){const v=this.graph.motion[key];input.value=v;value.textContent=Number(v.toFixed(2))+unit;}
    if(save&&this.live)this.operation({op:'motion',motion:{...m}});
  }
  toggle(panel,b){
    this.guide?.tips.retire(this.legend);
    const show=panel.hidden;this.filters.hidden=this.legend.hidden=this.results.hidden=this.motionPanel.hidden=true;
    if(show&&panel===this.filters&&!panel.childElementCount)this.populateFilters();
    for(const control of [this.filterBtn,this.legendBtn,this.motionBtn])control.setAttribute('aria-expanded','false');
    panel.hidden=!show;b.setAttribute('aria-expanded',String(show));
  }
  peers(n){return [...this.graph.adj.get(n.id)].map(id=>this.graph.byId.get(id));}
  values(n,k){
    if(k==='category')return n.cats.length?n.cats:[U];
    if(k==='domain')return n.domains.length?n.domains:[U];
    if(k==='type')return [n.kind==='topic'?n.type:kinds[n.kind]];
    // People and units carry 待核 as a placeholder stage, not a stage of work.
    if(k==='stage')return n.kind==='topic'?[n.stage]:[];
    // 横向 is the subset of 跨领域 topics done with an outside partner.
    if(k==='reach')return n.kind==='topic'?[n.cross?'跨领域':'领域内',...(n.commission?['横向']:[])]:[];
    if(k==='author')return [n.author===true?'需要处理':n.author===false?'无待办':U];
    if(k==='tag')return this.layout.tags[n.id]||[];
    const peers=this.peers(n);return [n,...peers].filter(p=>p.kind===k).map(p=>p.name);
  }
  populateFilters(){
    this.filters.replaceChildren();this.filters.append(el('h2','','筛选'));
    for(const [key,title] of Object.entries(labels)){
      const label=el('label','field');label.append(el('span','',title));const s=el('select');s.dataset.dimension=key;
      const values=[...new Set(this.graph.nodes.flatMap(n=>this.values(n,key)))].sort((a,b)=>a.localeCompare(b,'zh'));
      s.append(option('全部',''));for(const v of values)s.append(option(v,v));
      s.value=this.criteria[key]||'';s.onchange=()=>{this.criteria[key]=s.value;this.search(this.query,false);};label.append(s);this.filters.append(label);
    }
    this.filters.append(button('清除筛选',()=>{this.criteria={};this.populateFilters();this.search(this.query,false);}),
      button('关闭筛选',()=>this.toggle(this.filters,this.filterBtn)));
  }
  search(query,show=true){
    this.query=query.trim();this.memory.query=this.query;this.memory.criteria=this.criteria;
    const words=this.query.toLowerCase().split(/\s+/).filter(Boolean),fields=Object.entries(this.criteria).filter(([,v])=>v);
    if(!words.length&&!fields.length){this.graph.filter(null);this.filterBtn.textContent='筛选';this.results.hidden=true;this.results.replaceChildren();return;}
    const matches=this.graph.nodes.filter(n=>{
      const text=[n.name,n.title,n.summary,...n.domains,...n.cats,n.stage,n.type,...this.layout.tags[n.id]||[],...this.peers(n).map(p=>p.name)].join(' ').toLowerCase();
      return words.every(s=>text.includes(s))&&fields.every(([k,v])=>this.values(n,k).includes(v));
    }).sort((a,b)=>Number(b.name.toLowerCase().includes(this.query.toLowerCase()))-Number(a.name.toLowerCase().includes(this.query.toLowerCase()))||a.name.localeCompare(b.name,'zh'));
    this.graph.filter(words.length||fields.length?new Set(matches.map(n=>n.id)):null);
    this.filterBtn.textContent=fields.length?'筛选 · '+fields.length:'筛选';
    this.results.hidden=!show||!words.length;this.results.replaceChildren();
    if(!this.results.hidden){
      this.results.append(el('span','atlas-counts',matches.length+' 个匹配节点'));
      for(const n of matches)this.results.append(button(n.name+' · '+kinds[n.kind],()=>{
        this.api.clearSearch();this.search('',false);this.canvas.focus();this.graph.reveal(n);
      },'atlas-result'));
    }
  }
  selection(ids){
    this.selected=ids;this.selectionBar.hidden=!ids.size;
    this.selectionBar.replaceChildren(el('span','',ids.size+' 项'));
    if(this.live)this.selectionBar.append(button('加标签',()=>this.nameAction('tag',[...ids])),button('成组',()=>this.nameAction('group',[...ids])));
  }
  async post(payload){
    const response=await fetch('/api/panorama',{method:'POST',credentials:'same-origin',headers:{
      'Content-Type':'application/json','X-Cockpit-Token':this.state.token},body:JSON.stringify(payload)});
    const data=await response.json();if(!response.ok||!data.ok)throw Error(data.error||'全景写入失败');return data;
  }
  operation(body){
    if(!this.live)return Promise.resolve(false);
    const lens=body.lens||this.graph.lens,writes=this.writes,intent={revision:this.layout.revision};
    writes.waiting.add(intent);
    const run=writes.pending.then(async()=>{
      const before=intent.revision,data=await this.post({action:'layout',lens,...body,revision:before});
      // Only advance an expected revision through a successful write made by
      // this page. A different tab's change still receives a genuine 409.
      for(const queued of writes.waiting)if(queued.revision===before)queued.revision=data.layout.revision;
      for(const atlas of new Set([this,writes.owner]))if(atlas&&atlas.layout.revision===before){
        const old=atlas.layout;
        atlas.layout=data.layout;atlas.graph.layout=data.layout;
        if(['track','dismiss'].includes(body.op)||JSON.stringify(old.tracks)!==JSON.stringify(data.layout.tracks)||
           JSON.stringify(old.closed_annotations)!==JSON.stringify(data.layout.closed_annotations))atlas.editorial.render();
        if(atlas.state.layout?.revision===before)atlas.state.layout=data.layout;
      }
      this.api.layoutChanged?.(data.layout,before);
      return true;
    }).catch(err=>{this.api.notify(err.message);return false;}).finally(()=>writes.waiting.delete(intent));
    writes.pending=run;return run;
  }
  async pin(n,point,target){
    if(target)return this.reclassify(n,'category',target);
    const lens=this.graph.lens;
    const ok=await this.operation({op:'pin',ids:[n.id],point,lens});
    if(this.ab.signal.aborted||this.graph.lens!==lens)return ok;
    this.graph.applyPins();
    if(this.graph.focused===n.id)this.showDetails(this.graph.byId.get(n.id));
    return ok;
  }
  async pinGroup(nodes,points){
    const pairs=Object.fromEntries(nodes.map((n,i)=>[n.id,points[i]]));
    const lens=this.graph.lens,ok=await this.operation({op:'pins',points:pairs,lens});
    if(this.ab.signal.aborted||this.graph.lens!==lens)return;
    this.graph.applyPins();
    return ok;
  }
  async nameAction(op,ids){
    if(!this.live||!ids.length)return;
    const text=op==='tag'?'加标签':'手动分组',wrap=el('label','field'),input=el('input');input.required=true;input.maxLength=48;
    wrap.append(el('span','',op==='tag'?'标签名称':'分组名称'),input);
    if(await promptDialog(text,wrap,'保存',input)&&input.value.trim()&&await this.operation({op,ids,name:input.value.trim()})){
      this.populateFilters();this.search(this.query,false);this.graph.paint();if(this.graph.focused)this.showDetails(this.graph.byId.get(this.graph.focused));
    }
  }
  async reclassify(n,dimension,target){
    try{
      const info=await this.detail(n),body={id:n.id,dimension,target,revision:info.node.revision};
      const {preview}=await this.post({action:'preview',...body});const wrap=el('div','atlas-preview');
      const before=dimension==='type'?n.type:n.cats.join('、')||U;
      wrap.append(el('p','',n.name+' · '+(dimension==='type'?'类型':'研究大类')+' '+before+' → '+target),el('p','atlas-path',preview.path),
        el('h3','','原字段'),el('pre','',preview.before),el('h3','','写回后'),el('pre','',preview.after));
      if(await promptDialog('确认写回原记录',wrap,'确认写回')){
        const result=await this.post({action:'classify',...body,confirmed:true});this.api.changed(result.state);return true;
      }
    }catch(e){this.api.notify(e.message);}return false;
  }
  edgeSources(){
    if(!this.live||this.proofData===this.data)return;
    this.proofData=this.data;
    const g=this.graph,cards=new Set();
    for(const e of g.edges){
      if(e.evidence?.path||e.depthPending)continue;
      // Each category or group detail carries the evidence for all its members.
      if(e.relation==='大类'||e.relation==='组内课题'){
        const hubKind=e.relation==='大类'?'category':'group';
        cards.add(e.a.kind===hubKind?e.a:e.b);continue;
      }
      for(const n of [e.a,e.b])if(PanoramaModel.research(n))cards.add(n);
    }
    // Leave input and the near-view state request room in the first hover frame.
    // The same promise still represents every source in this projection.
    const pending=cards.values(),projection=this.data;
    const read=async()=>{
      for(const n of pending){
        if(g.zoomGoal||g.pinch||g.gesture||g.fadeAt!=null)await g.whenIdle();
        if(this.data!==projection||this.ab.signal.aborted)break;
        await this.detail(n).catch(()=>{});
      }
    };
    // A pointer entering the map often immediately starts a wheel or drag.
    // Let it select the gesture before requesting unrelated original cards.
    const afterInput=new Promise(resolve=>requestAnimationFrame(()=>idle(resolve)));
    g.proofReady=afterInput.then(()=>Promise.all(Array.from({length:Math.min(3,cards.size)},read)));
  }
  detail(n){
    if(n.facts&&!this.live)return Promise.resolve({node:n,edges:this.graph.edges.filter(e=>e.a.id===n.id||e.b.id===n.id)});
    if(this.detailCache.has(n.id))return this.detailCache.get(n.id);
    const projection=this.data;
    const request=fetch('/api/panorama/detail?id='+encodeURIComponent(n.id),{credentials:'same-origin',signal:this.ab.signal}).then(async r=>{
      if(!r.ok)throw Error('读取详情失败 · HTTP '+r.status);const data=await r.json();
      if(!data.node)throw Error('详情缺少节点来源');
      if(this.data===projection&&!this.ab.signal.aborted){
        const node=this.graph.byId.get(n.id);
        let changed=false;
        for(const raw of data.edges||[]){
          const e=node?.incident.find(e=>e.a.id===raw.a&&e.b.id===raw.b&&e.relation===raw.relation);
          if(!e||e.depthPending)continue;
          const previous=e.inferred;
          PanoramaModel.classifyEdge(e,data.node,raw.evidence);
          if(e.inferred!==previous)changed=true;
        }
        if(changed){this.graph.scene.bufferStyle=-1;this.graph.paint();}
      }
      return data;
    }).catch(e=>{if(this.detailCache.get(n.id)===request)this.detailCache.delete(n.id);throw e;});
    this.detailCache.set(n.id,request);return request;
  }
  detailHead(n){
    this.prepared=null;const box=this.details;this.attributes.hidden=false;
    const family=this.data.categories?.find(c=>c.name===n.cats[0]);
    box.style.setProperty('--day',family?.color||'var(--atlas-neutral)');
    box.style.setProperty('--night',family?.nightColor||'var(--atlas-neutral)');
    this.detailKind.textContent=kinds[n.kind];this.detailTitle.textContent=n.name;this.detailBody.replaceChildren();
    this.detailLinks.className='';this.detailLinks.replaceChildren();
    this.setDetailText(n);
  }
  prefetch(n){
    if(!this.details.hidden)return;
    const seq=++this.detailSeq;cancelIdle(this.detailIdle);
    // Below the fitted overview a pointer typically passes over tiny nodes while
    // navigating. A click still loads the card directly at every magnification.
    if(!n||this.graph.camera[2]<1||this.graph.zoomGoal||this.isPrepared(n))return;
    const current=()=>seq===this.detailSeq&&!this.ab.signal.aborted&&this.details.hidden&&this.graph.hovered===n&&!this.graph.gesture;
    this.detailIdle=idle(async()=>{
      if(!current())return;
      try{
        const info=await this.detail(n);
        if(current())this.detailIdle=idle(()=>{
          if(current()){this.detailHead(n);this.fillDetail(n,info);}
        });
      }catch{/* A click retries a failed speculative read. */}
    });
  }
  isPrepared(n){
    const p=this.prepared;
    return p?.node===n&&p.lens===this.graph.lens&&p.layout===this.layout;
  }
  fillDetail(n,info){
    this.renderDetails({...n,...info.node},info);
    this.prepared={node:n,lens:this.graph.lens,layout:this.layout};
  }
  async showDetails(n){
    const seq=++this.detailSeq;cancelIdle(this.detailIdle);
    this.memory.focus=n?.id||'';this.details.hidden=!n;this.details.inert=!n;
    if(!n)return;
    if(this.isPrepared(n)){
      const deliveries=this.detailBody.querySelector('.atlas-deliveries');if(deliveries)deliveries.open=true;
      return;
    }
    this.prepared=null;this.detailHead(n);
    if(n.layoutRow){
      this.detailKind.textContent='当前主线 · 布局分组';this.detailSummary.textContent='空组';this.detailSummary.hidden=false;
      this.attributes.hidden=true;return;
    }
    this.attributes.hidden=false;
    const current=()=>seq===this.detailSeq&&!this.ab.signal.aborted;
    try{
      const info=await this.detail(n);
      if(current())this.detailIdle=idle(()=>{if(current())this.fillDetail(n,info);});
    }catch(e){if(current())this.detailBody.append(el('p','atlas-excerpt',e.message),button('重试',()=>this.showDetails(n)));}
  }
  setDetailText(n){
    const subtitle=n.title!==n.name?n.title:'';
    for(const [element,text] of [[this.detailSubtitle,subtitle],[this.detailSummary,n.summary]]){
      if(element.textContent!==(text||''))element.textContent=text||'';
      element.hidden=!text;
    }
    const values=[n.kind==='topic'?n.type:kinds[n.kind],n.cats.join('、')||U,n.domains.join('、')||U,
      n.stage,n.depth,n.active===true?'有变动':n.active===false?'无逐题变动记录':U,n.author?'需要处理':U,n.updated?.slice(0,10)||U,
      n.paradigm?.length?n.paradigm.join('、')+'（已确认）':n.paradigm_suggestion?
        n.paradigm_suggestion.value+'（建议 · '+n.paradigm_suggestion.confidence+'置信度）':'未设置',
      (n.author_roles||[]).join('、'),n.cross?(n.commission?'跨领域 · 横向':'跨领域'):'领域内'];
    for(const i of [8,9,10]){
      const hidden=n.kind!=='topic'||i===9&&!values[i];
      this.attributeValues[i].hidden=hidden;this.attributeValues[i].previousElementSibling.hidden=hidden;
    }
    values.forEach((value,i)=>{if(this.attributeValues[i].textContent!==value)this.attributeValues[i].textContent=value;});
  }
  renderDetails(n,info){
    const box=document.createDocumentFragment();
    this.setDetailText(n);
    const refs=document.createDocumentFragment();
    const peers=this.peers(n).filter(p=>p.kind==='topic');
    for(const [k,v] of [['original','原文'],['gallery','图集'],['history','历史']]){
      const linked=!n.links[k]&&k!=='original'?peers.filter(p=>(info.relatedLinks?.[p.id]||p.links)?.[k]):[];
      if(linked.length){
        const choose=el('details','atlas-linked');choose.append(el('summary','',v));
        choose.addEventListener('toggle',()=>{
          if(!choose.open||choose.childElementCount>1)return;
          const items=document.createDocumentFragment();
          for(const peer of linked)items.append(anchor(peer.name,(info.relatedLinks?.[peer.id]||peer.links)[k]));
          choose.append(items);
        });
        refs.append(choose);
      }else{
        const a=anchor(v,n.links[k]);a.dataset.link=k;refs.append(a);
      }
    }
    this.detailLinks.replaceChildren(refs);this.detailLinks.className='atlas-links';
    if(n.kind==='topic'&&this.live)this.review.details(box,n);
    const tags=this.layout.tags[n.id]||[];if(tags.length)box.append(el('p','atlas-counts','标签 · '+tags.join('、')));
    const profile=this.profile(n);if(profile)box.append(profile);
    const relations=(info.edges||[]).map(e=>({...e,a:typeof e.a==='string'?this.graph.byId.get(e.a):e.a,b:typeof e.b==='string'?this.graph.byId.get(e.b):e.b})).filter(e=>e.a&&e.b);
    box.append(el('h3','','直接关系 · '+relations.length));
    for(const e of relations){
      const other=e.a.id===n.id?e.b:e.a;const row=el('div','atlas-relation');
      let relation=e.relation;
      if(PanoramaModel.isCollaboration(e)){
        if(e.depth&&e.depth!==U)relation=e.depth;
        else if(relation==='合作')relation='合作 · 深度待核';
      }
      const desc=other.kind==='topic'?relation+' · '+other.stage:relation;
      row.append(button(other.name,()=>this.graph.reveal(other),'atlas-peer'),el('small','',desc),anchor('来源',e.evidence?.url));
      if(e.evidence)row.lastChild.title=e.evidence.path+(e.evidence.line?' L'+e.evidence.line:'')+' · '+e.evidence.at;box.append(row);
    }
    const evidence=el('details','atlas-evidence');evidence.append(el('summary','','属性来源'));
    evidence.addEventListener('toggle',()=>{
      if(!evidence.open||evidence.childElementCount>1)return;
      const content=document.createDocumentFragment();
      for(const [key,refs] of Object.entries(n.facts||{})){
        content.append(el('h4','',key));for(const r of refs){
          const l=anchor(r.path+(r.line?' · L'+r.line:''),r.url);content.append(l,el('small','','采集 '+r.at));
          if(r.category||r.tier||r.rule)content.append(el('p','',[r.category,r.tier,r.rule].filter(Boolean).join(' · ')));
          if(r.quote)content.append(el('p','',r.quote));
        }
      }
      evidence.append(content);
    });
    box.append(evidence);
    if(this.live){
      const edits=el('div','atlas-edits');edits.append(button('加标签',()=>this.nameAction('tag',[n.id])));
      if(this.graph.lens!=='controllers'&&!(this.graph.lens==='terrain'&&this.graph.trayNodes.has(n.id))){
        const fixed=!!this.layout.positions?.[this.graph.lens]?.[n.id];
        edits.append(button(fixed?'解除固定':'固定位置',()=>{
          const current=this.graph.byId.get(n.id);
          if(current)this.pin(current,fixed?null:this.graph.canonical(current),null);
        }));
      }
      if(n.editable){const s=el('select');s.setAttribute('aria-label','更改类型');s.append(option('更改类型…',''));
        for(const t of ['深度课题','合作课题','学生指导','零散想法'])s.append(option(t,t));
        s.onchange=()=>{const t=s.value;s.value='';if(t&&t!==n.type)this.reclassify(n,'type',t);};edits.append(s);}
      box.append(edits);
    }
    this.detailBody.replaceChildren(box);
  }
  // Collaborator card from Resources/People/合作者: photo, unit, relation and
  // the public pages it records. Absent fields simply do not render.
  profile(n){
    const p=n.profile;if(!p||!['person','institution'].includes(n.kind))return null;
    const card=el('div','atlas-profile'+(p.emphasis?' is-friend':''));
    if(n.links.avatar){const img=el('img');img.src=n.links.avatar;img.alt='';img.loading='lazy';img.decoding='async';card.append(img);}
    const text=el('div');
    const line=[p.affiliation,p.anonymous?'匿名合作方':'',p.relation].filter(Boolean);
    if(line.length)text.append(el('p','atlas-profile-line',line.join(' · ')));
    const links=el('p','atlas-profile-links');
    for(const [k,v] of [['homepage','主页'],['scholar','Scholar'],['orcid','ORCID'],['card','档案']])if(p[k])links.append(anchor(v,p[k]));
    if(links.childElementCount)text.append(links);
    card.append(text);return card;
  }
  destroy(){this.detailSizing.disconnect();this.review.destroy();this.editorial.destroy();this.ab.abort();cancelIdle(this.detailIdle);this.graph.destroy();if(this.writes.owner===this)this.writes.owner=null;}
};
})();
