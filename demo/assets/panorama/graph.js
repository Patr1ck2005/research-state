/* One main-thread d3 simulation and a demand-driven Pixi scene. */
(() => {
  'use strict';
  const {clamp,prepare,read}=PanoramaModel;
  const now=()=>performance.now();
  const fitPadding=24,maxZoom=8,panSlack=.2;
  // Previous full speeds in CSS pixels per millisecond, independent of world scale.
  const edgeSpeed=1.36,keySpeed=1.44;
  const lensNames=['terrain','network','river','time','semantic'];
  const defaults={writable:false,filter(){return false;},filtered(){return false;},zoom(){},focus(){},lens(){},selection(){},tag(){},pin(){},pins(){},view(){},layers(){},error(){}};
  // Layers the reader switches per lens. A layer that is off leaves the lens and the
  // simulation, so the rest closes up instead of holding room for what is hidden.
  // Only lenses a layer lists offer it; the value is its default there.
  // Design value: Default sets per lens, from the 2026-12-14 plan.
  const layers=[
    {id:'research-groups',name:'研究组',lenses:{terrain:true,river:true,time:true,semantic:false}},
    {id:'partners',name:'合作者',lenses:{terrain:false,network:true,river:false,time:false,semantic:false}},
    {id:'units',name:'单位',lenses:{terrain:false,network:true,river:false,time:false,semantic:false}},
    {id:'relations',name:'课题间关系线',lenses:{terrain:true,river:false,time:false,semantic:false}},
    {id:'field-wash',name:'领域底色',lenses:{terrain:true}},
    {id:'activity',name:'提示标签',lenses:{terrain:true}},
    {id:'roles',name:'作者角色色块',lenses:{terrain:true,network:false,river:true,time:false,semantic:false}},
    {id:'flows',name:'阶段流向',lenses:{river:true}},
 {id:'clusters',name:'语义聚类',lenses:{semantic:true}},
 {id:'cards',name:'近景卡片',lenses:{terrain:true,network:true,river:false,time:false,semantic:false}}
  ];
  const layerById=new Map(layers.map(l=>[l.id,l]));
  const layerOf=n=>n.kind==='group'?'research-groups':n.kind==='person'||n.kind==='team'?'partners':n.kind==='institution'?'units':null;
  function motion(m={}){
    const preset=Object.hasOwn(panoramaMotionPresets,m.preset)?m.preset:'lively',base=panoramaMotionPresets[preset];
    return {preset,velocityDecay:clamp(m.velocityDecay??base.velocityDecay,.1,.85),
      linkStrength:clamp(m.linkStrength??base.linkStrength,.02,.6),repulsion:clamp(m.repulsion??base.repulsion,4,140),
      opening:clamp(m.opening??base.opening,.15,1.8)};
  }
  function linkFactor(g,e){
    const degree=Math.max(1,Math.min(e.a.lensDegree,e.b.lensDegree));
    // The collaboration network has a precomputed layout; springs only settle it.
    // A group's own topics are held by their slots around it, not by a spring.
    if(g.lens==='terrain'&&e.relation==='组内课题'&&(e.a.foldGroup===e.b||e.b.foldGroup===e.a))return 0;
    return (e.depth==='深度合作'?1.4:.85)/Math.sqrt(degree)*(g.lens==='network'?.25:1);
  }
  function regionForce(nodes,on,hubOf){
    // An open group's disk belongs to it: any free node of another kind is pushed out.
    // Design value: 10-unit clearance; strength 0.7 per tick at full heat.
    let alpha=1;
    const force=a=>{
      if(!on())return;alpha=a;
      const hubs=new Map();
      for(const n of nodes){const h=hubOf(n);if(!h)continue;
        const d=Math.hypot(n.x-h.x,n.y-h.y)+n.r;hubs.set(h,Math.max(hubs.get(h)||0,d));}
      for(const [h,R] of hubs)for(const n of nodes){
        if(n===h||hubOf(n)||n.fx!=null||n.kind==='category')continue;
        const dx=n.x-h.x,dy=n.y-h.y,d=Math.hypot(dx,dy)||1e-6,lim=R+n.r+10;
        if(d>=lim)continue;
        const k=(lim-d)*.7*alpha;n.vx+=dx/d*k;n.vy+=dy/d*k;
      }
    };
    force.initialize=list=>{nodes=list;};
    return force;
  }
  const linkDistance=e=>e.a.r+e.b.r+(e.depth==='深度合作'?17:e.depth==='指导'?30:40);
  class RemoteForce {
    constructor(g){
      this.g=g;this.epoch=0;this.seq=0;this.lastPin=new Uint32Array(g.nodes.length);
      const worker=this.worker=new Worker('assets/panorama/force-worker.js',{name:'panorama-d3-force'});
      worker.onmessage=({data})=>{this.busy=false;this.result=data;g.paint();};
      worker.onerror=event=>{
        if(g.remote!==this)return;
        g.workerError=event.message||'d3 worker unavailable';this.destroy();g.remote=null;g.heat(.3);
      };
      this.configure();
    }
    configure(){
      const g=this.g;
      const nodes=g.lensNodes.map(n=>({x:n.x,y:n.y,vx:n.vx,vy:n.vy,fx:n.fx,fy:n.fy,tx:n.tx,ty:n.ty,r:n.r,cr:n.cr,pull:n.pull,chargeScale:1,
        group:n.foldGroup?.inLens?n.foldGroup.index:-1,kind:n.kind==='category'?'category':''}));
      const links=g.lensEdges.map(e=>({source:e.a.index,target:e.b.index,distance:linkDistance(e),factor:linkFactor(g,e)}));
      this.freeBuffer=null;
      this.worker.postMessage({op:'init',nodes,links,regions:g.lens==='terrain',motion:this.coefficients(),alpha:g.sim.alpha(),epoch:++this.epoch,seq:++this.seq});
    }
    coefficients(){return {...this.g.motion,alphaDecay:this.g.sim.alphaDecay()};}
    motion(){this.worker.postMessage({op:'motion',motion:this.coefficients()});}
    targets(){
      const g=this.g,v=new Float64Array(g.lensNodes.length*5);
      for(const n of g.lensNodes){const k=n.index*5;v[k]=n.tx;v[k+1]=n.ty;v[k+2]=n.fx??NaN;v[k+3]=n.fy??NaN;v[k+4]=n.pull??NaN;}
      this.worker.postMessage({op:'targets',values:v,regions:g.lens==='terrain',epoch:++this.epoch,seq:++this.seq},[v.buffer]);
    }
    heat(alpha){this.worker.postMessage({op:'heat',alpha,target:this.g.sim.alphaTarget(),seq:++this.seq});}
    pins(members){
      const seq=++this.seq,values=members.filter(n=>n.inLens).map(n=>{this.lastPin[n.i]=seq;return [n.index,n.x,n.y,n.fx,n.fy];});
      this.worker.postMessage({op:'pins',values,target:this.g.sim.alphaTarget(),seq});
    }
    step(){
      if(this.busy)return;this.busy=true;
      const buffer=this.freeBuffer;this.freeBuffer=null;
      this.worker.postMessage({op:'step',buffer},buffer?[buffer]:[]);
    }
    consume(){
      const d=this.result,g=this.g;if(!d)return false;
      this.result=null;if(d.epoch!==this.epoch)return false;
      this.freeBuffer=d.buffer;const p=new Float32Array(d.buffer);
      for(const n of g.lensNodes)if(!n.dragged&&this.lastPin[n.i]<=d.seq){n.x=p[n.index*2];n.y=p[n.index*2+1];}
      if(d.seq===this.seq){g.sim.alpha(d.alpha);g.physicsAwake=d.awake;}
      return true;
    }
    destroy(){this.worker.terminate();this.worker.onmessage=null;this.result=this.freeBuffer=null;}
  }
  class ControllerLens {
    constructor(g){
      this.g=g;
      this.svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      this.svg.setAttribute('class','near-lens');this.svg.setAttribute('aria-label','主控与课题的管理关系');
      g.canvas.after(this.svg);
      this.measure=new OffscreenCanvas(1,1).getContext('2d');
    }
    element(tag,parent,attrs,text){
      const el=document.createElementNS(this.svg.namespaceURI,tag);
      for(const [key,v] of Object.entries(attrs||{}))el.setAttribute(key,String(v));
      if(text!=null)el.textContent=text;
      parent.append(el);return el;
    }
    label(parent,text,x,y,cls,width){
      const el=this.element('text',parent,{x,y,class:cls},text);
      const size=cls==='ctl-meta'||cls==='ctl-warning'?10:cls==='ctl-column'?11:12;
      this.measure.font=size+'px '+(cls==='ctl-topic-name'?'"Plate Serif","Noto Serif SC",Georgia,SimSun,serif':'"Segoe UI","Microsoft YaHei",sans-serif');
      if(width&&this.measure.measureText(text).width>width){
        let prefix=text;
        while(prefix.length&&this.measure.measureText(prefix+'…').width>width)prefix=prefix.slice(0,-1);
        el.textContent=prefix+'…';this.element('title',el,{},text);
      }
      return el;
    }
    build(){
      const g=this.g,data=g.controllerData||g.data.controllers||{},items=data.items||[],edges=data.edges||[];
      const coord=items.filter(c=>c.coordinator),cols=['Claude Code',...(data.sections||[]).filter(s=>s!=='未分组'),'未分组'];
      const width=180,gap=8;
      const xcol=i=>i*(width+gap);
      const places=new Map(),projects=new Map(),records=new Map(items.map(c=>[c.id,c]));
      const anomalies=data.anomalies||[];
      this.svg.replaceChildren();this.world=this.element('g',this.svg);this.targets=[];this.hot=null;
      const panels=this.element('g',this.world),wires=this.element('g',this.world),marks=this.element('g',this.world);
      // Sidebar groups without a controller would only add empty panels.
      const columns=[...new Set(cols)].filter(s=>items.some(c=>!c.coordinator&&c.section===s));
      this.width=Math.max(columns.length*(width+gap)-gap,coord.length*(width+gap)-gap,width);
      this.height=118;
      for(const e of edges){
        const owner=records.get(e.controller),n=g.byId.get(e.project);
        if(!owner||!n)continue;
        const old=projects.get(n.id);
        if(!old||owner.updated_ms>old.owner.updated_ms||
          (owner.updated_ms===old.owner.updated_ms&&owner.id<old.owner.id))projects.set(n.id,{n,owner});
      }
      const put=(c,x,y)=>{
        const issue=anomalies.find(a=>a.kind==='archived'&&a.controller===c.id),h=issue?58:40;
        const group=this.element('g',marks,{'data-controller':c.id,role:'button',tabindex:0,'aria-label':c.name});
        this.element('rect',group,{x,y,width:width-16,height:h,rx:5,class:'ctl-box'+(issue?' alert':'')});
        const awake=c.goal==='paused'?'author':c.goal==='blocked'?'blocked':Date.now()-c.updated_ms<=86400000?'live':'stale';
        this.element('rect',group,{x:x+9,y:y+13,width:13,height:13,rx:c.harness==='claude'?7:2.5,class:'ctl-icon '+c.harness});
        this.element('circle',group,{cx:x+30,cy:y+19.5,r:3.8,class:'ctl-status '+awake});
        const suffix=c.name.split('｜').at(-1);
        const label=suffix!==c.name&&suffix.length>=6&&!/^(Codex|Claude)/i.test(suffix)?suffix:c.name;
        this.label(group,label,x+40,y+18,'ctl-name',width-61);
        const goal=({paused:'Goal 暂停',blocked:'Goal 受阻'})[c.goal];
        const moment=c.updated_ms?new Date(c.updated_ms).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'}):'待核';
        this.label(group,[c.model,c.effort,goal||moment].filter(Boolean).join(' · '),x+40,y+33,'ctl-meta',width-61);
        if(issue)this.label(group,issue.text,x+9,y+50,'ctl-warning',width-34);
        this.element('title',group,{},[c.name,c.section,c.model,c.effort,c.goal,c.children_24h!=null?'24 h 子代理 '+c.children_24h:''].filter(Boolean).join(' · '));
        const target={id:c.id,name:c.name,controller:c,kind:'controller',incident:[],layoutRow:true};
        places.set(c.id,{x:x+(width-16)/2,top:y,bottom:y+h,group});
        this.targets.push({target,x,y,w:width-16,h,group});
        group.onkeydown=e=>{if(e.key==='Enter')g.focus(target);};
        let yy=y+h;
        for(const p of projects.values())if(p.owner===c){
          const cx=x+(width-16)/2,cy=yy+32;
          const issue=anomalies.find(a=>a.kind==='handoff'&&a.project===p.n.id);
          const topic=this.element('g',marks,{'data-project':p.n.id,role:'button',tabindex:0,'aria-label':p.n.name});
          const field=g.definitions.find(d=>d.name===p.n.cats[0]);
          topic.style.setProperty('--ctl-day',field?.color||'var(--atlas-neutral)');
          topic.style.setProperty('--ctl-night',field?.nightColor||'var(--atlas-neutral)');
          this.element('circle',topic,{cx,cy,r:10,class:'ctl-topic '+p.n.status});
          const name=this.label(topic,PanoramaEditorial.shortName(p.n),cx,cy+26,'ctl-topic-name',width-16);
          name.setAttribute('text-anchor','middle');
          if(issue){
            this.element('rect',topic,{x,y:cy-15,width:width-16,height:61,rx:5,class:'ctl-outline'});
            this.label(topic,issue.text,x+4,cy+41,'ctl-warning',width-24);
          }
          this.element('title',topic,{},[p.n.name,issue?.text].filter(Boolean).join(' · '));
          this.targets.push({target:p.n,x,y:cy-13,w:width-16,h:issue?58:43,group:topic});
          topic.onkeydown=e=>{if(e.key==='Enter')g.focus(p.n);};
          p.x=cx;p.y=cy;p.n.x=cx;p.n.y=cy;p.n.inLens=true;p.n.displayed=true;
          yy=cy+(issue?49:34);
        }
        return yy;
      };
      let top=118;
      coord.forEach((c,i)=>{top=Math.max(top,put(c,(this.width-coord.length*(width+gap)+gap)/2+xcol(i)+8,14)+20);});
      for(const [i,name] of columns.entries()){
        const x=xcol(i);let y=top+42;
        this.label(marks,name,x+9,top+23,'ctl-column',width-16);
        const members=items.filter(c=>!c.coordinator&&c.section===name).sort((a,b)=>b.updated_ms-a.updated_ms||a.id.localeCompare(b.id));
        for(const c of members)y=put(c,x+8,y)+16;
        this.height=Math.max(this.height,y);
      }
      for(const [i] of columns.entries())this.element('rect',panels,{x:xcol(i),y:top,width,height:this.height-top,rx:8,class:'ctl-panel'});
      const wire=(a,b,x,y,kind)=>{
        const p=places.get(a);
        if(!p)return;
        this.element('path',wires,{d:'M'+p.x+' '+p.bottom+' L'+x+' '+y,class:'ctl-edge '+kind,
          'data-from':a,'data-to':b,'data-source':kind,'vector-effect':'non-scaling-stroke'});
      };
      // One dotted line per column keeps the coordinator readable; fifty separate lines formed a fan.
      for(const c of coord)for(const [i,name] of columns.entries()){
        wire(c.id,'section:'+name,xcol(i)+width/2,top,'coordinator');
        wires.lastChild.members=items.filter(m=>!m.coordinator&&m.section===name).map(m=>m.id);
      }
      for(const e of edges){const p=projects.get(e.project);if(p)wire(e.controller,e.project,p.x,p.y-10,e.source);}
      if(!items.length)this.label(marks,data.warnings?.[0]||'暂无主控',8,32,'ctl-column');
      this.edges=[...wires.children];this.hot=null;
      g.lensNodes=[...projects.values()].map(p=>p.n);g.lensEdges=[];g.displayEdges=[];g.labels=[];g.arcHits=[];
    }
    bounds(){
      const g=this.g;
      g.panBounds=g.contentBounds={left:0,top:0,right:this.width,bottom:this.height};
      g.minZoom=Math.min(1,(g.width-48)/this.width/g.base,(g.height-48)/this.height/g.base);
      g.fitX=(g.W-this.width)/2;g.fitY=(g.H-this.height)/2;
      if(g.overview)g.camera=[g.fitX,g.fitY,g.minZoom];
      else{g.camera[2]=g.boundedZoom(g.camera[2]);g.clampCenter();}
      g.notifyZoom();
    }
    draw(){
      const g=this.g,[x,y]=g.pos(0,0);
      this.world.setAttribute('transform','translate('+x+' '+y+') scale('+g.scale()+')');
      const hot=g.hovered?.id||g.controllerFocus||g.focused||'';
      if(hot!==this.hot||this.preview!==g.conceptPreview){
        this.preview=g.conceptPreview;
        const lit=new Set([hot]);
        for(const e of this.edges){
          const {from,to}=e.dataset,on=from===hot||to===hot||!!e.members?.includes(hot);
          if(on){lit.add(from);lit.add(to);if(from===hot)for(const id of e.members||[])lit.add(id);}
          e.style.opacity=hot&&!on?'.15':'';
        }
        for(const p of this.targets){
          const target=p.target;
          const dim=this.preview&&!this.preview.ids.has(target.id)&&!(this.preview.id==='controller'&&target.controller);
          p.group.style.opacity=dim||hot&&!lit.has(target.id)?'.35':'1';
        }
        this.hot=hot;
      }
      for(const n of g.lensNodes){
        [n.sx,n.sy]=g.pos(n.x,n.y);n.sr=10*g.scale();
        n.visible=n.sx>=0&&n.sx<=g.width&&n.sy>=0&&n.sy<=g.height;
      }
    }
    hit(x,y){
      const [wx,wy]=this.g.world(x,y);
      return this.targets.find(p=>wx>=p.x&&wx<=p.x+p.w&&wy>=p.y&&wy<=p.y+p.h)?.target||null;
    }
  }
  class Graph {
    constructor(canvas,data,layout,hooks={}){
      this.canvas=canvas;this.layout=layout;this.layout.views||={};this.hooks={...defaults,...hooks};
      this.ab=new AbortController();this.motion=motion(layout.motion);this.reduce=matchMedia('(prefers-reduced-motion: reduce)');this.keyPan=new Set();
      this.trayOpen=false;this.focused='';this.hovered=null;this.selected=new Set();this.pointers=new Map();this.labels=[];
      this.camera=[0,0,1];this.cameraVersion=0;this.positionVersion=0;this.labelVersion=0;
      this.frames=0;this.physicsTicks=0;this.inputSeq=0;this.frame=0;this.openAlpha=1;this.waiters=[];
      this.physicsAwake=false;this.scene=new PanoramaScene(this);this.lens=layout.lens||'terrain';
      Object.assign(this,read(data));this.resize(true);this.setupSimulation(true);
      this.events();this.hooks.lens(this.lens);this.notifyZoom();
      this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas);
      this.themeObserver=new MutationObserver(()=>{if(this.scene.renderer){this.scene.theme();this.paint();}});
      this.themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});this.watchDpr();
      this.ready=this.scene.init().then(()=>{
        if(this.ab.signal.aborted)return;
        this.initialized=true;this.renderer='pixi-webgl';this.replay();this.draw(now());return this;
      }).catch(err=>{
        this.error=String(err);this.hooks.error('全景未能绘制 · '+err.message);this.resolveIdle();throw err;
      });
      this.ready.catch(()=>{});this.plansReady=this.ready;
    }
    watchDpr(){
      this.dprMedia=matchMedia('(resolution: '+(window.devicePixelRatio||1)+'dppx)');
      this.dprMedia.addEventListener('change',()=>{this.resize();this.watchDpr();},{once:true,signal:this.ab.signal});
    }
    resize(first=false){
      const rect=this.canvas.getBoundingClientRect(),width=Math.max(1,rect.width),height=Math.max(1,rect.height),dpr=window.devicePixelRatio||1;
      this.canvasLeft=rect.left;this.canvasTop=rect.top;
      if(!first&&width===this.width&&height===this.height&&dpr===this.dpr)return;
      const portrait=width<=620&&height>width*1.12,sizeChanged=width!==this.width||height!==this.height;
      const priorBase=this.base;
      this.width=width;this.height=height;this.dpr=dpr;this.portrait=portrait;
      this.W=portrait?710:1280;this.H=portrait?1160:760;
      this.base=Math.max(.001,Math.min(width/this.W,height/this.H));
      this.midX=width/2;this.midY=height/2;
      if(!first&&sizeChanged&&this.sim)this.applyPins(true,priorBase/this.base);
      this.cameraVersion++;if(this.initialized){this.scene.resize();this.paint();}
    }
    scale(){return this.base*this.camera[2];}
    // Glyphs grow with the square root of zoom past 1x: close up the map spreads
    // the topics apart while each dot stays compact, leaving room for names.
    glyphZoom(z=this.camera[2]){return z<=1?z:Math.sqrt(z);}
    pos(x,y){const s=this.scale();return [(x-this.W/2+this.camera[0])*s+this.midX,(y-this.H/2+this.camera[1])*s+this.midY];}
    world(x,y){const s=this.scale();return [(x-this.midX)/s+this.W/2-this.camera[0],(y-this.midY)/s+this.H/2-this.camera[1]];}
    notifyZoom(){this.hooks.zoom(this.camera[2],this.minZoom,maxZoom);}
    boundedZoom(z){return clamp(z,this.minZoom,maxZoom);}
    panRange(axis){
      // Screen-space rule at the current zoom: content larger than the canvas
      // may leave at most panSlack of the canvas empty on one side; content
      // smaller than the canvas stays wholly inside it.
      const b=this.panBounds;if(!b)return [-Infinity,Infinity];
      const s=this.scale(),size=axis?this.height??this.H:this.width??this.W,half=size/2/s,slack=panSlack*size/s;
      const lo=axis?b.top:b.left,hi=axis?b.bottom:b.right;
      return [Math.min(lo+half-slack,hi-half),Math.max(hi-half+slack,lo+half)];
    }
    clampCenter(){
      for(const axis of [0,1]){
        const mid=axis?this.H/2:this.W/2,[lo,hi]=this.panRange(axis);
        this.camera[axis]=mid-clamp(mid-this.camera[axis],lo,hi);
      }
    }
    updateBounds(){
      if(this.lens==='controllers'){this.controllerLens.bounds();this.boundsPosition=this.positionVersion;this.boundsPark=this.parkIds;this.boundsFocus=this.focused;return;}
      // Exclude viewport culling: an off-screen node still contributes to fit.
      const oldMin=this.minZoom;
      let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
      const include=(x,y,rx,ry)=>{
        left=Math.min(left,x-rx);right=Math.max(right,x+rx);top=Math.min(top,y-ry);bottom=Math.max(bottom,y+ry);
      };
      const terrain=this.lens==='terrain';
      const rings=[];
      for(const n of this.lensNodes){
        if(terrain&&(!PanoramaModel.research(n)&&!n.homeUnit||!this.trayOpen&&this.parkIds?.has(n.id)&&this.focused!==n.id))continue;
        // Tier-zero disks, progress arcs and author dots use the node shader's
        // 1x radii. Only the 2 CSS px main-track stroke has a fixed width.
        const disk=n.r+(n.stageIndex>=0&&n.stageIndex<5?4.15/this.base:0);
        include(n.x,n.y,disk,disk);
        if(n.author===true){
          const tip=.7071*(n.r+6.6/this.base),r=1.65/this.base;
          include(n.x+tip,n.y-tip,r,r);
        }
        if(this.trackIds?.has(n.id))rings.push(n);
      }
      if(terrain&&this.emptyGroup){const n=this.emptyGroup;include(n.x,n.y,n.r,n.r);}
      // Panning is bounded by the marks themselves; the faint wash only
      // widens the overview fit so its soft edge is never cut.
      const marks=left===Infinity?null:{left,right,top,bottom};
      if(terrain){
        for(const b of this.field.values()){
          const f=PanoramaModel.washEffective;
          include(b.x,b.y,(b.ex||0)*f,(b.ey||0)*f);
        }
      }
      if(left===Infinity){left=0;right=this.W;top=0;bottom=this.H;}
      const w=this.width??this.W,h=this.height??this.H;
      const innerW=Math.max(1,w-2*fitPadding),innerH=Math.max(1,h-2*fitPadding);
      this.minZoom=Math.min(1,innerW/((right-left)*this.base),innerH/((bottom-top)*this.base));
      const titles=terrain&&this.fitLabelField===this.field?this.fitLabels:[];
      if(titles?.length||rings.length){
        // Label offsets and boxes are CSS pixels at every zoom. Use the last
        // stable overview placement, including its actual collision offsets.
        const baseBounds=[left,right,top,bottom];
        const fits=z=>{
          [left,right,top,bottom]=baseBounds;
          const scale=z*this.base;
          for(const n of rings){
            const r=n.r+6.4/this.base+1/scale;include(n.x,n.y,r,r);
          }
          for(const {field,d,dx,dy} of titles||[]){
            left=Math.min(left,field.x+dx/scale);right=Math.max(right,field.x+(dx+d.w)/scale);
            top=Math.min(top,field.y+dy/scale);bottom=Math.max(bottom,field.y+(dy+d.h)/scale);
          }
          return (right-left)*scale<=innerW+1e-8&&(bottom-top)*scale<=innerH+1e-8;
        };
        if(!fits(this.minZoom)){
          let lo=0,hi=this.minZoom;
          for(let i=0;i<30;i++){const mid=(lo+hi)/2;if(fits(mid))lo=mid;else hi=mid;}
          if(lo>0)this.minZoom=lo;
          fits(this.minZoom);
        }
        // Title placement depends on the zoom it is planned at, and the fit depends on the
        // titles. While nothing else changes, the fit may only shrink, so the two settle
        // instead of trading 1x and a slightly smaller zoom forever.
        const key=[this.lens,this.positionVersion,w,h,this.trayOpen,this.focused].join('|'),hold=this.fitHold;
        if(hold?.key===key&&hold.field===this.field&&hold.park===this.parkIds&&hold.z<this.minZoom){
          this.minZoom=hold.z;fits(this.minZoom);
        }
        this.fitHold={key,field:this.field,park:this.parkIds,z:this.minZoom};
      }
      this.contentBounds={left,right,top,bottom};
      this.panBounds=marks||this.contentBounds;
      this.fitX=(this.W-left-right)/2;this.fitY=(this.H-top-bottom)/2;
      const z=this.camera[2],x=this.camera[0],y=this.camera[1];
      if(z<this.minZoom)this.overview=true;
      this.camera[2]=this.overview?this.minZoom:this.boundedZoom(z);
      if(this.overview){this.camera[0]=this.fitX;this.camera[1]=this.fitY;}
      else this.clampCenter();
      if(this.zoomGoal)this.zoomGoal.z=this.boundedZoom(this.zoomGoal.z);
      if(Math.abs(z-this.camera[2])>1e-9||Math.abs(x-this.camera[0])+Math.abs(y-this.camera[1])>1e-7){
        this.cameraVersion++;this.paint();
      }else if(z===this.camera[2]){this.camera[0]=x;this.camera[1]=y;}
      this.boundsPosition=this.positionVersion;this.boundsPark=this.parkIds;this.boundsFocus=this.focused;
      if(z!==this.camera[2]||oldMin!==this.minZoom)this.notifyZoom();
    }
    canonical(n){return [n.x*1280/this.W,n.y*760/this.H];}
    // Saved and dragged positions stay inside the world box, so a far-zoomed drag cannot strand a field off canvas.
    inWorld(x,y){return PanoramaModel.inWorld(x,y,this.W,this.H);}
    seedBasins(){return new Map([...this.field].map(([id,b])=>[id,{...b}]));}
    fitTerrainMembers(){
      // A saved pin can place a member beyond the original wash. Refit only
      // once a terrain layout settles; camera gestures never resize a texture.
      let changed=false;
      for(const b of this.field.values()){
        if(!b.spec)continue;
        let factor=1;
        for(const n of b.members){
          if(!n.inLens||!this.trayOpen&&this.parkIds?.has(n.id)&&this.focused!==n.id)continue;
          const dx=n.x-b.x,dy=n.y-b.y;
          const radius=Math.hypot((dx*b.cos+dy*b.sin)/b.baseRx,(dy*b.cos-dx*b.sin)/b.baseRy);
          factor=Math.max(factor,(radius+n.r/Math.min(b.baseRx,b.baseRy))/PanoramaModel.washEffective);
        }
        if(Math.abs(b.rx-b.baseRx*factor)<1e-7)continue;
        PanoramaModel.sizeWash(b,factor);changed=true;
      }
      if(changed){this.field=new Map(this.field);this.basins=this.seedBasins();}
    }
    prepareGeometry(){
      // Targets for every lens are computed together. Only category anchors
      // depend on saved positions. Other pins are read fresh by refreshTargets.
      const pins=this.layout.positions?.terrain;
      const anchors=(this.categoryNodes||[]).map(n=>pins?.[n.id]?.join(',')||'').join('|');
      const key=[this.width,this.height,this.trayOpen,anchors,this.activityVersion||0].join('/');
      if(this.geometryNodes===this.nodes&&key===this.geometryKey)return;
      prepare(this);this.basins=this.seedBasins();this.geometryNodes=this.nodes;this.geometryKey=key;
    }
    setupSimulation(first){
      this.remote?.destroy();this.remote=null;this.sim?.stop();
      this.categoryNodes=this.nodes.filter(n=>n.kind==='category');this.prepareGeometry();
      if(!lensNames.includes(this.lens)||this.lens==='semantic'&&!Object.keys(this.data.semantic||{}).length)this.lens='terrain';
      if(first)this.camera=[...(this.layout.views?.[this.lens]||[0,0,1])];
      this.projectLens();this.refreshTargets(true);
      this.updateBounds();
      const fx=this.pullX=d3.forceX(n=>n.tx).strength(n=>n.pull??.13),fy=this.pullY=d3.forceY(n=>n.ty).strength(n=>n.pull??.14);
      this.linkForce=d3.forceLink(this.lensEdges).id(n=>n.id).distance(linkDistance);
      this.charge=d3.forceManyBody().theta(.98).distanceMin(12).distanceMax(155);
      this.collide=d3.forceCollide(n=>(n.cr??n.r)+3).strength(.8).iterations(1);
      this.sim=d3.forceSimulation(this.lensNodes).stop().force('link',this.linkForce).force('charge',this.charge)
        .force('collide',this.collide).force('x',fx).force('y',fy).alphaDecay(.055).alphaMin(.009);
      this.sim.force('region',regionForce(this.lensNodes,()=>this.lens==='terrain',n=>n.foldGroup?.inLens?n.foldGroup:null));
      this.setCoefficients();
      // Real 127/137 and 500/1000 graphs both benefit under 4x CPU throttling.
      if(location.protocol!=='file:'&&(this.nodes.length>=127||this.edges.length>=700)){
        try{this.remote=new RemoteForce(this);}catch(e){this.workerError=e.message;}
      }
      // A refresh that leaves every member, link and target in place must not shake the map.
      const shape=this.lensNodes.map(n=>n.id+':'+Math.round(n.tx)+','+Math.round(n.ty)+','+(n.fx==null?'':Math.round(n.fx)+','+Math.round(n.fy))).join('|')+
        '#'+this.lensEdges.map(e=>(e.source.id??e.source)+'>'+(e.target.id??e.target)).join('|');
      const same=!first&&shape===this.shape;this.shape=shape;
      this.markHighlight(false);if(!same)this.heat(first?.36:.44);this.positionVersion++;this.paint();
    }
    setCoefficients(){
      const m=this.motion;
      const cooling={quiet:.088,lively:.055,bold:.039};
      this.sim.velocityDecay(m.velocityDecay).alphaDecay(cooling[m.preset]);
      this.charge.strength(-m.repulsion);
      this.linkForce.strength(e=>m.linkStrength*linkFactor(this,e));
      this.remote?.motion();
    }
    projectLens(){
      for(const n of this.nodes){
        n.inLens=this.lens==='network'?this.networkNodes.has(n):this.lens==='terrain'?
          (PanoramaModel.research(n)?this.trayOpen||!n.tray:['institution','person','team'].includes(n.kind)&&!PanoramaModel.affiliation(n)&&
            // A partner shows beside a topic on the plate; one whose topics are all parked waits with them.
            n.incident.some(e=>{const p=e.a===n?e.b:e.a;return PanoramaModel.research(p)&&(this.trayOpen||!p.tray);})):n.kind!=='category';
        n.layerCandidate=n.inLens;if(n.inLens&&layerOf(n)&&!this.layerOn(layerOf(n)))n.inLens=false;
        n.lensDegree=0;n.visible=false;n.sceneSlot=-1;
      }
      // With the relation layer off, links among topics and groups leave the layout and
      // draw only while hover or focus heats them.
      const relations=this.layerOn('relations'),research=PanoramaModel.research;
      for(const e of this.edges){
        const own=e.a.inLens&&e.b.inLens&&(this.lens==='network'?e.collaboration&&!e.viaMember:this.lens==='terrain'?e.betweenObjects||e.collaboration:e.relation!=='大类');
        e.quiet=own&&!relations&&research(e.a)&&research(e.b);e.inLens=own&&!e.quiet;
        e.sceneSlot=-1;if(e.inLens){e.a.lensDegree++;e.b.lensDegree++;}
      }
      this.lensNodes=this.nodes.filter(n=>n.inLens);this.lensEdges=this.edges.filter(e=>e.inLens);
      // On the network a unit's bubble shows whom it holds; its 单位 lines and a topic's
      // second line to the unit of a person it already reaches stay out.
      this.displayEdges=this.lens==='network'?this.edges.filter(e=>e.a.inLens&&e.b.inLens&&e.relation!=='大类'&&!e.viaMember&&
        !(e.relation==='单位'&&(e.a.home||e.b.home))):this.edges.filter(e=>e.inLens||e.quiet);
      for(const e of this.displayEdges)e.localOnly=e.quiet||(this.lens==='network'||this.lens==='terrain')&&!e.collaboration&&!e.sameDomain;
      this.photoNodes=this.lensNodes.filter(n=>n.links?.image||n.links?.thumbnails?.original);
    }
    isVisible(n){return !!n?.inLens;}
    edgeVisible(e){return !!e&&(e.inLens||e.quiet||this.lens==='network'&&e.a.inLens&&e.b.inLens&&e.relation!=='大类'&&!e.viaMember);}
    layerOn(id,lens=this.lens){
      const l=layerById.get(id);if(!l||!(lens in l.lenses))return true;
      const v=this.layout.layers?.[lens]?.[id];return typeof v==='boolean'?v:l.lenses[lens];
    }
    // The lens's layers with their state and how many marks each holds here.
    layerList(lens=this.lens){
      return layers.filter(l=>lens in l.lenses).map(l=>({id:l.id,name:l.name,on:this.layerOn(l.id,lens),count:this.layerCount(l.id)}));
    }
    layerCount(id){
      const kinds={'research-groups':['group'],partners:['person','team'],units:['institution']}[id];
      if(kinds)return this.nodes.filter(n=>kinds.includes(n.kind)&&n.layerCandidate).length;
      if(id==='flows')return PanoramaModel.stageMoves(this).length;
      if(id==='clusters')return (this.data.clusters||[]).length;
      if(id==='relations')return this.edges.filter(e=>e.inLens&&PanoramaModel.research(e.a)&&PanoramaModel.research(e.b)||e.quiet).length;
      return null;
    }
    setLayer(id,on){
      const lens=this.lens,l=layerById.get(id);
      if(!l||!(lens in l.lenses)||lens==='controllers'||this.layerOn(id)===!!on)return;
      const next=Object.fromEntries(layers.filter(x=>lens in x.lenses).map(x=>[x.id,x.id===id?!!on:this.layerOn(x.id)]));
      this.layout.layers={...this.layout.layers,[lens]:next};
      clearTimeout(this.layerTimer);this.layerLeaving=null;
      const structural=['research-groups','partners','units','relations'].includes(id);
      // A mark that leaves fades first, then the lens closes up around the gap.
      if(structural&&!on&&!this.reduce.matches){
        this.layerLeaving=id;this.markHighlight(true);
        this.layerTimer=setTimeout(()=>{this.layerLeaving=null;this.applyLayers();},PanoramaModel.motion.leave);
      }else if(structural)this.applyLayers();
      else{this.labelVersion++;if(this.scene.media)this.scene.media.planKey='';this.paint();}
      this.hooks.layers(lens,next);
    }
    applyLayers(){
      if(this.lens==='controllers')return;
      const before=new Set(this.lensNodes);
      this.applyPins(true);
      // A mark that enters grows in from transparent with the highlight fade.
      for(const n of this.lensNodes)if(!before.has(n))n.opacity=0;
      this.markHighlight(true);if(this.scene.media)this.scene.media.planKey='';
    }
    setTrayOpen(open){
      if(this.trayOpen===!!open)return;
      this.cancelGesture();this.trayOpen=!!open;this.applyPins(true);this.markHighlight(false);
      this.hooks.tray?.(this.trayOpen);
    }
    refreshTargets(seed=false){
      if(this.lens==='terrain')PanoramaModel.orbitPartners(this,p=>this.lock(p)||p.targets.terrain);
      for(const n of this.nodes){
        [n.tx,n.ty]=n.targets[this.lens];const lock=this.lock(n);
        // Design value: A group's own topics hold their slots firmly, so the group reads as one clump.
        // The progress table holds every dot in its cell; collisions only keep neighbours a hair apart.
        const cell=(this.lens==='river'&&this.river||this.lens==='time'&&this.timeline)&&(n.kind==='topic'||n.kind==='group');
        n.pull=this.lens==='terrain'&&(n.foldGroup||n.groupMembers)||cell?1:null;
        // A portrait never drops below 24 px on screen, so two people keep that
        // much room at the overview (zoom 1) instead of their smaller world radius.
        n.cr=this.lens==='network'&&n.kind==='person'?Math.max(n.r,12/this.base):cell?Math.min(n.r,this.lens==='time'?Math.max(.5,this.timeline.pitch/2-3.5)/this.base:Math.max(1,this.river.pitch/2-3)/this.base):null;
        n.fx=lock?.[0]??null;n.fy=lock?.[1]??null;n.dragged=false;
        if(!Number.isFinite(n.x)||!Number.isFinite(n.y)||n.kind==='category'){n.x=n.fx??n.tx;n.y=n.fy??n.ty;}
        if(seed&&lock){n.x=n.fx;n.y=n.fy;}
      }
      if(!seed&&this.sim){
        this.sim.force('x').x(n=>n.tx).strength(n=>n.pull??.13);this.sim.force('y').y(n=>n.ty).strength(n=>n.pull??.14);
        this.linkForce?.strength(e=>this.motion.linkStrength*linkFactor(this,e));this.remote?.targets();
      }
    }
    lock(n){
      const p=this.layout.positions?.[this.lens]?.[n.id];if(p)return this.inWorld(p[0]*this.W/1280,p[1]*this.H/760);
      return this.lens==='terrain'&&n.kind==='category'?n.targets.terrain:null;
    }
    applyPins(project=false,resizeRatio){
      if(this.lens==='controllers'){this.controllerLens.bounds();this.paint();return;}
      this.prepareGeometry();
      if(project){
        if(resizeRatio)for(const n of this.nodes){
          const [x,y]=n.targets[this.lens];
          n.x=x+(n.x-n.tx)*resizeRatio;n.y=y+(n.y-n.ty)*resizeRatio;
          n.vx=0;n.vy=0;
        }
        this.projectLens();this.refreshTargets(true);
        this.linkForce.links([]);this.sim.nodes(this.lensNodes);this.linkForce.links(this.lensEdges);
        this.remote?.configure();this.scene.media?.reorder();
      }else this.refreshTargets(false);
      this.updateBounds();
      this.heat(.31);this.labelVersion++;
    }
    setLens(name,animate=true){
      if(name!==this.lens){
        this.guide?.tips.close(0);this.scene.media?.cards?.dropHover();
      }
      if(this.flight){this.camera=[...this.flight.to];this.flight=null;this.cameraVersion++;}
      this.panActive=false;this.edgeAt(null);this.keyPan?.clear();
      if(name==='controllers'){
        if(this.lens==='controllers')return;
        this.flushView();this.cancelGesture();
        this.returnView={lens:this.lens,camera:[...this.camera],overview:this.overview,
          coords:new Map(this.nodes.map(n=>[n.id,[n.x,n.y]]))};
        this.remote?.destroy();this.remote=null;this.physicsAwake=false;this.sim.stop();
        this.lens=name;this.zoomGoal=null;this.hovered=null;this.controllerFocus='';
        this.controllerLens||=new ControllerLens(this);
        for(const n of this.nodes)n.inLens=n.visible=n.displayed=false;
        this.controllerLens.build();this.overview=true;this.controllerLens.bounds();
        this.canvas.parentElement.classList.add('controllers-view');
        if(this.scene.media)this.scene.media.pendingText=this.scene.media.pendingPhotos=false;
        this.hooks.lens(name);this.paint();return;
      }
      if(!lensNames.includes(name))return;
      if(this.lens==='controllers'){
        const saved=this.returnView;
        for(const n of this.nodes){const p=saved.coords.get(n.id);if(p)[n.x,n.y]=p;}
        this.lens=name;this.camera=[...(name===saved.lens?saved.camera:this.layout.views[name]||[0,0,1])];
        this.overview=name===saved.lens&&saved.overview;this.hovered=null;this.zoomGoal=null;this.controllerFocus='';
        this.canvas.parentElement.classList.remove('controllers-view');this.returnView=null;
        this.setupSimulation(false);this.scene.media.reset();this.hooks.lens(name);this.paint();return;
      }
      if(name==='semantic'&&!Object.keys(this.data.semantic||{}).length)name='terrain';
      this.cancelGesture();
      const changed=this.lens!==name;
      if(changed){this.flushView();this.lens=name;this.mapTargeted=false;}
      this.zoomGoal=null;this.photoPoint=null;this.hovered=null;this.applyPins(changed);this.hooks.lens(name);
      this.markHighlight(animate);this.heat(.72);
    }
    update(data){
      // Controller rows arrive from their own endpoint; keep the last ones until it answers again.
      if(!data.controllers&&this.controllerData)data={...data,controllers:this.controllerData};
      const controllerView=this.lens==='controllers';
      if(controllerView)this.setLens(this.returnView.lens,false);
      this.controllerData=data.controllers;
      this.cancelGesture();const focused=this.focused,previous=this.byId;
      Object.assign(this,read(data,previous));this.hovered=null;this.focused=this.byId.has(focused)?focused:'';
      this.selected=new Set([...this.selected].filter(id=>this.byId.has(id)));this.hooks.selection(this.selected);
      this.setupSimulation(false);if(this.initialized){this.scene.reset();this.scene.theme(false);}
      if(controllerView)this.setLens('controllers',false);
      if(focused)this.hooks.focus(this.byId.get(focused)||null);this.paint();
    }
    setControllers(data){
      this.controllerData=data;
      PanoramaModel.controllers(this.nodes,data);
      if(this.initialized){
        const media=this.scene.media;
        media.controllersChanged();
        this.scene.bufferPosition=-1;
      }
      if(this.lens==='controllers'){this.controllerLens.build();this.controllerLens.bounds();}
      this.labelVersion++;this.paint();
    }
    heat(alpha){if(this.lens==='controllers')return;this.sim?.alpha(Math.max(this.sim.alpha(),alpha));this.remote?.heat(alpha);this.physicsAwake=true;this.settled=false;this.paint();}
    setMotion(m,preview=false){this.motion=motion(m);this.setCoefficients();if(preview)this.replay();this.heat(.32);}
    replay(){this.openAt=this.reduce.matches?null:now();this.openAlpha=this.openAt===null?1:.05;this.paint();}
    // A concept only affects the painting pass. It has no ownership of the
    // search set, neighbour fade, label packing or camera.
    previewConcept(tip){
      const {id,node,status,controller}=tip||{};
      const research=PanoramaModel.research;
      const ids=new Set(),media=this.scene.media;
      if(!media)return;
      if(id==='edge'){
        for(const e of this.displayEdges)if(e.collaboration&&e.sceneSlot>=0){
          ids.add(e.a.id);ids.add(e.b.id);
        }
      }else if(id==='callout'){
        for(const c of this.callouts||[])if(!c.box.hidden)ids.add(c.node.id);
      }else if(id==='card'||id==='lock'){
        if(media.hoverBox)ids.add(media.hoverBox.node.id);
        for(const b of media.tackBoxes)ids.add(b.node.id);
        for(const p of media.cardPlan)if(p.shown)ids.add(p.node.id);
      }else if(id){
        for(const n of this.nodes){
          if(!research(n))continue;
          let match=false;
          switch(id){
            case 'author':match=n.author===true;break;
            case 'track':match=this.trackIds?.has(n.id);break;
            case 'state':match=!status||n.status===status;break;
            case 'paradigm':match=node?n.shape===node.shape:n.shape!==0;break;
            case 'arc':match=n.stageIndex>=0&&n.stageIndex<5;break;
            case 'stage':match=node?n.stageIndex===node.stageIndex:n.stageIndex>=0&&n.stageIndex<5;break;
            case 'field':match=node?n.cats.some(c=>node.cats.includes(c)):n.cats.length>0;break;
            case 'type':match=n.kind==='topic'&&(node?n.type===node.type:PanoramaIcons.types.has(n.type));break;
            case 'controller':match=controller?n.controllers.some(c=>c.id===controller):n.controllers.length>0;break;
            case 'tiers':case 'dot':match=true;break;
          }
          if(match)ids.add(n.id);
        }
      }
      if(!ids.size&&!this.conceptPreview)return;
      this.conceptPreview=ids.size?{id,ids}:null;
      this.scene.bufferStyle=-1;this.paint();
    }
    conceptOpacity(n){
      if(this.matches&&!this.matches.has(n.id))return Math.min(.14,n.opacity);
      return this.conceptPreview.ids.has(n.id)?1:Math.min(.15,n.opacity);
    }
    markHighlight(animate=true){
      const g=this,focus=this.byId.get(this.focused),hot=[...new Set([this.hovered,focus].filter(n=>n&&!n.layoutRow))];
      const active=hot.length>0;
      this.neighbors=active?new Set():null;
      // A unit on the network speaks for its people: their topics light up with it.
      if(this.lens==='network')for(const n of [...hot])if(n.home)for(const m of n.home)if(m.inLens&&!hot.includes(m))hot.push(m);
      for(const n of hot){
        this.neighbors.add(n.id);
        if(n.kind==='category')for(const m of this.field.get(n.name)?.members||[])this.neighbors.add(m.id);
        else for(const e of n.incident)if(this.edgeVisible(e))this.neighbors.add((e.a===n?e.b:e.a).id);
      }
      let changed=false;
      for(const n of this.nodes){
        n.fromOpacity=n.opacity;n.toOpacity=this.layerLeaving&&layerOf(n)===this.layerLeaving?0:this.matches&&!this.matches.has(n.id)?.14:active&&!this.neighbors.has(n.id)?.15:1;
        if(Math.abs(n.toOpacity-n.opacity)>.001)changed=true;
      }
      for(const e of this.edges){
        e.highlight=hot.includes(e.a)||hot.includes(e.b);e.fromOpacity=e.opacity;e.fromHeat=e.heat;
        e.toOpacity=e.highlight?1:active?.16:Math.min(e.a.toOpacity,e.b.toOpacity);
        if(this.layerLeaving==='relations'&&PanoramaModel.research(e.a)&&PanoramaModel.research(e.b))e.toOpacity=0;
        if(Math.abs(e.toOpacity-e.opacity)>.001||e.heat!==Number(e.highlight))changed=true;
      }
      for(const [id,r] of this.railEmphasis||[]){
        r.from=r.value;r.to=Number(id===this.hovered?.id||id===this.focused);
        if(r.from!==r.to)changed=true;
      }
      this.fadeAt=changed&&animate&&!this.reduce.matches?now():null;
      if(this.fadeAt===null){for(const n of this.nodes)n.opacity=n.toOpacity;for(const e of this.edges){e.opacity=e.toOpacity;e.heat=Number(e.highlight);}}
      if(this.fadeAt===null)for(const r of this.railEmphasis?.values()||[])r.value=r.to;
      g.labelVersion++;g.scene.media?.reorder();g.paint();
    }
    hover(n,prefetch=true){
      if(this.hovered===n)return;this.hovered=n;this.canvas.style.cursor=n?'pointer':'grab';this.markHighlight();
      if(this.lens==='controllers')this.canvas.title=n?.name||'';
      if(prefetch&&!this.gesture&&!n?.layoutRow)this.hooks.prefetch?.(n);
    }
    focus(n){
      this.controllerFocus=n?.controller?n.id:'';
      if(this.controllerFocus){
        this.focused='';this.hovered=null;this.hooks.focus(null);this.paint();
        Promise.resolve().then(()=>navigator.clipboard.writeText(n.id)).then(
          ()=>this.hooks.notice?.('已复制 ID'),()=>this.hooks.notice?.('复制失败 · '+n.id));
        return;
      }
      this.focused=n?.id||'';if(!n)this.hovered=null;this.markHighlight();this.hooks.focus(n);
    }
    revealGroup(){
      if(!this.emptyGroup)return;
      if(this.lens!=='terrain')this.setLens('terrain');
      const n=this.emptyGroup,start=[...this.camera];this.zoomGoal=null;
      this.overview=false;this.camera=[this.W/2-n.x,this.H/2-n.y,this.boundedZoom(this.camera[2])];
      this.clampCenter();this.fly(start);this.focus(n);this.paint();
    }
    reveal(n){
      if(n.tray&&!this.trayOpen)this.setTrayOpen(true);
      const lens=this.lens;
      if(!n.inLens){
        if(n.kind==='category'||PanoramaModel.research(n))this.setLens('terrain');
        else this.setLens(this.networkNodes.has(n)?'network':'time');
      }
      this.zoomGoal=null;this.flight=null;const start=[...this.camera];
      this.setScale(n.kind==='category'&&this.camera[2]>1.8?1.5:this.camera[2],this.midX,this.midY);
      const [sx,sy]=this.pos(n.x,n.y);
      if(sx<30||sy<32||sx>this.width*(this.portrait?.90:.67)||sy>this.height*(this.portrait?.51:.91)){
        this.camera[0]=this.W/2-n.x-(this.portrait?0:this.width*.105/this.scale());
        this.camera[1]=this.H/2-n.y-(this.portrait?this.height*.15/this.scale():0);this.overview=false;this.clampCenter();this.cameraVersion++;
      }
      // Within the same lens the camera travels to the topic; a lens change still cuts.
      if(lens===this.lens)this.fly(start);
      this.hovered=null;this.focus(n);
    }
    fly(start){
      // The camera already holds the destination; travel there from start.
      const to=[...this.camera];
      if(this.reduce.matches||to.every((v,i)=>Math.abs(v-start[i])<1e-6)){this.cameraVersion++;this.saveView();this.paint();return;}
      const s=this.base*Math.max(start[2],to[2]),far=Math.hypot(to[0]-start[0],to[1]-start[1])*s+Math.abs(Math.log(to[2]/start[2]))*400;
      // A far flight passes over topics too fast to read: the near plan holds still and the
      // destination's cards and labels make their entrance when the camera lands.
      this.camera=[...start];this.flight={from:start,to,ms:clamp(320+far*.35,320,650),far:far>this.width*.8};this.cameraVersion++;this.paint();
    }
    filter(ids){this.matches=ids;this.markHighlight();}
    cardAt(x,y){
      if(this.lens==='controllers')return null;
      // The open card under the pointer, with the neck between it and its dot; the dot itself stays a dot.
      const hb=this.scene.media?.hoverBox,hn=hb?.node;
      if(this.camera[2]<4.6)for(const b of this.scene.media?.tackBoxes||[])if(x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)return b.node;
      if(hn&&Math.hypot(x-hn.sx,y-hn.sy)>hn.sr+3&&x>=Math.min(hb.x,hn.sx)&&x<=Math.max(hb.x+hb.w,hn.sx)&&
        y>=Math.min(hb.y,hn.sy)&&y<=Math.max(hb.y+hb.h,hn.sy))return hn;
      if(this.camera[2]<4.6)return null;
      for(const p of this.scene.media?.cardPlan||[]){
        if(p.card.style.visibility!=='visible')continue;
        const left=p.node.sx+p.dx,top=p.node.sy+p.dy;
        if(x>=left&&x<=left+p.w&&y>=top&&y<=top+p.h)return p.node;
      }
      return null;
    }
    glyphAt(x,y){
      let node=null,best=Infinity;
      for(const n of this.nodes){
        if(!n.visible||this.lens==='network'&&n.home)continue;
        const dx=n.sx-x,dy=n.sy-y,d=dx*dx+dy*dy;
        if(d<Math.max(n.sr+3,7,(n.symbolSize||0)/2)**2&&d<best){best=d;node=n;}
      }
      if(!node)for(const mark of this.scene.media?.sidePlan||[]){
        const s=this.scene.media.badges.sprites.get(mark.node);
        if(s?.visible&&Math.abs(s.x-x)<=s.side/2&&Math.abs(s.y-y)<=s.side/2)return mark.node;
      }
      const group=this.emptyGroup;
      if(!node&&group?.visible&&Math.hypot(x-group.sx,y-group.sy)<=Math.max(7,group.sr+2))return group;
      return node;
    }
    hit(x,y){
      if(this.lens==='controllers')return this.controllerLens.hit(x,y);
      // A unit answers at its people and its rim label; the bubble's inside stays open ground.
      return this.cardAt(x,y)||this.glyphAt(x,y)||[...this.labels,...(this.arcHits||[])].find(l=>x>=l.x&&x<=l.x+l.w&&y>=l.y&&y<=l.y+l.h)?.node||null;
    }
    setScale(request,x,y,framing=false){
      this.mapTargeted=true;
      const z=this.boundedZoom(request),old=this.camera[2];
      this.camera[2]=z;
      this.overview=z===this.minZoom;
      if(this.overview){this.camera[0]=this.fitX;this.camera[1]=this.fitY;}
      else if(framing&&z<old){
        const f=(old-z)/(old-this.minZoom);
        this.camera[0]+=(this.fitX-this.camera[0])*f;this.camera[1]+=(this.fitY-this.camera[1])*f;
      }else{
        const delta=(1/z-1/old)/this.base;
        this.camera[0]+=(x-this.midX)*delta;this.camera[1]+=(y-this.midY)*delta;
      }
      this.clampCenter();this.cameraVersion++;this.notifyZoom();
    }
    zoom(f,x=this.width/2,y=this.height/2){
      if(this.flight){this.flight=null;this.saveView();}
      const z=this.boundedZoom((this.zoomGoal?.z??this.camera[2])*f);
      if(!this.zoomGoal&&z===this.camera[2]&&(z!==this.minZoom||this.overview))return;
      if(this.reduce.matches){this.setScale(z,x,y);this.zoomGoal=null;this.saveView();}
      else this.zoomGoal={z,x,y};
      this.paint();
    }
    fit(overview=false){
      this.zoomGoal=null;this.flight=null;this.photoPoint=null;this.overview=overview;
      this.camera=overview?[this.fitX,this.fitY,this.minZoom]:[0,0,this.boundedZoom(1)];
      this.clampCenter();this.cameraVersion++;this.notifyZoom();this.paint();this.saveView();
    }
    saveView(){
      clearTimeout(this.saveTimer);const camera=[...this.camera],lens=this.lens;this.layout.views[lens]=camera;
      this.pendingView=()=>this.hooks.view(lens,camera);this.saveTimer=setTimeout(()=>this.flushView(),300);
    }
    flushView(){clearTimeout(this.saveTimer);const cb=this.pendingView;this.pendingView=null;cb?.();}
    // Only the canvas rim counts as the edge; the gutter past it catches an overshooting hand.
    edgeZone(){return Math.min(18,this.width*.04,this.height*.04);}
    inEdgeBand(p){
      const zone=this.edgeZone();
      return !this.reduce.matches&&!this.focused&&(p[0]<zone||p[1]<zone||p[0]>this.width-zone||p[1]>this.height-zone);
    }
    edgeAt(p){
      this.edgePoint=p&&this.inEdgeBand(p)?p:null;
      if(this.edgePoint||this.panActive)this.paint();
    }
    panFrame(dt){
      const keys=this.keyPan;
      if(!this.panActive&&!this.edgePoint&&!keys?.size)return;
      if(this.reduce.matches||this.hooks.covered?.()){keys.clear();this.edgePoint=null;}
      if(this.focused)this.edgePoint=null;
      const p=this.edgePoint;
      let dx=0,dy=0;
      if(!this.gesture&&!this.pinch&&!this.flight&&!this.zoomGoal){
        // Held keys take precedence over the rim. Diagonals have the same length as a single axis.
        if(keys.size){
          const held=(a,b)=>keys.has(a)||keys.has(b);
          dx=held('ArrowLeft','KeyA')-held('ArrowRight','KeyD');
          dy=held('ArrowUp','KeyW')-held('ArrowDown','KeyS');
        }else if(p){
          const zone=this.edgeZone();
          dx=(p[0]<zone)-(p[0]>this.width-zone);
          dy=(p[1]<zone)-(p[1]>this.height-zone);
        }
      }
      if(dx||dy){
        // Idle time before the first input isn't travel time.
        const ms=this.panActive?dt:Math.min(dt,1000/60);
        const step=(keys.size?keySpeed:edgeSpeed)*ms/(this.scale()*Math.hypot(dx,dy));
        const [x,y]=this.camera;
        this.camera[0]+=dx*step;this.camera[1]+=dy*step;this.clampCenter();
        if(this.camera[0]!==x||this.camera[1]!==y){
          this.panActive=true;this.overview=false;this.cameraVersion++;return;
        }
      }
      // No residual velocity or polling at a bound. A direction change requests its own frame.
      if(this.panActive){this.panActive=false;this.saveView();}
    }
    keyPanAt(e,down){
      if(!/^(Arrow(Left|Right|Up|Down)|Key[ADWS])$/.test(e.code))return;
      if(down){
        const t=e.target;
        if(e.ctrlKey||e.metaKey||e.altKey||this.reduce.matches||!this.canvas.offsetParent||this.hooks.covered?.())return;
        if(t?.closest?.('input,select,textarea,[contenteditable],dialog')||document.querySelector('dialog[open]'))return;
        // A lens click leaves focus on its button. Other controls retain their arrow keys.
        if(e.code.startsWith('Arrow')&&t?.closest?.('button:not(.atlas-lens),a,[role=button],[role=listbox],[role=option],.atlas-tracks'))return;
        e.preventDefault();
        if(!this.keyPan.has(e.code)){this.keyPan.add(e.code);this.paint();}
      }else if(this.keyPan.delete(e.code))this.paint();
    }
    targetAt(n){
      if(this.lens!=='terrain'||!n.editable)return null;
      let target=null,best=1;
      for(const b of this.basins.values()){
        if(n.cats.includes(b.name))continue;
        const d=((n.x-b.x)/(b.w/2))**2+((n.y-b.y)/(b.h/2))**2;
        if(d<best){best=d;target=b.name;}
      }
      return target;
    }
    paint(){
      if(!this.initialized||this.ab.signal.aborted||this.frame||document.hidden)return;
      this.frame=requestAnimationFrame(t=>{this.frame=0;this.draw(t);});
    }
    draw(t){
      if(this.ab.signal.aborted)return;
      const dt=clamp(t-(this.drawAt??t-16.7),1,60);this.drawAt=t;
      if(this.zoomGoal){const {x,y,z}=this.zoomGoal,log=Math.log(z/this.camera[2]),done=Math.abs(log)<.001;
        this.setScale(done?z:this.camera[2]*Math.exp(log*(1-Math.exp(-Math.min(dt,25)/20))),x,y,z===this.minZoom);
        if(done){this.zoomGoal=null;this.saveView();}}
      if(this.flight){
        // Progress advances by at most 25 ms per frame, so a stalled frame (the detail panel
        // opening at the same moment) stretches the flight instead of making it jump.
        const f=this.flight;f.k=Math.min(1,(f.k||0)+Math.min(dt,25)/f.ms);
        const k=f.k,e=k<.5?4*k*k*k:1-(-2*k+2)**3/2;
        const z=f.from[2]*Math.pow(f.to[2]/f.from[2],e);
        this.camera=[f.from[0]+(f.to[0]-f.from[0])*e,f.from[1]+(f.to[1]-f.from[1])*e,z];this.cameraVersion++;
        if(z!==f.from[2])this.notifyZoom();
        if(k>=1){this.camera=[...f.to];this.flight=null;this.saveView();}
      }
      this.panFrame(dt);
      this.coasting=!!(this.panActive||this.flight);
      this.coastPan=!!(this.panActive||this.flight&&!this.flight.far&&this.flight.from[2]===this.flight.to[2]);
      if(this.openAt!=null){const f=clamp((t-this.openAt)/(1000*this.motion.opening),0,1);this.openAlpha=Math.max(.045,1-(1-f)**2);
        if(f>=1){this.openAlpha=1;this.openAt=null;}}
      if(this.fadeAt!=null){
        const f=clamp((t-this.fadeAt)/PanoramaModel.motion.fadeIn,0,1);
        for(const n of this.nodes)n.opacity=n.fromOpacity+(n.toOpacity-n.fromOpacity)*f;
        const out=clamp((t-this.fadeAt)/PanoramaModel.motion.fadeOut,0,1);
        for(const r of this.railEmphasis?.values()||[])r.value=r.from+(r.to-r.from)*(r.to?f:out);
        for(const e of this.edges){
          const k=e.highlight?f:out;
          e.opacity=e.fromOpacity+(e.toOpacity-e.fromOpacity)*k;e.heat=e.fromHeat+(Number(e.highlight)-e.fromHeat)*k;
        }
        if(f===1)this.fadeAt=null;
      }
      if(this.physicsAwake){
        let moved=true;
        if(this.remote){moved=this.remote.consume();if(this.physicsAwake)this.remote.step();}
        else{this.sim.tick();if(this.sim.alpha()<=this.sim.alphaMin()&&!this.sim.alphaTarget()){this.physicsAwake=false;this.sim.alpha(0);}}
        if(moved){this.physicsTicks++;this.positionVersion++;}
      }
      this.settled=!this.physicsAwake&&this.openAt==null&&this.fadeAt==null&&!this.zoomGoal&&!this.coasting;
      if(!this.physicsAwake&&(this.boundsPosition!==this.positionVersion||this.boundsPark!==this.parkIds||this.boundsFocus!==this.focused)){
        if(this.lens==='terrain')this.fitTerrainMembers();
        this.updateBounds();
      }
      if(this.railMeasurePending&&!this.zoomGoal&&!this.gesture&&!this.pinch){
        this.railMeasurePending=false;this.hooks.measureRail();
      }
      // The direct sample has already been presented. Prepare the next full set
      // of neighbor positions without issuing a second GPU frame in the same refresh interval.
      const hold=this.gesture?.dragging?clamp(dt*1.2,8,24):8;
      const submit=!!this.inputEvent||now()-(this.directAt??-Infinity)>hold;
      if(this.lens==='controllers'){this.controllerLens.draw();this.guide?.frame();}
      else this.scene.draw(t,submit);
      if(this.pointerAfterDrag&&submit){
        const {point,node}=this.pointerAfterDrag;
        if(this.hit(...point)===node)this.hover(node,false);
        else{this.pointerAfterDrag=null;this.hover(null);}
      }
      if(submit)this.submitted();
      if(!submit||this.lens!=='controllers'&&(this.scene.tierMoving||this.scene.media.pendingText||this.scene.media.pendingPhotos)||this.openAt!=null||this.fadeAt!=null||this.zoomGoal||this.coasting||this.physicsAwake&&!this.remote?.busy)this.paint();
      else if(this.settled&&!this.controllerRequest&&!this.scene.media.loads&&!this.scene.media.cards?.loading.size&&!this.scene.media.cards?.warming)this.resolveIdle();
    }
    submitted(){
      this.frames++;this.lastDraw=now();
      if(this.inputEvent){this.lastInputPaint={...this.inputEvent,drawTime:this.lastDraw};this.inputEvent=null;}
    }
    resolveIdle(){for(const done of this.waiters.splice(0))done();}
    whenIdle(){
      return this.ready.then(()=>this.ab.signal.aborted||this.settled&&!this.frame&&!this.controllerRequest&&!this.scene.media.loads&&!this.scene.media.cards?.loading.size&&!this.scene.media.cards?.warming&&!this.scene.media.pendingText&&!this.scene.media.pendingPhotos?
        undefined:new Promise(resolve=>this.waiters.push(resolve)));
    }
    diagnostics(){
      return {renderer:this.renderer,pixiVersion:PIXI.VERSION,frames:this.frames,physicsTicks:this.physicsTicks,
        forces:{thread:this.remote?'d3-worker':'main',workerError:this.workerError||null,alphaDecay:this.sim.alphaDecay(),velocityDecay:this.sim.velocityDecay(),linkStrength:this.motion.linkStrength,repulsion:this.motion.repulsion},
        alpha:this.sim.alpha(),alphaTarget:this.sim.alphaTarget(),asleep:this.settled&&!this.frame,
        screen:{width:this.width,height:this.height,dpr:this.dpr,bufferWidth:this.canvas.width,bufferHeight:this.canvas.height},
        context:this.scene.renderer?.gl.getContextAttributes(),camera:[...this.camera],lastInputPaint:this.lastInputPaint||null,geometry:this.scene.renderer?this.scene.diagnostics():[],
        ...(this.scene.media?.diagnostics()||{})};
    }
    cancelGesture(){
      if(this.flight){this.camera=[...this.flight.to];this.cameraVersion++;}
      this.flight=null;this.panActive=false;const gesture=this.gesture;clearTimeout(gesture?.hold);if(gesture?.dragging)for(const n of gesture.members){const lock=this.lock(n);n.dragged=false;n.fx=lock?.[0]??null;n.fy=lock?.[1]??null;}
      this.sim?.alphaTarget(0);if(gesture?.dragging)this.remote?.pins(gesture.members);this.gesture=null;this.box=null;this.dropTarget=null;
    }
    prepareGrab(g){
      if(!this.initialized)return;
      // Restore every neighbor before the first moving sample uses partial buffer updates.
      this.hovered=null;this.markHighlight(false);this.scene.draw(now());this.scene.renderer.gl.flush();
      g.prepared=true;
    }
    drag(g,p){
      if(!g.dragging){
        this.dragRevision=(this.dragRevision||0)+1;g.revision=this.dragRevision;
        g.dragging=true;g.members=this.selected.has(g.n.id)?[g.n,...this.lensNodes.filter(n=>n!==g.n&&this.selected.has(n.id))]:[g.n];
        g.origins=g.members.map(n=>[n.x,n.y]);g.startWorld=this.world(...g.start);
        this.sim.alphaTarget(.3);this.heat(.3);this.openAt=null;this.openAlpha=1;
        if(this.focused===g.n.id){this.focused='';this.hooks.focus(null);this.markHighlight(false);g.prepared=false;}
        this.canvas.style.cursor='grabbing';
        for(const n of g.members)n.dragged=true;
      }
      const [x,y]=this.world(...p);let dx=x-g.startWorld[0],dy=y-g.startWorld[1];
      let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
      for(const [ox,oy] of g.origins){x0=Math.min(x0,ox);x1=Math.max(x1,ox);y0=Math.min(y0,oy);y1=Math.max(y1,oy);}
      const [bx0,by0]=this.inWorld(-Infinity,-Infinity),[bx1,by1]=this.inWorld(Infinity,Infinity);
      // The range always contains 0: members already outside may move back in, never further out.
      dx=clamp(dx,Math.min(bx0-x0,0),Math.max(bx1-x1,0));dy=clamp(dy,Math.min(by0-y0,0),Math.max(by1-y1,0));
      for(let k=0;k<g.members.length;k++){const n=g.members[k];n.x=n.fx=g.origins[k][0]+dx;n.y=n.fy=g.origins[k][1]+dy;n.vx=n.vy=0;}
      this.remote?.pins(g.members);this.positionVersion++;this.dropTarget=g.members.length===1?this.targetAt(g.n):null;
    }
    async release(g){
      const lens=this.lens,target=this.dropTarget;
      this.sim.alphaTarget(0);this.dropTarget=null;
      const pinned=[],points=[];
      for(const n of g.members){
        n.dragged=false;
        const saved=this.layout.positions?.[lens]?.[n.id];const lock=this.lock(n);
        if(saved&&!target){pinned.push(n);points.push(this.canonical(n));}
        else{n.fx=lock?.[0]??null;n.fy=lock?.[1]??null;}
      }
      this.remote?.pins(g.members);this.heat(.3);
      if(target){
        const n=g.n,projection=this.lensNodes;
        let accepted=false;
        try{accepted=await this.hooks.pin(n,this.canonical(n),target);}
        catch(error){if(!this.ab.signal.aborted)this.hooks.error(error.message);}
        if(accepted===false&&!this.ab.signal.aborted&&this.lens===lens&&this.lensNodes===projection&&
          this.byId.get(n.id)===n&&g.revision===this.dragRevision){
          const lock=this.lock(n),[x,y]=g.origins[0];n.fx=lock?.[0]??null;n.fy=lock?.[1]??null;
          n.x=n.fx??x;n.y=n.fy??y;n.vx=0;n.vy=0;
          this.positionVersion++;this.remote?.pins([n]);this.heat(.12);
        }
      }
      else if(pinned.length===1)await this.hooks.pin(pinned[0],points[0],null);
      else if(pinned.length>1)await this.hooks.pins(pinned,points);
      if(!this.ab.signal.aborted&&this.lens===lens&&pinned.length)this.applyPins();
    }
    events(){
      const el=this.canvas,signal=this.ab.signal;
      const origin=()=>{const r=el.getBoundingClientRect();this.canvasLeft=r.left;this.canvasTop=r.top;};
      window.addEventListener('scroll',origin,{capture:true,passive:true,signal});
      const coords=e=>[e.clientX-this.canvasLeft,e.clientY-this.canvasTop];
      const mark=e=>{this.inputEvent={eventTime:e.timeStamp,seq:++this.inputSeq};};
      const pair=()=>{const [a,b]=this.pointers.values();return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,d:Math.hypot(a[0]-b[0],a[1]-b[1])};};
      el.parentElement.addEventListener('wheel',e=>{
        if(e.target!==el&&!e.target.closest?.('.near-controller,.near-card [data-concept]'))return;
        this.guide?.tips.close(0);
        e.preventDefault();mark(e);this.pointerAfterDrag=null;this.hover(null);const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?this.height:1);
        this.photoPoint=coords(e);this.zoom(Math.exp(-clamp(delta,-800,800)*(e.ctrlKey?.008:.0016)),...this.photoPoint);
      },{passive:false,signal});
      el.addEventListener('pointerleave',()=>{this.pointerAfterDrag=null;if(!this.pointers.size)this.hover(null);},{signal});
      // Edge scrolling follows the mouse over the whole page: on the canvas, on the overlays that
      // sit on it, and in a gutter just past it, but never over a control or an open panel.
      const edgeBlock='button,a,input,select,textarea,label,[role=button],[contenteditable],.atlas-popup,.atlas-results,.atlas-detail,.atlas-tray-list,.atlas-callout,.atlas-tracks,.near-card [data-concept],.pdx-guide-banner,.pdx-pill,.pdx-tip,dialog';
      document.addEventListener('pointermove',e=>{
        if(e.pointerType!=='mouse'||this.pointers.size)return;
        if(e.buttons){this.edgeAt(null);return;}
        const r=el.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,gutter=28;
        const inside=x>=0&&y>=0&&x<=r.width&&y<=r.height;
        if(!r.width||x<-gutter||y<-gutter||x>r.width+gutter||y>r.height+gutter){this.edgeAt(null);return;}
        if(this.hooks.covered?.()){this.edgeAt(null);return;}
        const t=e.target,ok=t===el||t instanceof Element&&!t.closest(edgeBlock)&&(!inside||el.parentElement.contains(t));
        this.edgeAt(ok?[x,y]:null);
      },{signal,passive:true});
      document.addEventListener('mouseout',e=>{if(!e.relatedTarget)this.edgeAt(null);},{signal});
      document.addEventListener('keydown',e=>this.keyPanAt(e,true),{signal});
      document.addEventListener('keyup',e=>this.keyPanAt(e,false),{signal});
      window.addEventListener('blur',()=>{this.edgeAt(null);this.keyPan.clear();},{signal});
      el.addEventListener('pointerdown',e=>{
        if(e.button!==0)return;this.photoPoint=null;this.pointerAfterDrag=null;el.setPointerCapture(e.pointerId);
        this.mapTargeted=true;
        const p=coords(e);this.zoomGoal=null;this.flight=null;this.panActive=false;this.edgeAt(null);this.pointers.set(e.pointerId,p);
        if(this.pointers.size===2){this.cancelGesture();this.pinch=pair();return;}
        // Only the dot itself moves a topic. Cards and labels are large near the
        // reader's hand, so a press on them pans the map instead of rearranging it.
        const n=this.hit(...p),grip=this.lens!=='controllers'&&n&&!this.cardAt(...p)&&this.glyphAt(...p)===n;
        const movable=this.lens!=='controllers'&&!e.shiftKey&&n&&!n.layoutRow&&this.hooks.writable;
        this.gesture={n,start:p,anchor:this.world(...p),mode:this.lens==='controllers'?'pan':e.shiftKey?'box':grip&&movable?'node':'pan'};
        // Holding still on a card or label for a moment picks the topic up instead.
        if(movable&&!grip){const g=this.gesture;g.holdAt=performance.now();g.hold=setTimeout(()=>{if(this.gesture===g&&!g.moved){g.mode='node';this.prepareGrab(g);this.canvas.style.cursor='grabbing';this.paint();}},PanoramaModel.motion.grab);this.paint();}
        if(this.gesture.mode==='node')this.prepareGrab(this.gesture);
      },{signal});
      el.addEventListener('pointermove',e=>{
        const p=coords(e);
        if(!this.pointers.has(e.pointerId)){
          this.photoPoint=null;this.pointerAfterDrag=null;
          // A hover card waits for the pointer to stop on the dot itself; sliding
          // past, or resting on a label, only lights the topic.
          const rest=this.rest;
          if(!rest||Math.hypot(p[0]-rest.x,p[1]-rest.y)>4)this.rest={x:p[0],y:p[1],at:now()};
          // Don't start a highlight and a detail prefetch for a topic already scrolling away.
          const n=e.pointerType==='mouse'&&this.inEdgeBand(p)?null:this.hit(...p);
          this.hoverDot=!!n&&this.glyphAt(...p)===n;this.hover(n);return;
        }
        this.pointers.set(e.pointerId,p);
        if(this.pointers.size===2){
          const next=pair(),prev=this.pinch;
          if(prev){this.camera[0]+=(next.x-prev.x)/this.scale();this.camera[1]+=(next.y-prev.y)/this.scale();
            this.setScale(this.camera[2]*next.d/Math.max(1,prev.d),next.x,next.y);}
          this.pinch=next;mark(e);this.paint();return;
        }
        const g=this.gesture;if(!g)return;
        if(g.mode==='pan'){
          // Keep click/hold slop independent of camera motion. Consume every point, even
          // a trip out and back in one event, then submit the latest pose once per frame.
          const samples=e.getCoalescedEvents?.(),s=this.scale();
          for(const sample of samples?.length?samples:[e]){
            const x=sample.clientX-this.canvasLeft,y=sample.clientY-this.canvasTop;
            g.moved||=Math.hypot(x-g.start[0],y-g.start[1])>3;
            this.camera[0]=this.W/2-g.anchor[0]+(x-this.midX)/s;
            this.camera[1]=this.H/2-g.anchor[1]+(y-this.midY)/s;
          }
          this.overview=false;this.clampCenter();this.cameraVersion++;
        }else{
          g.moved||=Math.hypot(p[0]-g.start[0],p[1]-g.start[1])>3;if(!g.moved)return;
          if(g.mode==='node')this.drag(g,p);
          else this.box=[...g.start,...p];
        }
        if(g.moved)clearTimeout(g.hold);
        mark(e);
        if(g.dragging&&this.initialized&&now()-(this.directAt??-Infinity)>7){
          this.directAt=now();
          if(!g.prepared){this.scene.draw(this.directAt);this.scene.renderer.gl.flush();g.prepared=true;}
          else this.scene.presentDrag(g.members);
          this.submitted();
        }
        this.paint();
      },{signal});
      el.addEventListener('pointerup',e=>{
        this.pointers.delete(e.pointerId);if(this.pinch){if(!this.pointers.size){this.pinch=null;this.saveView();}return;}
        const g=this.gesture;this.gesture=null;if(!g)return;clearTimeout(g.hold);
        if(g.mode==='box'&&this.box){
          const [x,y,a,b]=this.box;this.selected=new Set(this.lensNodes.filter(n=>n.visible&&n.sx>=Math.min(x,a)&&n.sx<=Math.max(x,a)&&n.sy>=Math.min(y,b)&&n.sy<=Math.max(y,b)).map(n=>n.id));
          this.box=null;this.labelVersion++;this.hooks.selection(this.selected);
        }else if(!g.moved){el.focus({preventScroll:true});this.selected.clear();this.hooks.selection(this.selected);this.focus(g.n);}
        else if(g.dragging){
          const drop=this.hooks.trackDrop?.(g.n,e.clientX,e.clientY);
          if(drop)this.dropTarget=null;
          this.release(g);
          this.canvas.style.cursor='grab';
          this.pointerAfterDrag=drop||e.pointerType==='touch'?null:{point:coords(e),node:g.n};
        }
        else this.saveView();this.paint();
      },{signal});
      el.addEventListener('pointercancel',e=>{this.pointers.delete(e.pointerId);this.pinch=null;this.cancelGesture();this.paint();},{signal});
      // Middle click settles the pointed topic's card, as it settles a tip.
      el.addEventListener('mousedown',e=>{
        if(e.button===1&&this.lens!=='controllers'&&this.scene.media?.lockAt(this.hit(...coords(e))))e.preventDefault();
      },{signal});
      el.addEventListener('dblclick',e=>{const n=this.hit(...coords(e));if(n&&this.hooks.writable&&this.layout.positions?.[this.lens]?.[n.id])this.hooks.pin(n,null,null);},{signal});
      el.addEventListener('contextmenu',e=>{e.preventDefault();const n=this.hit(...coords(e));if(n&&!n.layoutRow&&this.hooks.writable)this.hooks.tag(this.selected.has(n.id)?[...this.selected]:[n.id]);},{signal});
      document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(this.frame);this.frame=0;this.cancelGesture();}else this.paint();},{signal});
      this.reduce.addEventListener('change',()=>{if(this.reduce.matches){this.openAt=null;this.openAlpha=1;this.markHighlight(false);}this.paint();},{signal});
    }
    destroy(){
      this.flushView();this.ab.abort();this.remote?.destroy();this.sim.stop();this.observer.disconnect();this.themeObserver.disconnect();
      this.controllerLens?.svg.remove();
      cancelAnimationFrame(this.frame);this.frame=0;this.scene.destroy();this.resolveIdle();
    }
  }
  window.PanoramaGraph=Graph;
})();
