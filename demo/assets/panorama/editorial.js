/* The editorial rail owns layout metadata. The scene owns all camera coordinates. */
(() => {
'use strict';
const stageColors=['#a4ad92','#77939a','#375e68','#a24936','#af905c','#c9c7b8'];
function el(tag,cls,text){
  const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;
}
function action(label,fn,cls){
  const b=el('button',cls,label);b.type='button';b.addEventListener('click',fn);return b;
}
const shortName=n=>({'ef3f900a2bae77':'MM','280f190addaca7':'环境反馈'})[n.id]||n.name;
function roles(names,deck){
  const bar=el('span','atlas-rolebar');
  for(const role of deck.filter(r=>names?.includes(r.name))){
    const mark=el('i');mark.style.backgroundColor=role.color;mark.title=role.name;mark.setAttribute('aria-label',role.name);bar.append(mark);
  }
  return bar;
}
function summary(container,data){
  const topics=data.nodes.filter(n=>n.kind==='topic');
  const total=el('div','atlas-total');total.append(el('b','',topics.length),el('span','','个课题'));
  const distribution=el('div','atlas-distribution'),bar=el('div','atlas-stagebar'),key=el('div','atlas-stagekey');
  for(const [i,name] of PanoramaModel.stages.entries()){
    const count=topics.filter(n=>n.stage===name).length,mark=el('i'),label=el('span','',name);
    mark.style.flexGrow=count;mark.style.backgroundColor=label.style.borderColor=stageColors[i];
    label.append(el('b','',count));bar.append(mark);key.append(label);
  }
  distribution.append(bar,key);container.replaceChildren(total,distribution);
}
class Editorial {
  constructor(atlas){
    this.a=atlas;this.rail=el('aside','atlas-rail');this.rail.setAttribute('aria-label','当前主线与兴趣停泊区');
    const title=el('div','atlas-rail-title'),heading=el('h2','','当前主线');
    this.toggle=action('当前主线',()=>this.drawer(this.toggle.getAttribute('aria-expanded')!=='true'),'atlas-rail-toggle');
    this.toggle.setAttribute('aria-expanded','false');title.append(heading,this.toggle);
    this.focus=el('div','atlas-tracks');this.focus.dataset.track='focus';
    this.park=el('div','atlas-parking');this.park.dataset.track='park';
    this.park.append(el('h3','','兴趣停泊区'));this.parkList=el('div');this.park.append(this.parkList);
    this.rail.append(title,this.focus,this.park);
    this.layer=el('div','atlas-callouts');this.items=[];
    this.rail.addEventListener('dragstart',e=>{
      const row=e.target.closest('[data-row]');if(!row||!atlas.live)return;
      e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-atlas-row',row.dataset.row);
    });
    this.rail.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('application/x-atlas-row'))e.preventDefault();});
    this.rail.addEventListener('drop',e=>{
      const key=e.dataTransfer.getData('application/x-atlas-row');if(!key)return;e.preventDefault();
      this.move({key},e.target,e.clientY);
    });
    this.rail.addEventListener('pointerdown',e=>{
      const handle=e.target.closest('.atlas-ordinal');if(!handle||!atlas.live||e.pointerType==='mouse')return;
      this.touchRow=handle.closest('[data-row]').dataset.row;handle.setPointerCapture(e.pointerId);
    });
    this.rail.addEventListener('pointerup',e=>{
      if(!this.touchRow)return;const key=this.touchRow;this.touchRow=null;
      this.move({key},document.elementFromPoint(e.clientX,e.clientY),e.clientY);
    });
    this.rail.addEventListener('pointercancel',()=>{this.touchRow=null;});
    this.observer=new ResizeObserver(()=>this.cacheEndpoints());
    this.observer.observe(this.rail);this.observer.observe(this.focus);
    this.focus.addEventListener('scroll',()=>this.cacheEndpoints(),{passive:true});
  }
  drawer(open){
    if(this.rail.classList.contains('is-open')===open)return;
    this.rail.classList.toggle('is-open',open);this.toggle.setAttribute('aria-expanded',String(open));this.a.graph.resize();
  }
  move(source,target,y){
    const list=target?.closest('[data-track]')||(this.rail.contains(target)?this.focus:null);
    if(!list)return false;
    const row=target.closest('[data-row]');let before=row?.dataset.row||null;
    if(row){const r=row.getBoundingClientRect();if(y>r.top+r.height/2)before=row.nextElementSibling?.dataset.row||null;}
    this.a.operation({op:'track',track:list.dataset.track,before,...source});return true;
  }
  drop(n,x,y){
    const bounds=this.railBounds;
    if(!bounds||x<bounds.left||y<bounds.top||x>bounds.right||y>bounds.bottom)return false;
    const hit=document.elementFromPoint(x,y);
    return this.a.graph.byId.has(n.id)&&this.rail.contains(hit)&&this.move({id:n.id},hit,y);
  }
  cacheEndpoints(){
    const g=this.a.graph;if(!g)return;
    if(g.zoomGoal||g.gesture||g.pinch){g.railMeasurePending=true;return;}
    const frame=this.a.canvas.getBoundingClientRect(),rail=this.rail.getBoundingClientRect(),list=this.focus.getBoundingClientRect();
    this.railBounds=rail;
    const lines=[];
    if(rail.left>=frame.right-2)for(const row of this.focus.children){
      const box=row.getBoundingClientRect(),mid=box.y+box.height/2;
      if(mid>=list.top&&mid<=list.bottom)for(const id of row.memberIds)lines.push({id,y:mid-frame.top});
    }
    g.railLines=lines;g.paint();
  }
  row(spec,kind,index){
    const a=this.a,row=el('div',kind==='focus'?'atlas-track':'atlas-park-row');
    const nodes=spec.ids.map(id=>a.graph.byId.get(id)).filter(Boolean),deck=a.data.role_deck||[];
    row.dataset.row=spec.key;row.memberIds=spec.kind==='group'&&nodes.length===0?['layout-'+spec.key]:nodes.map(n=>n.id);row.draggable=a.live;
    const go=n=>{this.drawer(false);a.graph.reveal(n);};
    const ordinal=el('span','atlas-ordinal',kind==='focus'?String(index+1).padStart(2,'0'):'○');
    const name=action(spec.title,()=>{if(nodes[0])go(nodes[0]);else if(spec.kind==='group'){this.drawer(false);a.graph.revealGroup();}},'atlas-track-name');name.disabled=!nodes.length&&spec.kind!=='group';name.title=spec.title;
    row.append(ordinal,name);
    const info=el('div','atlas-track-info');
    if(!nodes.length)info.append(el('span','',spec.kind==='group'?'空组':'待匹配'));
    else{
      for(const n of nodes){
        const member=el('span','atlas-member');member.dataset.member=n.id;
        const text=nodes.length>1?shortName(n)+' · '+n.stage:n.stage;
        if(kind==='focus'){
          if(nodes.length===1)row.append(el('span','atlas-track-stage',text));
          else member.append(action(text,()=>go(n),'stage-button'));
        }
        if(n.author===true){const dot=el('i','atlas-author');dot.title='待作者处理';member.append(dot);}
        member.append(roles(n.author_roles,deck));
        if(a.live&&n.kind==='topic')a.review.rail(member,n);
        else if(kind==='focus'&&n.kind==='topic'&&!n.paradigm?.length)member.append(el('span','','待确认'));
        info.append(member);
      }
    }
    if(info.childNodes.length)row.append(info);
    return row;
  }
  render(){
    const a=this.a,g=a.graph;if(!g)return;
    const tracks=a.layout.tracks||{focus:[],park:[]},closed=a.layout.closed_annotations||[];
    g.parkIds=new Set(tracks.park.flatMap(r=>r.ids));
    this.focus.replaceChildren(...tracks.focus.map((r,i)=>this.row(r,'focus',i)));
    this.parkList.replaceChildren(...tracks.park.map((r,i)=>this.row(r,'park',i)));
    const priorities=new Map(tracks.focus.flatMap(r=>r.ids).map((id,i)=>[id,i]));
    g.trackIds=new Set(Array.from(this.focus.children).flatMap(r=>r.memberIds));
    g.railEmphasis=new Map([...g.trackIds].map(id=>{
      const value=Number(id===g.hovered?.id||id===g.focused);
      return [id,{from:value,to:value,value}];
    }));
    const ordered=g.nodes.filter(n=>n.kind==='topic'&&!closed.includes(n.id)&&
      (priorities.has(n.id)&&n.author===true||n.active===true||n.cats.length>1));
    const rank=n=>priorities.has(n.id)&&n.author===true?0:n.cats.length>1?1:n.author===true?2:priorities.has(n.id)?3:4;
    ordered.sort((a,b)=>rank(a)-rank(b)||(priorities.get(a.id)??Infinity)-(priorities.get(b.id)??Infinity)||
      (b.updated||'').localeCompare(a.updated||'')||a.id.localeCompare(b.id));
    const items=[];
    for(const n of ordered.filter(n=>!n.tray||g.trayOpen).slice(0,5)){
      const box=el('div','atlas-callout'),text=n.author===true?n.stage+' · 待作者处理':n.cats.length>1?n.cats.length+' 个领域交叉':'七日内有变动';
      const title=action(shortName(n),()=>g.reveal(n),'atlas-callout-name');title.title=n.name;
      const note=el('span','',text);box.append(title,note);
      if(a.live){const close=action('×',()=>a.operation({op:'dismiss',id:n.id}),'atlas-callout-close');close.setAttribute('aria-label','关闭'+n.name+'注释');box.append(close);}
      const color=a.data.categories?.find(d=>d.name===n.cats[0]);if(color){box.style.setProperty('--day',color.color);box.style.setProperty('--night',color.nightColor);}
      box.hidden=true;items.push({node:n,box,title:shortName(n),text});
    }
    this.layer.replaceChildren(...items.map(i=>i.box));g.callouts=this.items=items;
    g.labelVersion++;g.paint();
    this.cacheEndpoints();
  }
  destroy(){this.observer.disconnect();}
}
window.PanoramaEditorial={Editorial,summary,roles,shortName};
})();
/* Concepts, nested tips and the question-mark guide. One entry per mark on the map:
   the legend, the guide's labels and every tip read the same text. */
