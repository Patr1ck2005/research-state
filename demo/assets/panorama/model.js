/* The document graph is retained in full for search, provenance and detail.
   Each lens projects its own physical nodes and recorded links onto the plate. */
(() => {
  'use strict';
  function portraits(graph){
    // Accept only the cockpit's registered, same-origin local image routes.
    if(!/^https?:$/.test(location.protocol))return {};
    return Object.fromEntries((graph?.nodes||[]).filter(n=>n.kind==='person'&&
      /^\/source\/[a-f0-9]{24}\/[\w%.-]+\.(?:jpe?g|png|webp)$/i.test(n.links?.avatar)).map(n=>[n.id,n.links.avatar]));
  }
  async function controllerProjection(signal){
    const response=await fetch('/api/state',{credentials:'same-origin',signal});
    if(!response.ok)throw Error('HTTP '+response.status);
    const full=await response.json();
    const graph=(full.state||full).panorama;
    return {controllers:graph?.controllers,activity:graph?.activity,portraits:portraits(graph)};
  }
  // The compact API omits this field. Parse the much larger full envelope in
  // an ephemeral reader and send only controller metadata, activity and local portrait routes.
  if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
    self.onmessage=async()=>{
      try{self.postMessage({value:await controllerProjection()});}
      catch(e){self.postMessage({error:e.message});}
    };
    return;
  }
  function readControllers(signal){
    let worker;
    try{worker=new Worker('assets/panorama/model.js',{name:'panorama-controller-reader'});}
    catch{return controllerProjection(signal);}
    return new Promise((resolve,reject)=>{
      const finish=()=>{
        worker.terminate();signal.removeEventListener('abort',abort);
      };
      const abort=()=>{finish();reject(new DOMException('已取消','AbortError'));};
      worker.onmessage=({data})=>{
        finish();if(data.error)reject(Error(data.error));else resolve(data.value);
      };
      worker.onerror=e=>{
        e.preventDefault();finish();resolve(controllerProjection(signal));
      };
      if(signal.aborted){abort();return;}
      signal.addEventListener('abort',abort,{once:true});worker.postMessage(null);
    });
  }
  const TAU=2*Math.PI, golden=Math.PI*(3-Math.sqrt(5));
  const stages=['想法','探索','主线','成稿','投稿或完成','待核'];
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
  // Every timed motion of the map, in ms, in one place. Scripts read these; the stylesheet
  // reads them as --motion-* custom properties that panorama.js sets on its root.
  // Design values, settled 2026-12-16 as they stand; see docs/panorama-design-values.md.
  const motion=Object.freeze({
    dwell:550,      // the pointer rests on a topic before its card opens
    lock:750,       // a card or tip under the pointer locks open
    hold:450,       // a card or tip stays after the pointer leaves
    grab:400,       // a press held on a topic picks it up
    cardIn:220,cardOut:160,
    tip:140,        // a concept tip opens
    grace:170,      // the pointer may cross a gap between a tip and its anchor
    labelIn:170,labelOut:140,
    fadeIn:150,fadeOut:120,   // highlight and tier fades of dots and lines
    burst:460,      // an opening group throws its topics out
    layer:200,      // a layer switch, the frozen band, a wash
    leave:160,      // a switched-off layer fades before it leaves the simulation
    resize:180      // a hover card grows to its new height
  });
  // Where a pin or drag may land. Default layouts already reach about x -83..1345 and
  // y -137..1007 on the 1280x760 world, so the box extends 10% sideways and 35% vertically.
  const inWorld=(x,y,W,H)=>[clamp(x,-.1*W,1.1*W),clamp(y,-.35*H,1.35*H)];
  const research=n=>n.kind==='topic'||n.kind==='group';
  const day=86400000;
  const stateNames={author:'等你处理',live:'推进中',done:'已投稿或完成',stale:'停滞',steady:'平稳'};
  function controllers(nodes,data={},now=Date.now()){
    const byId=new Map((data.items||[]).map(c=>[c.id,c])),related=new Map();
    for(const e of data.edges||[]){
      if(!byId.has(e.controller))continue;
      if(!related.has(e.project))related.set(e.project,[]);
      related.get(e.project).push(byId.get(e.controller));
    }
    for(const n of nodes){
      n.controllers=(related.get(n.id)||[]).sort((a,b)=>b.updated_ms-a.updated_ms||a.id.localeCompare(b.id));
      // A day-only record can fall anywhere on its UTC+8 calendar day.
      // Claim recent or stale only when the available precision establishes it.
      const dateOnly=/^\d{4}-\d{2}-\d{2}$/.test(n.updated||'');
      const stamp=Date.parse(dateOnly?n.updated+'T00:00:00+08:00':n.updated);
      const lastProject=dateOnly?stamp+day-1:stamp;
      const times=[stamp,...n.controllers.map(c=>c.updated_ms)].filter(Number.isFinite);
      n.lastActivity=times.length?Math.max(...times):null;
      n.statusBasis={stamp,lastProject,complete:Number.isFinite(stamp)&&times.length===n.controllers.length+1};
      classify(n,now);
    }
  }
  // Card dates and controllers alone called a topic stale while its
  // conversations, commits and files were busy. Local interaction counts too:
  // the exact last signal when the collector provides it, else any signal in
  // the rolling week.
  const signals=['claude','codex','gemini','agent','git','file'];
  function classify(n,now=Date.now()){
    const b=n.statusBasis;if(!b)return false;
    const prior=n.status,act=n.activity,last=Number.isFinite(act?.last)?act.last:null;
    const week=!!act?.['7']&&signals.some(k=>act['7'][k]>0);
    const latest=Math.max(n.lastActivity??-Infinity,last??-Infinity);
    n.status=n.author===true?'author':Number.isFinite(latest)&&now-latest<=day?'live':n.stage==='投稿或完成'?'done':
      b.complete&&now-Math.max(b.lastProject,latest)>14*day&&!(last==null&&week)?'stale':'steady';
    n.stateCode=research(n)?({author:1,live:2,done:3,stale:4}[n.status]||0):7;
    return prior!==n.status;
  }
  const washStops=[[0,.99],[.36,.93],[.66,.64],[.86,.24],[1,0]];
  // Linear alpha interpolation on the outer gradient interval.
  const washEffective=.86+(1-.86)*(1-.2/.24);
  function sizeWash(b,factor){
    b.rx=b.baseRx*factor;b.ry=b.baseRy*factor;
    b.ex=Math.hypot(b.rx*b.cos,b.ry*b.sin);b.ey=Math.hypot(b.rx*b.sin,b.ry*b.cos);
  }
  const collaboration=new Set(['合作','单位','团队','既有实验','想法来源']);
  const isCollaboration=e=>e.collaboration??collaboration.has(e.relation);
  const ordinary={width:1,dark:.38,light:.32},general={width:1.25,dark:.50,light:.42};
  const depthStroke={'深度合作':{width:2.5,dark:.65,light:.55},'一般':general,'一般合作':general,
    '指导':{width:1.5,dark:.55,light:.48}};
  function classifyEdge(e,card,proof){
    if(proof)e.evidence=proof;
    if(proof?.path&&proof.line>0&&research(card)&&proof.path===(card.original_source||card.source))e.cardStatement=true;
    if(e.relation==='组内课题'){
      e.inferred=e.evidence?.tier==='待核';
    }else if(e.relation==='大类'){
      const member=research(e.a)?e.a:e.b,category=member===e.a?e.b:e.a;
      const source=card.id===member.id?card:member;
      if(source.facts?.['大类']?.some(ref=>ref.category===category.name&&ref.tier==='待核'))e.pendingCategory=true;
      e.inferred=!!(source.needsReview||member.needsReview||e.pendingCategory||e.evidence?.tier==='待核');
    }else{
      e.inferred=e.depthPending||!e.cardStatement;
    }
    e.dash=e.inferred?1:e.collaboration&&e.depth==='指导'?2:0;
  }
  // Terrain field styles arrive with the data: each category may carry a style with its short
  // name, inks and the place of its wash on the plate. setFields refreshes this table in place.
  const fieldStyles = {};
  function setFields(categories){
    for(const k of Object.keys(fieldStyles))delete fieldStyles[k];
    for(const c of categories||[])if(c?.id&&c.style&&typeof c.style==='object')fieldStyles[c.id]=c.style;
  }
  function hash(text){
    let h=2166136261;
    for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
    return (h>>>0)/4294967296;
  }
  function shapeOf(n){
    const value=n.paradigm?.[0]||n.paradigm_suggestion?.value;
    return n.kind==='group'?4:({'探索驱动':1,'假设驱动':2,'目标驱动':3}[value]||0);
  }
  function density(n,activity,days){
    // Group symbols are not topic dots and have no topic score. Keep their
    // existing geometry; only topics participate in the period switch.
    if(n.kind!=='topic'){
      n.targetRadius=n.kind==='group'?(n.active===true?8.6:n.active===false?5.4:3.8):3.8;
      return;
    }
    n.activity=activity;n.activityDays=days;
    const v=activity?.[days];
    n.targetRadius=Math.max(n.author===true?5.5:3.8,Math.min(11,v?.radius||0));
    n.activityText=v?'近 '+days+' 天：你发言 '+(v.claude+v.codex+v.gemini)+' 条\n'+
      '（Claude '+v.claude+' · Codex '+v.codex+' · Gemini '+v.gemini+'）\n'+
      '文件更新 '+v.file+' 次，提交 '+v.git+' 次\n代理 '+v.agent+' 次，主控 '+v.controller+' 次':'';
  }
  // A closed group keeps its key topics outside: main-line work, what waits on the
  // author, and its most active topics this week. The rest fold into the hub.
  // Design value: At most min(3, half the group): what waits on the author first, then
  // 7-day activity, then main-line work, then the latest update.
  function markKeys(nodes){
    let changed=false;
    for(const n of nodes){
      if(!n.groupMembers)continue;
      const score=m=>m.activity?.[7]?.score||0,cap=Math.min(3,Math.ceil(n.groupMembers.length/2));
      const keys=new Set([...n.groupMembers].sort((a,b)=>(b.author===true)-(a.author===true)||score(b)-score(a)||
        (b.stage==='主线')-(a.stage==='主线')||(b.updated||'').localeCompare(a.updated||'')).slice(0,cap));
      for(const m of n.groupMembers){const k=keys.has(m);if(m.keyMember!==k){m.keyMember=k;changed=true;}}
    }
    return changed;
  }
  function setActivity(g,activity,days=7){
    let changed=false,contentChanged=false,timed=false;
    g.activityDays=days;
    for(const n of g.nodes){
      if(n.kind!=='topic')continue;
      const prior=n.targetRadius,text=n.activityText,trace=a=>a?a.last+'|'+a.first+'|'+(a.weeks||[]).join():'',was=trace(n.activity);
      density(n,activity?.topics?.[n.id]||n.activity,days);
      if(trace(n.activity)!==was)timed=true;
      if(prior!==n.targetRadius)changed=true;
      if(text!==n.activityText||classify(n))contentChanged=true;
    }
    if(activity?.at)g.activityAt=activity.at*1000;
    // Key topics take the inner slots and the time lens is laid out from the activity,
    // so either change re-seats the map.
    const keys=markKeys(g.nodes);
    if(changed||timed)g.activityVersion=(g.activityVersion||0)+1;
    if((keys||g.lens==='time'&&(changed||timed))&&g.initialized&&g.lens!=='controllers'){g.geometryKey='';g.applyPins(true);}
    if(!changed&&!contentChanged)return;
    if(changed){g.radiusChange=true;g.radiusMotion=null;}
    if(contentChanged&&g.initialized)g.scene.media.controllersChanged();
    g.labelVersion++;g.paint();
  }
  // Only relax overlaps created by larger dots. A normal force restart would
  // also move unrelated nodes towards their anchors and discard settled poses.
  function localOffsets(g,unit){
    const points=g.lensNodes.map((n,index)=>({index,n,x:n.x,y:n.y,vx:0,vy:0,r:n.targetRadius*unit}));
    if(!points.some(p=>p.r>p.n.r))return [];
    const collide=d3.forceCollide(g.collide.radius()).strength(g.collide.strength());
    collide.initialize(points,g.sim.randomSource());
    for(let i=0;i<8;i++){
      collide();
      for(const p of points){
        if(p.n.fx==null){p.x+=p.vx;p.y+=p.vy;}
        p.vx=p.vy=0;
      }
    }
    for(const p of points){
      // Leave only floating-point roundoff below the 24 CSS-pixel limit.
      const dx=p.x-p.n.x,dy=p.y-p.n.y,limit=Math.min(1,(24-1e-9)/(Math.hypot(dx,dy)*g.base||1));
      p.x=p.n.x;p.y=p.n.y;p.dx=dx*limit;p.dy=dy*limit;
    }
    return points;
  }
  function stepActivity(g,time){
    if(!g.radiusChange)return false;
    const unit=(g.portrait?.68:1)/g.base;
    if(!g.radiusMotion){
      if(g.physicsAwake||g.gesture)return true;
      for(const n of g.nodes)n.startRadius=n.inkRadius;
      g.radiusMotion={time,unit,lens:g.lens,offsets:localOffsets(g,unit)};
    }
    const m=g.radiusMotion;
    if(g.physicsAwake||g.gesture||m.lens!==g.lens||m.unit!==unit)m.offsets=[];
    // Design value: 400 ms, using the map's cubic ease-in/out.
    const f=clamp((time-m.time)/400,0,1),k=f<.5?4*f*f*f:1-(-2*f+2)**3/2;
    for(const n of g.nodes){
      n.inkRadius=f===1?n.targetRadius:n.startRadius+(n.targetRadius-n.startRadius)*k;
      n.r=n.inkRadius*unit;
    }
    for(const p of m.offsets){p.n.x=p.x+p.dx*k;p.n.y=p.y+p.dy*k;}
    g.scene.bufferPosition=-1;
    if(f<1)return true;
    g.radiusChange=false;g.radiusMotion=null;
    g.collide.radius(g.collide.radius());g.linkForce.distance(g.linkForce.distance());
    g.remote?.configure();g.positionVersion++;g.labelVersion++;
    return false;
  }
  function read({activity,...data},previous){
    const categories=data.nodes.filter(n=>n.kind==='category');
    const definitions=data.categories?.length?data.categories:categories.map(n=>({name:n.name}));
    const names=new Map(definitions.flatMap(d=>[[d.id,d.name],[d.name,d.name]]));
    const domains=definitions.map(d=>d.name);
    const nodes=data.nodes.map((raw,i)=>{
      const n={domains:[],links:{},...raw},old=previous?.get(n.id);
      const cats=[...new Set((n.categories||(n.kind==='category'?[n.name]:n.domains)).map(v=>names.get(v)).filter(Boolean))];
      density(n,activity?.topics?.[n.id]||old?.activity,old?.activityDays||7);
      const inkRadius=old?.inkRadius??n.targetRadius;
      const shape=shapeOf(n);
      // 跨领域: a topic led by another field's real problem. Older payloads
      // without `reach` simply show no cross-domain marks.
      const cross=research(n)&&n.reach==='跨领域',emphasis=n.profile?.emphasis===true;
      return {...n,i,cats,shape,cross,emphasis,commission:false,suggested:!n.paradigm?.length&&!!n.paradigm_suggestion,inkRadius,r:inkRadius,incident:[],x:old?.x,y:old?.y,vx:old?.vx||0,vy:old?.vy||0,
        stageIndex:stages.indexOf(n.stage),labelThreshold:1.27+1.35*hash(n.id+'label'),
        tray:research(n)&&!cats.length,opacity:1,fromOpacity:1,toOpacity:1,visible:false,sceneSlot:-1};
    });
    controllers(nodes,data.controllers);
    const byId=new Map(nodes.map(n=>[n.id,n])),adj=new Map(nodes.map(n=>[n.id,new Set()]));
    const edges=[];
    for(const raw of data.edges){
      const a=byId.get(raw.a),b=byId.get(raw.b);if(!a||!b)continue;
      adj.get(a.id).add(b.id);adj.get(b.id).add(a.id);
      const recorded=isCollaboration(raw),depth=recorded?raw.depth:null;
      const stroke=recorded?(depthStroke[depth]||general):ordinary;
      const e={...raw,a,b,depth,source:a,target:b,betweenObjects:research(a)&&research(b)&&raw.relation!=='大类',
        collaboration:recorded,stroke,strokeWidth:stroke.width,sameDomain:!!a.cats[0]&&a.cats[0]===b.cats[0],
        depthPending:recorded&&!Object.hasOwn(depthStroke,depth),cardStatement:false,
        sceneSlot:-1,opacity:1,fromOpacity:1,toOpacity:1,heat:0,fromHeat:0};
      classifyEdge(e,a,raw.evidence);classifyEdge(e,b,raw.evidence);
      edges.push(e);a.incident.push(e);b.incident.push(e);
    }
    // 横向: a cross-domain topic done with an outside partner.
    for(const n of nodes)n.commission=n.cross&&n.incident.some(e=>e.collaboration&&partnerKinds.has((e.a===n?e.b:e.a).kind));
    // A unit with named people is their home, not their peer. The network draws
    // it as a bubble around them; a topic's line to the unit is redundant when
    // the topic already reaches one of its people.
    for(const n of nodes)if(n.kind==='institution'){
      const members=n.incident.filter(e=>e.relation==='单位').map(e=>e.a===n?e.b:e.a).filter(p=>p.kind==='person');
      if(members.length)n.home=members;
    }
    for(const e of edges){
      const unit=e.a.home?e.a:e.b.home?e.b:null,other=unit&&(unit===e.a?e.b:e.a);
      e.viaMember=!!other&&e.relation!=='单位'&&other.incident.some(f=>f.collaboration&&unit.home.includes(f.a===other?f.b:f.a));
    }
    // Design value: A unit of one person with no line of its own draws no bubble:
    // its name becomes the second line of that person's label.
    for(const n of nodes)if(n.home?.length===1&&!n.incident.some(e=>e.collaboration&&e.relation!=='单位'&&!e.viaMember)){
      n.home[0].unitLine=n.name;n.home=null;n.foldedUnit=true;
    }
    // A research group with two or more topics in its own field stands for them on
    // the terrain overview: they sit around it and open at the first zoom tier.
    // Design value: Folding threshold, hub size and the 「N 题」 line, settled 2026-12-16.
    for(const n of nodes)if(n.kind==='group'&&n.cats.length){
      const list=n.incident.filter(e=>e.relation==='组内课题').map(e=>e.a===n?e.b:e.a)
        .filter(m=>m.kind==='topic'&&!m.foldGroup&&m.cats.length===1&&m.cats[0]===n.cats[0]);
      if(list.length<2)continue;
      n.groupMembers=list;for(const m of list)m.foldGroup=n;
      n.targetRadius=n.inkRadius=Math.max(n.targetRadius,3.8+1.3*Math.sqrt(list.length));
    }
    markKeys(nodes);
    return {data,definitions,domains,nodes,edges,byId,adj,radiusMotion:null,
      radiusChange:nodes.some(n=>n.targetRadius!==n.inkRadius)};
  }
  // The progress lens is a table: a lane per field, a column per stage, and 待核 as a
  // separated backlog on the right. Research groups stand in a narrow first column.
  // Column widths are spent where they shorten the lanes most, so a crowded stage
  // widens and an empty one stays one dot wide. Everything is laid out in screen
  // pixels at zoom 1 and mapped into the world by px().
  // Design value: Pitch 20 px (14 narrow), gaps, the 26 px band and lane padding.
  function river(g,nodes,px,domains,{w,h,narrow,lm}){
    const gap=narrow?8:14,top=26+12,bottom=h-12,left=lm*w,right=.975*w,avail=right-left;
    const score=n=>n.activity?.[7]?.score||0,order=(a,b)=>score(b)-score(a)||(b.updated||'').localeCompare(a.updated||'')||a.name.localeCompare(b.name);
    const research=nodes.filter(n=>n.kind==='topic'||n.kind==='group');
    const laneOf=n=>domains.includes(n.cats[0])?n.cats[0]:'',colOf=n=>n.kind==='group'?0:1+(n.stageIndex>=0?n.stageIndex:5);
    const keys=[...domains.filter(d=>research.some(n=>laneOf(n)===d)),...research.some(n=>laneOf(n)==='')?['']:[]];
    const cols=['研究组',...stages],grid=keys.map(()=>cols.map(()=>[]));
    for(const n of research)grid[keys.indexOf(laneOf(n))][colOf(n)].push(n);
    for(const row of grid)for(const cell of row)cell.sort(order);
    const totals=cols.map((_,j)=>grid.reduce((t,row)=>t+row[j].length,0));
    // A column is never narrower than its head in the band: 12.5 px serif name, 4 px gap, 6 px digits.
    const head=cols.map((t,j)=>[...t].reduce((s,c)=>s+(c.charCodeAt(0)>255?12.5:6.5),0)+4+6*String(totals[j]).length);
    const plan=pitch=>{
      const k=head.map(v=>Math.max(1,Math.ceil((v+6-gap)/pitch)));
      const height=()=>grid.reduce((t,row)=>t+Math.max(1,...row.map((c,j)=>Math.ceil(c.length/k[j]))),0);
      const width=()=>k.reduce((t,v)=>t+v*pitch,0)+gap*(cols.length-1)+gap;
      // Each extra dot of width goes to the column that cuts the summed lane height most.
      for(let guard=0;guard<400&&width()+pitch<=avail;guard++){
        const now=height();let best=-1,gain=0;
        for(let j=0;j<cols.length;j++){k[j]++;const d=now-height();k[j]--;if(d>gain){gain=d;best=j;}}
        if(best<0)break;k[best]++;
      }
      const rows=grid.map(row=>Math.max(1,...row.map((c,j)=>Math.ceil(c.length/k[j]))));
      return {pitch,k,rows,width:width(),height:rows.reduce((a,b)=>a+b,0)*pitch+pitch*.8*keys.length};
    };
    // Design value: Dot pitch from 28 px down to 18 px (18 to 12 narrow): the widest that fits.
    const [hi,lo]=narrow?[18,12]:[28,18];
    let best=null;
    for(let p=hi;p>=lo;p--){best=plan(p);if(best.width<=avail&&best.height<=bottom-top)break;}
    const {pitch,k,rows}=best,pad=pitch*.8;
    const step=pitch*Math.max(.6,Math.min(1,(bottom-top-pad*keys.length)/Math.max(1,rows.reduce((a,b)=>a+b,0)*pitch)));
    const colX=[];let x=left+Math.max(0,avail-best.width)/2;
    // The 待核 backlog stands one extra gap apart, behind a dashed rule.
    for(let j=0;j<cols.length;j++){colX.push(x);x+=k[j]*pitch+(j===cols.length-2?2*gap:gap);}
    const lanes=[];let y=top;
    grid.forEach((row,i)=>{
      const y0=y,y1=y+rows[i]*step+pad;
      row.forEach((cell,j)=>{
        const per=k[j],inset=(per-Math.min(per,cell.length))*pitch/2;
        cell.forEach((n,m)=>{n.targets.river=px(colX[j]+inset+(m%per+.5)*pitch,y0+pad/2+(Math.floor(m/per)+.5)*step);});
      });
      lanes.push({key:keys[i],y0:px(0,y0)[1],y1:px(0,y1)[1],yc:px(0,(y0+y1)/2)[1],count:row.slice(1).reduce((t,c)=>t+c.length,0)});
      y=y1;
    });
    // A partner switched on here stands just below the topics it works on.
    for(const n of nodes){
      if(n.kind==='topic'||n.kind==='group'||n.kind==='category')continue;
      const peers=n.incident.map(e=>e.a===n?e.b:e.a).filter(p=>p.kind==='topic');
      n.targets.river=peers.length?[peers.reduce((t,p)=>t+p.targets.river[0],0)/peers.length,peers.reduce((t,p)=>t+p.targets.river[1],0)/peers.length+pitch*.7/(g.base||1)]:px(right,bottom);
    }
    const last=cols.length-1;
    g.river={lanes,pitch,split:px(colX[last]-gap,0)[0],
      cols:cols.map((text,j)=>({text,x0:px(colX[j],0)[0],x1:px(colX[j]+k[j]*pitch,0)[0],xc:px(colX[j]+k[j]*pitch/2,0)[0],count:totals[j]}))};
  }
  // The time lens is a lifeline chart. Each topic has a row in its field's lane, running
  // from its first recorded activity to its latest, where its dot sits; each week's
  // activity is a heat mark on that line. A research group heads its members' block and
  // spans their lifelines. The last four weeks take most of the width (PanoramaGeometry
  // .timeScale); topics with no record stand in a narrow 无记录 column on the right.
  // Design value: Row pitch 6 to 16 px, 4-week focus at 45% of the width, an 88 px 无记录
  // column, the lane and block gaps, and a 32 px lane floor so its name fits the band.
  function timeline(g,nodes,px,domains,{w,h,narrow,lm}){
    const day=864e5,top=26+10,bottom=h-10,left=lm*w+12,tray=narrow?60:88,right=.975*w,x1=right-tray;
    const now=g.activityAt||Date.now();
    const last=n=>n.activity?.last??(Date.parse(n.updated)||null),first=n=>n.activity?.first??last(n);
    const research=nodes.filter(n=>n.kind==='topic'||n.kind==='group'),topics=research.filter(n=>n.kind==='topic');
    const stamps=topics.map(first).filter(Number.isFinite);
    const start=Math.max(Math.min(now-56*day,...stamps),now-365*day);
    const scale=window.PanoramaGeometry?.timeScale({start,now,width:x1-left})||{x:t=>(x1-left)*(t-start)/(now-start)};
    const X=t=>left+scale.x(Math.min(now,Math.max(start,t)));
    const laneOf=n=>domains.includes(n.cats[0])?n.cats[0]:'';
    const keys=[...domains.filter(d=>research.some(n=>laneOf(n)===d)),...research.some(n=>laneOf(n)==='')?['']:[]];
    const recent=n=>n.kind==='group'?Math.max(-Infinity,...(n.groupMembers||[]).map(m=>last(m)??-Infinity)):last(n)??-Infinity;
    const order=(a,b)=>recent(b)-recent(a)||a.name.localeCompare(b.name);
    const lanes=keys.map(key=>{
      const list=research.filter(n=>laneOf(n)===key),taken=new Set(),blocks=[];
      for(const n of list)if(n.kind==='group'){
        const members=(n.groupMembers||[]).filter(m=>laneOf(m)===key).sort(order);
        for(const m of members)taken.add(m);
        blocks.push({lead:n,rows:[n,...members]});
      }
      for(const n of list)if(n.kind==='topic'&&!taken.has(n))blocks.push({lead:n,rows:[n]});
      blocks.sort((a,b)=>order(a.lead,b.lead));
      return {key,blocks};
    });
    const count=lanes.reduce((t,l)=>t+l.blocks.reduce((u,b)=>u+b.rows.length,0),0);
    const gaps=l=>l.blocks.filter(b=>b.rows.length>1).length;
    const extra=lanes.reduce((t,l)=>t+1.2+.5*gaps(l),0),floor=32;
    let pitch=clamp((bottom-top)/Math.max(1,count+extra),narrow?5:6,16);
    const size=l=>l.blocks.reduce((t,b)=>t+b.rows.length,0)+.5*gaps(l);
    // Lanes too short for their band name take the floor; the rest share what is left.
    for(let i=0;i<4;i++){
      const short=lanes.filter(l=>(size(l)+1.2)*pitch<floor),rest=lanes.filter(l=>!short.includes(l));
      const room=bottom-top-short.length*floor,units=rest.reduce((t,l)=>t+size(l)+1.2,0);
      const next=clamp(units?room/units:pitch,narrow?5:6,16);if(Math.abs(next-pitch)<.01)break;pitch=next;
    }
    const rows=[],laneBoxes=[];let y=top;
    for(const l of lanes){
      const y0=y,lift=Math.max(pitch*.6,(floor-size(l)*pitch)/2);y+=lift;
      for(const b of l.blocks){
        const multi=b.rows.length>1;if(multi)y+=pitch*.25;
        for(const n of b.rows){
          const a=n.kind==='group'?Math.min(...b.rows.slice(1).map(first).filter(Number.isFinite)):first(n);
          const z=recent(n),timed=Number.isFinite(z);
          n.targets.time=px(timed?X(z):x1+tray/2,y+pitch/2);
          rows.push({node:n,y:px(0,y+pitch/2)[1],from:timed&&Number.isFinite(a)?px(X(a),0)[0]:null,to:timed?px(X(z),0)[0]:null,
            weeks:n.kind==='topic'?n.activity?.weeks:null,group:n.kind==='group'});
          y+=pitch;
        }
        if(multi)y+=pitch*.25;
      }
      y+=lift;
      laneBoxes.push({key:l.key,y0:px(0,y0)[1],y1:px(0,y)[1],yc:px(0,(y0+y)/2)[1],count:l.blocks.reduce((t,b)=>t+b.rows.filter(n=>n.kind==='topic').length,0)});
    }
    // A partner switched on here stands beside the latest of its topics.
    for(const n of nodes){
      if(n.kind==='topic'||n.kind==='group'||n.kind==='category')continue;
      const peers=n.incident.map(e=>e.a===n?e.b:e.a).filter(p=>p.kind==='topic');
      const p=peers.sort(order)[0];
      n.targets.time=p?[p.targets.time[0]+pitch*1.4/(g.base||1),p.targets.time[1]]:px(right,bottom);
    }
    // Activity bins are 26 weeks from Monday 00:00 SGT, as the activity collector counts them.
    const at=g.activityAt||now,offset=8*36e5,today=Math.floor((at+offset)/day)*day-offset;
    const monday=today-((new Date(at+offset).getUTCDay()+6)%7)*day;
    const world=t=>px(X(t),0)[0];
    g.timeline={start,now,scale,world,left:px(left,0)[0],end:px(x1,0)[0],tray:px(x1+tray/2,0)[0],
      bins:monday-25*7*day,rows,lanes:laneBoxes,cap:pitch*.42/(g.base||1),pitch,
      untimed:topics.filter(n=>!Number.isFinite(recent(n))).length};
  }
  // The latest stage change of each topic in the progress lens within 180 days, newest
  // first. History counts stages by name; a change into or out of 待核 is not a move.
  function stageMoves(g,now=g.activityAt||Date.now()){
    const out=[],history=g.data?.stageHistory||{};
    for(const n of g.lensNodes||[]){
      if(n.kind!=='topic')continue;
      const list=history[n.id];if(!Array.isArray(list))continue;
      const m=list.filter(m=>m&&now-m.date<=180*864e5&&stages.includes(m.from)&&m.from!=='待核'&&m.to!=='待核').sort((a,b)=>b.date-a.date)[0];
      if(m&&stages.indexOf(m.from)!==n.stageIndex)out.push({node:n,from:stages.indexOf(m.from),date:m.date,age:(now-m.date)/864e5});
    }
    return out.sort((a,b)=>b.date-a.date);
  }
  function prepare(g){
    const {W,H,nodes,layout,domains}=g,w=g.width||W,h=g.height||H,base=g.base||1;
    const narrow=!!g.portrait;
    const left=0,top=0,fw=w,fh=h;
    const px=(x,y)=>[(x-(g.midX??w/2))/base+W/2,(y-(g.midY??h/2))/base+H/2];
    const at=(x,y)=>px(left+fw*x,top+fh*y);
    const fields=new Map();
    for(const [i,d] of g.definitions.entries()){
      const spec=fieldStyles[d.id],a=i*golden;
      const p=spec?.[narrow?'mobile':'at']||[.5+.34*Math.cos(a),.5+.34*Math.sin(a)];
      const [x,y]=at(...p);
      fields.set(d.name,{name:d.name,id:d.id,x,y,spec,dir:[p[0]<.5?-1:1,-1],members:[],single:[],slots:0,count:0});
    }
    const tray=[];
    for(const n of nodes){
      n.r=n.inkRadius*(narrow?.68:1)/base;
      if(n.tray){n.slot=tray.length;tray.push(n);}
      for(const name of n.cats){
        const b=fields.get(name);
        if(n.kind==='category'){
          b.node=n;
          const pin=layout.positions?.terrain?.[n.id];
          if(pin)b.labelPin=inWorld(pin[0]*W/1280,pin[1]*H/760,W,H);
        }else if(research(n)){
          b.members.push(n);if(n.kind==='topic')b.count++;
          if(n.cats.length===1){if(!n.foldGroup)n.slot=b.slots++;b.single.push(n);}
        }
      }
    }
    for(const b of fields.values()){
      const rr=(22+Math.sqrt(b.single.length)*22)*(narrow?.53:1)/base;
      b.main=b.members.filter(n=>n.kind==='topic'&&n.stage==='主线').length;
      b.w=2*rr;b.h=2*rr*.84;
      if(b.labelPin){b.x=b.labelPin[0];b.y=b.labelPin[1]+b.h*.30;}
      if(b.spec){
        b.baseRx=Math.max(narrow?69:90,w*b.spec.width)/base;
        b.baseRy=Math.max(narrow?63:65,h*b.spec.height)/base;
        b.angle=b.spec.tilt*Math.PI/180;
        b.cos=Math.cos(b.angle);b.sin=Math.sin(b.angle);sizeWash(b,1);
      }
    }
    const dates=nodes.map(n=>Date.parse(n.updated)).filter(Number.isFinite);
    g.dates=dates.length?[Math.min(...dates),Math.max(...dates)]:[0,0];
    // The progress and time lenses leave their first 128 px to the frozen lane band.
    const lm=Math.min(.3,128/Math.max(w,1)),cw=(.975-lm)/5;
    const cells=new Map(),semantic=g.data.semantic||{};
    for(const n of nodes){
      const cat=n.cats[0],b=fields.get(cat),key=cat+'|'+n.stage;
      if(!cells.has(key))cells.set(key,[]);
      n.cell=cells.get(key);n.cellIndex=n.cell.length;n.cell.push(n);
      n.fieldCats=n.cats;
      const jitter=hash(n.id+'a')-.5,jy=hash(n.id+'b')-.5;
      let [x,y]=at(narrow?.52:.1,narrow?.46:.85);
      if(n.cats.length>1){
        x=0;y=0;
        for(const group of n.cats){const f=fields.get(group);x+=f.x/n.cats.length;y+=f.y/n.cats.length;}
      }else if(b){x=b.x;y=b.y;}
      if(n.tray||research(n)&&n.cats.length===1&&!n.foldGroup){
        const j=n.slot,spread=(narrow?.46:1)/base;
        const angle=j*golden+hash(cat||'unclassified')*TAU;
        const r=22*Math.sqrt(j+.5)*spread;
        const sp=semantic[n.id]||[0,0];
        x+=Math.cos(angle)*r+spread*(10*sp[0]+9*jitter);
        y+=Math.sin(angle)*r*.84+spread*(8*sp[1]+9*jy);
      }
      const col=Math.max(0,n.stageIndex),f=(Date.parse(n.updated)-g.dates[0])/(g.dates[1]-g.dates[0]||1);
      const near=n.incident.map(e=>semantic[(e.a===n?e.b:e.a).id]).filter(Boolean);
      const sp=semantic[n.id]||(near.length?near.reduce((s,q)=>[s[0]+q[0]/near.length,s[1]+q[1]/near.length],[0,0]):null);
      // Projected y keeps 12% of the frame clear at the top: the frozen band takes 26 px and the
      // uppermost cluster needs room above its outline for a level name.
      n.targets={terrain:[x,y],network:at(.5,.5),river:at(lm+col*cw,.5),
        time:at(Number.isFinite(f)?lm+(.795-lm)*f:.97,b?.members.length?.08+.80*(domains.indexOf(cat)+.5)/domains.length+jy*.065:.92+jy*.05),
        semantic:at(sp?.46+.40*sp[0]:.935+jitter*.03,sp?.52+.40*sp[1]:.5+jy*.85)};
    }
    // A group opens into a tight clump around its own dot. Its disk belongs to it: other
    // topics of the field step outside, and two groups of one field stand apart.
    // Design value: Packing pitch 7.2, the 8 px rim and the 6 px gap, settled 2026-12-16.
    const spread=(narrow?.46:1)/base,disks=[];
    for(const n of nodes){
      if(!n.groupMembers)continue;
      const [gx,gy]=n.targets.terrain,turn=hash(n.id+'fold')*TAU;
      for(const [k,m] of [...n.groupMembers].sort((a,b)=>(b.keyMember|0)-(a.keyMember|0)).entries()){
        const angle=turn+k*golden,r=n.inkRadius+5+7.2*Math.sqrt(k+.5)*spread;
        m.targets.terrain=[gx+Math.cos(angle)*r,gy+Math.sin(angle)*r];
      }
      const R=Math.max(...n.groupMembers.map(m=>Math.hypot(m.targets.terrain[0]-gx,m.targets.terrain[1]-gy)+m.inkRadius))+8*spread;
      disks.push({n,R});
    }
    const shift=(d,dx,dy)=>{for(const v of [d.n,...d.n.groupMembers]){v.targets.terrain[0]+=dx;v.targets.terrain[1]+=dy;}};
    for(let pass=0;pass<8;pass++)for(const [i,a] of disks.entries())for(const b of disks.slice(i+1)){
      const [ax,ay]=a.n.targets.terrain,[bx,by]=b.n.targets.terrain;
      const d=Math.hypot(bx-ax,by-ay)||1e-6,need=a.R+b.R+6*spread;
      if(d>=need)continue;
      const ux=(bx-ax)/d||1,uy=(by-ay)/d,push=(need-d)/2;
      shift(a,-ux*push,-uy*push);shift(b,ux*push,uy*push);
    }
    for(const v of nodes){
      if(!research(v)||v.foldGroup||v.groupMembers||v.tray)continue;
      for(const {n,R} of disks){
        const t=v.targets.terrain,[hx,hy]=n.targets.terrain,lim=R+v.inkRadius+16*spread;
        const dx=t[0]-hx,dy=t[1]-hy,d=Math.hypot(dx,dy);
        if(d>=lim)continue;
        const a=d>1e-6?Math.atan2(dy,dx):hash(v.id)*TAU;
        t[0]=hx+Math.cos(a)*lim;t[1]=hy+Math.sin(a)*lim;
      }
    }
    river(g,nodes,px,domains,{w,h,narrow,lm});
    timeline(g,nodes,px,domains,{w,h,narrow,lm});
    // Connected components and their positions are deterministic for a given source/lens.
    for(const n of nodes.filter(n=>['institution','team','person'].includes(n.kind))){
      const peers=n.incident.map(e=>e.a===n?e.b:e.a).filter(p=>research(p)&&!p.tray);
      if(peers.length){
        const [x,y]=peers.reduce(([x,y],p)=>[x+p.targets.terrain[0]/peers.length,y+p.targets.terrain[1]/peers.length],[0,0]);
        n.targets.terrain=[x+16/base,y+42/base];
      }
    }
    // Unclassified cross-domain topics (the 横向 deliveries) stay parked on the
    // terrain but always belong to the collaboration network.
    const parked=n=>n.tray&&!n.cross;
    const networkEdges=g.edges.filter(e=>e.collaboration&&!e.viaMember&&!e.a.foldedUnit&&!e.b.foldedUnit&&(g.trayOpen||(!parked(e.a)&&!parked(e.b))));
    const net=new Map();
    for(const {a,b} of networkEdges){
      if(!net.has(a))net.set(a,[]);if(!net.has(b))net.set(b,[]);
      net.get(a).push(b);net.get(b).push(a);
    }
    const seen=new Set(),parts=[];
    for(const n of net.keys()){
      if(seen.has(n))continue;
      const part=[],stack=[n];seen.add(n);
      while(stack.length){const v=stack.pop();part.push(v);for(const next of net.get(v))if(!seen.has(next)){seen.add(next);stack.push(next);}}
      parts.push(part);
    }
    parts.sort((a,b)=>b.length-a.length);
    const positions=narrow?[[.45,.4],[.33,.13],[.71,.23],[.73,.64],[.30,.78],[.27,.59],[.63,.90]]:
      [[.44,.44],[.20,.19],[.71,.25],[.77,.70],[.29,.79],[.11,.54],[.56,.84]];
    parts.forEach((part,i)=>{
      const [cx,cy]=at(...(positions[i]||[.5+.37*Math.cos(i*golden),.5+.37*Math.sin(i*golden)]));
      part.sort((a,b)=>net.get(b).length-net.get(a).length||a.i-b.i);
      part.forEach((n,j)=>{
        const angle=j*golden+hash(part[0].id)*TAU,r=(narrow?20:37)*Math.sqrt(j)/base;
        n.targets.network=[cx+r*Math.cos(angle),cy+r*Math.sin(angle)];
      });
    });
    g.networkRegions=networkLayout([...seen],networkEdges,at,base);
    const row=Object.values(layout.tracks||{}).flat().find(r=>r.kind==='group'&&!r.ids.length);
    if(row){
      const [x,y]=at(.945,.88);
      g.emptyGroup={id:'layout-'+row.key,name:row.title,title:row.title,kind:'group',layoutRow:true,
        x,y,r:4.3*(narrow?.68:1)/base,cats:[],domains:[],links:{},incident:[],stage:'待核',inLens:true};
    }else g.emptyGroup=null;
    g.field=fields;g.trayNodes=new Set(tray.map(n=>n.id));g.networkNodes=seen;g.networkComponents=parts.length;
    g.axisStart=at(lm,0);g.axisEnd=at(.975,1);g.timeEnd=at(.795,0)[0];
  }
  // Partners orbit the topics they work on. Anchor on where the topic actually
  // sits: a saved pin wins over its computed target, so a moved topic keeps its
  // collaborators beside it instead of stranding them at the old default spot.
  const partnerKinds=new Set(['person','team','institution']);
  // An institution reached through a person's 单位 edge is that person's
  // affiliation. On the terrain it folds into the person instead of drawing
  // its own symbol and a second line to the topic.
  const affiliation=n=>n.kind==='institution'&&n.incident.some(e=>e.relation==='单位'&&(e.a===n?e.b:e.a).kind==='person');
  function orbitPartners(g,anchor){
    const groups=new Map(),order={person:0,team:1,institution:2},base=g.base||1;
    for(const n of g.nodes){
      if(!partnerKinds.has(n.kind)||affiliation(n))continue;
      const peers=n.incident.map(e=>e.a===n?e.b:e.a).filter(p=>research(p)&&!p.tray);
      if(!peers.length)continue;
      const key=peers.map(p=>p.id).sort().join('|');
      if(!groups.has(key))groups.set(key,{peers,list:[]});
      groups.get(key).list.push(n);
    }
    for(const {peers,list} of groups.values()){
      const points=peers.map(anchor);
      const cx=points.reduce((s,p)=>s+p[0],0)/points.length,cy=points.reduce((s,p)=>s+p[1],0)/points.length;
      list.sort((a,b)=>order[a.kind]-order[b.kind]||a.i-b.i);
      // Design value: A fan below the topic, 38° apart, just outside its largest dot.
      const reach=(Math.max(...peers.map(p=>p.inkRadius||3.8))+20)*(g.portrait?.68:1)/base,step=.66;
      list.forEach((n,j)=>{
        const a=Math.PI/2+(j-(list.length-1)/2)*step;
        n.targets.terrain=[cx+reach*Math.cos(a)*1.25,cy+reach*Math.sin(a)];
      });
    }
  }
  // Collaboration network: a deterministic force layout seeded by the component
  // spiral. With both kinds present, cross-domain topics lean left and in-field
  // topics right, so the page reads as two regions joined by shared partners.
  // Design value: Lean targets .25/.68, edge lengths (单位 .2k keeps a unit's people
  // together inside its bubble) and pull strengths.
  function networkLayout(list,edges,at,base=1){
    const N=list.length;if(N<2)return [];
    const index=new Map(list.map((n,i)=>[n,i])),P=list.map(n=>[...n.targets.network]),D=list.map(()=>[0,0]);
    const [x0,y0]=at(.07,.1),[x1,y1]=at(.93,.9),W=x1-x0,H=y1-y0,k=Math.sqrt(W*H/N)*.8;
    const split=list.some(n=>n.cross)&&list.some(n=>research(n)&&!n.cross);
    const [cx,cy]=at(.5,.5),[left]=at(.25,.5),[right]=at(.68,.5);
    const links=[];
    for(const e of edges){
      const a=index.get(e.a),b=index.get(e.b);
      if(a!=null&&b!=null)links.push([a,b,e.relation==='单位'?.2:1]);
    }
    let t=W*.06;
    for(let it=0;it<320;it++){
      for(const d of D){d[0]=0;d[1]=0;}
      for(let i=0;i<N;i++)for(let j=i+1;j<N;j++){
        let dx=P[i][0]-P[j][0],dy=P[i][1]-P[j][1],d2=dx*dx+dy*dy;
        if(d2<1e-6){dx=(hash(list[i].id+list[j].id)-.5)*k*.01;dy=k*.01;d2=dx*dx+dy*dy;}
        const f=k*k/d2;D[i][0]+=dx*f;D[i][1]+=dy*f;D[j][0]-=dx*f;D[j][1]-=dy*f;
      }
      for(const [a,b,w] of links){
        const dx=P[a][0]-P[b][0],dy=P[a][1]-P[b][1],f=Math.hypot(dx,dy)/(k*w);
        D[a][0]-=dx*f;D[a][1]-=dy*f;D[b][0]+=dx*f;D[b][1]+=dy*f;
      }
      list.forEach((n,i)=>{
        const tx=split&&research(n)?(n.cross?left:right):cx;
        D[i][0]+=(tx-P[i][0])*(split&&research(n)?.5:.1);D[i][1]+=(cy-P[i][1])*.2;
        const len=Math.hypot(D[i][0],D[i][1])||1,step=Math.min(len,t);
        P[i][0]+=D[i][0]/len*step;P[i][1]+=D[i][1]/len*step;
      });
      t*=.985;
    }
    const xs=P.map(p=>p[0]),ys=P.map(p=>p[1]);
    const bx=[Math.min(...xs),Math.max(...xs)],by=[Math.min(...ys),Math.max(...ys)];
    // Fill the plate: each axis scales on its own, within 1.6x of the other.
    let sx=W/Math.max(bx[1]-bx[0],1e-6),sy=H/Math.max(by[1]-by[0],1e-6);
    sx=Math.min(sx,sy*1.6,3);sy=Math.min(sy,sx*1.6,3);
    const mx=(bx[0]+bx[1])/2,my=(by[0]+by[1])/2;
    list.forEach((n,i)=>{n.targets.network=[cx+(P[i][0]-mx)*sx,cy+(P[i][1]-my)*sy];});
    // A unit's bubble holds only its own people: everything else steps out past
    // the rim, and two bubbles do not overlap.
    // Design value: 10 px clearance at 1x outside a bubble.
    const homes=list.filter(n=>n.home);
    for(let pass=0;pass<12;pass++){
      const shapes=homes.map(u=>{
        const people=u.home.filter(p=>index.has(p));if(!people.length)return null;
        const x=people.reduce((s,p)=>s+p.targets.network[0],0)/people.length,y=people.reduce((s,p)=>s+p.targets.network[1],0)/people.length;
        const r=Math.max(...people.map(p=>Math.hypot(p.targets.network[0]-x,p.targets.network[1]-y)))+22/base;
        u.targets.network=[x,y];return {u,people,x,y,r};
      }).filter(Boolean);
      let moved=false;
      for(const h of shapes){
        for(const n of list){
          if(n===h.u||h.people.includes(n)||n.home)continue;
          const t=n.targets.network,dx=t[0]-h.x,dy=t[1]-h.y,d=Math.hypot(dx,dy)||1e-6,need=h.r+((n.inkRadius||4)+10)/base;
          if(d<need){t[0]=h.x+dx/d*need;t[1]=h.y+dy/d*need;moved=true;}
        }
        for(const o of shapes){
          if(o===h)continue;
          const dx=o.x-h.x,dy=o.y-h.y,d=Math.hypot(dx,dy)||1e-6,need=h.r+o.r+10/base;
          if(d>=need)continue;
          const push=(need-d)/2;
          for(const m of o.people){m.targets.network[0]+=dx/d*push;m.targets.network[1]+=dy/d*push;}
          for(const m of h.people){m.targets.network[0]-=dx/d*push;m.targets.network[1]-=dy/d*push;}
          moved=true;
        }
      }
      if(!moved)break;
    }
    if(!split)return [];
    // Region captions sit above each side's topics, at their mean x.
    const top=Math.min(...list.map(n=>n.targets.network[1]))-(y1-y0)*.1;
    return [['跨领域 · 横向',true],['领域内合作',false]].map(([text,cross])=>{
      const xs=list.filter(n=>research(n)&&n.cross===cross).map(n=>n.targets.network[0]);
      return {text,cross,x:xs.reduce((a,b)=>a+b,0)/xs.length,y:top};
    });
  }
  // The bubble a unit draws around its people on the network, in world units.
  // Design value: Padding of 22 px at 1x around the outermost portrait.
  function homeShape(g,n){
    const list=n.home.filter(p=>p.inLens);if(!list.length)return null;
    const x=list.reduce((s,p)=>s+p.x,0)/list.length,y=list.reduce((s,p)=>s+p.y,0)/list.length;
    const r=Math.max(...list.map(p=>Math.hypot(p.x-x,p.y-y)))+22/(g.base||1);
    return {x,y,r,list};
  }
  window.panoramaMotionPresets={
    quiet:{velocityDecay:.64,linkStrength:.10,repulsion:16,opening:.45},
    lively:{velocityDecay:.42,linkStrength:.17,repulsion:30,opening:.70},
    bold:{velocityDecay:.25,linkStrength:.26,repulsion:52,opening:.9}
  };
  // A member stays out while its group is closed, unless the reader asked for it.
  // With the group layer off there is no hub to fold into, so every member shows.
  const folded=(g,n)=>!!n.foldGroup&&!n.keyMember&&n.foldGroup.inLens!==false&&!g.trackIds?.has(n.id)&&g.focused!==n.id&&g.focused!==n.foldGroup.id&&
    !g.selected?.has(n.id)&&!g.matches?.has(n.id);
  const foldCount=(g,n)=>n.groupMembers?n.groupMembers.filter(m=>folded(g,m)).length:0;
  window.PanoramaModel={motion,read,prepare,stageMoves,folded,foldCount,homeShape,orbitPartners,affiliation,controllers,readControllers,portraits,setActivity,stepActivity,stateNames,shapeOf,classifyEdge,isCollaboration,hash,clamp,inWorld,stages,TAU,research,fields:fieldStyles,setFields,washStops,washEffective,sizeWash};
})();

