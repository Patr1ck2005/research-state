/* The three WebGL programs evaluate node, line and terrain boundaries in
   framebuffer pixels. Each Pixi Mesh draws one batch of instanced quads. */
(() => {
  'use strict';
  const {clamp} = PanoramaModel;
  const common = `
    uniform vec4 uView;
    uniform vec4 uStyle;
    uniform vec4 uTheme;
    uniform vec4 uLevels;
    uniform vec4 uStates;
    uniform vec4 uGlyph;
    vec2 screen(vec2 p){return p*uView.z+uView.xy;}
    // Pixi presents the complete back buffer with a vertically flipped texture lookup.
    vec4 project(vec2 p){return vec4(p.x*2.0/uStyle.x-1.0,p.y*2.0/uStyle.y-1.0,0.,1.);}
    vec3 rgb(float f){return mod(floor(f/vec3(65536.,256.,1.)),256.)/255.;}
  `;
  const frag = `
    precision highp float;
    out vec4 finalColor;
    float aa(float d){float w=max(fwidth(d),.00001);return 1.-smoothstep(-.5*w,.5*w,d);}
    void over(inout vec4 c,vec3 color,float a){c=vec4(color*a,a)+c*(1.-a);}
  `+common;
  const nodeV = `
    in vec2 aPosition; in vec4 aNode; in vec4 aPaint;
    out vec2 vP; flat out vec4 vC; flat out float vR; flat out vec2 vGlyph; flat out vec2 vTip;
    void main(){
      // uGlyph.x is the glyph zoom (sqrt past 1x); uGlyph.y converts map scale to glyph scale.
      float r=aNode.z*uView.z*uGlyph.y;
      vP=aPosition*(r+8.*uGlyph.x+2.);vR=r;vC=aPaint;vGlyph=aNode.zw;
      float end=aPaint.y*6.283185307;vTip=vec2(sin(end),-cos(end));
      gl_Position=project(screen(aNode.xy)+vP);
    }`;
  const nodeF = `
    in vec2 vP; flat in vec4 vC; flat in float vR; flat in vec2 vGlyph; flat in vec2 vTip;
    void main(){
      float k=uGlyph.x,z=uStyle.z,d=length(vP),r=vR,ring=r+3.4*k;
      float flags=vC.z,kind=mod(floor(flags/4.),8.);
      bool suggested=mod(floor(flags/32.),2.)>.5;
      vec3 base=mix(rgb(vC.x),rgb(vGlyph.y),uLevels.x*smoothstep(-.5,.5,vP.x));
      // Design value: Field hue names the field; saturation names the pulse.
      // Stale topics go grey and recede, live ones carry a faint halo.
      float pulse=mod(floor(flags/128.),8.);
      if(pulse==4.)base=mix(base,vec3(dot(base,vec3(.2126,.7152,.0722))),.78);
      float angle=mod(atan(vP.x,-vP.y)+6.283185307,6.283185307);
      vec4 c=vec4(0.);
      float boundary=kind==4.?(.7071068*(abs(vP.x)+abs(vP.y))-.78*r):d-r;
      float outline=aa(abs(boundary)-max(.6,.68*k));
      float fill=kind==1.||kind==4.?0.:kind==0.?.36:1.;
      float notch=suggested&&angle>5.27&&angle<5.68?0.:1.;
      if(pulse==2.)over(c,base,.30*(1.-smoothstep(r,r+5.5*k,d))*step(r,d));
      over(c,base,mix(aa(d-r),max(aa(boundary)*fill,outline)*notch,uLevels.x));
      if(kind==3.&&uLevels.x>0.){
        float ticks=step(.58,fract(angle*1.91))*step(angle,4.7);
        over(c,base,aa(abs(d-r-1.9*k)-.9*k)*ticks*notch*uLevels.x);
      }
      // Near view uses the same shape boundary, with the field(s) on its rim.
      vec3 border=base;
      if(uLevels.y>0.&&mod(floor(flags/128.),8.)<5.){
        float state=mod(floor(flags/128.),8.);
        vec3 status=state==1.?rgb(uStates.x):state==2.?rgb(uStates.y):state==3.?rgb(uStates.z):
          state==4.?rgb(uStates.w):mix(base,vec3(dot(base,vec3(.2126,.7152,.0722))),.55);
        vec4 nearGlyph=vec4(0.);
        over(nearGlyph,status,aa(boundary)*(kind==1.?.78:1.)*notch);
        over(nearGlyph,base,aa(abs(boundary-1.)-1.)*notch);
        if(kind==3.)over(nearGlyph,status,aa(abs(d-r-1.9*k)-.9*k)*step(.58,fract(angle*1.91))*step(angle,4.7)*notch);
        c=mix(c,nearGlyph,uLevels.y);
        border=mix(base,status,uLevels.y);
      }
      // Partner centres are drawn once by the portrait / institution batch.
      // The research disks, marks and all outside rings remain analytical.
      if(mod(floor(flags/128.),8.)==7.)c=vec4(0.);
      if(vC.y>0.){
        float coverage=aa(abs(d-ring)-.75*k);
        if(vC.y<1.){
          float endAngle=vC.y*6.283185307;
          vec2 tip=ring*vTip;
          float caps=aa(min(length(vP-vec2(0.,-ring)),length(vP-tip))-.75*k);
          coverage=max(coverage*step(angle,endAngle),caps);
        }
        over(c,border,coverage*mix(.48,.95,smoothstep(1.,3.,z)));
      }
      if(mod(floor(vC.z/2.),2.)>.5)over(c,rgb(uTheme.y),aa(abs(d-ring-3.*k)-.55)*uLevels.x);
      if(mod(floor(flags/64.),2.)>.5)over(c,rgb(uTheme.y),aa(abs(d-ring-3.*k)-1.));
      if(mod(vC.z,2.)>.5)over(c,rgb(uTheme.z),aa(length(vP-vec2(.7071,-.7071)*(ring+3.2*k))-1.65*k));
      // Design value: 跨领域: a dashed outer ring in the topic's own ink, ten dashes.
      // A friend (profile emphasis): a double ink ring around the portrait,
      // distinct from the single selection ring and the review-colour dot.
      if(mod(floor(flags/2048.),2.)>.5)over(c,border,aa(abs(d-ring-1.6*k)-.55*k)*step(.45,fract(angle*1.5915494)));
      if(mod(floor(flags/4096.),2.)>.5)over(c,rgb(uTheme.y),max(aa(abs(d-ring+.6*k)-.6*k),aa(abs(d-ring-1.6*k)-.6*k)));
      // Design value: A closed research group: one satellite per folded topic on
      // its ring, fading as the members open at the first terrain tier.
      float folded=mod(floor(flags/8192.),16.);
      if(folded>0.){float arc=6.283185307/folded,mid=(floor(angle/arc)+.5)*arc;
        over(c,base,aa(length(vP-ring*vec2(sin(mid),-cos(mid)))-1.35*k)*(1.-uLevels.x));}
      finalColor=c*vC.w*uView.w*(pulse==4.?.6:1.);
    }`;
  // Both strokes use screen pixels. Only the endpoints of a relation zoom;
  // callout endpoints already come from the screen-space label placer.
  const lineVertex=screenSpace=>`
    in vec2 aPosition;in vec4 aEnds;in vec4 aPaint;
    out vec2 vP;flat out vec4 vC;flat out float vLength;
    void main(){vec2 a=${screenSpace?'aEnds.xy':'screen(aEnds.xy)'},b=${screenSpace?'aEnds.zw':'screen(aEnds.zw)'};
      vec2 ab=b-a;float d=max(.001,length(ab));vec2 t=ab/d,n=vec2(-t.y,t.x);
      float w=aPaint.x*.5,pad=aPaint.w<0.?2.5:1.;
      vP=vec2((aPosition.x+1.)*.5*(d+2.*pad)-pad,aPosition.y*(max(w,pad)+1.));
      vC=vec4(w,aPaint.yzw);vLength=d;gl_Position=project(a+t*vP.x+n*vP.y);}`;
  const lineF = `
    in vec2 vP;flat in vec4 vC;flat in float vLength;
    void main(){float d=max(abs(vP.y)-vC.x,max(-vP.x,vP.x-vLength));
      if(vC.w>.5){float on=vC.w>1.5?4.:3.,period=on+3.;d=max(d,abs(mod(vP.x,period)-on*.5)-on*.5);}
      if(vC.w<0.)d=min(d,length(vP)-1.5);
      float a=clamp(.5-d/max(fwidth(d),1./uStyle.w),0.,1.)*vC.y*uView.w;
      finalColor=vec4(rgb(vC.z)*a,a);}`;
  function meshLayer(name,fields,vert,fragment,uniforms,capacity) {
    const P=PIXI, size=fields.length*4, data=new Float32Array(Math.max(1,capacity)*size);
    const buffer=new P.Buffer({data,usage:P.BufferUsage.VERTEX|P.BufferUsage.COPY_DST,shrinkToFit:false});
    const attributes={aPosition:{buffer:new Float32Array([-1,-1,1,-1,1,1,-1,1]),format:'float32x2'}};
    fields.forEach((key,i)=>{attributes[key]={buffer,format:'float32x4',stride:size*4,offset:16*i,instance:true};});
    const geometry=new P.Geometry({attributes,indexBuffer:new Uint16Array([0,1,2,0,2,3]),instanceCount:0});
    const version='#version 300 es\n';
    const program=P.GlProgram.from({name:'atlas-'+name,vertex:version+'precision highp float;\n'+common+vert,fragment:version+frag+fragment});
    const shader=new P.Shader({glProgram:program,resources:{atlasUniforms:uniforms}});
    const mesh=new P.Mesh({geometry,shader});mesh.eventMode='none';mesh.visible=false;
    return {name,mesh,geometry,buffer,data,size,
      upload(count){geometry.instanceCount=count;mesh.visible=count>0;if(count)buffer.update(count*size*4);},
      destroy(){mesh.removeFromParent();mesh.destroy();geometry.destroy(true);shader.destroy(false);}
    };
  }
  // A line to a unit ends on its bubble, not at the hidden centre.
  // px/py is where a node is drawn; it differs from x/y while a group bursts open.
  function rim(n,o){
    const h=n.hull,x=n.px??n.x,y=n.py??n.y;if(!h)return [x,y];
    const dx=(o.px??o.x)-h.x,dy=(o.py??o.y)-h.y,d=Math.hypot(dx,dy);
    return d<=h.r?[x,y]:[h.x+dx/d*h.r,h.y+dy/d*h.r];
  }
  const burstMs=PanoramaModel.motion.burst;
  const outBack=f=>{const c=1.35,t=f-1;return 1+(c+1)*t*t*t+c*t*t;};
  // The axis lenses keep their column heads in a top band and their lane names in
  // a left band, like a table's frozen first row and column. Each band follows the
  // camera along its own axis only, so a pan never carries a head off its column.
  // Design value: Band height 26 px, lane band 108 px (seven-character field names on one line), type sizes and the rule weight.
  const BAND={top:26,left:108};
  // Monotone chain; the outline runs anticlockwise in y-up terms.
  function convexHull(points){
    const p=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    if(p.length<3)return p;
    const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),lo=[],hi=[];
    for(const q of p){while(lo.length>1&&cross(lo.at(-2),lo.at(-1),q)<=0)lo.pop();lo.push(q);}
    for(const q of p.reverse()){while(hi.length>1&&cross(hi.at(-2),hi.at(-1),q)<=0)hi.pop();hi.push(q);}
    return lo.slice(0,-1).concat(hi.slice(0,-1));
  }
  class Band {
    constructor(g){
      const el=(tag,cls)=>{const e=document.createElement(tag);e.className=cls;return e;};
      this.g=g;this.root=el('div','atlas-band');this.top=el('div','atlas-band-top');this.left=el('div','atlas-band-left');
      this.root.append(this.top,this.left);g.canvas.after(this.root);
      this.cols=[];this.rows=[];this.spec=null;this.el=el;
    }
    spans(parent,items,list,cls){
      while(items.length<list.length){
        const s=this.el('span',cls),name=this.el('b',''),count=this.el('small','');s.append(name,count);parent.append(s);items.push(s);
      }
      items.forEach((s,i)=>{
        const v=list[i];s.hidden=!v;if(!v)return;
        if(s.firstChild.textContent!==v.text)s.firstChild.textContent=v.text;
        const c=v.count==null?'':String(v.count);if(s.lastChild.textContent!==c)s.lastChild.textContent=c;
        s.style.color=v.color||'';s.classList.toggle('minor',!!v.minor);
        // A head with an action is a button: the 待核 backlog marks its topics in every lens.
        const act=!!v.action;s.classList.toggle('atlas-band-act',act);
        if(act){
          s.setAttribute('role','button');s.tabIndex=0;s.title=v.title||'';
          s.setAttribute('aria-pressed',String(!!this.g.hooks.filtered?.(...v.action)));
          const run=()=>s.setAttribute('aria-pressed',String(!!this.g.hooks.filter(...v.action)));
          s.onclick=run;s.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();run();}};
        }else{s.removeAttribute('role');s.removeAttribute('tabindex');s.removeAttribute('title');s.removeAttribute('aria-pressed');s.onclick=s.onkeydown=null;}
      });
    }
    // spec: null, or {cols:[{x,text,count}], rows:[{y,text,count,color}]} in world coordinates.
    set(spec){
      this.spec=spec;this.root.classList.toggle('on',!!spec);
      this.root.classList.toggle('lanes',!!spec?.rows.length);
      if(!spec)return;
      this.spans(this.top,this.cols,spec.cols,'atlas-band-col');this.spans(this.left,this.rows,spec.rows,'atlas-band-row');
    }
    place(){
      const g=this.g,spec=this.spec;if(!spec)return;
      const left=spec.rows.length?BAND.left:0;
      spec.cols.forEach((c,i)=>{
        const s=this.cols[i],x=g.pos(c.x,0)[0],show=x>=left+12&&x<=g.width-12;
        s.style.visibility=show?'':'hidden';if(show)s.style.transform=`translate(${x.toFixed(1)}px,0) translateX(-50%)`;
      });
      spec.rows.forEach((r,i)=>{
        const s=this.rows[i],y=g.pos(0,r.y)[1],show=y>=BAND.top+8&&y<=g.height-8;
        s.style.visibility=show?'':'hidden';if(show)s.style.transform=`translate(0,${y.toFixed(1)}px) translateY(-50%)`;
      });
    }
    box(){return this.spec?{top:BAND.top,left:this.spec.rows.length?BAND.left:0}:null;}
    destroy(){this.root.remove();}
  }
  class Scene {
    constructor(graph){this.g=graph;}
    async init(){
      const g=this.g,P=PIXI;
      // autoDetectRenderer does not create an Application ticker or an event loop.
      const context=g.canvas.getContext('webgl2',{alpha:false,antialias:false,stencil:true,premultipliedAlpha:true,
        preserveDrawingBuffer:false,desynchronized:true,powerPreference:'high-performance'});
      if(!context)throw Error('浏览器无法建立 WebGL 2 绘图上下文');
      this.maxTextureSide=context.getParameter(context.MAX_TEXTURE_SIZE);
      // A glyph run retains its bitmap until a style change. Resolve the local
      // face before the first measurement, including a cold offline start.
      const fontReady=document.fonts?.load('13px "Plate Serif"',g.definitions.map(d=>d.name).join('')).catch(()=>{});
      // A single final GPU pass publishes all layers together on the low-latency canvas.
      const renderer=await P.autoDetectRenderer({canvas:g.canvas,context,width:g.width,height:g.height,resolution:g.dpr,
        preference:'webgl',preferWebGLVersion:2,backgroundAlpha:1,antialias:false,autoDensity:false,useBackBuffer:true,
        eventMode:'none',gcActive:false,hello:false});
      await fontReady;
      if(g.ab.signal.aborted){renderer.destroy(false);return;}
      // Native pointer capture owns input. The renderer's default interaction
      // listener and maintenance scheduler would otherwise keep a global rAF
      // alive after the last simulation step. We release our resources directly.
      renderer.events.setTargetElement(null);
      P.Ticker.system.remove(renderer.scheduler._update,renderer.scheduler);
      this.renderer=renderer;this.stage=new P.Container();this.stage.eventMode='none';
      this.over=new P.Graphics();this.under=new P.Graphics();
      this.uniforms=new P.UniformGroup({uView:{value:new Float32Array(4),type:'vec4<f32>'},
        uStyle:{value:new Float32Array(4),type:'vec4<f32>'},uTheme:{value:new Float32Array(4),type:'vec4<f32>'},
        uLevels:{value:new Float32Array(4),type:'vec4<f32>'},uStates:{value:new Float32Array(4),type:'vec4<f32>'},
        uGlyph:{value:new Float32Array(4),type:'vec4<f32>'}});
      this.media=new PanoramaMedia(g,this);
      this.reset();this.theme();this.resize();
    }
    reset(){
      if(!this.renderer)return;
      const g=this.g;
      for(const layer of this.layers||[])layer.destroy();
      // Time lifelines and their weekly heat marks share this batch: up to 27 strokes a row.
      this.leaders=meshLayer('leaders',['aEnds','aPaint'],lineVertex(true),lineF,this.uniforms,g.nodes.length*28+g.domains.length+64);
      this.lines=meshLayer('edges',['aEnds','aPaint'],lineVertex(false),lineF,this.uniforms,g.edges.length);
      this.nodes=meshLayer('nodes',['aNode','aPaint'],nodeV,nodeF,this.uniforms,g.nodes.length);
      this.calloutLines=meshLayer('annotations',['aEnds','aPaint'],lineVertex(true),lineF,this.uniforms,3);
      this.layers=[this.leaders,this.lines,this.nodes,this.calloutLines];
      this.stage.addChild(this.under,this.leaders.mesh,this.lines.mesh,this.nodes.mesh,this.media.badges.layer,this.media.photos,this.over,this.calloutLines.mesh,this.media.text);
      this.styleKey='';this.bufferPosition=-1;this.media.reset();
    }
    theme(restyle=true){
      const g=this.g,style=getComputedStyle(g.canvas),get=k=>style.getPropertyValue('--'+k).trim();
      const probe=new OffscreenCanvas(1,1).getContext('2d',{willReadFrequently:true});
      const color=s=>{probe.fillStyle=s;probe.fillRect(0,0,1,1);const p=probe.getImageData(0,0,1,1).data;return p[0]*65536+p[1]*256+p[2];};
      const dark=document.documentElement.dataset.theme==='dark';
      const neutral=color(get('atlas-neutral')||(dark?'#bbb7b0':'#817c75'));
      this.palette=new Map(g.definitions.map(d=>[d.name,color(dark?(d.nightColor||'#bbb7b0'):(d.color||'#636761'))]));
      this.style={font:'"Plate Serif", SimSun, serif',neutral,dark,
        muted:color(get('atlas-muted')||(dark?'#c2bdb2':'#686457')),ink:color(get('atlas-ink')||(dark?'#e4ded1':'#34332e')),
        edge:color(get('atlas-edge')||(dark?'#9e9f98':'#3f403b')),review:color(get('atlas-review')||(dark?'#eca48d':'#a73731')),
        panel:color(get('atlas-bg')||(dark?'#101418':'#f7f5ee'))};
      this.renderer.background.color=this.style.panel;
      this.uniforms.uniforms.uStates.set(['author','live','done','stale'].map(key=>color(get('near-'+key))));
      this.uniforms.update();
      this.style.text=this.style.ink;this.style.background=this.style.panel;
      for(const n of g.nodes){
        n.ink=this.palette.get(n.cats[0])??neutral;
        n.secondInk=this.palette.get(n.cats[1])??n.ink;
      }
      this.washKey=null;
      this.styleKey='';this.bufferPosition=-1;
      // Glyph bitmaps and cards carry colors; rebuild them only when a color actually changed.
      const look=JSON.stringify([[...this.palette],this.style,[...this.uniforms.uniforms.uStates]]);
      if(restyle||look!==this.look)this.media?.restyle();
      this.look=look;
    }
    resize(){
      this.renderer?.resize(this.g.width,this.g.height,this.g.dpr);
      // Glyph bitmaps depend on the pixel ratio, not on the canvas size.
      if(this.g.dpr!==this.rasterDpr){this.rasterDpr=this.g.dpr;this.media?.restyle();}
      else if(this.media){this.media.planKey='';this.media.cards.cache=null;}
    }
    fields(ox,oy,scale){
      const g=this.g;
      if(g.lens!=='terrain'){if(this.wash)this.wash.visible=false;return;}
      if(this.washKey!==g.field){
        this.washKey=g.field;
        // Only diffuse color is rasterized. Node, text, arc and relation
        // boundaries retain their own screen-resolution drawing paths.
        const ellipses=[...g.field.values()].filter(b=>b.spec);
        if(!ellipses.length){this.washOrigin=null;if(this.wash)this.wash.visible=false;return;}
        const padX=Math.max(...ellipses.map(b=>b.ex)),padY=Math.max(...ellipses.map(b=>b.ey));
        const left=Math.min(...ellipses.map(b=>b.x-b.ex))-padX,top=Math.min(...ellipses.map(b=>b.y-b.ey))-padY;
        const w=Math.max(...ellipses.map(b=>b.x+b.ex))+padX-left,h=Math.max(...ellipses.map(b=>b.y+b.ey))+padY-top;
        const density=Math.min(.5*g.base,Math.sqrt(1500000/(w*h)),this.maxTextureSide/w,this.maxTextureSide/h);
        const canvas=new OffscreenCanvas(Math.max(1,Math.floor(w*density)),Math.max(1,Math.floor(h*density))),ctx=canvas.getContext('2d');
        ctx.scale(canvas.width/w,canvas.height/h);ctx.translate(-left,-top);
        for(const b of ellipses){
          const f=b.spec;
          const [light,chroma,hue]=f.wash.split(' ').map(Number);
          const paint=this.style.dark?[.28+(light-.84)*.6,chroma*.62,hue].join(' '):f.wash;
          ctx.save();ctx.translate(b.x,b.y);ctx.rotate(b.angle);ctx.scale(b.rx,b.ry);
          const grad=ctx.createRadialGradient(0,0,0,0,0,1);
          for(const [stop,alpha] of PanoramaModel.washStops)grad.addColorStop(stop,'oklch('+paint+' / '+alpha+')');
          ctx.fillStyle=grad;ctx.fillRect(-1,-1,2,2);ctx.restore();
        }
        const texture=new PIXI.Texture({source:new PIXI.CanvasSource({resource:canvas,scaleMode:'linear'})});
        if(!this.wash){this.wash=new PIXI.Sprite(texture);this.stage.addChildAt(this.wash,0);}
        else{const old=this.wash.texture;this.wash.texture=texture;old.destroy(true);}
        this.washOrigin=[left,top];
        this.washUnitsX=w/canvas.width;this.washUnitsY=h/canvas.height;this.washScale=null;
      }
      if(!this.washOrigin)return;
      // The field-wash layer fades over the layer motion token instead of switching.
      // Design value: Layer fade 200 ms.
      const want=Number(g.layerOn?.('field-wash')??true),t=performance.now();
      if(this.washWant!==want){this.washFrom=this.washWant==null?want:this.washMix;this.washWant=want;this.washAt=t;}
      const k=g.reduce.matches?1:clamp((t-this.washAt)/PanoramaModel.motion.layer,0,1);this.washMix=this.washFrom+(want-this.washFrom)*k;
      if(k<1)g.paint();
      const z=g.camera[2],sprite=this.wash;
      sprite.visible=this.washMix>0;sprite.position.set(this.washOrigin[0]*scale+ox,this.washOrigin[1]*scale+oy);
      if(this.washScale!==scale){sprite.scale.set(this.washUnitsX*scale,this.washUnitsY*scale);this.washScale=scale;}
      sprite.alpha=(1-.54*clamp((z-1)/2,0,1))*this.washMix;
    }
    levels(time){
      const g=this.g,z=g.camera[2],targets=[z>=1.65,z>=2.55,z>=3.35];
      this.transitions||=targets.map(v=>({value:+v,from:+v,target:v,at:time}));
      this.tierMoving=false;
      for(const [i,t] of this.transitions.entries()){
        if(t.target!==targets[i]){t.from=t.value;t.target=targets[i];t.at=time;}
        if(t.value===+t.target)continue;
        const f=g.reduce.matches?1:clamp((time-t.at)/(t.target?PanoramaModel.motion.fadeIn:PanoramaModel.motion.fadeOut),0,1);
        t.value=t.from+(+t.target-t.from)*f;if(f<1)this.tierMoving=true;
      }
      return this.transitions;
    }
    draw(time,submit=true){
      const g=this.g,s=g.scale(),ox=g.midX+(g.camera[0]-g.W/2)*s,oy=g.midY+(g.camera[1]-g.H/2)*s;
      const u=this.uniforms.uniforms,st=this.style;
      const [shape,detail,near]=this.levels(time);
      if(this.burst(time,shape)){this.tierMoving=true;g.positionVersion++;}
      if(g.radiusChange&&PanoramaModel.stepActivity(g,time))this.tierMoving=true;
      const entrance=this.media.cardEntrance(time);
      if(this.uniformX!==ox||this.uniformY!==oy||this.uniformScale!==s||this.uniformCamera!==g.cameraVersion||this.uniformAlpha!==g.openAlpha||this.uniformTheme!==st||this.wasTierMoving||this.tierMoving||entrance!==this.lastEntrance){
        this.lastEntrance=entrance;
        u.uLevels.set([shape.value,detail.value,near.value,entrance]);
        u.uView.set([ox,oy,s,g.openAlpha]);u.uStyle.set([g.width,g.height,g.camera[2],g.dpr]);
        const gk=g.glyphZoom();u.uGlyph.set([gk,gk/g.camera[2],0,0]);u.uTheme.set([st.muted,st.ink,st.review,st.panel]);
        this.uniforms.update();this.uniformX=ox;this.uniformY=oy;this.uniformScale=s;this.uniformCamera=g.cameraVersion;this.uniformAlpha=g.openAlpha;this.uniformTheme=st;
      }
      this.fields(ox,oy,s);
      this.wasTierMoving=this.tierMoving;
      // Only the first two terrain levels change endpoint visibility. Other
      // glyph transitions use uniforms and can retain the world-space batches.
      const tierChanged=g.lens==='terrain'&&(this.nodeShape!==shape.value||this.nodeDetail!==detail.value);
      this.nodeShape=shape.value;this.nodeDetail=detail.value;
      const appearance=tierChanged||this.bufferPosition<0||this.bufferStyle!==g.labelVersion||this.lastFade||g.fadeAt!=null||
        this.viewPark!==g.parkIds||this.viewFocus!==g.focused||this.viewNodes!==g.lensNodes||this.bufferEdges!==g.displayEdges;
      const refresh=appearance||this.bufferPosition!==g.positionVersion;
      this.lastFade=g.fadeAt!=null;
      // World-space batches survive a camera move. Hardware clip space clips
      // strokes crossing the viewport; screen bounds serve hit, photo and type.
      const project=tierChanged||this.viewPark!==g.parkIds||this.viewFocus!==g.focused||this.viewNodes!==g.lensNodes||this.bufferPosition!==g.positionVersion||this.viewX!==ox||this.viewY!==oy||this.viewScale!==s||this.viewWidth!==g.width||this.viewHeight!==g.height;
      this.viewPark=g.parkIds;this.viewFocus=g.focused;this.viewNodes=g.lensNodes;this.viewX=ox;this.viewY=oy;this.viewScale=s;this.viewWidth=g.width;this.viewHeight=g.height;
      let count=0;const nodeData=this.nodes.data,gk=g.glyphZoom(),cap=g.lens==='time'&&g.timeline?g.timeline.cap:0;
      // A unit with named people stands at the centre of the bubble around them.
      if(project||refresh)for(const n of g.lensNodes){
        const h=g.lens==='network'&&n.home&&PanoramaModel.homeShape(g,n);
        if(!h){n.hull=null;continue;}
        n.x=h.x;n.y=h.y;n.hull={...h,sx:h.x*s+ox,sy:h.y*s+oy,sr:h.r*s};
      }
      if(project||refresh)for(const n of g.lensNodes){
        if(appearance){
          n.tierAlpha=g.lens!=='terrain'||n.homeUnit?1:PanoramaModel.research(n)?(PanoramaModel.folded(g,n)?shape.value:1):n.kind==='person'?detail.value:shape.value;
          n.displayed=n.tierAlpha>0;
          if(g.lens==='terrain'&&g.parkIds?.has(n.id)&&g.focused!==n.id&&!g.trayOpen)n.displayed=false;
        }
        if(!n.displayed){n.visible=false;n.sceneSlot=-1;continue;}
        if(project){
          // Time rows are narrow: a dot there never outgrows its row.
          n.sr=(cap?Math.min(n.r,cap):n.r)*g.base*gk;n.sx=(n.px??n.x)*s+ox;n.sy=(n.py??n.y)*s+oy;
          n.symbolSize=PanoramaIcons.symbolSize(n,g.camera[2],gk,g.lens);
          const margin=Math.max(n.sr+8*gk+2,n.symbolSize/2);
          n.visible=n.sx>=-margin&&n.sy>=-margin&&n.sx<=g.width+margin&&n.sy<=g.height+margin;
        }
        if(!refresh)continue;
        n.sceneSlot=count;
        const k=count++*8;
        nodeData[k]=n.px??n.x;nodeData[k+1]=n.py??n.y;
        if(!appearance)continue; // A force tick changes positions only.
        nodeData[k+2]=cap?Math.min(n.r,cap):n.r;nodeData[k+3]=n.secondInk;
        nodeData[k+4]=n.ink;nodeData[k+5]=n.stageIndex>=0&&n.stageIndex<5?(n.stageIndex+1)/5:0;
        nodeData[k+6]=(n.author===true?1:0)+(g.selected.has(n.id)||g.focused===n.id?2:0)+4*n.shape+(n.suggested?32:0)+(g.trackIds?.has(n.id)?64:0);
        nodeData[k+6]+=128*n.stateCode+(n.cardVisible&&this.media.cardIds.has(n.id)?1024:0)+(n.cross?2048:0)+(n.emphasis?4096:0)+
          8192*(g.lens==='terrain'?Math.min(15,PanoramaModel.foldCount(g,n)):0);
        nodeData[k+7]=(g.conceptPreview?g.conceptOpacity(n):n.opacity)*n.tierAlpha*(n.hull?0:1);
      }
      if(refresh){
        this.nodes.upload(count);
        const lineData=this.lines.data,highlight=st.dark?.90:.78;
        count=0;
        for(const e of g.displayEdges){
          const {a,b}=e;
          if(!a.displayed||!b.displayed||e.localOnly&&!e.heat){e.sceneSlot=-1;continue;}
          e.sceneSlot=count;
          const k=count++*8;[lineData[k],lineData[k+1]]=rim(a,b);[lineData[k+2],lineData[k+3]]=rim(b,a);
          if(!appearance)continue;
          let heat=e.heat,opacity=e.opacity;
          if(g.conceptPreview){
            const edge=g.conceptPreview.id==='edge'&&e.collaboration;
            const both=g.conceptOpacity(a)===1&&g.conceptOpacity(b)===1;
            heat=both?(g.conceptPreview.id==='edge'?Number(edge):heat):0;
            if(!both||g.conceptPreview.id==='edge'&&!edge)opacity=Math.min(opacity,.16);
          }
          // Design value: A group's spokes reach members scattered across a field.
          // On the terrain they recede until hover or focus heats them.
          // A group's own topics share its region, so their spokes stay out unless heated.
          const own=e.a.foldGroup===e.b&&e.a.fx==null||e.b.foldGroup===e.a&&e.b.fx==null;
          const spoke=g.lens==='terrain'&&e.relation==='组内课题'?(own?0:.32):1;
          const base=e.localOnly?0:(st.dark?e.stroke.dark:e.stroke.light)*(e.inferred?.6:1)*opacity*spoke;
          lineData[k+4]=e.strokeWidth+.75*heat;
          lineData[k+5]=(base+(highlight-base)*heat)*Math.min(a.tierAlpha,b.tierAlpha);
          lineData[k+6]=st.edge;lineData[k+7]=e.dash;
        }
        this.lines.upload(count);
        this.bufferPosition=g.positionVersion;this.bufferStyle=g.labelVersion;this.bufferEdges=g.displayEdges;
      }
      this.homes();this.decorations();this.media.draw(time);
      if(submit){
        this.renderer.render(this.stage);
        // Publish the zoomed canvas in the same compositor frame as its moving
        // HTML labels, matching the low-latency path used by direct dragging.
        if(g.zoomGoal||g.pinch)this.renderer.gl.flush();
      }
    }
    presentDrag(members){
      // The previous animation frame prepared all neighbor positions, glyphs
      // and field geometry. Patch only the held nodes and their adjacent lines
      // before presenting the fresh pointer sample.
      const g=this.g,nodes=this.nodes,lines=this.lines,s=g.scale();
      const ox=g.midX+(g.camera[0]-g.W/2)*s,oy=g.midY+(g.camera[1]-g.H/2)*s;
      let nodeEnd=0,lineEnd=0;
      for(const n of members){
        n.px=n.x;n.py=n.y;n.sx=n.x*s+ox;n.sy=n.y*s+oy;
        this.media.badges.move(n);
        if(n.cardVisible){
          const p=this.media.cardPlan.find(p=>p.node===n);
          if(p)this.media.moveCard(p,n.sx+p.dx,n.sy+p.dy);
        }
        if(n.sceneSlot>=0){const k=n.sceneSlot*nodes.size;nodes.data[k]=n.x;nodes.data[k+1]=n.y;nodeEnd=Math.max(nodeEnd,k+2);}
        for(const e of n.incident)if(e.sceneSlot>=0){
          const k=e.sceneSlot*8;[lines.data[k],lines.data[k+1]]=rim(e.a,e.b);[lines.data[k+2],lines.data[k+3]]=rim(e.b,e.a);lineEnd=Math.max(lineEnd,k+4);
        }

      }
      if(this.media.annotationPlan?.length)this.media.drawCallouts();
      for(const l of this.media.placed)if(l.node.dragged){
        const sprite=this.media.runs.get(l.d.key)?.sprite;
        if(!sprite?.visible)continue;
        const x=l.node.sx+l.dx,y=l.node.sy+l.dy;
        sprite.visible=!g.labels.some(b=>b.node!==l.node&&x<b.x+b.w&&x+l.d.w>b.x&&y<b.y+b.h&&y+l.d.h>b.y);
        sprite.position.set(Math.round(x*g.dpr)/g.dpr,Math.round(y*g.dpr)/g.dpr);
      }
      if(nodeEnd)nodes.buffer.update(nodeEnd*4);
      if(lineEnd)lines.buffer.update(lineEnd*4);
      this.renderer.render(this.stage);
      this.renderer.gl.flush();
    }
    // Design value: A faint wash with a hairline rim; an anonymous unit's rim is dashed.
    burst(time,shape){
      // An opening group throws its topics out from its own dot; a closing one draws them back.
      // motion.burst with a slight overshoot; closing follows the motion.fadeOut fade.
      const g=this.g;let moving=false;
      if(this.foldNodes!==g.nodes){this.foldNodes=g.nodes;this.foldMembers=g.nodes.filter(n=>n.foldGroup);}
      for(const n of g.lensNodes){n.px=n.x;n.py=n.y;}
      if(g.lens!=='terrain'){for(const m of this.foldMembers)m.burstShown=false;this.burstReady=false;return false;}
      // The hug never brings two key dots, or a key dot and its hub, within 2 px of touching.
      const floor=new Map(),unit=1/g.scale();
      for(const m of this.foldMembers){
        const h=m.foldGroup;if(!m.keyMember||!m.inLens||floor.has(h)||!(PanoramaModel.foldCount(g,h)>0))continue;
        const keys=h.groupMembers.filter(k=>k.keyMember&&k.inLens);let f=0;
        for(const [i,a] of keys.entries()){
          f=Math.max(f,((h.sr||0)+(a.sr||0)+2)*unit/Math.max(1e-6,Math.hypot(a.x-h.x,a.y-h.y)));
          for(const b of keys.slice(i+1))f=Math.max(f,((a.sr||0)+(b.sr||0)+2)*unit/Math.max(1e-6,Math.hypot(a.x-b.x,a.y-b.y)));
        }
        floor.set(h,Math.min(1,f));
      }
      for(const m of this.foldMembers){
        if(!m.inLens)continue;
        const folds=PanoramaModel.folded(g,m),shown=!folds||shape.value>0;
        if(shown&&!m.burstShown&&this.burstReady&&!g.reduce.matches)m.burstAt=time;
        m.burstShown=shown;
        let b=1;
        if(folds&&!shape.target&&shape.value<1){b=shape.value*shape.value;m.burstAt=null;}
        else if(m.burstAt!=null){
          const f=clamp((time-m.burstAt)/burstMs,0,1);b=outBack(f);
          if(f<1)moving=true;else m.burstAt=null;
        }
        // A key topic of a closed group hugs the hub and eases out to its own slot as
        // the group opens. Design value: 0.55 of the slot radius at the overview.
        if(m.keyMember&&PanoramaModel.foldCount(g,m.foldGroup)>0)b*=this.hug(m,Math.max(.55+.45*shape.value,floor.get(m.foldGroup)??0),shape.value);
        if(b!==1){const h=m.foldGroup;m.px=h.x+(m.x-h.x)*b;m.py=h.y+(m.y-h.y)*b;}
      }
      this.burstReady=true;
      return moving;
    }
    // A key topic eases back towards its own slot, in 5% steps, until neither its badge square
    // nor any other drawn topic's square reaches within 1 px of the other dot. Kept per camera
    // zoom, layout and fold state.
    hug(m,want,open){
      const g=this.g,stamp=g.positionVersion+'|'+g.camera[2].toFixed(3)+'|'+open.toFixed(3)+'|'+want.toFixed(3);
      if(this.hugStamp!==stamp){this.hugStamp=stamp;this.hugs=new Map();}
      if(this.hugs.has(m))return this.hugs.get(m);
      const h=m.foldGroup,unit=1/g.scale(),reach=Math.hypot(m.x-h.x,m.y-h.y)+(m.sr||0)*unit*2;
      const near=g.lensNodes.filter(o=>o!==m&&o!==h&&o.kind==='topic'&&o.displayed&&o.foldGroup!==h&&
        Math.hypot(o.x-h.x,o.y-h.y)<reach+(o.sr||0)*unit*2);
      let b=want;
      const box=(dx,dy,half,r)=>Math.hypot(Math.max(0,Math.abs(dx)-half),Math.max(0,Math.abs(dy)-half))<r+1;
      const clash=b=>near.some(o=>{const dx=(h.x+(m.x-h.x)*b-o.x)/unit,dy=(h.y+(m.y-h.y)*b-o.y)/unit;
        return box(dx,dy,m.sr||0,o.sr||0)||box(dx,dy,o.sr||0,m.sr||0);});
      while(b<1&&clash(b))b=Math.min(1,b+.05);
      this.hugs.set(m,b);return b;
    }
    groupShape(n){
      // The region around an open group: its own dot and every topic drawn around it.
      // A topic the reader pinned elsewhere keeps its spoke and stays out of the region.
      const own=n.groupMembers.filter(m=>m.displayed&&m.tierAlpha>0&&m.fx==null);
      if(!own.length)return null;
      const sr=Math.max(...own.map(m=>Math.hypot(m.sx-n.sx,m.sy-n.sy)+Math.max(m.sr,m.symbolSize/2)+9));
      return {sx:n.sx,sy:n.sy,sr,alpha:Math.max(...own.map(m=>m.tierAlpha*m.opacity))};
    }
    // A topic that changed stage in the last 180 days trails a faint arc from the column it
    // left, at its own row, to where it stands now; a small ring marks where it was.
    // Design value: 1.4 px in the topic ink, 60% for this week fading to 15% at 180 days,
    // the arc rising a third of its run, at most 28 px.
    trails(moves){
      const g=this.g,under=this.under;
      for(const {node:n,from,age} of moves){
        if(!n.displayed)continue;
        const c=g.river.cols[from+1];if(!c)continue;
        const x0=g.pos(c.xc,0)[0],y0=n.sy,x1=n.sx,y1=n.sy,lift=Math.min(28,Math.abs(x1-x0)/3);
        if(Math.max(x0,x1)<0||Math.min(x0,x1)>g.width||y0<-30||y0>g.height+30)continue;
        const a=(.15+.45*clamp(1-age/180,0,1))*n.opacity*g.openAlpha,end=n.sr+2,dir=Math.sign(x1-x0)||1;
        under.moveTo(x0,y0).quadraticCurveTo((x0+x1)/2,y0-lift,x1-dir*end,y1-Math.min(lift*.25,4)).stroke({color:n.ink,alpha:a,width:1.4});
        under.circle(x0,y0,2.4).stroke({color:n.ink,alpha:a,width:1.1});
      }
    }
    // Text clusters from the semantic channel, as pseudo nodes the label plan can name
    // along their outline: the convex hull of their drawn members, each grown to a
    // rounded 18 px disc, so a cluster of one or two still has a shape.
    // Design value: Named by its two leading terms; 18 px around the members.
    clusterShapes(){
      const g=this.g,gk=g.glyphZoom();
      if(this.clusterSource!==g.data.clusters||this.clusterNodes!==g.nodes){
        this.clusterSource=g.data.clusters;this.clusterNodes=g.nodes;
        this.clusterList=(g.data.clusters||[]).map(c=>({id:'cluster:'+c.id,kind:'cluster',name:(c.terms||[]).slice(0,2).join(' · ')||c.id,
          members:(c.members||[]).map(id=>g.byId.get(id)).filter(Boolean),cats:[],opacity:1,visible:true,displayed:true,region:null}));
      }
      for(const c of this.clusterList){
        const shown=c.members.filter(m=>m.inLens&&m.displayed);
        if(shown.length<2){c.region=null;continue;}
        const sx=shown.reduce((t,m)=>t+m.sx,0)/shown.length,sy=shown.reduce((t,m)=>t+m.sy,0)/shown.length;
        const R=18*gk,ring=[];
        for(const m of shown)for(let i=0;i<12;i++)ring.push([m.sx+Math.cos(i*Math.PI/6)*(R+m.sr),m.sy+Math.sin(i*Math.PI/6)*(R+m.sr)]);
        c.hull=convexHull(ring);c.shown=shown;
        c.region={sx,sy,sr:Math.max(...c.hull.map(p=>Math.hypot(p[0]-sx,p[1]-sy)))};
      }
      return this.clusterList.filter(c=>c.region);
    }
    // The collaboration network's two sides as pseudo nodes, shaped like a text cluster but
    // never filled: the side's name runs along the upper rim of its drawn topics instead of
    // floating over the plate.
    // Design value: 18 px around the members, as for a text cluster.
    regionShapes(){
      const g=this.g,gk=g.glyphZoom(),PM=PanoramaModel;
      const sides=g.networkRegions||[];
      if(this.regionSource!==sides){
        this.regionSource=sides;
        this.regionList=sides.map(r=>({id:'region:'+(r.cross?'cross':'within'),kind:'region',pseudo:true,name:r.text,cross:r.cross,
          fallback:r,cats:[],opacity:1,visible:true,displayed:true,region:null}));
        this.regionKey=null;
      }
      const key=[g.positionVersion,this.viewX,this.viewY,this.viewScale,g.width,g.height,g.labelVersion,g.lensNodes.length].join('|');
      if(key===this.regionKey)return this.regionList.filter(c=>c.region);
      this.regionKey=key;
      for(const c of this.regionList){
        // A topic pulled far across by its partners (a student project beside the home unit) stays out of its side's shape.
        // Design value: Outlying means beyond twice the median distance from the side's centre.
        const all=g.lensNodes.filter(n=>PM.research(n)&&!!n.cross===c.cross&&n.displayed);
        const cx=all.reduce((t,m)=>t+m.sx,0)/(all.length||1),cy=all.reduce((t,m)=>t+m.sy,0)/(all.length||1);
        const far=all.map(m=>Math.hypot(m.sx-cx,m.sy-cy)).sort((p,q)=>p-q),cut=2*(far[far.length>>1]||0);
        const shown=all.filter(m=>Math.hypot(m.sx-cx,m.sy-cy)<=cut);
        if(shown.length<2){c.region=null;continue;}
        const sx=shown.reduce((t,m)=>t+m.sx,0)/shown.length,sy=shown.reduce((t,m)=>t+m.sy,0)/shown.length;
        const R=18*gk,ring=[];
        for(const m of shown)for(let i=0;i<12;i++)ring.push([m.sx+Math.cos(i*Math.PI/6)*(R+m.sr),m.sy+Math.sin(i*Math.PI/6)*(R+m.sr)]);
        c.hull=convexHull(ring);
        c.region={sx,sy,sr:Math.max(...c.hull.map(p=>Math.hypot(p[0]-sx,p[1]-sy)))};
      }
      return this.regionList.filter(c=>c.region);
    }
    // One pale pool per cluster with a hairline rim; where two clusters overlap the pools deepen.
    // Design value: 4.5% ink (6% dark) and a 22% rim, whatever the cluster.
    clusterWash(clusters){
      const g=this.g,st=this.style,a=g.openAlpha;
      for(const c of clusters){
        const flat=c.hull.flat();
        this.under.poly(flat).fill({color:st.ink,alpha:(st.dark?.06:.045)*a});
        this.under.poly(flat).stroke({color:st.ink,alpha:.22*a,width:1});
      }
    }
    homes(){
      const g=this.g,st=this.style,under=this.under;
      const list=g.lens==='network'?g.lensNodes.filter(n=>n.hull&&n.displayed):[];
      const groups=[];
      for(const n of g.lensNodes)if(n.groupMembers){
        n.region=g.lens==='terrain'&&n.displayed?this.groupShape(n):null;
        if(n.region)groups.push([n,n.region]);
      }
      const clusters=g.lens==='semantic'&&(g.layerOn?.('clusters')??true)?this.clusterShapes():[];
      if(g.lens==='network')this.regionShapes();
      const moves=g.lens==='river'&&g.river&&(g.layerOn?.('flows')??true)?PanoramaModel.stageMoves(g):[];
      const key=list.length||groups.length||moves.length||clusters.length?[g.lens,moves.length,clusters.length,g.data.stageHistory===this.homeHistory,g.positionVersion,this.viewX,this.viewY,this.viewScale,st.ink,st.dark,g.openAlpha,g.labelVersion,this.nodeShape].join('|'):'';
      if(key===this.homeKey&&g.fadeAt==null)return;
      this.homeKey=key;this.homeHistory=g.data.stageHistory;under.clear();
      this.trails(moves);
      this.clusterWash(clusters);
      // Design value: A group's region takes its field's ink, lighter than a unit's bubble.
      for(const [n,{sx,sy,sr,alpha}] of groups){
        const a=alpha*Math.max(n.opacity,.4)*g.openAlpha;
        under.circle(sx,sy,sr).fill({color:n.ink,alpha:(st.dark?.09:.07)*a});
        under.circle(sx,sy,sr).stroke({color:n.ink,alpha:.38*a,width:1});
      }
      for(const n of list){
        const {sx,sy,sr,list:people}=n.hull;
        const alpha=Math.max(n.opacity,...people.map(p=>p.opacity))*g.openAlpha;
        under.circle(sx,sy,sr).fill({color:st.ink,alpha:(st.dark?.07:.05)*alpha});
        if(n.profile?.anonymous){
          const steps=clamp(Math.ceil(Math.PI*sr/5),12,240);
          for(let i=0;i<steps;i++){const a=i*2*Math.PI/steps,b=(i+.5)*2*Math.PI/steps;under.moveTo(sx+sr*Math.cos(a),sy+sr*Math.sin(a)).lineTo(sx+sr*Math.cos(b),sy+sr*Math.sin(b));}
          under.stroke({color:st.ink,alpha:.4*alpha,width:1});
        }else under.circle(sx,sy,sr).stroke({color:st.ink,alpha:.34*alpha,width:1});
      }
    }
    // Column heads carry the stage or date with its topic count; lane names take
    // their field's ink, the in-place label the style policy prefers to a legend.
    bandSpec(){
      const g=this.g,st=this.style,M=PanoramaModel;
      if(!['river','time','semantic'].includes(g.lens)||!g.axisStart)return null;
      const [x0]=g.axisStart,[x1]=g.axisEnd,cols=[],topics=g.lensNodes.filter(n=>n.kind==='topic');
      if(g.lens==='river'&&g.river)for(const [j,c] of g.river.cols.entries())
        cols.push({x:c.xc,text:c.text,count:j?c.count:g.lensNodes.filter(n=>n.kind==='group').length,minor:!j||j===g.river.cols.length-1,
          ...(c.text==='待核'?{action:['stage','待核'],title:'标出阶段待核的课题，切换视图后仍保留；再点一次取消'}:{})});
      if(g.lens==='time'&&g.timeline){
        // Calendar heads thin out with zoom: months first, then Mondays, then days.
        const T=g.timeline,z=g.camera[2],k=g.base*z,today=T.world(T.now);
        for(const t of T.scale.ticks?.({minPx:52,scale:z})||[]){const x=T.world(t.t);if(Math.abs(x-today)*k>=44)cols.push({x,text:t.label,minor:!t.major});}
        cols.push({x:today,text:'今天'});
        if(T.untimed)cols.push({x:T.tray,text:'无记录',count:T.untimed,minor:true});
      }
      if(g.lens==='semantic'){
        // The head stands over the topics parked without a projection, when there are any.
        const parked=topics.filter(n=>!g.data.semantic?.[n.id]);
        if(parked.length)cols.push({x:parked.reduce((t,n)=>t+n.targets.semantic[0],0)/parked.length,text:'缺少可投影原文',count:parked.length,minor:true});
      }
      const rows=[];
      const table=g.lens==='river'?g.river:g.lens==='time'?g.timeline:null;
      if(table){
        const defs=new Map(g.definitions.map(d=>[d.name,d]));
        for(const l of table.lanes){const d=defs.get(l.key);
          rows.push({y:l.yc,text:d?M.fields[d.id]?.name||d.name:'未归类',count:l.count,color:d?(st.dark?d.nightColor:d.color)||'':'',minor:!d});}
      }else if(g.lens!=='semantic'){
        const lanes=new Map(),defs=new Map(g.definitions.map(d=>[d.name,d]));
        for(const n of g.lensNodes){
          if(!M.research(n))continue;const k=n.cats[0]||'';
          if(!lanes.has(k))lanes.set(k,[]);lanes.get(k).push(n);
        }
        for(const [k,list] of lanes){
          const ys=list.map(n=>n.targets[g.lens][1]).sort((a,b)=>a-b),d=defs.get(k);
          rows.push({y:ys[ys.length>>1],text:d?M.fields[d.id]?.name||d.name:'未归类',count:list.filter(n=>n.kind==='topic').length,
            color:d?(st.dark?d.nightColor:d.color)||'':'',minor:!d});
        }
        rows.sort((a,b)=>a.y-b.y);
      }
      return {cols,rows};
    }
    // The time lens: the last seven days as a faint band, lane rules, dashed month guides,
    // a today line, and per row a hairline lifeline under its weekly heat marks.
    // Design value: Band 5% ink (7% dark), today in the review colour at 45%, lifelines 30%,
    // heat 12% to 72% by the square root of the week against the busiest week anywhere.
    lifelines(head){
      const g=this.g,st=this.style,T=g.timeline,day=864e5,z=g.camera[2],left=this.band?.spec?.rows.length?BAND.left:0;
      if(!T.lanes.length)return;
      const X=t=>g.pos(T.world(t),0)[0],y0=Math.max(head,g.pos(0,T.lanes[0].y0)[1]),y1=Math.min(g.height,g.pos(0,T.lanes.at(-1).y1)[1]);
      if(y1<=y0)return;
      const now=X(T.now),week=X(T.now-7*day);
      if(now-week>1)this.axes.push([(week+now)/2,y0,(week+now)/2,y1,{w:now-week,a:st.dark?.07:.05,c:st.ink}]);
      const lx=Math.max(g.pos(T.left,0)[0]-12,left),rx=Math.min(g.pos(T.tray,0)[0]+40,g.width);
      for(const l of T.lanes.slice(1)){const y=g.pos(0,l.y0)[1];if(y>head&&y<g.height&&rx>lx)this.axes.push([lx,y,rx,y,'rule']);}
      for(const c of this.band?.spec?.cols||[])if(c.minor===false&&c.text!=='今天'){
        const x=g.pos(c.x,0)[0];if(x>left&&x<g.width)this.axes.push([x,y0,x,y0+7*Math.floor((y1-y0-.0001)/7)+2]);
      }
      const tray=g.pos(T.end,0)[0];
      if(tray>left&&tray<g.width)this.axes.push([tray,y0,tray,y0+7*Math.floor((y1-y0-.0001)/7)+2]);
      if(now>left&&now<g.width)this.axes.push([now,y0,now,y1,{w:1,a:.45,c:st.review}]);
      let max=0;for(const r of T.rows)for(const v of r.weeks||[])if(v>max)max=v;
      const heat=clamp(T.pitch*z*.42,2,5);
      for(const r of T.rows){
        if(r.from==null)continue;
        const y=g.pos(0,r.y)[1];if(y<head-4||y>g.height+4)continue;
        const n=r.node,c=this.palette.get(n.cats[0])??st.muted,xa=g.pos(r.from,0)[0],xb=g.pos(r.to,0)[0];
        if(xb<left||xa>g.width)continue;
        if(xb>xa+.5)this.axes.push([Math.max(xa,left),y,xb,y,{w:r.group?1.6:1,a:r.group?.38:.3,c:r.group?st.ink:c}]);
        if(!max||!r.weeks)continue;
        for(let i=0;i<r.weeks.length;i++){
          const v=r.weeks[i],t0=T.bins+i*7*day,t1=Math.min(t0+7*day,T.now);
          if(!(v>0)||t1<=T.start)continue;
          const wa=X(Math.max(t0,T.start)),wb=X(t1);if(wb<left||wa>g.width)continue;
          this.axes.push([Math.max(wa+.5,left),y,Math.max(wa+.5,wb-.5),y,{w:heat,a:.12+.6*Math.sqrt(v/max),c}]);
        }
      }
    }
    decorations(){
      const g=this.g,st=this.style;
      const axis=g.lens==='river'||g.lens==='time'||g.lens==='semantic'||g.lens==='network';
      const key=axis?[g.lens,...g.camera,g.width,g.height].join('|'):g.lens;
      // Headless harnesses have no canvas to hang the band from.
      this.band||=g.canvas?new Band(g):null;
      const bandKey=[g.lens,g.width,g.height,st.dark,g.geometryKey,g.lens==='time'?Math.round(Math.log2(g.camera[2])*3):0].join('|');
      const rebuilt=bandKey!==this.bandKey||g.lensNodes!==this.bandNodes;
      if(rebuilt){this.bandKey=bandKey;this.bandNodes=g.lensNodes;this.band?.set(this.bandSpec());}
      if(this.styleKey!==key||rebuilt){
        this.styleKey=key;this.notes=[];this.axes=[];this.band?.place();
        const note=(text,x,y,align='left')=>this.notes.push({text,x,y,align});
        const head=this.band?.box()?.top||0;
        if(g.lens==='river'&&g.river){
          // Hairline lane rules and a dashed rule before the 待核 backlog.
          const [lx]=g.pos(g.river.cols[0].x0,0),rx=g.pos(g.river.cols.at(-1).x1,0)[0],x0=Math.max(lx-10,head?BAND.left:0),x1=Math.min(rx+10,g.width);
          for(const l of g.river.lanes.slice(1)){const y=g.pos(0,l.y0)[1];if(y>head&&y<g.height&&x1>x0)this.axes.push([x0,y,x1,y,'rule']);}
          const sx=g.pos(g.river.split,0)[0],y0=Math.max(g.pos(0,g.river.lanes[0].y0)[1],head),y1=Math.min(g.pos(0,g.river.lanes.at(-1).y1)[1],g.height);
          if(sx>0&&sx<g.width&&y1>y0)this.axes.push([sx,y0,sx,y0+7*Math.floor((y1-y0-.0001)/7)+2]);
        }
        if(g.lens==='time'&&g.timeline)this.lifelines(head);
      }
      const over=this.over;this.groupNotes=[];
      const marker=g.emptyGroup;
      if(marker){
        const [x,y]=g.pos(marker.x,marker.y);marker.sx=x;marker.sy=y;marker.sr=marker.r*g.base*g.glyphZoom();
        marker.visible=g.lens==='terrain'&&x>=0&&x<=g.width&&y>=0&&y<=g.height;
      }
      const level=this.transitions?.[1].value??Number(g.camera[2]>=2.55);
      const roleNodes=level&&(g.layerOn?.('roles')??true)?g.lensNodes.filter(n=>n.visible&&n.author_roles?.length):[];
      if(g.box || marker?.visible || roleNodes.length || Object.keys(g.layout.groups||{}).length||this.hadOverlay){
        over.clear();this.hadOverlay=!!marker?.visible||!!roleNodes.length||!!g.box || Object.keys(g.layout.groups||{}).length>0;
        if(marker?.visible){
          const {sx:x,sy:y,sr:r}=marker;
          const form=this.transitions[0].value;
          if(form<1)over.circle(x,y,r).fill({color:st.neutral,alpha:1-form});
          if(form>0)over.poly([x-r,y,x,y-r,x+r,y,x,y+r]).stroke({color:st.neutral,width:Math.max(1,g.glyphZoom()*.7),alpha:form});
          if(g.trackIds?.has(marker.id))over.circle(x,y,r+6.4*g.glyphZoom()).stroke({color:st.ink,width:2});
        }
        for(const n of roleNodes){
          const deck=g.data.role_deck||[],roles=n.author_roles.map(name=>deck.find(r=>r.name===name)).filter(Boolean);
          const alpha=(g.conceptPreview?g.conceptOpacity(n):n.opacity)*level;
          roles.forEach((r,i)=>over.rect(n.sx-roles.length*6+i*12,n.sy+n.sr+g.glyphZoom()*4+4,10,8).fill({color:r.color,alpha}));
        }
        if(g.box){const [x,y,a,b]=g.box;over.rect(Math.min(x,a),Math.min(y,b),Math.abs(a-x),Math.abs(b-y)).fill({color:st.ink,alpha:.12}).stroke({color:st.ink,width:1,alpha:.8});}
        for(const [name,ids] of Object.entries(g.layout.groups||{})){
          let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity;
          for(const id of ids){const n=g.byId.get(id);if(n?.inLens){x=Math.min(x,n.sx);u=Math.max(u,n.sx);y=Math.min(y,n.sy);v=Math.max(v,n.sy);}}
          if(!Number.isFinite(x))continue;
          const rx=20+(u-x)*.65,ry=20+(v-y)*.65,cx=(x+u)/2,cy=(y+v)/2,steps=clamp(Math.ceil(Math.PI*(rx+ry)/8),16,250);
          for(let i=0;i<steps;i++){const a=i*2*Math.PI/steps,b=(i+.42)*2*Math.PI/steps;over.moveTo(cx+rx*Math.cos(a),cy+ry*Math.sin(a)).lineTo(cx+rx*Math.cos(b),cy+ry*Math.sin(b));}
          over.stroke({color:st.text,alpha:.35,width:1});this.groupNotes.push({text:name,x:x+2,y:y-15});
        }
      }
    }
    diagnostics(){
      const gl=this.renderer.gl;
      return this.layers.map(l=>{
        const program=l.mesh.shader.glProgram,handle=this.renderer.shader._getProgramData(program).program;
        return {type:l.mesh.constructor.name,mesh:l.mesh instanceof PIXI.Mesh,instances:l.geometry.instanceCount,
          program:l.name,linked:gl.getProgramParameter(handle,gl.LINK_STATUS),attributes:Object.keys(l.geometry.attributes),
          vertexSource:program.vertex.length,fragmentSource:program.fragment.length,derivativeAntialias:/fwidth/.test(program.fragment)};
      });
    }
    destroy(){
      if(!this.renderer)return;this.band?.destroy();this.wash?.texture.destroy(true);this.media.destroy();for(const layer of this.layers)layer.destroy();
      this.stage.destroy({children:true});this.renderer.destroy(false);
    }
  }
  window.PanoramaScene=Scene;
})();