(() => {
'use strict';
const {tip:OPEN_MS,lock:LOCK_MS,grace:GRACE,hold:HOLD}=PanoramaModel.motion,MAX_DEPTH=3;
const now=()=>performance.now();
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
const svg=body=>'<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4">'+body+'</svg>';
// Text uses {id|words} for a term that opens its own tip.
const concepts={
  tiers:{name:'缩放层级',icon:svg('<circle cx="8.5" cy="8.5" r="5"/><path d="M12.3 12.3 17 17M6.5 8.5h4M8.5 6.5v4"/>'),
    text:'1× 看{field|领域徽记}。1.65× 起显示{paradigm|研究范式}、双领域配色和{type|课题种类}。2.55× 起圆点换成{state|近景状态}色。4.6× 起按空间展开{card|课题卡片}，卡片、头像和课题组加金属框。',
    related:['dot','card']},
  dot:{name:'课题圆点',icon:svg('<circle cx="5" cy="10" r="3.6" fill="currentColor" stroke="none"/><circle cx="12" cy="10" r="2.3" fill="currentColor" stroke="none"/><circle cx="17" cy="10" r="1.3" fill="currentColor" stroke="none"/>'),
    text:'课题圆点的墨色表示它所属的{field|领域}，近景改用{state|状态}色。点径表示近期交互密度。你的发言权重最高，越近的互动影响越大。可在动效中切换周或月。点外的弧是{arc|进度外弧}。',
    related:['arc','paradigm','state']},
  arc:{name:'进度外弧',icon:svg('<circle cx="10" cy="10" r="3.2" fill="currentColor" stroke="none"/><path d="M10 3.2A6.8 6.8 0 0 1 16.5 12.1" stroke-width="1.8" stroke-linecap="round"/>'),
    text:'从正上方顺时针画，每推进一个{stage|阶段}多画 ⅕ 圈，满圈为投稿或完成。卡片顶部的细条与它同步。',
    related:['stage','dot']},
  stage:{name:'阶段',icon:svg('<path d="M2 10h3M6.5 10h3M11 10h3" stroke-width="2.4"/><path d="M15.5 10h2.5" stroke-width="2.4" opacity=".35"/>'),
    text:'想法 → 探索 → 主线 → 成稿 → 投稿或完成。阶段不明时记为待核，不画{arc|外弧}。',
    related:['arc','card']},
  paradigm:{name:'研究范式',icon:svg('<circle cx="4.2" cy="10" r="2.6"/><circle cx="10" cy="10" r="2.6" fill="currentColor"/><circle cx="15.8" cy="10" r="2.2" fill="currentColor"/><circle cx="15.8" cy="10" r="3.6" stroke-dasharray="1.3 1"/>'),
    text:'1.65× 起圆点换成范式形状：○ 探索驱动，● 假设驱动，带刻度弧的 ◉ 目标驱动。浅填充表示尚未设置，近景按状态填色；留一道缺口的是系统建议值，等作者确认。菱形 ◇ 是研究组。',
    related:['dot','author']},
  field:{name:'领域色',icon:PanoramaIcons.svg('field-band'),
    text:'领域名旁的圆徽记和底色表示研究大类。1.65× 起，跨领域课题的圆点左右各取一色。{state|近景状态}下外圈仍保留领域色。',
    related:['dot','callout']},
  type:{name:'课题种类',icon:PanoramaIcons.svg('topic-idea'),
    text:'1.65× 起，{dot|圆点}旁有空位就显示原卡标明的种类。待核课题保留原点，{card|近景卡片}优先显示所属领域的徽记。',
    related:['field','paradigm','card']},
  track:{name:'当前主线',icon:svg('<circle cx="10" cy="10" r="3" fill="currentColor" stroke="none"/><circle cx="10" cy="10" r="7" stroke-width="1.8"/>'),
    text:'墨色外环标出当前主线上的课题。主线在右侧轨道栏排序，窄屏从底部打开，点题名可定位，拖动序号或课题可调整顺序。',
    related:['dot','callout']},
  author:{name:'待作者处理',icon:svg('<circle cx="9" cy="11" r="3.6" fill="currentColor" stroke="none"/><circle cx="15" cy="5" r="2.2" fill="var(--atlas-review)" stroke="none"/>'),
    text:'圆点右上方的朱红小点：这个课题有事等你处理。卡片上对应的{state|状态}是“等你处理”。角色条按原卡挂载。',
    related:['state','callout']},
  edge:{name:'合作关系',icon:svg('<path d="M2 6.5h16" stroke-width="1.8"/><path d="M2 13.5h16" stroke-dasharray="3 3" opacity=".6"/>'),
    text:'实线来自原卡的明确陈述或结构事实。较淡的 3/3 虚线表示推断或待核，4/3 虚线表示确认的指导关系。线宽表示合作深度。人员用本机头像，缺图时显示首字母。4.6× 起头像和课题组加金属框。',
    related:['dot','reach']},
  reach:{name:'跨领域与横向',icon:svg('<circle cx="10" cy="10" r="3.2" fill="currentColor" stroke="none"/><circle cx="10" cy="10" r="6.6" stroke-dasharray="2.1 2"/>'),
    text:'外圈一圈短虚线的课题是跨领域课题：由其他领域的真实问题牵引。其中有外部合作方的就是横向课题。{edge|合作网络}里跨领域课题集中在左侧，领域内合作在右侧；筛选里的「取向」可以只看跨领域或横向。',
    related:['edge','dot']},
  state:{name:'近景状态',icon:svg('<circle cx="4" cy="10" r="2.4" fill="var(--near-author)" stroke="none"/><circle cx="8.7" cy="10" r="2.4" fill="var(--near-live)" stroke="none"/><circle cx="13.4" cy="10" r="2.4" fill="var(--near-done)" stroke="none"/><circle cx="18" cy="10" r="1.9" fill="var(--near-stale)" stroke="none"/>'),
    text:'2.55× 起圆点按状态着色：等你处理、推进中、已投稿或完成、停滞、平稳。先看是否等你处理，再看课题或{controller|主控}近 24 小时的活动，其次看是否已投稿或完成；记录齐全且超过 14 天没有活动为停滞，其余为平稳。',
    related:['author','controller','card']},
  card:{name:'课题卡片',icon:svg('<rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="M2.5 7h15M5 10h4M5 12.5h7" stroke-width="1.1"/>'),
    text:'悬停圆点时弹出，4.6× 起展开金属框卡片。题名前的徽记表示{type|课题种类}或{field|领域}。左侧是首图，右侧是{state|状态}、{stage|阶段}和更新日期，底部列出接手的{controller|主控}。悬停展开简介，稳住后可以{lock|钉住}。',
    related:['state','controller','lock']},
  controller:{name:'主控',icon:svg('<rect x="2.5" y="6.5" width="6" height="6" rx="1"/><circle cx="14.5" cy="9.5" r="3.4"/>'),
    text:'接手课题的 AI 会话。方块是 Codex，圆形是 Claude Code。小点的绿、灰、琥珀、红分别表示近 24 小时有活动、未见近 24 小时活动、Goal 暂停、受阻。Goal 暂停或受阻优先。点名字复制 ID，点“打开”接续会话。主控视图里，实线为登记或项目目录确认，3/3 虚线为推断，点线表示总控协调。',
    related:['card','state']},
  callout:{name:'动态提示',icon:svg('<rect x="2" y="6" width="16" height="8" rx="4"/><path d="M5.5 10h6" stroke-width="1.1"/>'),
    text:'地图上的小标签提醒值得注意的课题：{author|待作者处理}、多{field|领域}交叉，或七日内有变动。点题名飞到课题，× 关闭这条提示。',
    related:['author','field']},
  lock:{name:'稳住与钉住',icon:svg('<path d="M7 3.5h6M8.5 3.5v5l-3 3h9l-3-3v-5M10 11.5V17" stroke-linejoin="round"/>'),
    text:'提示出现后，底边细线走满就稳住了：鼠标移开不会立刻消失，可以继续悬停里面带虚下划线的词。按鼠标中键立即稳住。卡片稳住后点 📌 钉在地图上，跟着地图移动；× 取下，Esc 关闭提示。',
    related:['card','tiers']}
};
function render(target,text,interactive=true){
  for(const part of text.split(/(\{[a-z]+\|[^}]+\})/)){
    const m=part.match(/^\{([a-z]+)\|([^}]+)\}$/);
    if(m&&concepts[m[1]])target.append(interactive?term(m[1],m[2]):el('span','',m[2]));
    else if(part)target.append(document.createTextNode(part));
  }
  return target;
}
function icon(id){const i=el('span','pdx-icon');i.innerHTML=concepts[id]?.icon||'';return i;}
function specimens(id){
  const marks=id==='type'?[...PanoramaIcons.types,['待核','topic-unknown']]:
    [['人员','frame-person'],['机构','frame-institution'],['课题组','frame-group'],['团队','frame-team']];
  const row=el('div','atlas-key-states pdx-specimens');
  for(const [name,key] of marks){
    const item=el('span','atlas-key-role',name),mark=el('i');
    mark.dataset.art=key;mark.innerHTML=PanoramaIcons.svg(key);item.prepend(mark);row.append(item);
  }
  return row;
}
function trigger(t,id){
  t.dataset.concept=id;t.setAttribute('aria-expanded','false');
  if(t.tagName!=='BUTTON'){t.tabIndex=0;t.setAttribute('role','button');}
  return t;
}
function term(id,label=concepts[id]?.name){return trigger(el('span','pdx-term',label),id);}