/* Screen-space geometry. model.js also runs in a controller worker. */
(() => {
  'use strict';
  if(typeof window==='undefined')return;
  const {PI,abs,acos,asin,atan2,ceil,cos,exp,expm1,floor,hypot,log,log1p,max,min,sin,sqrt}=Math;
  const TAU=2*PI, HALF=PI/2;
  const wrap=a=>a-TAU*floor((a+PI)/TAU);
  function readable(a){
    const t=wrap(a);
    return t<=-HALF?t+PI:t>HALF?t-PI:t;
  }
  function advance(widths,tracking){
    let length=max(0,widths.length-1)*tracking;
    for(const w of widths)length+=w;
    return length;
  }

  // Circle penetration in glyph-local coordinates (signed distance to a box).
  function depth(x,y,hw,hh,r){
    const dx=abs(x)-hw,dy=abs(y)-hh;
    if(dx>=r||dy>=r)return 0;
    if(dx<=0||dy<=0)return r-max(dx,dy);
    return max(0,r-sqrt(dx*dx+dy*dy));
  }

  function arcLayout({cx,cy,r,widths,ascent=9,gap=4,tracking=.6,prefer=-HALF,
                      sweep=.95*PI,obstacles=[],step=PI/72,bias=.35}){
    const n=widths.length,length=advance(widths,tracking),base=r+gap,hh=ascent/2;
    if(!n)return {glyphs:[],center:prefer,fits:true,overlap:0};
    let widest=0;
    for(const w of widths)widest=max(widest,w);
    if(!(step>0))throw new RangeError('step must be positive');
    // Flipping individual letters across a vertical tangent would reverse
    // part of the word and turn ink into the disk. Test the two extreme
    // centers in reading order, retaining a fallback for overlong strings.
    const before=(length-widths[0])/2,after=(length-widths[n-1])/2;
    function upright(a){
      return a>0?a+before/(base+ascent)<=PI&&a-after/(base+ascent)>0:
                 a-before/base> -PI&&a+after/base<=0;
    }
    const count=!obstacles.length&&upright(wrap(prefer))?1:max(1,ceil(TAU/step));
    const cost=new Float64Array(count);
    const ac=new Float64Array(count),as=new Float64Array(count);
    const invalid=Infinity;
    let valid=false;
    for(let k=0;k<count;k++){
      const theta=wrap(prefer+k*step);
      if(upright(theta))valid=true;else cost[k]=invalid;
      ac[k]=cos(theta);
      as[k]=sin(theta);
    }
    if(!valid)cost.fill(0);
    // The middle of the ink is on the same ring for both directions.
    // For an overlong fallback, use a disk about the baseline instead.
    const bound=hypot(widest/2,valid?hh:ascent);
    // Invert the search: a letter can only hit a circle over a short range
    // of center angles. Accumulate just those grid cells, split at the seam.
    for(const dir of [1,-1]){
      const radius=dir>0?base:base+ascent;
      if(!obstacles.length)break;
      const ring=valid?base+hh:radius;
      // Permitted center interval in reading order.
      const mid=-HALF+(valid?(before-after)/(2*radius):0);
      const span=HALF-(valid?(before+after)/(2*radius):0);
      if(span<0)continue;
      const letters=[];
      let s=-length/2;
      for(const w of widths){
        const a=dir*(s+w/2)/radius;
        letters.push({a,c:cos(a),s:sin(a),hw:w/2});
        s+=w+tracking;
      }
      for(const o of obstacles){
        const x=o.x-cx,y=o.y-cy,d=sqrt(x*x+y*y),reach=o.r+bound;
        if(abs(d-ring)>reach)continue;
        // Bound the center by the glyph's circumscribed disk, then its
        // tangent projection. Reject the opposite reading direction early.
        let half=reach>=d+ring?PI:acos(min(1,(d*d+ring*ring-reach*reach)/(2*d*ring)));
        if(half<HALF)half=min(half,asin(min(1,(o.r+widest/2)/d)));
        const angle=atan2(y,x),a=angle-prefer;
        if(dir*angle>0&&min(abs(angle),PI-abs(angle))>half+(valid?0:length/(2*radius)))continue;
        for(let j=0;j<n;j++){
          const g=letters[j];
          if(abs(wrap(dir*(angle-g.a)-mid))>span+half)continue;
          // A disk covering the whole circle has just one interval [0, 2π).
          const off=a-g.a,theta=half===PI?PI:off-TAU*floor(off/TAU);
          for(let lap=theta+half>TAU?-1:0;lap<=(theta<half?1:0);lap++){
            const b=theta+lap*TAU;
            const lo=max(0,ceil((b-half)/step)),hi=min(count-1,floor((b+half)/step));
            for(let k=lo;k<=hi;k++){
              if(cost[k]===invalid||(as[k]>0)!==(dir<0))continue;
              const ux=ac[k]*g.c-as[k]*g.s,uy=as[k]*g.c+ac[k]*g.s;
              // The exact vertical tangent reads downwards on either side.
              const inward=abs(uy)<1e-14?ux<0:uy>0;
              cost[k]+=depth(y*ux-x*uy,x*ux+y*uy-radius+(inward?hh:-hh),g.hw,hh,o.r);
            }
          }
        }
      }
    }
    let center,overlap=Infinity,best=Infinity;
    for(let k=0;k<count;k++){
      const a=k*step,score=cost[k]+bias*min(a,TAU-a);
      if(cost[k]===0?overlap>0||score<best:overlap>0&&score<best){
        best=score;overlap=cost[k];center=wrap(prefer+a);
      }
    }
    const lower=sin(center)>0,dir=lower?-1:1,radius=lower?base+ascent:base;
    let s=-length/2;
    const glyphs=[];
    for(const w of widths){
      const a=center+dir*(s+w/2)/radius;
      s+=w+tracking;
      glyphs.push({x:cx+radius*cos(a),y:cy+radius*sin(a),rot:readable(a+dir*HALF)});
    }
    return {glyphs,center,fits:valid&&length<=sweep*radius,overlap};
  }

  function chaikin(points,closed){
    const out=closed?[]:[points[0]];
    for(let i=0;i<points.length-(closed?0:1);i++){
      const [x,y]=points[i],[u,v]=points[(i+1)%points.length];
      out.push([.75*x+.25*u,.75*y+.25*v],[.25*x+.75*u,.25*y+.75*v]);
    }
    if(!closed)out.push(points[points.length-1]);
    return out;
  }

  // Retain the knots so even a short, sharp reversal contributes to the
  // cumulative absolute turn. Subdivide straight runs at most 2 px apart.
  function measure(points,closed){
    const edges=[];
    let length=0,turn=0;
    for(let i=0;i<points.length-(closed?0:1);i++){
      const [x,y]=points[i],[u,v]=points[(i+1)%points.length];
      const d=hypot(u-x,v-y);
      if(!d)continue;
      const dx=(u-x)/d,dy=(v-y)/d,a=atan2(dy,dx),count=ceil(d/2);
      if(edges.length)turn+=abs(wrap(a-edges[edges.length-1].a));
      for(let j=0;j<count;j++){
        const t=d*j/count;
        edges.push({s:length+t,x:x+t*dx,y:y+t*dy,dx,dy,a,turn});
      }
      length+=d;
    }
    if(closed&&length)turn+=abs(wrap(edges[0].a-edges[edges.length-1].a));
    function at(s){
      const lap=closed?floor(s/length):0;
      s-=lap*length;
      let lo=0,hi=edges.length;
      while(hi-lo>1){
        const mid=(lo+hi)>>1;
        if(edges[mid].s<=s)lo=mid;else hi=mid;
      }
      const e=edges[lo],d=s-e.s;
      return {x:e.x+d*e.dx,y:e.y+d*e.dy,dx:e.dx,dy:e.dy,a:e.a,turn:e.turn+lap*turn};
    }
    return {length,edges,at};
  }
  function inside(points,x,y){
    let hit=false;
    for(let i=0,j=points.length-1;i<points.length;j=i++){
      const a=points[i],b=points[j];
      if((a[1]>y)!==(b[1]>y)&&x<a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))hit=!hit;
    }
    return hit;
  }

  function pathTextLayout(points,widths,{closed=true,ascent=9,gap=4,tracking=.6,
                          smooth=2,maxTurn=PI/7,obstacles=[],prefer=null}={}){
    if(!widths.length)return {glyphs:[],fits:true,overlap:0};
    if(points.length<2)return {glyphs:[],fits:false,overlap:0};
    let area=0,line=points;
    if(closed)for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length];
      area+=a[0]*b[1]-b[0]*a[1];
    }
    const side=area<0?-1:1;
    for(let i=0;i<smooth;i++)line=chaikin(line,closed);
    const {length,edges,at}=measure(line,closed);
    if(!length)return {glyphs:[],fits:false,overlap:0};
    const need=advance(widths,tracking),span=min(length,need),ratio=need?span/need:1;
    const hh=ascent/2,px=prefer?.x??prefer?.[0],py=prefer?.y??prefer?.[1];
    let best;
    function consider(start){
      const mid=at(start+span/2),dir=mid.dx<0||(mid.dx===0&&mid.dy<0)?-1:1;
      const distance=prefer?(mid.x-px)**2+(mid.y-py)**2:0;
      const curve=at(start+span-1e-9).turn-at(start).turn;
      let cursor=dir>0?start:start+span,peak=0,overlap=0,reverses=false;
      const glyphs=[];
      for(const w of widths){
        const end=cursor+dir*w*ratio,p=at((cursor+end)/2);
        const turn=at(max(cursor,end)-1e-9).turn-at(min(cursor,end)).turn;
        peak=max(peak,turn);
        cursor=end+dir*tracking*ratio;
        const forward=p.dx<0||(p.dx===0&&p.dy<0)?-1:1;
        if(forward!==dir)reverses=true;
        // Screen-left is (dy,-dx). Where the tops face the path, move the
        // baseline an extra ascent so the nearest ink still clears the gap.
        const offset=side*(gap+(forward===side?0:ascent));
        const x=p.x+p.dy*offset,y=p.y-p.dx*offset;
        glyphs.push({x,y,rot:readable(p.a)});
        for(const o of obstacles){
          const dx=o.x-x,dy=o.y-y;
          overlap+=depth(dx*p.dx+dy*p.dy,forward*(dy*p.dx-dx*p.dy)+hh,w/2,hh,o.r);
        }
      }
      const fits=need<=length&&!reverses&&peak<=maxTurn;
      // Only test the original polygon for contenders. Corner cutting can
      // otherwise put a mathematically outward offset inside the input hull.
      const rank=fits?[0,overlap,curve,distance]:[1,peak,curve,overlap,distance];
      function improves(){
        if(!best)return true;
        for(let i=0;i<rank.length;i++){
          const d=rank[i]-best.rank[i];
          if(abs(d)>1e-10)return d<0;
        }
        return false;
      }
      if(!improves())return;
      if(closed&&glyphs.some(g=>inside(points,g.x,g.y)||
          inside(points,g.x+ascent*sin(g.rot),g.y-ascent*cos(g.rot)))){
        rank.splice(0,rank.length,2,peak,curve,overlap,distance);
        if(!improves())return;
      }
      best={rank,glyphs,fits:rank[0]===0,overlap};
    }
    for(const e of edges){
      if(!closed&&e.s>=length-span)break;
      consider(e.s);
    }
    if(!closed)consider(length-span);
    return {glyphs:best.glyphs,fits:best.fits,overlap:best.overlap};
  }

  function flowBands({columns,flows,unit=3,min:minimum=1.5,gap=1,samples=24}){
    const stacks=columns.map(()=>({out:[],in:[]})),forward=[],reverse=[];
    for(const {from,to,value} of flows){
      if(from>to)reverse.push({from,to,value});
      if(from>=to)continue;
      const link={from,to,value,w:max(minimum,value*unit)};
      stacks[from].out.push(link);
      stacks[to].in.push(link);
      forward.push(link);
    }
    function stack(list,yc,key,end){
      list.sort((a,b)=>a[key]-b[key]);
      const height=list.reduce((h,b)=>h+b.w,0)+gap*max(0,list.length-1);
      let y=yc-height/2;
      for(const b of list){
        b[end]=y;
        y+=b.w+gap;
      }
      return yc-height/2;
    }
    const tops=stacks.map((s,i)=>min(stack(s.out,columns[i].yc,'to','y0'),
                                      stack(s.in,columns[i].yc,'from','y1')));
    const count=max(2,floor(samples));
    const bands=forward.map(({from,to,value,w,y0,y1})=>{
      const x0=columns[from].x1,x1=columns[to].x0,poly=[];
      for(let i=0;i<count;i++){
        const t=i/(count-1),u=1-t;
        const x=x0+(x1-x0)*t*(3*u*u*.45+3*u*t*.55+t*t);
        const y=y0+(y1-y0)*t*t*(3-2*t);
        poly[i]=[x,y];
        poly[2*count-1-i]=[x,y+w];
      }
      return {from,to,value,poly};
    });
    const center=i=>(columns[i].x0+columns[i].x1)/2;
    const back=reverse.map(({from,to,value})=>{
      // Design value: No column heights are supplied. Use the higher stack
      // top and a quadratic control point half a horizontal span above both.
      const x0=center(from),x1=center(to),y0=tops[from],y1=tops[to];
      const control=min(y0,y1)-abs(x1-x0)/2,path=[];
      for(let i=0;i<count;i++){
        const t=i/(count-1),u=1-t;
        path.push([x0+(x1-x0)*t,u*u*y0+2*u*t*control+t*t*y1]);
      }
      return {from,to,value,path};
    });
    return {bands,back};
  }

  function timeScale({start,now,width,focusDays=28,focusShare=.45,tz=8}){
    const day=86400000,offset=tz*day/24,f=focusDays*day;
    const join=max(start,now-f),past=join-start,A=past?width*(1-focusShare):0;
    const slope=(width-A)/(now-join);
    // With z=ln(1+past/k), C1 is expm1(z)/z = slope*past/A.
    // The negative root (k < -past) covers a short context. z=0 is linear.
    const ratio=past?slope*past/A:1;
    let lo=ratio<1?-1/ratio:0,hi=ratio>1?2*log1p(ratio):0;
    for(let i=0;i<64&&lo<hi;i++){
      const z=(lo+hi)/2;
      if(expm1(z)/z<ratio)lo=z;else hi=z;
    }
    const z=(lo+hi)/2,q=expm1(z);
    function x(t){
      if(t===start)return 0;
      if(t===now)return width;
      if(t>=join)return A+(t-join)*slope;
      if(!z)return A*(t-start)/past;
      // For very short contexts 1+q can round to zero near start.
      const v=z< -1?log((t-start)/past+exp(z)*(join-t)/past):log1p(q*(join-t)/past);
      return A*(1-v/z);
    }
    function invert(px){
      if(px===0)return start;
      if(px===width)return now;
      if(px>=A)return join+(px-A)/slope;
      return z?join-past*expm1(z*(1-px/A))/q:start+past*px/A;
    }
    // x0/x1 are unscaled world coordinates. Resolve all calendar tiers in
    // one pass across the join, giving month starts priority over Mondays.
    function ticks({minPx=46,scale=1,x0=0,x1=width}={}){
      const out=[];
      if(scale<=0||x1<x0||x1<0||x0>width)return out;
      const first=invert(max(0,x0)),last=invert(min(width,x1));
      let t=floor((last+offset)/day)*day-offset;
      while(t>=first){
        const date=new Date(t+offset),m=date.getUTCMonth()+1,d=date.getUTCDate();
        const weekday=(date.getUTCDay()+6)%7,major=d===1;
        const density=day*scale*slope/(t>=join?1:1+q*((join-t)/past));
        if(major||density>=minPx||(!weekday&&7*density>=minPx)){
          const px=x(t)*scale,prev=out[out.length-1];
          const label=major?(m===1?date.getUTCFullYear()+'年':'')+m+'月':m+'/'+d;
          if(prev&&prev.px-px<minPx){
            if(major&&!prev.major)out.pop();
          }
          if(!out.length||out[out.length-1].px-px>=minPx)out.push({t,px,label,major});
        }
        // Going backwards, density cannot increase on the compressed branch.
        let skip=1;
        if(z>=0&&density<minPx){
          const toMonth=d>1?d-1:new Date(t+offset-day).getUTCDate();
          skip=7*density<minPx?toMonth:min(toMonth,weekday||7);
        }
        t-=skip*day;
      }
      return out.reverse();
    }
    return {x,invert,ticks};
  }

  window.PanoramaGeometry={arcLayout,pathTextLayout,flowBands,timeScale};
})();