// A day-only project update carries no clock time. Never turn its midnight
// bound into an apparent exact activity time.
function elapsed(stamp){
  if(!Number.isFinite(stamp)||stamp>Date.now())return '未知';
  const minutes=Math.floor((Date.now()-stamp)/60000);
  if(minutes<1)return '不到 1 分钟前';
  if(minutes<60)return minutes+' 分钟前';
  const hours=Math.floor(minutes/60);
  return hours<48?hours+' 小时前':Math.floor(hours/24)+' 天前';
}
function contextText(id,n,controllerId){
  if(!n)return '';
  if(id==='type'&&n.kind==='topic')return n.name+' · '+(n.type||'待核');
  if(id==='stage'){
    const i=n.stageIndex;
    return i>=0&&i<5?'阶段：'+n.stage+'（第 '+(i+1)+'/5 档，外弧 '+['⅕','⅖','⅗','⅘','1'][i]+' 圈）。':'阶段：未知（待核，不画外弧）。';
  }
  const list=n.controllers||[];
  if(id==='controller'){
    const c=controllerId?list.find(c=>c.id===controllerId):list[0];
    if(!c)return '主控：未知。';
    const goal=({paused:'Goal 暂停，',blocked:'受阻，'})[c.goal]||'';
    return '主控：'+(c.name||'未知')+'，'+goal+'最近活动：'+elapsed(c.updated_ms)+'。';
  }
  if(id!=='state')return '';
  const state=PanoramaModel.stateNames[n.status]||'未知';
  if(n.status==='author')return state+'：'+(n.author===true?'原卡标记为待作者处理':'未知')+'。';
  if(n.status==='done')return state+'：阶段为'+(n.stage||'未知')+'。';
  const c=list.find(c=>Number.isFinite(n.lastActivity)&&c.updated_ms===n.lastActivity);
  let source='最近活动：未知';
  if(c)source='主控 '+(c.name||'未知')+' 最近活动于 '+elapsed(c.updated_ms);
  else if(Number.isFinite(n.lastActivity)&&n.updated){
    source='课题更新于 '+(/^\d{4}-\d{2}-\d{2}$/.test(n.updated)?n.updated:elapsed(n.lastActivity));
  }
  const threshold=n.status==='live'?'阈值 24 小时':n.status==='stale'?'阈值 14 天':'推进中阈值 24 小时，停滞阈值 14 天';
  return state+'：'+source+'（'+threshold+'）。';
}

let serial=0;
class Tips {
  constructor(signal,host){
    this.host=host;this.layer=el('div','pdx-tips');host.append(this.layer);
    this.stack=[];this.pending=null;this.point=null;this.frame=0;
    const on=(type,fn,opts={})=>document.addEventListener(type,fn,{signal,...opts});
    on('pointerover',e=>{if(e.pointerType!=='touch'&&!e.buttons)this.over(e);},{passive:true});
    on('pointermove',e=>{
      if(e.pointerType==='touch'||e.buttons||(!this.stack.length&&!this.pending))return;
      this.point=[e.clientX,e.clientY];if(this.stack.length)this.schedule();
    },{passive:true});
    on('pointerout',e=>{if(!e.relatedTarget){this.point=null;this.cancelPending();this.schedule();}});
    on('mousedown',e=>{if(e.button===1&&this.middle(e.target))e.preventDefault();},{capture:true});
    on('pointerdown',e=>{
      if(!this.stack.length&&!this.pending)return;
      if(e.button===0&&!this.anchor(e.target)&&!this.layer.contains(e.target))this.close(0);
    },{capture:true});
    on('click',e=>{const a=this.anchor(e.target);if(a)this.activate(a,e.pointerType==='touch'?'touch':e.detail===0?'keyboard':'mouse');});
    on('focusin',()=>this.schedule());
    on('focusout',()=>this.schedule());
    on('keydown',e=>{
      if(e.key==='Escape'&&(this.stack.length||this.pending)){
        e.preventDefault();e.stopImmediatePropagation();
        const back=this.layer.contains(document.activeElement)&&this.stack[0]?.anchor;
        this.close(0);if(back)back.focus({preventScroll:true});return;
      }
      const a=this.anchor(e.target);
      if(a&&e.key==='Tab'&&this.stack.length)this.tab(e,a);
      if(a&&(e.key==='Enter'||e.key===' ')){
        e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)this.activate(a,'keyboard');
      }
    },{capture:true});
    const dismiss=()=>this.close(0);
    window.addEventListener('resize',dismiss,{signal});
    window.addEventListener('blur',dismiss,{signal});
    on('scroll',e=>{if(this.stack.length&&!this.layer.contains(e.target)&&e.target.contains?.(this.stack[0].anchor))dismiss();},{capture:true,passive:true});
    signal.addEventListener('abort',()=>{dismiss();this.layer.remove();if(shared?.tips===this)shared=null;},{once:true});
  }
  anchor(target){return this.host.contains(target)&&target.closest?.('[data-concept]');}
  cancelPending(){clearTimeout(this.pending?.timer);this.pending=null;}
  // Tips are in a fixed layer. Give them the tab order of their own trigger.
  tab(e,a){
    const child=this.stack.find(s=>s.anchor===a&&s.locked);
    const first=child?.el.querySelector('[data-concept]');
    if(first&&!e.shiftKey){e.preventDefault();first.focus({preventScroll:true});return;}
    const parent=this.stack[this.depthOf(a)-1];
    if(!parent)return;
    const terms=parent.el.querySelectorAll('[data-concept]');
    if(e.shiftKey&&a===terms[0]){e.preventDefault();parent.anchor.focus({preventScroll:true});}
    else if(!e.shiftKey&&a===terms[terms.length-1]){
      // Let native Tab advance from the trigger to its next sibling.
      parent.anchor.focus({preventScroll:true});
    }
  }
  activate(a,mode='mouse'){
    this.cancelPending();
    let t=this.stack.find(s=>s.anchor===a);
    if(!t)t=this.open(a,this.depthOf(a));
    if(t)t.mode=mode;
    this.lock(t);this.schedule();
    return t;
  }
  depthOf(anchor){for(let i=this.stack.length-1;i>=0;i--)if(this.stack[i].el.contains(anchor))return i+1;return 0;}
  over(e){
    const a=this.anchor(e.target);
    this.point=[e.clientX,e.clientY];
    if(this.pending?.anchor!==a)this.cancelPending();
    if(!a||this.pending||this.stack.some(t=>t.anchor===a))return;
    const depth=this.depthOf(a);if(depth>=MAX_DEPTH)return;
    // Allow time to cross another trigger on the way into a settled tip.
    const wait=this.stack[depth]?.locked?HOLD:OPEN_MS;
    const pending=this.pending={anchor:a,timer:setTimeout(()=>{
      if(this.pending!==pending)return;this.pending=null;
      if(a.isConnected&&this.within(a.getBoundingClientRect(),3))this.open(a,this.depthOf(a));
    },wait)};
  }
  within(r,pad){const p=this.point;return !!p&&r.width>0&&p[0]>=r.left-pad&&p[0]<=r.right+pad&&p[1]>=r.top-pad&&p[1]<=r.bottom+pad;}
  open(anchor,depth){
    const c=concepts[anchor.dataset.concept];if(!c)return;
    this.close(depth);
    if(depth>0)this.lock(this.stack[depth-1]);
    const owner=depth?null:anchor.closest('[data-tip-owner]');
    owner?.dispatchEvent(new CustomEvent('pdx-hold',{bubbles:false}));
    const parent=this.stack[depth-1],id=anchor.dataset.concept;
    const node=this.graph?.byId.get(owner?.dataset.node||anchor.topicId)||parent?.node||
      (id==='dot'&&this.graph?.byId.get(this.graph.focused));
    const status=anchor.dataset.status||node?.status||parent?.status;
    const controller=anchor.closest('.near-controller')?.dataset.controller||parent?.controller;
    const tip=el('div','pdx-tip');tip.id='pdx-tip-'+(++serial);
    tip.setAttribute('role',depth+1<MAX_DEPTH?'group':'tooltip');tip.setAttribute('aria-label',c.name);
    anchor.setAttribute('aria-expanded','true');anchor.setAttribute('aria-describedby',tip.id);
    anchor.setAttribute('aria-controls',tip.id);
    const head=el('header');head.append(icon(anchor.dataset.concept),el('b','',c.name),el('small','','概念'));
    tip.append(head);
    if(!depth&&node?.activityText)tip.append(el('p','',node.activityText.replaceAll('\n',' ')));
    const value=contextText(id,node,controller);
    if(value)tip.append(el('p','',value));
    tip.append(render(el('p'),c.text,depth+1<MAX_DEPTH));
    if(id==='type'||id==='edge')tip.append(specimens(id));
    const rel=(c.related||[]).filter(id=>concepts[id]);
    if(rel.length){
      const foot=el('footer');foot.append(el('span','','相关'));
      for(const id of rel)foot.append(depth+1<MAX_DEPTH?term(id):el('span','',concepts[id].name));
      tip.append(foot);
    }
    const hint=el('small','pdx-hint','按住不动或按中键稳住');tip.append(hint,el('i','pdx-lock'));
    this.layer.append(tip);
    const t={anchor,el:tip,hint,owner,depth,id,node,status,controller,locked:false,t0:now(),progress:0};
    this.place(t);this.stack.push(t);this.graph?.previewConcept(t);this.schedule();return t;
  }
  place(t){
    const a=t.anchor.getBoundingClientRect(),W=innerWidth,H=innerHeight,w=t.el.offsetWidth,h=t.el.offsetHeight;
    const side=t.depth?this.stack[t.depth-1]?.el.getBoundingClientRect():t.owner?.getBoundingClientRect();
    let x,y;
    if(side&&side.right+8+w<=W-6){x=side.right+8;y=a.top-12;}
    else if(side&&side.left-8-w>=6){x=side.left-8-w;y=a.top-12;}
    else if(side&&side.bottom+8+h<=H-6){x=a.left;y=side.bottom+8;}
    else if(side&&side.top-8-h>=6){x=a.left;y=side.top-8-h;}
    else{x=a.left+a.width/2-28;y=a.bottom+8;if(y+h>H-6)y=a.top-8-h;}
    x=clamp(x,6,W-w-6);y=clamp(y,6,H-h-6);
    t.el.style.transform=`translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
  }
  lock(t){
    if(!t||t.locked)return;t.locked=true;t.progress=1;t.el.classList.add('is-locked');
    t.el.style.setProperty('--lock','1');t.hint.textContent='已稳住 · Esc 关闭';
  }
  middle(target){
    if(!this.host.contains(target)||target.closest?.('a[href],input,textarea,select,[contenteditable]'))return false;
    const a=this.anchor(target);
    if(a)return !!this.activate(a);
    const t=this.stack.find(s=>s.el.contains(target));
    if(!t)return false;
    this.lock(t);return true;
  }
  holds(owner){return this.stack[0]?.owner===owner;}
  retire(root){
    if(!root)return;
    if(this.pending&&root.contains(this.pending.anchor))this.cancelPending();
    if(this.stack.length&&root.contains(this.stack[0].anchor))this.close(0);
  }
  close(depth){
    if(!depth||this.pending&&this.depthOf(this.pending.anchor)>depth)this.cancelPending();
    const removed=this.stack.splice(depth);
    for(const t of removed){
      clearTimeout(t.timer);t.anchor.setAttribute('aria-expanded','false');
      t.anchor.removeAttribute('aria-controls');t.anchor.removeAttribute('aria-describedby');
      t.el.remove();t.owner?.dispatchEvent(new CustomEvent('pdx-release'));
    }
    if(removed.length)this.graph?.previewConcept(this.stack.at(-1));
    if(!this.stack.length){cancelAnimationFrame(this.frame);this.frame=0;}
    else this.schedule();
  }
  schedule(){if(this.stack.length&&!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.tick();});}
  tick(){
    const time=now();
    for(let i=this.stack.length-1;i>=0;i--){
      const t=this.stack[i];
      if(!t.anchor.isConnected||t.anchor.closest('[hidden]')||t.owner?.style.visibility==='hidden'){this.close(i);continue;}
      const focus=document.activeElement;
      const inside=i<this.stack.length-1||t.mode==='touch'||t.el.contains(focus)||
        (t.mode==='keyboard'?focus===t.anchor:this.within(t.el.getBoundingClientRect(),4)||this.within(t.anchor.getBoundingClientRect(),3));
      if(inside){
        clearTimeout(t.timer);t.timer=0;
        if(!t.locked){
          t.progress=clamp((time-t.t0)/LOCK_MS,0,1);t.el.style.setProperty('--lock',t.progress.toFixed(3));
          if(t.progress>=1)this.lock(t);else this.schedule();
        }
      }else if(!t.timer){
        t.timer=setTimeout(()=>{
          if(this.stack[i]!==t)return;
          if(this.pending&&this.depthOf(this.pending.anchor)===i){t.timer=0;this.schedule();return;}
          this.close(i);
        },t.locked?HOLD:GRACE);
      }
    }
  }
}

// The question-mark guide: labelled marks on the real glyphs in view.
class Guide {
  constructor(app){
    this.app=app;this.g=app.graph;const signal=app.ab.signal;
    this.tips=PanoramaGuide.tips(signal,app.root);this.tips.graph=this.g;
    this.layer=el('div','pdx-guide');this.layer.hidden=true;
    this.lines=document.createElementNS('http://www.w3.org/2000/svg','svg');this.lines.setAttribute('class','pdx-guide-lines');
    this.banner=el('div','pdx-guide-banner');
    const close=el('button','pdx-guide-close','关闭导览');close.type='button';close.addEventListener('click',()=>this.toggle(false));
    this.zoomText=el('b','');
    this.banner.append(el('span','pdx-q-dot','?'),el('span','','导览：悬停 ? 标签看说明，带虚下划线的词也能悬停。现在 '),this.zoomText,el('span','',' · '),term('tiers'),close);
    this.layer.append(this.lines,this.banner);
    app.frame.append(this.layer);
    this.pills=new Map();this.sample=null;this.on=false;
    this.path=document.createElementNS(this.lines.namespaceURI,'path');this.lines.append(this.path);
    this.sizes=new ResizeObserver(entries=>{
      for(const {target,borderBoxSize:[size]} of entries){
        if(!size.inlineSize)continue;
        target.size=[size.inlineSize,size.blockSize];
      }
      if(this.on)this.g.paint();
    });
    this.sizes.observe(this.banner);
    signal.addEventListener('abort',()=>{this.sizes.disconnect();this.layer.remove();},{once:true});
    let seen=null;try{seen=localStorage.getItem('atlas.guide.seen');}catch{}
    // The first visit opens the guide once; automated browsers keep a clean map.
    if(!seen&&!navigator.webdriver){try{localStorage.setItem('atlas.guide.seen','1');}catch{}this.toggle(true);}
  }
  toggle(on=!this.on){
    this.on=on;this.layer.hidden=!on;this.app.guideBtn?.setAttribute('aria-pressed',String(on));
    if(!on){this.tips.retire(this.layer);this.bannerBox=null;}
    if(this.g.scene.media)this.g.scene.media.planKey='';
    this.g.paint();
  }
  pill(id){
    let p=this.pills.get(id);
    if(!p){
      p=trigger(el('button','pdx-pill'),id);p.type='button';p.setAttribute('aria-label','说明：'+concepts[id].name);
      p.append(el('span','pdx-q-dot','?'),el('span','',concepts[id].name));this.layer.append(p);
      p.dot=document.createElementNS(this.lines.namespaceURI,'circle');
      p.dot.setAttribute('r','2.2');this.lines.append(p.dot);
      this.pills.set(id,p);this.sizes.observe(p);
    }
    return p;
  }
  pickSample(cands){
    // A topic near the middle with room around it for the labels.
    const g=this.g,cx=g.width/2,cy=g.height/2,shown=g.nodes.filter(n=>n.visible);
    if(this.sample&&cands.includes(this.sample)&&this.sample!==g.hovered&&!(g.scene.media?.cards?.hover?.presence>0&&g.scene.media.cards.hover.node===this.sample))return this.sample;
    const score=n=>Math.hypot(n.sx-cx,n.sy-cy)/Math.hypot(cx,cy)+.22*shown.filter(o=>o!==n&&Math.abs(o.sx-n.sx)<110&&Math.abs(o.sy-n.sy)<80).length;
    let best=null,bs=Infinity;const carded=g.scene.media?.cards?.hover;
    for(const n of cands){if(n===g.hovered||carded?.presence>0&&carded.node===n)continue;const v=score(n);if(v<bs){bs=v;best=n;}}return best;
  }
  frame(){
    if(!this.on)return;
    // Under the pointed and pinned cards, over the map and its callouts.
    const under=this.g.scene.media?.cards?.tackRoot;if(under&&this.layer.nextSibling!==under)under.before(this.layer);
    const g=this.g,z=g.camera[2],k=g.glyphZoom(),W=g.width,H=g.height,research=PanoramaModel.research;
    const zoom=(z<10?z.toFixed(2):Math.round(z))+'×';
    if(zoom!==this.zoom){this.zoom=zoom;this.zoomText.textContent=zoom;}
    const marks=[],media=g.scene.media,boxes=[],panel=g.focused&&g.detailBox;
    const intersects=(x,y,w,h)=>boxes.some(b=>x<b.x+b.w+4&&x+w+4>b.x&&y<b.y+b.h+3&&y+h+3>b.y);
    if(panel)boxes.push(panel);
    if(g.lens!=='controllers'){
      if(media.hoverBox)boxes.push(media.hoverBox);
      boxes.push(...media.tackBoxes);
      for(const p of media.cardPlan)if(p.shown)boxes.push({x:p.px,y:p.py,w:p.w,h:p.h});
    }
    // The observer supplies the actual wrapped size, without a layout read on every pan.
    if(this.banner.size){
      const [w,h]=this.banner.size,mid=(W-w)/2,y=10;
      const x=panel?clamp(panel.x-w-4,4,mid):mid;
      if(this.banner.x!==x-mid){this.banner.style.transform='translateX('+(x-mid)+'px)';this.banner.x=x-mid;}
      const prev=this.bannerBox;
      if(!prev||prev.x!==x||prev.w!==w||prev.h!==h){
        this.bannerBox={x,y,w,h};media.planKey='';g.paint();
      }
      boxes.push(this.bannerBox);
    }
    if(g.lens!=='controllers'){
      const tacked=media.tacks;
      const ok=n=>n.visible&&n.opacity>.5&&n.sx>70&&n.sy>70&&n.sx<W-70&&n.sy<H-70&&
        !(panel&&n.sx>=panel.x-20&&n.sx<=panel.x+panel.w+20&&n.sy>=panel.y-20&&n.sy<=panel.y+panel.h+20)&&!tacked?.has(n.id);
      const cands=z<4.6?g.lensNodes.filter(n=>research(n)&&n.stageIndex>=0&&n.stageIndex<5&&ok(n)):[];
      const s=this.sample=this.pickSample(cands);
      const ring=n=>n.sr+3.4*k;
      if(s&&z<4.6){
        const R=ring(s),a=(s.stageIndex+1)/5*Math.PI;
        marks.push({id:'dot',node:s,x:s.sx-s.sr*.6,y:s.sy,dx:-1,dy:.15});
        marks.push({id:'arc',node:s,x:s.sx+Math.sin(a)*R,y:s.sy-Math.cos(a)*R,dx:Math.sin(a),dy:-Math.cos(a)});
        if(z>=1.65)marks.push({id:'paradigm',node:s,x:s.sx-s.sr*.7,y:s.sy+s.sr*.7,dx:-.75,dy:.75});
        if(z>=2.55)marks.push({id:'state',node:s,x:s.sx+s.sr*.7,y:s.sy+s.sr*.7,dx:.75,dy:.75});
        else marks.push({id:'field',node:s,x:s.sx,y:s.sy+s.sr*.6,dx:.2,dy:1});
      }
      const near=(list,max=Infinity)=>{let best=null,bd=max;for(const n of list){const d=(n.sx-W/2)**2+(n.sy-H/2)**2;if(d<bd){bd=d;best=n;}}return best;};
      // The kind is the silhouette inside a topic badge: point at its upper half.
      const typed=near(g.lensNodes.filter(n=>n.kind==='topic'&&ok(n)&&PanoramaIcons.types.has(n.type)&&
        media.badges.sprites.get(n)?.visible&&media.badges.sprites.get(n).alpha>.5&&media.badges.sprites.get(n).art?.startsWith('topic|')));
      if(typed)marks.push({id:'type',node:typed,x:typed.sx,y:typed.sy-typed.sr*.45,dx:0,dy:-1});
      {
        const au=near(g.nodes.filter(n=>n.author===true&&research(n)&&ok(n)));
        if(au){const r=ring(au)+3.2*k;marks.push({id:'author',x:au.sx+.7071*r,y:au.sy-.7071*r,dx:.8,dy:-.6});}
        const tr=g.trackIds?.size?near(g.nodes.filter(n=>g.trackIds.has(n.id)&&ok(n)&&n!==au)):null;
        if(tr){const r=tr.sr+6.4*k;marks.push({id:'track',x:tr.sx-.7071*r,y:tr.sy-.7071*r,dx:-.8,dy:-.6});}
        const cr=near(g.lensNodes.filter(n=>n.cross&&ok(n)&&n!==au&&n!==tr));
        if(cr){const r=ring(cr)+1.6*k;marks.push({id:'reach',x:cr.sx-.7071*r,y:cr.sy+.7071*r,dx:-.8,dy:.6});}
        let edge=null,ed=Infinity;
        for(const e of g.displayEdges){
          if(!e.collaboration||e.sceneSlot<0||!e.a.visible||!e.b.visible)continue;
          const x=(e.a.sx+e.b.sx)/2,y=(e.a.sy+e.b.sy)/2;if(x<60||y<60||x>W-60||y>H-60)continue;
          if(Math.hypot(e.a.sx-e.b.sx,e.a.sy-e.b.sy)<60||intersects(x,y,0,0))continue;
          const d=(x-W/2)**2+(y-H/2)**2;if(d<ed){ed=d;edge={x,y,e};}
        }
        if(edge){const {e}=edge,l=Math.hypot(e.b.sx-e.a.sx,e.b.sy-e.a.sy)||1;marks.push({id:'edge',x:edge.x,y:edge.y,dx:-(e.b.sy-e.a.sy)/l,dy:(e.b.sx-e.a.sx)/l});}
      }
      const item=g.callouts?.find(c=>!c.box.hidden);
      if(item)marks.push({id:'callout',x:item.x,y:item.y+15,dx:-1,dy:.4});
      // Card offsets are local to the contained article. Translation never
      // invalidates them. Only a new card or a changed controller row needs a read.
      const sample=z>=4.6?media.cardPlan.find(p=>p.shown&&p.px>=0&&p.py>=0&&p.px+p.w<W&&p.py+p.h<H&&
        p.node.controllers.length&&!(panel&&p.px+p.w>panel.x))||
        media.cardPlan.find(p=>p.shown&&p.px>=0&&p.py>=0&&p.px+p.w<W&&p.py+p.h<H):media.cards.hover;
      if(sample?.shown&&sample.presence===1){
        const {card,px:x,py:y,w}=sample;
        if(!card.guideOffsets||card.guideOffsets.binding!==card.binding){
          const center=(e,fx,fy)=>e&&[e.offsetLeft+e.offsetWidth*fx,e.offsetTop+e.offsetHeight*fy];
          const emblem=card.querySelector('.near-emblem');
          card.guideOffsets={binding:card.binding,state:center(card.chip,.5,1),stage:center(card.stage,1,.5),
            type:emblem&&PanoramaIcons.types.has(sample.node.type)?center(emblem.offsetParent,0,.5):null,
            controller:center(card.querySelector('.near-harness'),0,.5)};
        }
        const add=(id,dx,dy)=>{
          const a=card.guideOffsets[id];
          if(a)marks.push({id,x:x+a[0],y:y+a[1],dx,dy,node:sample.node});
        };
        marks.push({id:'card',x:x+w,y,dx:.6,dy:-1,node:sample.node});
        add('state',-.2,1);add('stage',1,.2);add('controller',-1,.3);add('type',0,-1);
      }
    }
    // Batch first-use measurements before positioning any label.
    for(const m of marks)this.pill(m.id);
    for(const p of this.pills.values())if(!p.size)p.size=[p.offsetWidth,p.offsetHeight];
    const used=new Set(),paths=[];
    // Keep the referenced mark readable. In a dense cluster, fall back to
    // the first place that still clears every control and card.
    const coversMark=(x,y,w,h)=>g.labels.some(b=>x<b.x+b.w&&x+w>b.x&&y<b.y+b.h&&y+h>b.y)||
      g.lensNodes.some(n=>n.visible&&x<n.sx+n.sr&&x+w>n.sx-n.sr&&y<n.sy+n.sr&&y+h>n.sy-n.sr);
    for(const m of marks){
      if(used.has(m.id))continue;
      const p=this.pills.get(m.id),[w,h]=p.size,l=Math.hypot(m.dx,m.dy)||1,ux=m.dx/l,uy=m.dy/l;
      let x,y,placed=false,fallback;
      for(const [dx,dy] of [[ux,uy],[-uy,ux],[uy,-ux],[-ux,-uy]]){
        for(let step=0;step<6;step++){
          const reach=26+step*16,cx=m.x+dx*reach,cy=m.y+dy*reach;
          x=Math.round(clamp(cx+(dx<-.3?-w:dx>.3?0:-w/2),4,W-w-4));
          y=Math.round(clamp(cy+(dy<-.3?-h:dy>.3?0:-h/2),4,H-h-4));
          if(intersects(x,y,w,h))continue;
          if(coversMark(x,y,w,h)){fallback||=[x,y];continue;}
          placed=true;break;
        }
        if(placed)break;
      }
      if(!placed){if(!fallback)continue;[x,y]=fallback;}
      used.add(m.id);boxes.push({x,y,w,h});
      if(p.topicId!==m.node?.id){this.tips.retire(p);p.topicId=m.node?.id;}
      const ex=clamp(m.x,x,x+w),ey=clamp(m.y,y,y+h),mx=m.x.toFixed(1),my=m.y.toFixed(1);
      paths.push('M'+mx+' '+my+'L'+ex.toFixed(1)+' '+ey.toFixed(1));
      if(p.mx!==mx||p.my!==my){p.dot.setAttribute('cx',mx);p.dot.setAttribute('cy',my);p.mx=mx;p.my=my;}
      if(p.x!==x||p.y!==y){p.style.transform='translate3d('+x+'px,'+y+'px,0)';p.x=x;p.y=y;}
      if(p.hidden){p.hidden=false;p.dot.style.display='';}
    }
    for(const [id,p] of this.pills)if(!used.has(id)&&!p.hidden){
      this.tips.retire(p);p.hidden=true;p.dot.style.display='none';
    }
    const d=paths.join('');
    if(d!==this.pathText){
      this.pathText=d;
      this.path.setAttribute('d',d);
    }
  }
}
let shared=null;
window.PanoramaGuide={concepts,render,icon,specimens,term,trigger,Guide,
  tips(signal,host){if(!shared||shared.signal.aborted)shared={signal,tips:new Tips(signal,host)};return shared.tips;},
  get active(){return shared&&!shared.signal.aborted?shared.tips:null;}};
})();
