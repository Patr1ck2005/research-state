/* Screen-space glyph runs and lazy, viewport-limited research images. */
(() => {
  'use strict';
  const {clamp}=PanoramaModel;
  const cssColor=n=>'#'+Math.round(n).toString(16).padStart(6,'0');
  const channels=c=>[c>>16&255,c>>8&255,c&255];
  const pack=([r,g,b])=>Math.round(r)*65536+Math.round(g)*256+Math.round(b);
  const mix=(a,b,t)=>{const p=channels(a),q=channels(b);return pack(p.map((v,i)=>v+(q[i]-v)*t));};
  const luma=c=>{const [r,g,b]=channels(c);return (.2126*r+.7152*g+.0722*b)/255;};
  const desaturate=(c,t)=>{const y=luma(c)*255;return mix(c,pack([y,y,y]),t);};
  const contrast=(c,a,b)=>Math.abs(luma(c)-luma(a))>=Math.abs(luma(c)-luma(b))?a:b;
  // One 24-unit drawing per entry in licenses.csv. The atlas is also exported
  // as a single offline page, so the vector masters live in this bundled asset.
  // [path, ink/paper/metal, stroke width (0 = fill), rotation about the centre].
  const circle=(x,y,r)=>'M'+(x-r)+' '+y+'a'+r+' '+r+' 0 1 0 '+(2*r)+' 0a'+r+' '+r+' 0 1 0 '+(-2*r)+' 0Z';
  const four=(d,paint)=>[0,90,180,270].map(a=>[d,paint,0,a]);
  const disc=[circle(12,12,11.2)];
  const art={
    'field-band':[disc,['M5.2 6.4q6.8 6.6 13.6 0M5.2 17.6q6.8-6.6 13.6 0','paper',2.35],[circle(12,12,1.45),'paper']],
    'field-open':[disc,['M5.5 8A9.3 9.3 0 0 1 18.5 8M8.5 11.2a5 5 0 0 1 7 0','paper',2.2],
      ['M6 15h3v2h1l.8-3.2a1.25 1.25 0 0 1 2.4 0L14 17h1v-2h3v2l-2 2H8l-2-2Z','paper']],
    'field-biomedical':[disc,['M5 11c1.6-4.4 5.2-6.8 9-5.7 6 1.6 6.6 6.9 3.4 11-2.8 3.4-8.3 4-11.1.6C5 15.5 4.3 13 5 11Z','paper'],
      [circle(10.6,12.9,3.3)],[circle(15.4,9,1.5)]],
    'field-geometry':[disc,...four('M12 12c-2 .5-7.5-1-7.5-4a3.5 3.5 0 0 1 7 0Z','paper'),[circle(12,12,1.85)]],
    'field-matter':[disc,[circle(12,12,5.4),'paper'],['M2.6 12a9.4 2.9 0 1 0 18.8 0a9.4 2.9 0 1 0-18.8 0Z','paper',1.6,-35],
      ['M7.2 15a33 33 0 0 0 9.5-6.2','ink',1.7],[circle(17.9,5.6,1.65),'paper']],
    'field-platform':[disc,['M3.8 8.8 12 5l8.2 3.8L12 12.6ZM5 12l7 3.1 7-3.1v2.8L12 18l-7-3.2Z','paper']],
    'field-imaging':[disc,['M4.2 12.6H8L10.5 6 14 18l2.1-7.5 1.6 2.1h2.1','paper',2.3]],
    'field-computing':[disc,...[6.15,10.9,15.65].flatMap(x=>[5.5,10.25,15].map(y=>
      ['M'+x+' '+y+'h2.2q.65 0 .65 .65v2.2q0 .65-.65 .65h-2.2q-.65 0-.65-.65v-2.2q0-.65 .65-.65Z','paper']))],
    // Design value: V2 silhouettes. For ideas, manuscripts and unclassified
    // work use a dispersing prism, quill over a figure and two open wavefronts.
    'topic-idea':[['M.5 10.6h5L10 2l9.6 19H.5l3.7-7.5H.5ZM10 8.2 6 16.8h8.3Z'],
      ['M14.8 7.1 22 2.6l1.3 2.8-7.6 3.3Zm2.1 4.2L23.5 10v3.1l-5.7-.2Zm2.2 4.4 4.4.9-.7 3-2.6-1.4Z']],
    'topic-collab':[['M.7 3.4 8 1l6.4 2.2v3.4L8 13l3.7 4.1L8 20C3.6 17.4.7 13.6.7 8.9Z'],
      ['M16.5 6 24 14.4l-7.5 8.5-7.6-8.5Zm0 5-3.1 3.4 3.1 3.5 3-3.5Z']],
    'topic-mentor':[['M1 8q5-.1 9.8 3.3v10.9Q6 19.1 1 19Zm22 0q-5-.1-9.8 3.3v10.9Q18 19.1 23 19Z'],
      ['M12 1.5v5M4.6 3.3 7.3 6M19.4 3.3 16.7 6','ink',2.5]],
    'topic-theory':[['M3.2 2h15.1q4.2 0 4.2 5.5h-3l-1.7 11q-.4 3.5-4 3.5H3.9Q.2 22 .3 16.5h3.6L5.5 6Q5.8 3.1 3.2 2Z'],
      ['M6.2 16.6h7q-.1 3 2.8 4.2M7.3 13.3q1.7 1.6 3.2-3.6t3.1-3M13.8 10h2m-2.6 3h2','paper',1.8]],
    'topic-simulation':[['M.6 14.6 5 12.3C8 10.6 8.1 2 12 2s4 8.6 7 10.3l4.4 2.3L12 22.4Z'],
      ['M4.3 12.6 12 17.5l7.7-4.9M7.3 9.5 12 12.3l4.7-2.8M12 4.3v17M6.1 18.2q2.8-3.9 3-8.1M17.9 18.2q-2.8-3.9-3-8.1','paper',1.55]],
    'topic-experiment':[['M10.4.4 17 3.6l-1.2 2.3-1.1-.5-3.9 8-4.7-2.3 3.9-8-.8-.4ZM3.2 13.7h9.6v2.6H3.2Z'],
      ['M15.2 6.8c7.9 1.4 8.4 10.5 3 13.1h2.3l1.8 3H1.8l1.8-3h4.3l-1.2-2.1h4.5c6.8 1.8 8.6-6.2 2.6-7.8Z']],
    'topic-paper':[['M2.2 5H12L8.4 9.4H5.2V12h2L5 16.4 4 20l4.2-1.3L12 15h7.4v7H2.2Z'],
      ['M23 1c-.8 5.3-2 7.3-4 9l-3.8.5 1.9 1.2-6 1.9L6 18l2.8-5.1C11.1 5.5 17.3 1.6 23 1Z'],
      ['M12.8 18.8h4','paper',1.8]],
    'topic-unknown':[['M8.5 4C3 7.6 3 16.4 8.5 20M15.5 4C21 7.6 21 16.4 15.5 20','ink',2.6]],
    'frame-group':[['M12 .4 23.6 12 12 23.6.4 12zM12 5.8 5.8 12 12 18.2 18.2 12Z']],
    'frame-institution':[['M.6 7 12 1l11.4 6v2H.6ZM3 10.6h4.1v8H3Zm7 0h4v8h-4zm7 0h4v8h-4zM1 20h22v2.6H1Z']],
    'frame-team':[['M2 2.8h20v8.3c0 5.8-6.2 10.3-10 12C8.2 21.4 2 16.9 2 11.1ZM6 6.5v4.4C6 14.4 9 17 12 18.7c3-1.7 6-4.3 6-7.8V6.5Z']],
    'frame-person':[[circle(12,12,10.6),'ink',2]],
    'metal-person':[['M3.4 12a8.6 9.86 0 1 0 17.2 0a8.6 9.86 0 1 0-17.2 0Z','ink',2.4],
      ['M4.9 12a7.1 8.35 0 1 0 14.2 0a7.1 8.35 0 1 0-14.2 0Z','metal',1.18],
      ['M5 4.2 3.9 1 9 2.6 12 .2l3 2.4L20.1 1 19 4.2 12 3.5ZM4 17.6 1 16l2.3 5.3 4.2-.3ZM20 17.6l3-1.6-2.3 5.3-4.2-.3Z','metal']],
    'metal-group':[['M12 1.6 22.4 12 12 22.4 1.6 12Z','ink',2.15],['M12 5 19 12 12 19 5 12Z','metal',1.4],
      ...four('M12 .45l2.25 2.25-2.25 2.25-2.25-2.25Z','metal')],
    'metal-topic':[[circle(12,12,9.8),'ink',2.35],[circle(12,12,7.55),'metal',1.15],
      ...four('M12 .25l2.25 2.25-2.25 2.25-2.25-2.25Z','metal')]
  };
  const types=new Map([['零散想法','topic-idea'],['合作课题','topic-collab'],['学生指导','topic-mentor'],
    ['理论推导','topic-theory'],['数值仿真','topic-simulation'],['实验或加工','topic-experiment'],['论文稿件','topic-paper']]);
  const paths=new Map(),markup=new Map();
  function drawArt(ctx,key,x,y,size,ink,paper,metal,skip=0){
    const colors={ink,paper,metal};
    ctx.save();ctx.translate(x,y);ctx.scale(size/24,size/24);ctx.lineCap=ctx.lineJoin='round';
    for(const [d,paint='ink',stroke,rotation] of art[key].slice(skip)){
      if(!paths.has(d))paths.set(d,new Path2D(d));
      if(rotation){ctx.save();ctx.translate(12,12);ctx.rotate(rotation*Math.PI/180);ctx.translate(-12,-12);}
      if(stroke){ctx.strokeStyle=colors[paint];ctx.lineWidth=stroke;ctx.stroke(paths.get(d));}
      else{ctx.fillStyle=colors[paint];ctx.fill(paths.get(d),'evenodd');}
      if(rotation)ctx.restore();
    }
    ctx.restore();
  }
  // DOM icons and Pixi runs share the same paths. Only static artwork is
  // serialised, never a node's name, type, or any other user-supplied markup.
  function svgArt(key,framed=false){
    if(!Object.hasOwn(art,key))return '';
    const id=key+(framed?'/near':'');
    if(markup.has(id))return markup.get(id);
    const colors={ink:'currentColor',paper:'var(--atlas-icon-paper,var(--atlas-bg))',metal:'var(--near-author)'};
    const body=k=>art[k].map(([d,paint='ink',stroke,angle])=>'<path d="'+d+'" '+
      (angle?'transform="rotate('+angle+' 12 12)" ':'')+
      (stroke?'fill="none" stroke="'+colors[paint]+'" stroke-width="'+stroke+'"':'fill="'+colors[paint]+'"')+'/>').join('');
    const contents=framed&&key!=='frame-group'?body('metal-topic')+'<g transform="translate(5 5) scale(.583333)">'+body(key)+'</g>':
      body(framed?'metal-group':key);
    const html='<svg viewBox="0 0 24 24" aria-hidden="true" fill-rule="evenodd" stroke-linejoin="round" stroke-linecap="round">'+contents+'</svg>';
    markup.set(id,html);return html;
  }
  // Design value: Reuse the shape, status and card thresholds. Sizes follow
  // the 12/16 px specimens and the 20/26/30 px collaboration examples.
  function symbolSize(n,z,k,lens){
    // Design value: Partners keep a floor on screen and grow with zoom like the
    // topics: a portrait never drops below 24 px and reaches 36 px from the
    // second tier and 48 px close up; a unit badge stays at least 14 px.
    if(n.kind==='person')return clamp(24*k,24,z>=4.6?48:36);
    if(lens==='network'&&n.home)return 0;
    if(n.kind==='institution'||n.kind==='team')return z>=4.6?30:z>=2.55?22:Math.max(14,16*Math.min(k,1));
    if(n.kind==='group'&&(lens==='network'||z>=1.65))return n.sr*2.2+2;
    return 0;
  }
  const initial=name=>({'周':'Z','韩':'H','王':'W','余':'Y'})[name[0]]||name.charAt(0).toUpperCase();
  window.PanoramaIcons={types,svg:svgArt,symbolSize};

  class Badges {
    constructor(media){
      this.media=media;this.layer=new PIXI.Container();this.layer.eventMode='none';
      this.textures=new Map();this.sprites=new Map();this.portraits=new Map();
    }
    clear(){
      for(const s of this.sprites.values())s.destroy();
      for(const t of this.textures.values())t.destroy(true);
      this.textures.clear();this.sprites.clear();
    }
    portrait(n){
      const media=this.media,g=media.g,url=g.portraits?.[n.id];
      if(!url){this.portraits.delete(n.id);return null;}
      const old=this.portraits.get(n.id);
      if(old?.url===url)return old.photo;
      const record={url,photo:null},img=new Image();
      this.portraits.set(n.id,record);media.loads++;
      img.src=url;
      img.decode().then(()=>{record.photo=img;},()=>{}).finally(()=>{
        media.loads--;g.paint();
      });
      return null;
    }
    texture(key,n,size,photo){
      const {scene,g}=this.media,st=scene.style;
      const person=n.kind==='person',partner=person||n.kind==='team'||n.kind==='institution';
      const ink=partner?st.ink:n.ink,letter=person&&!photo?initial(n.name):'';
      const id=[key,ink,size,photo?.src||letter].join('|');
      let texture=this.textures.get(id);
      if(texture)return texture;
      const side=Math.ceil(size*g.dpr),canvas=new OffscreenCanvas(side,side),ctx=canvas.getContext('2d');
      const paper=cssColor(st.panel),metal=cssColor(scene.uniforms.uniforms.uStates[0]);
      ctx.scale(side/24,side/24);
      if(person){
        const near=key==='metal-person',rx=near?7.4:10.6,ry=near?8.6:10.6;
        ctx.save();ctx.beginPath();ctx.ellipse(12,12,rx,ry,0,0,2*Math.PI);ctx.clip();
        ctx.fillStyle=paper;ctx.fillRect(0,0,24,24);
        if(photo){
          const scale=Math.max(2*rx/photo.naturalWidth,2*ry/photo.naturalHeight);
          const w=photo.naturalWidth*scale,h=photo.naturalHeight*scale;
          ctx.drawImage(photo,12-w/2,12-h/2,w,h);
        }else{
          ctx.font='bold '+(near?12:14)+'px Georgia,serif';ctx.fillStyle=cssColor(ink);
          ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(letter,12,12.5);
        }
        ctx.restore();
      }
      drawArt(ctx,key,0,0,24,cssColor(ink),paper,metal);
      texture=new PIXI.Texture({source:new PIXI.CanvasSource({resource:canvas,resolution:g.dpr,scaleMode:'linear'})});
      this.textures.set(id,texture);return texture;
    }
    show(n,key,size,dx=0,dy=0){
      const g=this.media.g,photo=n.kind==='person'?this.portrait(n):null;
      let s=this.sprites.get(n);
      if(!s){
        s=new PIXI.Sprite();s.anchor.set(.5);this.layer.addChild(s);this.sprites.set(n,s);
      }
      // Only the sprite transform follows continuous zoom. The largest source
      // in a tier covers the full range, including fractional device scales.
      const sourceSize=n.kind==='group'?56:n.kind==='person'?(size>30?56:30):n.kind==='topic'?size:size<=16?16:size<=26?26:32;
      if(s.art!==key||s.photo!==photo||s.sourceSize!==sourceSize){
        s.texture=this.texture(key,n,sourceSize,photo);s.art=key;s.photo=photo;s.sourceSize=sourceSize;
      }
      if(s.side!==size){s.width=s.height=s.side=size;}
      s.dx=dx;s.dy=dy;s.visible=true;s.epoch=this.media.epoch;
      s.alpha=g.openAlpha*n.tierAlpha*(g.conceptPreview?g.conceptOpacity(n):n.opacity);
      this.move(n);
    }
    // Design value: A topic dot becomes its V2 badge once it is about 14 px
    // across: field colour disc, topic-kind silhouette, or the field emblem when
    // the kind is still unreviewed. Smaller dots stay plain. Arcs, the author
    // dot and the main-track ring remain the shader's, outside the badge.
    topic(n,z){
      const g=this.media.g,st=this.media.scene.style,sr=n.sr,show=clamp((sr-6)/2,0,1);
      if(show<=0)return;
      const near=z>=2.55,hollow=n.shape===1,faint=n.shape===0,code=n.stateCode;
      const states=this.media.scene.uniforms.uniforms.uStates;
      let fill=near&&code>=1&&code<=4?states[code-1]:n.ink;
      if(near&&!(code>=1&&code<=4))fill=desaturate(fill,.55);
      else if(!near&&code===4)fill=desaturate(fill,.78);
      const disc=near?mix(st.panel,fill,hollow?.78:1):hollow?st.panel:faint?mix(st.panel,fill,.36):fill;
      const glyph=!near&&(hollow||faint)?fill:contrast(disc,st.panel,st.ink);
      const field=this.media.g.definitions.find(d=>d.name===n.cats[0])?.id;
      const key=types.get(n.type)||(Object.hasOwn(art,'field-'+field)?'field-'+field:'topic-unknown');
      const inset=near||!(hollow||faint)?0:Math.max(.6,.68*g.glyphZoom())+.35;
      const size=Math.max(4,2*(sr-inset)),bucket=[16,24,32,48,64].find(b=>b>=size)||64;
      let s=this.sprites.get(n);
      if(!s){s=new PIXI.Sprite();s.anchor.set(.5);this.layer.addChild(s);this.sprites.set(n,s);}
      const id=['topic',key,disc,glyph,bucket].join('|');
      if(s.art!==id){
        let texture=this.textures.get(id);
        if(!texture){
          const side=Math.ceil(bucket*g.dpr),canvas=new OffscreenCanvas(side,side),ctx=canvas.getContext('2d');
          ctx.scale(side/24,side/24);ctx.fillStyle=cssColor(disc);ctx.beginPath();ctx.arc(12,12,12,0,2*Math.PI);ctx.fill();
          if(key.startsWith('field-'))drawArt(ctx,key,0,0,24,cssColor(disc),cssColor(glyph),cssColor(glyph),1);
          else drawArt(ctx,key,4.8,4.8,14.4,cssColor(glyph),cssColor(disc),cssColor(glyph));
          texture=new PIXI.Texture({source:new PIXI.CanvasSource({resource:canvas,resolution:g.dpr,scaleMode:'linear'})});
          this.textures.set(id,texture);
        }
        s.texture=texture;s.art=id;s.photo=null;s.sourceSize=bucket;
      }
      if(s.side!==size){s.width=s.height=s.side=size;}
      s.dx=0;s.dy=0;s.visible=true;s.epoch=this.media.epoch;
      s.alpha=show*g.openAlpha*n.tierAlpha*(g.conceptPreview?g.conceptOpacity(n):n.opacity)*(code===4&&!near?.6:1);
      this.move(n);
    }
    move(n){
      const s=this.sprites.get(n);if(!s?.visible)return;
      const d=this.media.g.dpr;
      s.position.set(Math.round((n.sx+s.dx)*d)/d,Math.round((n.sy+s.dy)*d)/d);
    }
    draw(occupied,rank){
      const m=this.media,g=m.g,z=g.camera[2];
      if(this.nodes!==g.lensNodes){
        this.nodes=g.lensNodes;this.partners=this.nodes.filter(n=>n.kind!=='topic');this.topics=this.nodes.filter(n=>n.kind==='topic');
        for(const [n,s] of this.sprites)if(g.byId.get(n.id)!==n){s.destroy();this.sprites.delete(n);}
      }
      for(const n of this.partners)if(n.visible&&n.symbolSize){
        const metal=z>=4.6&&(n.kind==='person'||n.kind==='group');
        this.show(n,(metal?'metal-':'frame-')+n.kind,n.symbolSize);
      }
      for(const n of this.topics)if(n.visible&&n.displayed)this.topic(n,z);
      if(z>=1.65)for(const mark of m.sidePlan||[]){
        const {node:n,u,v,outside,key}=mark;
        if(!n.visible||n.cardVisible||m.hoverBox?.node===n||m.tacks.has(n.id)){
          occupied.remove(mark);continue;
        }
        const size=z<2.55?12:16;
        const dist=typeDistance(n,outside,g.glyphZoom(),size,u&&v),dx=u*dist,dy=v*dist;
        const box={x:n.sx+dx-size/2,y:n.sy+dy-size/2,w:size,h:size};
        if(!occupied.accept(mark,box,++rank))continue;
        this.show(n,key,size,dx,dy);
      }
      for(const s of this.sprites.values())if(s.epoch!==m.epoch)s.visible=false;
    }
  }
  function typeDistance(n,outside,k,size,diagonal){
    const r=n.sr+outside*k+2+size/2;
    return diagonal?(r+size*(Math.SQRT2-1)/2)/Math.SQRT2:r;
  }
  const overlap=(a,b)=>a.x<b.x+b.w+2&&a.x+a.w>b.x-2&&a.y<b.y+b.h+2&&a.y+a.h>b.y-2;
  const maxLeader=72,maxNewGlyphs=3;
  function leader(node,box){
    const x=clamp(node.sx,box.x,box.x+box.w),y=clamp(node.sy,box.y,box.y+box.h);
    const dx=x-node.sx,dy=y-node.sy,r=node.sr/Math.max(.001,Math.hypot(dx,dy));
    return [node.sx+dx*r,node.sy+dy*r,x,y];
  }
  function crosses(a,b){
    const [x,y,u,v]=a,[p,q,s,t]=b;
    if(Math.max(x,u)<Math.min(p,s)||Math.max(p,s)<Math.min(x,u)||
       Math.max(y,v)<Math.min(q,t)||Math.max(q,t)<Math.min(y,v))return false;
    const side=(x,y,u,v,p,q)=>(u-x)*(q-y)-(v-y)*(p-x);
    return side(x,y,u,v,p,q)*side(x,y,u,v,s,t)<=0&&side(p,q,s,t,x,y)*side(p,q,s,t,u,v)<=0;
  }
  function through(line,box){
    const {x,y,w,h}=box,u=x+w,v=y+h;
    return line[0]>=x&&line[0]<=u&&line[1]>=y&&line[1]<=v||
      crosses(line,[x,y,u,y])||crosses(line,[u,y,u,v])||crosses(line,[u,v,x,v])||crosses(line,[x,v,x,y]);
  }
  function calloutSites(n,w,h,width,height){
    const right=width-w-3,bottom=height-h-3,sites=[],seen=new Set();
    const add=(cx,cy)=>{
      const x=Math.round(clamp(cx,3,right)),y=Math.round(clamp(cy,3,bottom)),key=y*(width+1)+x;
      if(seen.has(key))return;
      seen.add(key);
      const distance=(n.sx-clamp(n.sx,x,x+w))**2+(n.sy-clamp(n.sy,y,y+h))**2;
      if(distance<(n.sr+12)**2||distance>(n.sr+maxLeader)**2)return;
      const edge=x===3||y===3||x===Math.round(right)||y===Math.round(bottom);
      sites.push({x,y,w,h,edge,distance});
    };
    // For a straight leader, its nearest box point lies on a side or a corner.
    // Slide a side past the target to fit wide callouts into local gaps.
    for(const gap of [13,24,40,56,71]){
      const r=n.sr+gap;
      for(const f of [.5,.25,.75,0,1,.125,.875,.375,.625]){
        add(n.sx+r,n.sy-f*h);add(n.sx-r-w,n.sy-f*h);
        add(n.sx-f*w,n.sy+r);add(n.sx-f*w,n.sy-r-h);
      }
      for(const angle of [Math.PI/8,Math.PI/4,3*Math.PI/8]){
        const dx=r*Math.cos(angle),dy=r*Math.sin(angle);
        add(n.sx+dx,n.sy+dy);add(n.sx+dx,n.sy-dy-h);
        add(n.sx-dx-w,n.sy+dy);add(n.sx-dx-w,n.sy-dy-h);
      }
    }
    return sites.sort((a,b)=>Number(b.edge)-Number(a.edge)||a.distance-b.distance);
  }
  function clearCallout(g,target,box,wire,fields,accepted){
    const [x,y,u,v]=wire,wx=u-x,wy=v-y,length2=wx*wx+wy*wy;
    if(length2>maxLeader**2||fields.some(b=>through(wire,b)))return false;
    const touches=n=>{
      if(!n?.visible)return false;
      const dx=n.sx-clamp(n.sx,box.x,box.x+box.w),dy=n.sy-clamp(n.sy,box.y,box.y+box.h);
      if(dx*dx+dy*dy<(n.sr+12)**2)return true;
      if(n===target)return false;
      const t=length2?clamp(((n.sx-x)*wx+(n.sy-y)*wy)/length2,0,1):0;
      return (n.sx-x-t*wx)**2+(n.sy-y-t*wy)**2<(n.sr+6)**2;
    };
    return !touches(g.emptyGroup)&&!g.lensNodes.some(touches)&&
      !accepted.some(a=>overlap(a.box,box)||crosses(a.wire,wire)||through(wire,a.box)||through(a.wire,box));
  }
  // Records stay in priority order for the life of a placement plan. Moving
  // one occupied box invalidates collision queries only in its old/new cells.
  class LabelGrid {
    constructor(width){
      // Columns are shifted by eight cells so boxes planned beyond either edge never share an id.
      this.stride=Math.ceil(width/64)+20;this.cells=new Map();this.revision=0;
      this.records=new WeakMap();
    }
    visit(box,pad,fn){
      const right=Math.floor((box.x+box.w+pad)/64),bottom=Math.floor((box.y+box.h+pad)/64);
      for(let y=Math.floor((box.y-pad)/64);y<=bottom;y++){
        for(let x=Math.floor((box.x-pad)/64);x<=right;x++)if(fn(y*this.stride+x+8))return true;
      }
      return false;
    }
    update(box,add){
      const revision=++this.revision;
      this.visit(box,0,id=>{
        let cell=this.cells.get(id);
        if(!cell)this.cells.set(id,cell={items:new Set(),revision});
        if(add)cell.items.add(box);else cell.items.delete(box);
        cell.revision=revision;
      });
    }
    remove(label){
      const old=this.records.get(label);
      if(old?.accepted)this.update(old,false);
      this.records.delete(label);
    }
    conflicts(box,rank=Infinity){
      return this.visit(box,2,id=>{
        const cell=this.cells.get(id);if(!cell)return false;
        for(const other of cell.items)if(other.rank<rank&&overlap(other,box))return true;
        return false;
      });
    }
    add(box){box.rank=0;this.update(box,true);}
    accept(label,box,rank){
      const old=this.records.get(label);
      const same=old&&old.rank===rank&&old.x===box.x&&old.y===box.y&&old.w===box.w&&old.h===box.h;
      if(same&&(old.checked===this.revision||!this.visit(box,2,id=>this.cells.get(id)?.revision>old.checked))){
        old.checked=this.revision;return old.accepted;
      }
      const accepted=!this.conflicts(box,rank);
      if(old?.accepted&&(!same||!accepted))this.update(old,false);
      if(same){if(accepted&&!old.accepted)this.update(old,true);
        old.accepted=accepted;old.checked=this.revision;
      }else{
        Object.assign(box,{rank,accepted});if(accepted)this.update(box,true);
        box.checked=this.revision;this.records.set(label,box);
      }
      return accepted;
    }
  }
  const statusNames=PanoramaModel.stateNames;
  // Cards and labels are planned this far beyond the canvas (px), about one card height.
  const nearReach=260,labelReach=140,cardWidth=248;
  // Card entrance and exit (ms of presence) and their shared ease-out curve.
  const {cardIn,cardOut}=PanoramaModel.motion,settleIn=k=>1-(1-k)**3;
  // A pointed card settles (lockMs) and then outlasts the pointer by holdMs, as a locked tip does.
  // Layered reveal: the card waits for the pointer to rest (motion.dwell).
  const dwellMs=PanoramaModel.motion.dwell;
  const lockMs=PanoramaModel.motion.lock,holdMs=PanoramaModel.motion.hold,inBox=(x,y,b,pad)=>x>=b.x-pad&&x<=b.x+b.w+pad&&y>=b.y-pad&&y<=b.y+b.h+pad;
  const pinIcon='<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><path d="M5.5 2h5M6.5 2v4.2L4 8.8h8L9.5 6.2V2M8 8.8V14"/></svg>';
  function cardOffsets(rr,w,h){
    const title=19;
    return [[rr,-title],[-rr-w,-title],[rr,-h/2],[-rr-w,-h/2],[rr,title-h],[-rr-w,title-h],
      [-rr,rr],[-w+rr,rr],[-rr,-rr-h],[-w+rr,-rr-h]];
  }
  // The ring around a dot: just outside its stage ring or portrait.
  const ringRadius=(g,n)=>(n.labelRadius??Math.max(n.sr+4.2*g.glyphZoom(),(n.symbolSize||0)/2)+1)+2.5;
  const day=86400000;
  function dom(tag,cls,text){
    const item=document.createElement(tag);
    item.className=cls;
    if(text!=null)item.textContent=text;
    return item;
  }
  function activity(c){
    return c.goal==='paused'?'author':c.goal==='blocked'?'blocked':
      c.updated_ms&&Date.now()-c.updated_ms<=day?'live':'stale';
  }
  function dateText(stamp){
    if(!stamp)return '待核';
    const t=new Date(stamp);
    if(!Number.isFinite(t.valueOf()))return '待核';
    if(t.toDateString()===new Date().toDateString())return t.toTimeString().slice(0,5);
    return String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');
  }
  const projectDate=stamp=>{const t=dateText(stamp);return t.includes(':')?'今天':t;};
  function nearOrder(g,a,b){
    const rank=n=>n.id===g.focused?3:n.status==='author'?2:n.status==='live'?1:0;
    return rank(b)-rank(a)||b.lastActivity-a.lastActivity||a.i-b.i;
  }
  function ctlRow(g,c){
    const row=dom('div','near-controller'),copy=dom('button','near-copy');
    copy.type='button';row.dataset.harness=c.harness;row.dataset.controller=c.id;
    copy.title=c.name+' · 复制 ID';
    copy.setAttribute('aria-label',copy.title);
    const harness=PanoramaGuide.trigger(dom('i','near-harness '+c.harness,c.harness==='claude'?'C':'X'),'controller');
    harness.setAttribute('aria-label','主控 · '+c.name);row.append(harness);
    copy.append(dom('i','near-dot '+activity(c)),
      dom('b','',c.name),dom('time','',dateText(c.updated_ms)));
    copy.onclick=async()=>{
      try{await navigator.clipboard.writeText(c.id);g.hooks.notice?.('已复制 ID');}
      catch{g.hooks.notice?.('复制失败 · '+c.id);}
    };
    row.append(copy);
    if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(c.id)){
      const open=dom('a','near-open','打开');
      open.href=c.harness==='codex'?'codex://threads/'+c.id:'claude://resume?session='+c.id;
      open.title=c.harness==='codex'?'打开 '+c.name:'在 Claude Desktop 接续此 CLI 会话';row.append(open);
    }
    return row;
  }
  class NearCards {
    constructor(g){
      this.g=g;this.root=dom('div','near-cards');g.canvas.after(this.root);this.items=new Map();this.loading=new Set();
      // Necks join each card to its dot; they sit above the cards so they cross the card rule.
      this.neckRoot=dom('div','near-necks');this.root.after(this.neckRoot);this.necks=new Map();
      // The pointed card and its neck rise above the callouts, below the panels.
      this.hoverRoot=dom('div','near-cards near-hover-layer');this.neckRoot.after(this.hoverRoot);
      // Pinned cards sit with the pointed one, just beneath it.
      this.tackRoot=dom('div','near-cards near-hover-layer near-tack-layer');this.hoverRoot.before(this.tackRoot);
      this.measure=new OffscreenCanvas(1,1).getContext('2d');this.sizes=new WeakMap();this.chipWidths=new Map();this.missing=new Set();
    }
    clear(){this.root.replaceChildren();this.neckRoot.replaceChildren();this.hoverRoot.replaceChildren();this.tackRoot.replaceChildren();this.hover=null;this.necks.clear();this.items.clear();this.loading.clear();this.cache=null;this.sizes=new WeakMap();this.chipWidths.clear();}
    content(n){
      return JSON.stringify([n.name,n.kind,n.type,n.cats[0],n.status,n.stage,n.stageIndex,n.updated,n.summary,n.links.image,n.links.thumbnails,this.binding(n)]);
    }
    refresh(){
      // New data: a card whose content is unchanged keeps its element and decoded figure.
      this.cache=null;
      for(const [id,card] of this.items){
        const n=this.g.byId.get(id);
        if(n&&card.content===this.content(n))continue;
        card.remove();this.loading.delete(card.figure);this.items.delete(id);
        if(this.warming===card)this.warming=null;
      }
    }
    park(plans){
      this.cache=null;
      for(const {node,card} of plans){
        node.cardVisible=false;card.style.visibility='hidden';
        if(card.figure?.dataset.tier){
          this.loading.delete(card.figure);card.remove();this.items.delete(node.id);
        }
      }
    }
    retire(id,card,planned){
      if(planned.has(id)&&this.items.get(id)===card)return;
      card.style.visibility='hidden';
      if(this.items.get(id)===card&&(card.figure?.dataset.tier||this.items.size>24)){
        card.remove();this.loading.delete(card.figure);this.items.delete(id);
      }
    }
    binding(n){
      return JSON.stringify([n.status,n.activityText,n.controllers.length,
        ...n.controllers.slice(0,2).map(c=>[c.harness,c.id,c.name,c.updated_ms,c.goal])]);
    }
    controllersChanged(){
      this.cache=null;
      for(const [id,card] of this.items){
        const n=this.g.byId.get(id);
        if(n&&card.binding!==this.binding(n))card.stale=true;
      }
    }
    primeLayer(n){
      if(this.layerReady||!n)return;
      this.layerReady=true;
      const card=this.make(n,this.size(n));
      // Prime Chromium's rounded-layer compositing program once while the map
      // is stationary. The maximum blend is below one 8-bit channel step.
      card.inert=true;card.classList.add('near-priming');
      this.warming=card;
      const finish=()=>{
        if(this.warming!==card)return;
        this.warming=null;card.inert=false;card.classList.remove('near-priming');this.g.paint();
      };
      requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(finish)));
    }
    // The leader: a ring around the dot, a fine line from the ring to the nearest card
    // edge and a rivet where it meets the card. The line draws out with the card (grow).
    // (x0,y0,w,h) is the card rectangle relative to the dot centre.
    // Design value: Ring 2.5 px outside the glyph, 1.5 px ring, 1.25 px line, 2.6 px rivet.
    neck(n,card,x0,y0,w,h,alpha,id=n.id,root=this.neckRoot,grow=1){
      let t=this.necks.get(id);
      if(!t||t.card!==card){
        t?.el.remove();
        const ns='http://www.w3.org/2000/svg',el=document.createElementNS(ns,'svg'),make=(tag,cls)=>{
          const item=document.createElementNS(ns,tag);item.setAttribute('class',cls);el.append(item);return item;
        };
        el.setAttribute('class','near-neck');
        const halo=make('circle','near-halo'),wire=make('path','near-wire'),rivet=make('circle','near-rivet');
        wire.setAttribute('pathLength','1');rivet.setAttribute('r','2.6');
        if(root===this.tackRoot)root.prepend(el);else root.append(el);
        t={el,halo,wire,rivet,card,key:'',px:NaN,py:NaN,alpha:-1,grow:-1,shown:false};this.necks.set(id,t);
      }
      t.drawn=true;
      const R=ringRadius(this.g,n);
      const ox=Math.max(x0,-(x0+w)),oy=Math.max(y0,-(y0+h));
      let px,py;
      // The nearest point of the card's edge, kept off its rounded corners.
      if(ox>=oy){px=x0>0?x0:x0+w;py=clamp(0,y0+12,y0+h-12);}
      else{py=y0>0?y0:y0+h;px=clamp(0,x0+12,x0+w-12);}
      const d=Math.hypot(px,py),gap=d-R;
      const key=gap<1.5?'':[R,px,py].map(v=>Math.round(v*4)/4).join(',');
      if(key!==t.key){
        t.key=key;
        if(key){
          const ux=px/d,uy=py/d,f=v=>Math.round(v*100)/100;
          t.halo.setAttribute('r',f(R));
          t.wire.setAttribute('d','M'+f(ux*R)+' '+f(uy*R)+'L'+f(px)+' '+f(py));
          t.rivet.setAttribute('cx',f(px));t.rivet.setAttribute('cy',f(py));
          t.el.style.color=cssColor(n.ink);
        }
      }
      const show=!!key&&alpha>0;
      if(t.shown!==show){t.el.style.visibility=show?'visible':'hidden';t.shown=show;}
      if(!show)return;
      const dpr=this.g.dpr,sx=Math.round(n.sx*dpr)/dpr,sy=Math.round(n.sy*dpr)/dpr;
      if(t.px!==sx||t.py!==sy){t.el.style.transform='translate3d('+sx+'px,'+sy+'px,0)';t.px=sx;t.py=sy;}
      if(t.alpha!==alpha){t.el.style.opacity=String(alpha);t.alpha=alpha;}
      const k=Math.round(clamp(grow,0,1)*100)/100;
      if(t.grow!==k){t.wire.style.strokeDashoffset=String(1-k);t.rivet.style.opacity=String(clamp(k*4-3,0,1));t.grow=k;}
    }
    // While the pointer rests, a ring fills around the dot over the wait; when it closes
    // the card opens and the same ring becomes the leader's ring.
    dwellRing(w){
      let r=this.ring;
      if(!w){if(r?.shown){r.el.style.visibility='hidden';r.shown=false;r.anim?.cancel();r.fade?.cancel();r.key='';}return;}
      if(!r){
        const ns='http://www.w3.org/2000/svg',el=document.createElementNS(ns,'svg'),track=document.createElementNS(ns,'circle'),arc=document.createElementNS(ns,'circle');
        el.setAttribute('class','near-neck near-dwell');track.setAttribute('class','near-dwell-track');arc.setAttribute('class','near-dwell-arc');
        arc.setAttribute('pathLength','1');el.append(track,arc);this.neckRoot.append(el);
        r=this.ring={el,track,arc,key:'',shown:false,px:NaN,py:NaN};
      }
      const n=w.n,R=ringRadius(this.g,n),key=n.id+'@'+w.start+'/'+w.ms;
      if(r.R!==R){r.R=R;r.track.setAttribute('r',String(Math.round(R*100)/100));r.arc.setAttribute('r',String(Math.round(R*100)/100));}
      r.el.style.color=cssColor(n.ink);
      const dpr=this.g.dpr,sx=Math.round(n.sx*dpr)/dpr,sy=Math.round(n.sy*dpr)/dpr;
      if(r.px!==sx||r.py!==sy){r.el.style.transform='translate3d('+sx+'px,'+sy+'px,0)';r.px=sx;r.py=sy;}
      if(!r.shown){r.el.style.visibility='visible';r.shown=true;}
      if(r.key!==key){
        r.key=key;r.anim?.cancel();r.fade?.cancel();
        // The ring runs on the compositor: no canvas frame is drawn while the pointer rests.
        const elapsed=Math.max(0,performance.now()-w.start);
        r.anim=r.arc.animate([{strokeDashoffset:1},{strokeDashoffset:0}],{duration:w.ms,fill:'both',easing:'linear'});
        // A pointer that is only passing never sees it: the ring fades in after a beat.
        r.fade=r.el.animate([{opacity:0},{opacity:0,offset:.18},{opacity:1}],{duration:w.ms*.4,fill:'both',easing:'ease-out'});
        r.anim.currentTime=elapsed;r.fade.currentTime=elapsed;
      }
    }
    hideNeck(id){
      const t=this.necks.get(id);
      if(t?.shown){t.el.style.visibility='hidden';t.shown=false;}
    }
    sweepNecks(){
      for(const [id,t] of this.necks){
        if(t.drawn||id==='hover'||id==='picture'||id.startsWith('tack:')){t.drawn=false;continue;}
        if(this.items.get(id)!==t.card){t.el.remove();this.necks.delete(id);}
        else if(t.shown){t.el.style.visibility='hidden';t.shown=false;}
      }
    }
    size(n){
      let size=this.sizes.get(n);
      if(size&&size.state===n.status&&size.owners===n.controllers.length&&size.activity===n.activityText)return size;
      const ctx=this.measure,figure=n.links.image&&!this.missing.has(n.links.image),width=figure?cardWidth-102:cardWidth-28;
      const measure=(text,font)=>{ctx.font=font;return ctx.measureText(text||'').width;};
      const title=PanoramaEditorial.shortName(n),ui='"Segoe UI","Microsoft YaHei",sans-serif';
      // Design value: A 20 px crest and the 4 px gap use the title row only.
      const titleLines=size?.titleLines??(1+Number(measure(title,'14.5px "Plate Serif","Noto Serif SC",Georgia,SimSun,serif')>width-24));
      const summaryLines=size?.summaryLines??(n.summary?1+Number(measure(n.summary,'11.5px '+ui)>width):0);
      const meta=size?.meta??(n.stage+' · '+projectDate(n.updated));
      const metaWidth=size?.metaWidth??measure(meta,'11px '+ui);
      if(!this.chipWidths.has(n.status))this.chipWidths.set(n.status,measure(statusNames[n.status],'10.5px '+ui));
      const metaLines=1+Number(metaWidth+this.chipWidths.get(n.status)+20>width);
      const rows=Math.min(2,n.controllers.length);
      // Figure left, text right; the foot carries the controllers under both.
      // The summary is read only on the card the reader points at or has chosen (hOpen).
      const text=titleLines*17.4+3+metaLines*15+2,more=summaryLines?4+summaryLines*15.525:0;
      const frame=3+8+(rows?28+(rows-1)*18:0)+(n.controllers.length>2?15:0)+8,body=t=>frame+Math.max(figure?64:0,t);
      // A brief card is the pointed-at first look: figure, title, stage and the judgement line, no foot.
      size={h:Math.ceil(body(text)),hOpen:Math.ceil(body(text+more)),brief:Math.ceil(19+Math.max(figure?64:0,text+more)),activity:n.activityText,titleLines,summaryLines,metaLines,meta,metaWidth,
        state:n.status,owners:n.controllers.length,figure};
      this.sizes.set(n,size);return size;
    }
    openHeight(size){
      // Panning can prepare many closed cards. Only measure a visible breakdown.
      if(!size.activity)return size.hOpen;
      if(size.expanded)return size.expanded;
      const ctx=this.measure;
      ctx.font='11.5px "Segoe UI","Microsoft YaHei",sans-serif';
      const lines=size.activity.split('\n').reduce((sum,line)=>sum+Math.ceil(ctx.measureText(line).width/(cardWidth-22)),0);
      return size.expanded=Math.ceil(size.hOpen+4+lines*15.525);
    }
    showActivity(n,card){
      if(!n.activityText||card.activity===n.activityText)return;
      const field=PanoramaGuide.trigger(dom('div','near-summary near-activity',n.activityText),'dot');
      // On the card tier this term receives the pointer instead of the canvas.
      // Keep its owner expanded while the existing concept tip is opening.
      field.addEventListener('pointerover',e=>{
        if(card.open&&!e.buttons&&e.pointerType!=='touch')this.g.hover(this.g.byId.get(card.dataset.node),false);
      });
      field.addEventListener('pointerout',e=>{
        if(card.open&&this.g.hovered?.id===card.dataset.node&&e.relatedTarget!==this.g.canvas)this.g.hover(null,false);
      });
      card.querySelector('.near-foot').prepend(field);card.activity=n.activityText;
    }
    cardState(n,card,size){
      card.dataset.state=n.status;
      card.binding=this.binding(n);card.content=this.content(n);
      card.style.height=size.h+'px';card.style.setProperty('--title-lines',size.titleLines);
      card.style.setProperty('--meta-lines',size.metaLines);card.style.setProperty('--summary-lines',size.summaryLines);
      card.style.setProperty('--field',cssColor(n.ink));
      if(n.status==='steady')card.style.setProperty('--s','color-mix(in oklch,var(--field) 45%,var(--atlas-muted))');
      else card.style.removeProperty('--s');
    }
    appendControllers(n,body){
      for(const c of n.controllers.slice(0,2))body.append(ctlRow(this.g,c));
      if(n.controllers.length>2)body.append(dom('small','near-more','+'+(n.controllers.length-2)));
    }
    make(n,size){
      let card=this.items.get(n.id);
      if(card){
        if(card.stale){
          // A controller refresh changes the metadata. Keep the decoded figure
          // and its composited layer attached to the same card.
          this.g.guide?.tips.retire(card);this.cardState(n,card,size);
          card.querySelector('.near-chip').textContent=statusNames[n.status];
          card.querySelector('.near-meta span:last-child').textContent=size.meta;
          const foot=card.querySelector('.near-foot');foot.replaceChildren();
          this.appendControllers(n,foot);card.stale=false;card.activity=null;
        }
        return card;
      }
      card=this.build(n,size,true);this.items.set(n.id,card);
      return card;
    }
    // The card the reader points at below the card tier: its own element, never one of the planned cards.
    hoverCard(n){
      if(this.hover?.node!==n||this.hover.card.content!==this.content(n)){
        this.dropHover();
        const size=this.size(n),card=this.build(n,size),h=this.openHeight(size);
        this.showActivity(n,card);
        // Design value: It opens brief and grows to the full card when the reader keeps resting (the lock).
        card.classList.add('near-expanded','near-hover','near-brief');card.style.height=size.brief+'px';this.hoverRoot.prepend(card);
        const hover=this.hover={node:n,card,w:cardWidth,h:size.brief,full:h,presence:0,shown:false,held:false};
        // The open links take the pointer from the canvas; the card holds its topic meanwhile.
        card.addEventListener('focusin',()=>{hover.focused=true;this.g.scene.media.lockHover(hover);});
        card.addEventListener('focusout',e=>{hover.focused=card.contains(e.relatedTarget);this.g.paint();});
        card.addEventListener('pointerover',()=>{hover.held=true;});
        card.addEventListener('pointerout',()=>{hover.held=false;this.g.paint();});
        this.decorate(card,hover,false);
      }
      return this.hover;
    }
    dropHover(){
      if(!this.hover)return;
      const {card}=this.hover;
      this.g.guide?.tips.retire(card);this.loading.delete(card.figure);card.remove();
      this.hideNeck('hover');this.hover=null;this.g.scene.media.hoverBox=null;
    }
    // Pointed and pinned cards carry the settle line, a pin or a close button, and open tips from their terms.
    decorate(card,rec,pinned){
      card.append(dom('i','near-lockbar'));
      const media=this.g.scene.media,b=dom('button',pinned?'near-tack near-untack':'near-tack');b.type='button';
      if(pinned){b.textContent='×';b.title='取下';b.onclick=()=>media.untack(rec.node.id);}
      else{b.disabled=true;b.innerHTML=pinIcon;b.title='钉在地图上';b.onclick=()=>media.tack(rec.node);}
      b.setAttribute('aria-label',b.title);card.append(b);rec.button=b;
      if(!pinned)card.addEventListener('pdx-hold',()=>media.lockHover(rec));
      card.addEventListener('pdx-release',()=>this.g.paint());
    }
    build(n,size,metal=false){
      const card=dom('article','near-card');card.dataset.node=n.id;card.dataset.tipOwner='';
      if(metal)card.classList.add('near-metal');
      this.cardState(n,card,size);
      const bar=dom('div','near-progress'),fill=dom('i','');
      fill.style.width=(n.stageIndex>=0&&n.stageIndex<5?(n.stageIndex+1)*20:0)+'%';bar.append(fill);card.append(bar);
      const main=dom('div','near-main');
      if(n.links.image&&!this.missing.has(n.links.image)){
        const fig=dom('div','near-figure'),img=dom('img','');img.alt=PanoramaEditorial.shortName(n)+' · 首图';
        img.decoding='async';fig.append(img);main.append(fig);card.figure=img;
      }
      const body=dom('div','near-body'),title=dom('div','near-title',PanoramaEditorial.shortName(n));
      title.title=n.name;
      const field='field-'+this.g.field.get(n.cats[0])?.id;
      const key=n.kind==='group'?'frame-group':types.get(n.type)||(Object.hasOwn(art,field)?field:'topic-unknown');
      const heading=dom('div','near-heading'),badge=dom('span','near-emblem');
      badge.dataset.art=key;badge.innerHTML=svgArt(key,metal);
      badge.setAttribute('aria-label',n.kind==='group'?'课题组':types.has(n.type)?n.type:n.cats[0]||'待核');
      badge.setAttribute('role','img');heading.append(badge,title);
      const meta=dom('div','near-meta'),chip=dom('span','near-chip',statusNames[n.status]),stage=dom('span','',size.meta);
      card.chip=PanoramaGuide.trigger(chip,'state');card.stage=PanoramaGuide.trigger(stage,'stage');meta.append(chip,stage);
      body.append(heading,meta);
      if(n.summary)body.append(dom('div','near-summary',n.summary));
      const foot=dom('div','near-foot');this.appendControllers(n,foot);
      main.append(body);card.append(main,foot);card.style.visibility='hidden';this.root.append(card);
      return card;
    }
    load(n,card){
      const img=card.figure;if(!img||img.dataset.tier||this.loading.size>=3)return;
      const thumbs=n.links.thumbnails||{},px=64*this.g.dpr;
      const tier=px<=192&&thumbs[192]?'192':px<=512&&thumbs[512]?'512':'original';
      const url=thumbs[tier]||n.links.image;
      img.dataset.tier=tier;img.dataset.url=url;
      const source=u=>{
        if(location.protocol==='file:'&&u.endsWith('.image.js'))return panoramaOfflineImage(u);
        return Promise.resolve(u);
      };
      this.loading.add(img);
      // A decoded figure can still be fading in beside the new crest. Keep
      // media busy until the actual transition ends or is cancelled, without
      // holding a decode slot, delaying input or guessing a timeout.
      img.addEventListener('transitionrun',event=>{
        const fade=img.getAnimations().find(a=>a.transitionProperty===event.propertyName);
        if(!fade)return;
        const media=this.g.scene.media;media.loads++;
        const done=()=>{media.loads--;if(!media.loads)this.g.paint();};
        fade.finished.then(done,done);
      },{once:true});
      const ready=()=>{img.readyForDisplay=img.naturalWidth>0;img.classList.toggle('is-ready',img.readyForDisplay);this.loading.delete(img);this.g.paint();};
      img.onload=()=>img.decode().then(ready,ready);
      img.onerror=()=>{
        const original=thumbs.original||n.links.image;
        if(img.dataset.url!==original){
          img.dataset.tier='original';img.dataset.url=original;
          source(original).then(s=>img.src=s).catch(()=>img.onerror());
        }else{
          this.loading.delete(img);this.missing.add(n.links.image);this.sizes.delete(n);this.cache=null;
          img.parentElement.remove();card.figure=null;card.style.height=this.size(n).h+'px';
          this.g.labelVersion++;this.g.paint();
        }
      };
      source(url).then(s=>img.src=s).catch(()=>img.onerror());
    }
    *prime(nodes){
      // A later wheel can be anchored anywhere in the central research cluster.
      // Lay out text alone in spare frames. Image URLs stay unset at this scale.
      const g=this.g,factor=Math.max(1,2.55/g.camera[2]);
      const candidates=nodes.filter(n=>n.visible&&PanoramaModel.research(n)&&
        Math.abs(n.sx-g.midX)*factor<g.width/2&&Math.abs(n.sy-g.midY)*factor<g.height/2)
        .sort((a,b)=>Math.hypot(a.sx-g.midX,a.sy-g.midY)-Math.hypot(b.sx-g.midX,b.sy-g.midY));
      for(const n of candidates){
        if(this.items.size>=24)return;
        if(this.items.has(n.id))continue;
        yield;
        this.make(n,this.size(n));
      }
    }
    *plan(nodes,used,target,limit,prior=null,hold=false){
      const g=this.g,plans=[],keep=new Set(),media=g.scene.media;
      const factor=target/g.camera[2],focus=g.byId.get(g.focused);
      const cx=focus?.sx??g.midX,cy=focus?.sy??g.midY;
      // The topic the reader points at or has chosen always gets its card.
      let hot=focus||g.hovered;
      const opened=new Set([focus?.id,g.hovered?.id]);
      if(!hot&&g.photoPoint){
        let best=48*48;
        for(const n of nodes){
          if(!n.visible||!PanoramaModel.research(n))continue;
          const d=(n.sx-g.photoPoint[0])**2+(n.sy-g.photoPoint[1])**2;if(d<best){best=d;hot=n;}
        }
      }
      const key=[g.lens,g.width,g.height,g.positionVersion,g.focused,target,limit,...g.camera,factor===1?'':cx,factor===1?'':cy,hold,hot?.id,g.hovered?.id].join('|');
      if(this.cache?.key===key&&this.cache.plans.every(p=>!used.conflicts(p.box))){
        for(const p of this.cache.plans)used.add(p.box);
        return this.cache.plans;
      }
      // Plan a band beyond the canvas too, so a card is already in place when a pan brings it in.
      const reach=factor===1?nearReach:0,candidates=[];
      for(const n of nodes){
        if(!PanoramaModel.research(n)||!(reach?n.displayed:n.visible))continue;
        const sx=cx+(n.sx-cx)*factor,sy=cy+(n.sy-cy)*factor;
        const inside=sx>=0&&sy>=0&&sx<=g.width&&sy<=g.height;
        if(inside||sx>=-reach&&sy>=-reach&&sx<=g.width+reach&&sy<=g.height+reach)candidates.push({n,sx,sy,inside});
      }
      // The focused topic leads, then every card already placed, then newcomers on screen, then the band outside.
      // Outside the canvas, the cards closest to entering come first.
      const standing=c=>c.n===hot?3:prior?.has(c.n.id)?2:c.inside?1:0;
      const gap=c=>Math.max(-c.sx,c.sx-g.width,0)+Math.max(-c.sy,c.sy-g.height,0);
      candidates.sort((a,b)=>standing(b)-standing(a)||(a.inside||b.inside?nearOrder(g,a.n,b.n):gap(a)-gap(b)));
      let shown=0,spare=0;
      for(const {n,sx,sy,inside} of candidates){
        if(inside?shown>=limit:spare>=12)continue;
        // While the hand pans, cards arrive only through the band; a topic already on screen
        // gains its card once the pan rests, not in the middle of the motion.
        if(hold&&inside&&prior&&!prior.has(n.id)&&n.id!==g.focused)continue;
        yield;
        const size=this.size(n),open=opened.has(n.id)&&!!(n.summary||n.activityText),w=cardWidth,h=open?this.openHeight(size):size.h;
        if(w+6>g.width||h+6>g.height)continue;
        // The dot stays in view beside the card, level with its title, like the label it replaces.
        // Design value: 10 px more than the glyph's reach leaves room for the leader's line and rivet.
        const rr=(n.r*g.base+4.2)*g.glyphZoom(target)+17;
        const offsets=cardOffsets(rr,w,h);
        const panel=g.focused&&g.detailBox,was=prior?.get(n.id);
        // A standing card keeps its offset even where the edge now cuts it; only newcomers on screen must lie inside.
        // A card that opens or closes tries its old place first, now checked like a newcomer.
        if(was)offsets.unshift([was.dx,was.dy,was.h===h]);
        // Only the reader's own topic may, as a last resort, cover a neighbour's dot.
        if(n===hot)offsets.push(...offsets.map(([dx,dy])=>[dx,dy,false,true]));
        for(const [dx,dy,kept,over] of offsets){
          const free=kept||!inside,x=sx+dx,y=free?sy+dy:clamp(sy+dy,3,g.height-h-3),box={x,y,w,h};
          if(!free&&(x<3||x+w>g.width-3))continue;
          // A placement that fitted the closed card may now cover its own dot.
          if(open&&n.activityText&&x<=sx&&sx<=x+w&&y<=sy&&sy<=y+h)continue;
          if(used.conflicts(box)||panel&&overlap(box,panel))continue;
          if(!kept&&!over&&factor===1&&media?.coversDot(box,n))continue;
          // A fresh card in the band waits wholly off canvas; it never starts half in view.
          if(!inside&&!kept&&x+w>0&&y+h>0&&x<g.width&&y<g.height)continue;
          const card=this.make(n,size);
          if(open)this.showActivity(n,card);
          if(card.open!==open||card.style.height!==h+'px'){card.open=open;card.classList.toggle('near-expanded',open);card.style.height=h+'px';}
          if(g.camera[2]>=4.6&&inside)this.load(n,card);
          used.add(box);plans.push({node:n,card,w,h,box,dx:x-sx,dy:y-sy});keep.add(n.id);
          if(inside)shown++;else spare++;
          break;
        }
      }
      for(const [id,card] of this.items)if(!keep.has(id)){
        if(card.style.visibility==='visible')continue; // Media fades it out, then retires it.
        card.style.visibility='hidden';
        if(card.figure?.dataset.tier||this.items.size>24){
          card.remove();this.loading.delete(card.figure);this.items.delete(id);
        }
      }
      this.cache={key,plans};
      return plans;
    }
  }
  // Names that run along a rim: an open group's region, a unit's bubble, a cluster's
  // edge. Each glyph is its own SVG text, turned to the rim's tangent, so the canvas
  // labels and these share one placement plan. A pan only moves the group; a zoom
  // slides the glyphs radially until the next plan lays them out afresh.
  class Arcs {
    constructor(g){
      this.g=g;this.items=new Map();
      this.svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      this.svg.setAttribute('class','atlas-arcs');this.svg.setAttribute('aria-hidden','true');
      g.canvas.after(this.svg);
    }
    build(e,arc){
      e.el.replaceChildren(...arc.glyphs.map(p=>{
        const t=document.createElementNS('http://www.w3.org/2000/svg','text');
        t.textContent=p.ch;t.style.font=p.font;t.setAttribute('fill',p.fill);return t;
      }));
      e.arc=arc;e.k=null;
    }
    // list: [{key, arc, cx, cy, k, alpha}] for this frame. Returns true while fading.
    draw(list,dt,instant){
      const seen=new Set();let moving=false;
      for(const it of list){
        let e=this.items.get(it.key);
        if(!e){
          e={el:document.createElementNS('http://www.w3.org/2000/svg','g'),a:instant?1:0,cx:null,cy:null};e.el.dataset.key=it.key;
          this.svg.append(e.el);this.items.set(it.key,e);
        }
        if(e.arc!==it.arc)this.build(e,it.arc);
        seen.add(it.key);e.alpha=it.alpha;
        e.a=instant?1:Math.min(1,e.a+dt/PanoramaModel.motion.labelIn);if(e.a<1)moving=true;
        if(e.k!==it.k){
          e.k=it.k;const nodes=e.el.children;
          it.arc.glyphs.forEach((p,i)=>nodes[i].setAttribute('transform','translate('+(p.x*it.k).toFixed(1)+' '+(p.y*it.k).toFixed(1)+') rotate('+p.rot.toFixed(1)+')'));
        }
        if(e.cx!==it.cx||e.cy!==it.cy){e.cx=it.cx;e.cy=it.cy;e.el.setAttribute('transform','translate('+it.cx.toFixed(1)+' '+it.cy.toFixed(1)+')');}
        e.el.setAttribute('opacity',(e.a*e.alpha).toFixed(3));
      }
      for(const [key,e] of this.items){
        if(seen.has(key))continue;
        e.a=instant?0:e.a-dt/PanoramaModel.motion.labelOut;
        if(e.a<=0){e.el.remove();this.items.delete(key);}
        else{moving=true;e.el.setAttribute('opacity',(e.a*e.alpha).toFixed(3));}
      }
      return moving;
    }
    destroy(){this.svg.remove();this.items.clear();}
  }
  class Media {
    constructor(g,scene){
      this.g=g;this.scene=scene;this.text=new PIXI.Container();this.photos=new PIXI.Container();
      this.badges=new Badges(this);
      this.measure=new OffscreenCanvas(1,1).getContext('2d');this.metrics=new Map();this.runs=new Map();
      this.aspects=new Map();this.resources=new Map();this.instances=new Map();this.intrinsic=new Map();this.retries=new Map();this.loads=0;
      this.placed=[];this.notes=[];this.order=[];this.activeRuns=[];this.nextRuns=[];this.circleGrid=new Map();this.epoch=0;this.fades=new Map();this.leaving=[];
      // The figure sits on a card of its own: rounded paper under the whole frame.
      this.paper=new PIXI.Graphics();this.image=new PIXI.Sprite();
      this.image.anchor.set(.5);this.photos.addChild(this.paper,this.image);this.photos.visible=false;
      const card=this.caption=document.createElement('aside');card.className='atlas-image-caption';card.hidden=true;
      this.captionHead=document.createElement('small');this.captionFile=document.createElement('small');
      card.append(this.captionHead,this.captionFile);g.canvas.after(card);
      this.cards=new NearCards(g);this.cardPlan=[];this.cardIds=new Set();this.tacks=new Map();this.tackBoxes=[];
    }
    reset(){
      // Fresh data replaces every node object. The last placement stays on screen,
      // rebound by id, until the next plan; a vanished node drops out with its fade.
      const g=this.g,rebind=list=>(list||[]).flatMap(p=>{
        if(!p.node)return [p];const n=g.byId.get(p.node.id);return n?[{...p,node:n}]:[];
      });
      this.placed=rebind(this.placed);this.annotationPlan=rebind(this.annotationPlan);this.sidePlan=[];
      this.cardPlan=rebind(this.cardPlan);this.leaving=rebind(this.leaving);
      this.cardIds=new Set(this.cardPlan.map(p=>p.node.id));
      this.fieldLabels=rebind(this.fieldLabels);this.calloutCache=null;this.planTask=null;
      this.g.guide?.tips.close(0);this.cards.dropHover();this.refreshTacks();
      this.cards.refresh();this.orderSource=null;this.reorder();this.planKey='';
    }
    refreshTacks(){
      this.tackBoxes=[];
      for(const t of this.tacks.values()){
        const n=this.g.byId.get(t.id);
        if(!n||!PanoramaModel.research(n)){this.untack(t.id);continue;}
        t.node=n;
        if(t.card.content!==this.cards.content(n))this.buildTack(t);
      }
    }
    controllersChanged(){
      this.cards.controllersChanged();this.refreshTacks();
      const h=this.cards.hover;
      if(h&&h.card.content!==this.cards.content(h.node)){
        const next=this.cards.hoverCard(h.node);
        next.presence=h.presence;next.place=h.place;
        if(h.locked)this.lockHover(next);
      }
      this.planTask=null;
    }
    reorder(){
      const g=this.g,list=g.lensNodes||g.nodes,rank=n=>(g.matches?.has(n.id)?100:0)+(n.stage==='主线'?20:0)+
        (n.name.length<=15?35:0)+(n.kind==='topic'?12:0)+(n.active===true?8:0)+(n.groupMembers?45:0)+(g.lens==='network'&&n.home?45:0)+
        (n.stageIndex>=0&&n.stageIndex<5?4:0)+Math.min(n.lensDegree||0,4)-Math.min(n.name.length,60)*.15;
      if(this.entryLens!==g.lens){this.entryLens=g.lens;this.entryCamera=g.camera;}
      if(this.orderSource!==list||this.orderMatches!==g.matches){
        this.orderSource=list;this.orderMatches=g.matches;
        const projectOrPartner=n=>g.lens==='network'&&(n.kind==='topic'||n.home||n.incident.some(e=>
          e.inLens&&e.collaboration&&(e.a===n?e.b:e.a).kind==='topic'));
        this.order=list.map(n=>({n,rank:rank(n),priority:Number(projectOrPartner(n))}))
          .sort((a,b)=>b.priority-a.priority||b.rank-a.rank).map(p=>p.n);
      }
      this.planKey='';
    }
    restyle(){
      // Dropped cards release their nodes, or the glyph stays hidden and unclickable.
      for(const p of [...this.cardPlan,...this.leaving])p.node.cardVisible=false;
      this.g.guide?.tips.close(0);
      this.cards.clear();this.tackBoxes=[];this.hoverBox=null;this.cardPlan=[];this.cardIds.clear();this.leaving=[];
      this.metrics.clear();this.planKey='';this.calloutCache=null;this.badges.clear();this.sidePlan=[];
      for(const r of this.runs.values())r.sprite.destroy({texture:true,textureSource:true});
      this.runs.clear();this.fades.clear();this.activeRuns=[];this.nextRuns=[];this.placed=[];this.notes=[];this.fieldLabels=[];this.annotationPlan=[];this.planTask=null;
    }
    *measureRun(text,font){
      const key=font+'|'+text;let m=this.metrics.get(key);
      if(m===undefined){
        // Give the planner a stopping point between uncached prefix measurements.
        yield;
        this.measure.font=font;m=this.measure.measureText(text).width;this.metrics.set(key,m);
      }
      return m;
    }
    *descriptor(title,kind,id,count='',zoom=this.g.camera[2]){
      const g=this.g,st=this.scene.style,region=kind==='field',topic=kind==='topic';
      const close=topic&&zoom>=2.55;
      const size=close?14.5:topic?Math.round(clamp(11.5*Math.sqrt(zoom),11,24)):region?(g.portrait?15:Math.round(clamp(g.width*.023,17,26))):11;
      // Two source sizes cover continuous zoom. A label never enlarges its
      // backing texture and a wheel gesture reuses the same raster between tiers.
      const raster=close?size:topic?(size<=16?16:32):size,ratio=size/raster;
      const pill=kind==='institution'||kind==='team',person=kind==='person';
      const font=(region?'600 ':'')+raster+'px '+(pill||person?'"Segoe UI","Microsoft YaHei",sans-serif':st.font);
      const secondary=(close?11.5:g.portrait?9:11)+'px "Segoe UI","Microsoft YaHei",sans-serif';
      let width=yield* this.measureRun(title,font);
      if(topic){
        const max=Math.min(g.width*.5,close?150:zoom<1.4?145:zoom<4?280:460)/ratio;
        if(width>max){
          let lo=0,hi=title.length;
          while(hi-lo>1){
            const k=(hi+lo)>>1,prefix=yield* this.measureRun(title.slice(0,k)+'…',font);
            if(prefix<=max)lo=k;else hi=k;
          }
          title=title.slice(0,lo)+'…';width=yield* this.measureRun(title,font);
        }
      }
      const countWidth=count?yield* this.measureRun(count,secondary):0;
      const fieldKey=region?'field-'+g.field.get(id)?.id:'';
      const emblem=Object.hasOwn(art,fieldKey)?fieldKey:'',inset=emblem?size+4:0;
      const rw=Math.ceil(Math.max(width,countWidth))+(pill?20:6)+inset;
      const headHeight=pill?23:person?26:Math.ceil(raster*1.45)+2;
      const rh=region?Math.ceil(size*1.25)+(count?(g.portrait?14:18):0):headHeight+(count?16:0);
      return {title,count,font,secondary,sz:raster,rw,rh,w:rw*ratio,h:rh*ratio,ratio,pill,person,region,emblem,inset,
        color:region?(this.scene.palette.get(id)??st.ink):kind==='note'?st.muted:st.ink,key:[id,title,kind,count,raster,emblem].join('|')};
    }
    run(desc){
      let run=this.runs.get(desc.key);
      if(!run){
        if(!this.allowNew||(this.packedThisFrame||this.allowNew<maxNewGlyphs)&&performance.now()>=this.textDeadline){
          this.pendingText=true;this.glyphTurn=this.packedThisFrame;return null;
        }
        this.allowNew--;const d=this.g.dpr;
        const canvas=new OffscreenCanvas(Math.ceil(desc.rw*d),Math.ceil(desc.rh*d)),ctx=canvas.getContext('2d');
        ctx.scale(d,d);ctx.font=desc.font;ctx.fillStyle=cssColor(desc.color);ctx.textBaseline='alphabetic';
        let x=3+desc.inset,y=desc.sz+1;
        if(desc.emblem&&desc.title)drawArt(ctx,desc.emblem,3,2,desc.sz,cssColor(desc.color),cssColor(this.scene.style.panel));
        if(desc.person)y=17;
        if(desc.pill){
          const st=this.scene.style;ctx.fillStyle=cssColor(st.panel);ctx.strokeStyle=cssColor(st.muted);ctx.lineWidth=1;
          ctx.beginPath();ctx.roundRect(1,1,desc.rw-2,21,12);x=10;y=15.5;
          ctx.fill();ctx.stroke();
        }
        if(desc.region){ctx.strokeStyle=cssColor(this.scene.style.panel);ctx.lineJoin='round';ctx.lineWidth=3;ctx.strokeText(desc.title,x,y);}
        ctx.fillStyle=cssColor(desc.color);ctx.fillText(desc.title,x,y);
        if(desc.count){
          ctx.font=desc.secondary;if(desc.region)ctx.strokeText(desc.count,3+desc.inset,desc.rh-3);
          ctx.fillStyle=cssColor(this.scene.style.ink);ctx.fillText(desc.count,3+desc.inset,desc.rh-3);
        }
        const source=new PIXI.CanvasSource({resource:canvas,resolution:d,scaleMode:'linear',autoGenerateMipmaps:false});
        const sprite=new PIXI.Sprite(new PIXI.Texture({source}));sprite.eventMode='none';
        this.scene.renderer.texture.initSource(source);
        this.text.addChild(sprite);run={sprite,desc,seen:0};this.runs.set(desc.key,run);
      }
      run.seen=this.epoch;return run;
    }
    indexCircles(){
      const g=this.g,grid=this.circleGrid,stride=Math.ceil(g.width/64)+8;
      if(this.indexedNodes!==g.lensNodes||stride!==this.gridStride){
        grid.clear();this.circleBounds=new WeakMap();this.gridStride=stride;this.indexedNodes=g.lensNodes;
      }
      for(const n of g.lensNodes){
        const old=this.circleBounds.get(n);n.layoutVisible=n.visible;
        if(!n.visible&&!old)continue;
        const ring=g.camera[2]>=2.55&&g.trackIds?.has(n.id)?6.4:n.stageIndex>=0&&n.stageIndex<5?4.2:0;
        const r=Math.max(n.sr+ring*g.glyphZoom(),n.symbolSize/2)+1;
        n.lx=n.sx;n.ly=n.sy;n.labelRadius=r;
        const left=Math.floor(Math.max(-64,n.sx-r)/64),right=Math.floor(Math.min(g.width+64,n.sx+r)/64);
        const top=Math.floor(Math.max(-64,n.sy-r)/64),bottom=Math.floor(Math.min(g.height+64,n.sy+r)/64);
        if(old){
          if(n.visible&&old.left===left&&old.right===right&&old.top===top&&old.bottom===bottom)continue;
          for(let y=old.top;y<=old.bottom;y++)for(let x=old.left;x<=old.right;x++)grid.get(y*stride+x).delete(n);
        }
        if(!n.visible){this.circleBounds.delete(n);continue;}
        this.circleBounds.set(n,{left,right,top,bottom});
        for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
          const id=y*stride+x;let cell=grid.get(id);if(!cell)grid.set(id,cell=new Set());cell.add(n);
        }
      }
    }
    // A card never hides another topic's dot.
    hiddenDots(box,self){
      let count=0;const seen=new Set();
      for(let y=Math.floor(box.y/64);y<=Math.floor((box.y+box.h)/64);y++)for(let x=Math.floor(box.x/64);x<=Math.floor((box.x+box.w)/64);x++){
        const cell=this.circleGrid.get(y*this.gridStride+x);if(!cell)continue;
        for(const n of cell){
          if(n===self||seen.has(n))continue;seen.add(n);
          const dx=n.lx-clamp(n.lx,box.x,box.x+box.w),dy=n.ly-clamp(n.ly,box.y,box.y+box.h);
          if(dx*dx+dy*dy<n.labelRadius*n.labelRadius)count++;
        }
      }
      return count;
    }
    coversDot(box,self){
      for(let y=Math.floor(box.y/64);y<=Math.floor((box.y+box.h)/64);y++)for(let x=Math.floor(box.x/64);x<=Math.floor((box.x+box.w)/64);x++){
        const cell=this.circleGrid.get(y*this.gridStride+x);if(!cell)continue;
        for(const n of cell){
          if(n===self)continue;
          const dx=n.lx-clamp(n.lx,box.x,box.x+box.w),dy=n.ly-clamp(n.ly,box.y,box.y+box.h);
          if(dx*dx+dy*dy<n.labelRadius*n.labelRadius)return true;
        }
      }
      return false;
    }
    *arcPlan(n,ring,count,z,used,reach,o={}){
      const g=this.g,st=this.scene.style,unit=g.lens==='network';
      // Design value: Group names 11 to 15 px serif in the field ink, unit names 11.5 px
      // semibold ink; the count follows in 10 px muted type. Glyphs stand 3 px off the rim.
      const size=o.size||(unit?11.5:Math.round(clamp(11*Math.sqrt(z),11,15))),gap=3,lift=size*.37;
      const font=(unit?'600 ':'')+size+'px '+(unit?'"Segoe UI","Microsoft YaHei",sans-serif':st.font),small='10px "Segoe UI","Microsoft YaHei",sans-serif';
      const ink=cssColor(o.ink??(unit?st.ink:this.scene.palette.get(n.cats[0])??st.ink)),muted=cssColor(st.muted);
      // Design value: On its own ring a group drops the generic 研究组 suffix and any subtitle after the colon.
      const name=o.name?o.name:unit?PanoramaEditorial.shortName(n):PanoramaEditorial.shortName(n).replace(/[：:].*$/,'').replace(/(研究小组|研究组|课题组|小组)$/,'')||PanoramaEditorial.shortName(n);
      const chars=[...name].map(ch=>({ch,font,fill:ink,size}));
      if(count)for(const ch of ' '+count)chars.push({ch,font:small,fill:muted,size:10});
      const widths=[];for(const c of chars)widths.push(yield* this.measureRun(c.ch,c.font));
      const obstacles=[];
      for(const m of g.lensNodes){
        if(m===n||!m.displayed||!(m.sr>0))continue;
        const dx=m.sx-ring.sx,dy=m.sy-ring.sy;
        if(Math.abs(Math.hypot(dx,dy)-ring.sr-gap-lift)<m.sr+size)obstacles.push({x:dx,y:dy,r:m.sr+2});
      }
      // A ring too small for its name lifts the name onto a wider concentric arc of at most 135 deg.
      // Design value: The 135 deg span and the 18 px most the name may float above the rim.
      const tracking=unit?.3:.8,length=widths.reduce((a,b)=>a+b,0)+tracking*(widths.length-1);
      const r=Math.max(ring.sr,length/(.75*Math.PI)-gap);if(r-ring.sr>18){(this.arcMiss||=new Map()).set(n.id,'float');return null;}
      const lay=PanoramaGeometry.arcLayout({cx:0,cy:0,r,widths,ascent:size*.74,gap,tracking,prefer:-Math.PI/2,obstacles});
      // Design value: The name keeps within 40 deg of the ring's top, or failing that 35 deg of its
      // bottom, where it still reads upright; never down a side.
      const off=Math.abs(((lay.center+Math.PI/2)%(2*Math.PI)+3*Math.PI)%(2*Math.PI)-Math.PI);
      if(off>40*Math.PI/180&&off<145*Math.PI/180){(this.arcMiss||=new Map()).set(n.id,'angle');return null;}
      // arcMiss records why a rim fell back to a flat label; the probes read it.
      if(!lay.fits||lay.overlap>0){(this.arcMiss||=new Map()).set(n.id,lay.fits?'overlap '+lay.overlap.toFixed(1):'fit');return null;}
      const boxes=[],glyphs=[];
      for(const [i,p] of lay.glyphs.entries()){
        const c=chars[i],up=c.size*.37,s=Math.max(widths[i],c.size)/2+1;
        const x=ring.sx+p.x+Math.sin(p.rot)*up,y=ring.sy+p.y-Math.cos(p.rot)*up,box={x:x-s,y:y-s,w:2*s,h:2*s};
        if(c.ch.trim()){if(!this.fits(box,used,reach)){(this.arcMiss||=new Map()).set(n.id,'box '+c.ch);return null;}boxes.push(box);}
        glyphs.push({...c,x:p.x,y:p.y,rot:p.rot*180/Math.PI});
      }
      return {r,lift:r-ring.sr,pad:gap+lift,boxes,glyphs};
    }
    // A text cluster's name follows the upper rim of its pool, left to right, so it reads level.
    // Design value: 12 px muted serif, 4 px off the outline, 0.8 px tracking.
    *pathPlan(c,z,used,reach,prefer=null,level=true){
      const g=this.g,st=this.scene.style,size=12,ring=c.region;
      const font=size+'px '+st.font,fill=cssColor(st.muted);
      const chars=[...c.name].map(ch=>({ch,font,fill,size}));
      const widths=[];for(const p of chars)widths.push(yield* this.measureRun(p.ch,font));
      const rim=c.hull.filter(p=>p[1]<=ring.sy).sort((a,b)=>a[0]-b[0]),top=prefer||rim.reduce((a,p)=>p[1]<a[1]?p:a,rim[0]||[ring.sx,ring.sy]);
      if(rim.length<2){(this.arcMiss||=new Map()).set(c.id,'rim');return null;}
      const obstacles=g.lensNodes.filter(m=>m.displayed&&m.sr>0&&Math.hypot(m.sx-ring.sx,m.sy-ring.sy)<ring.sr+40).map(m=>({x:m.sx,y:m.sy,r:m.sr+2}));
      let lay=PanoramaGeometry.pathTextLayout(rim,widths,{closed:false,ascent:size*.74,gap:4,tracking:.8,prefer:{x:top[0],y:top[1]},obstacles});
      // A steep or short rim gives way to a level name just above the pool's top.
      // Design value: Steep means a mean tilt beyond 30 deg.
      const tilt=lay.glyphs.reduce((t,p)=>t+Math.abs(p.rot),0)/Math.max(1,lay.glyphs.length);
      if(!lay.fits||lay.overlap>0||tilt>Math.PI/6){
        if(!level){(this.arcMiss||=new Map()).set(c.id,'steep');return null;}
        const length=widths.reduce((a,b)=>a+b,0)+.8*(widths.length-1);let x=top[0]-length/2;
        lay={glyphs:widths.map(w=>{const p={x:x+w/2,y:top[1]-5,rot:0};x+=w+.8;return p;})};
      }
      const boxes=[],glyphs=[];
      for(const [i,p] of lay.glyphs.entries()){
        const q=chars[i],up=size*.37,s=Math.max(widths[i],size)/2+1;
        const x=p.x+Math.sin(p.rot)*up,y=p.y-Math.cos(p.rot)*up,box={x:x-s,y:y-s,w:2*s,h:2*s};
        if(q.ch.trim()){if(!this.fits(box,used,reach)){(this.arcMiss||=new Map()).set(c.id,'box '+q.ch);return null;}boxes.push(box);}
        glyphs.push({...q,x:p.x-ring.sx,y:p.y-ring.sy,rot:p.rot*180/Math.PI});
      }
      // Between plans the outline scales about its centroid with the zoom, and so do these glyphs.
      return {r:ring.sr,lift:0,pad:0,boxes,glyphs};
    }
    // A level name at (x, y) on screen, stored relative to the shape's centre so it rides with
    // the shape between plans, as a rim name does.
    *levelPlan(c,name,x,y,used){
      const st=this.scene.style,size=12,font=size+'px '+st.font,fill=cssColor(st.muted),ring=c.region;
      const chars=[...name],widths=[];for(const ch of chars)widths.push(yield* this.measureRun(ch,font));
      const length=widths.reduce((a,b)=>a+b,0)+.8*(widths.length-1);let t=x-length/2;
      const boxes=[],glyphs=[];
      for(const [i,ch] of chars.entries()){
        const gx=t+widths[i]/2;t+=widths[i]+.8;
        const s=Math.max(widths[i],size)/2+1,box={x:gx-s,y:y-size*.37-s,w:2*s,h:2*s};
        if(ch.trim()){if(!this.fits(box,used))return null;boxes.push(box);}
        glyphs.push({ch,font,fill,size,x:gx-ring.sx,y:y-ring.sy,rot:0});
      }
      return {r:ring.sr,lift:0,pad:0,boxes,glyphs};
    }
    // A shape's name: along the upper rim at its top, then a quarter and three quarters along;
    // failing that level just above the top (6 px, then 22 px), just inside it, then at the centre; a cluster
    // then tries its leading term alone.
    // Design value: The order of fallbacks, and the leading term alone as the last resort.
    *shapeName(c,z,used,names=[c.name]){
      const ring=c.region;if(!ring||!(c.hull?.length>2))return null;
      const rim=c.hull.filter(p=>p[1]<=ring.sy).sort((a,b)=>a[0]-b[0]);
      const top=c.hull.reduce((a,p)=>p[1]<a[1]?p:a,c.hull[0]);
      for(const name of names){
        const named={...c,name,region:ring,hull:c.hull,id:c.id};
        if(rim.length>=2)for(const at of [null,rim[Math.floor(rim.length*.25)],rim[Math.floor(rim.length*.75)]]){
          const arc=yield* this.pathPlan(named,z,used,0,at,false);if(arc)return arc;
        }
        for(const [x,y] of [[top[0],top[1]-6],[top[0],top[1]-22],[top[0],top[1]+16],[ring.sx,ring.sy]]){
          const arc=yield* this.levelPlan(c,name,x,y,used);if(arc)return arc;
        }
      }
      return null;
    }
    // The collaboration network names each kind of line once, on a line of that kind, in place
    // of a legend entry: the longest clear stretch among the lines on screen.
    // Design value: 10 px muted type 4 px above the line, on lines within 45 deg of level; 深度合作, 指导 and 一般合作 by depth, 待核 for an
    // inferred line; a plain confirmed 合作 line is the default and goes unnamed.
    *edgePlan(used){
      const g=this.g,st=this.scene.style,size=10,font=size+'px '+st.font,fill=cssColor(st.muted),out=[];
      const kind=e=>e.depth==='深度合作'?'深度合作':e.depth==='指导'?'指导':e.depth==='一般'||e.depth==='一般合作'?'一般合作':e.inferred?'待核':null;
      const lines=(g.displayEdges||[]).filter(e=>e.collaboration&&e.relation!=='单位'&&e.relation!=='团队'&&!e.localOnly&&
        e.a.displayed&&e.b.displayed&&e.a.visible&&e.b.visible);
      for(const name of ['深度合作','指导','一般合作','待核']){
        const pool=lines.filter(e=>kind(e)===name);if(!pool.length)continue;
        const chars=[...name],widths=[];for(const ch of chars)widths.push(yield* this.measureRun(ch,font));
        const length=widths.reduce((a,b)=>a+b,0)+.6*(widths.length-1);
        const span=e=>Math.hypot(e.b.sx-e.a.sx,e.b.sy-e.a.sy)-e.a.sr-e.b.sr-4;
        for(const e of pool.sort((p,q)=>span(q)-span(p))){
          if(span(e)<length+16)break;
          let rot=Math.atan2(e.b.sy-e.a.sy,e.b.sx-e.a.sx);if(rot>Math.PI/2)rot-=Math.PI;else if(rot<-Math.PI/2)rot+=Math.PI;
          if(Math.abs(rot)>Math.PI/4)continue; // A steep line would set the name nearly upright.
          const c=Math.cos(rot),sn=Math.sin(rot),boxes=[],glyphs=[];
          const a=e.a,b=e.b,ring=()=>{const dx=b.sx-a.sx,dy=b.sy-a.sy,d=Math.hypot(dx,dy)||1;
            return {sx:(a.sx+a.sr*dx/d+b.sx-b.sr*dx/d)/2,sy:(a.sy+a.sr*dy/d+b.sy-b.sr*dy/d)/2,sr:1};};
          const {sx:mx,sy:my}=ring();
          let t=-length/2,ok=true;
          for(const [i,ch] of chars.entries()){
            const along=t+widths[i]/2;t+=widths[i]+.6;
            // Glyph centre 4 px above the line; the stored point is its baseline, as on a rim.
            const px=c*along+sn*4,py=sn*along-c*4,hx=px+sn*size*.37,hy=py-c*size*.37,h=Math.max(widths[i],size)/2+1;
            const box={x:mx+hx-h,y:my+hy-h,w:2*h,h:2*h};
            if(!this.fits(box,used)){ok=false;break;}
            boxes.push(box);glyphs.push({ch,font,fill,size,x:px,y:py,rot:rot*180/Math.PI});
          }
          if(!ok)continue;
          for(const b of boxes)used.add(b);
          const node={id:'edgetype:'+name,kind:'edgetype',pseudo:true,name,opacity:1,visible:true,displayed:true,edge:e,ring};
          out.push({node,d:{key:node.id,w:0,h:0},arc:{r:1,lift:0,pad:0,boxes,glyphs},dx:0,dy:0,threshold:0});
          break;
        }
      }
      return out;
    }
    fits(box,used,reach=0){
      const g=this.g;
      if(box.x<(this.minX??3)-reach||box.y<this.minY-reach||box.x+box.w>g.width-3+reach||box.y+box.h>this.bottom+reach||used.conflicts(box))return false;
      for(let y=Math.floor(box.y/64);y<=Math.floor((box.y+box.h)/64);y++)for(let x=Math.floor(box.x/64);x<=Math.floor((box.x+box.w)/64);x++){
        const cell=this.circleGrid.get(y*this.gridStride+x);if(!cell)continue;
        for(const n of cell){
          const dx=n.lx-clamp(n.lx,box.x,box.x+box.w),dy=n.ly-clamp(n.ly,box.y,box.y+box.h);
          if(dx*dx+dy*dy<n.labelRadius*n.labelRadius)return false;
        }
      }
      return true;
    }
    *placeField(b,used,fields,z,compact=false){
      const g=this.g,region=b.node,hot=region&&(region.id===g.focused||region===g.hovered);
      if(z>=2.05&&!hot)return;
      const [cx,cy]=g.pos(b.x,b.y);
      const title=b.spec?.name||b.name,full=yield* this.descriptor(title,'field',b.name,b.count+' 题 · '+b.main+' 在主线');
      const d=compact?yield* this.descriptor(title,'field',b.name):full;
      if(cx<0||cx>g.width||cy<0||cy>g.height)return;
      const rise=Math.min(g.height*.14,20+Math.sqrt(b.count)*11)*(g.portrait?.59:1);
      const x0=clamp(cx-d.w*.48,3,g.width-3-d.w),y0=clamp(cy-rise-d.h*.5,this.minY,this.bottom-d.h);
      let fallback,clear=false;
      for(const [dx,dy] of [[0,0],[-16,0],[16,0],[0,-16],[0,16],[-32,-14],[32,-14],[0,-32],[0,32],[-44,20],[44,20],[0,-52],[-65,-42],[65,-42],[0,-75],[65,42],[-65,42],[0,52],[0,80]]){
        yield;
        const x=clamp(x0+dx,3,g.width-d.w-3),y=clamp(y0+dy,this.minY,this.bottom-d.h);
        const box={x,y,w:d.w,h:d.h};
        if(used.conflicts(box))continue;
        fallback||=box;
        if(!this.fits(box,used))continue;
        fallback=box;clear=true;break;
      }
      const unplaced=!fallback;
      if(unplaced&&!compact)return false;
      fallback||={x:x0,y:y0,w:d.w,h:d.h};
      used.add(fallback);fields.push({node:region,field:b,d,box:fallback,dx:fallback.x-cx,dy:fallback.y-cy,unplaced,
        stats:compact?{...full,title:'',key:full.key+'|stats'}:null});
      if(clear||compact||z>=1||!g.overview)return true;
      return !g.lensNodes.some(n=>n.layoutVisible&&!n.cats.includes(b.name)&&
        Math.hypot(n.lx-clamp(n.lx,fallback.x,fallback.x+d.w),n.ly-clamp(n.ly,fallback.y,fallback.y+d.h))<n.sr);
    }
    *placeCallouts(g,used,items,stable,fields){
      if(g.portrait||g.lens!=='terrain'||g.camera[2]>=1.8||g.layerOn?.('activity')===false)return;
      const key=[g.positionVersion,g.width,g.height,...g.camera].join('/');
      const cached=this.calloutCache;
      if(!stable||cached?.key===key&&cached.items===g.callouts){
        for(const l of (stable?cached.plan:this.annotationPlan)||[])if(g.callouts.includes(l.item)){
          items.push(l);used.add({x:l.node.sx+l.dx,y:l.node.sy+l.dy,w:l.w,h:l.h});
        }
        return;
      }
      const accepted=[];
      const titles=fields.map(l=>{const [x,y]=g.pos(l.field.x,l.field.y);return {x:x+l.dx,y:y+l.dy,w:l.d.w,h:l.d.h};});
      for(const item of g.callouts||[]){
        const n=item.node;if(!n.layoutVisible||n.sx<0||n.sx>g.width||n.sy<0||n.sy>g.height)continue;
        const titleWidth=yield* this.measureRun(item.title,'600 13px "Plate Serif",SimSun,serif');
        const noteWidth=yield* this.measureRun(item.text,'11px "Segoe UI","Microsoft YaHei",sans-serif');
        const w=Math.ceil(Math.min(110,titleWidth)+noteWidth+40),h=30;
        if(w>g.width-6)continue;
        if(h>g.height-6)continue;
        for(const box of calloutSites(n,w,h,g.width,g.height)){
          yield;
          if(g.physicsAwake||g.zoomGoal||g.gesture||g.pinch||g.coasting)return;
          const {x,y}=box,wire=leader(n,box);
          if(!this.fits(box,used)||!clearCallout(g,n,box,wire,titles,accepted))continue;
          used.add(box);accepted.push({box,wire});items.push({item,node:n,dx:x-n.sx,dy:y-n.sy,w,h});break;
        }
        if(items.length===3)break;
      }
      this.calloutCache={key,items:g.callouts,plan:items};
    }
    *placeTypes(){
      // The topic kind lives inside its badge (Badges.topic); no side marks remain.
      return [];
    }
    *buildPlan(stable,pan=false){
      const g=this.g,z=g.camera[2],terrain=g.lens==='terrain',used=new LabelGrid(g.width),fields=[],notes=[],placed=[];
      // At an unchanged zoom the previous placement wins: a pan or a settle keeps
      // every card and label where the reader last saw it while it still fits.
      const zoomKey=g.lens+'|'+z,coherent=this.planZoom===zoomKey;
      const band=this.scene.band?.box();this.minY=3+(band?.top||0);this.minX=3+(band?.left||0);this.bottom=g.height-3;
      this.indexCircles();if(this.pictureBox)used.add({...this.pictureBox});
      for(const note of [...this.scene.notes||[],...this.scene.groupNotes]){
        const d=yield* this.descriptor(note.text,'note',note.text),x=note.x-(note.align==='center'?d.w/2:0);
        const box={x,y:note.y-d.h/2,w:d.w,h:d.h};
        if(box.x<0||box.x+d.w>g.width||box.y<this.minY||box.y+d.h>this.bottom||used.conflicts(box))continue;
        used.add(box);notes.push({...box,d});
      }
      if(terrain){
        let collision=false;
        for(const b of g.basins.values()){yield;if((yield* this.placeField(b,used,fields,z))===false)collision=true;}
        if(stable&&g.overview&&z<1&&collision){
          for(const l of fields)used.update(l.box,false);
          fields.length=0;
          for(const b of g.basins.values()){yield;yield* this.placeField(b,used,fields,z,true);}
        }
      }
      const callouts=[];
      const unit=terrain&&g.lensNodes.find(n=>n.homeUnit&&n.kind==='institution'&&n.layoutVisible);
      if(unit&&z<1.48){
        const d=yield* this.descriptor(unit.name,unit.kind,unit.id,'',z);
        for(const [dx,dy] of [[0,16],[18,0],[-d.w-12,0],[0,-32],[-30,32],[24,26],[24,44],[0,54],[35,64],[-34,56],
          [-24,84],[-48,96],[36,106],[-30,120],[60,120],[-30,148],[0,172]]){
          const box={x:unit.lx+dx,y:unit.ly+dy,w:d.w,h:d.h};
          if(!this.fits(box,used))continue;
          used.add(box);placed.push({node:unit,d,dx,dy,threshold:0});break;
        }
      }
      yield* this.placeCallouts(g,used,callouts,stable,fields);
      // Each text cluster is named along its outline, in muted ink, before any topic.
      if(g.lens==='semantic'&&(g.layerOn?.('clusters')??true))for(const c of this.scene.clusterList||[]){
        if(!c.region)continue;
        const lead=c.name.split(' · ')[0],arc=yield* this.shapeName(c,z,used,lead!==c.name?[c.name,lead]:[c.name]);
        if(arc){for(const b of arc.boxes)used.add(b);placed.push({node:c,d:{key:c.id,w:0,h:0},arc,dx:0,dy:0,threshold:0});}
      }
      const banded=n=>n.layoutVisible||n.displayed&&n.sx>-nearReach&&n.sy>-nearReach&&n.sx<g.width+nearReach&&n.sy<g.height+nearReach;
      let order=z>=2.55?this.order.filter(banded).sort((a,b)=>nearOrder(g,a,b)):this.order;
      const prior=coherent?new Map(this.placed.map(l=>[l.node.id,l])):null;
      if(prior?.size)order=[...order.filter(n=>prior.has(n.id)),...order.filter(n=>!prior.has(n.id))];
      // Prepare hidden cards at the preceding stationary tier. The scale
      // crossfade can then follow a wheel/pinch without measuring anything.
      const reservation=z>=4.6?used:new LabelGrid(g.width);
      if(g.guide?.bannerBox)reservation.add({...g.guide.bannerBox});
      const anticipate=terrain&&!g.overview&&z<3.35&&(g.focused||z>1||g.camera[0]||g.camera[1]);
      let cards=this.cardPlan;
      const budget=25-fields.length-callouts.length-notes.length;
      if(stable||pan)cards=(anticipate||z>=3.35)&&g.layerOn?.('cards')!==false?yield* this.cards.plan(order,reservation,anticipate?6:z,budget,
        coherent&&!anticipate?new Map(this.cardPlan.map(p=>[p.node.id,p])):null,pan&&!stable):[];
      const cardIds=new Set(cards.map(p=>p.node.id));
      if(cards!==this.cardPlan)this.adoptCards(cards,cardIds);
      if(cardIds.size!==this.cardIds.size||cards.some(p=>!this.cardIds.has(p.node.id)))this.scene.bufferPosition=-1;
      if(!cards.length&&this.cardPlan.length)this.cards.park(this.cardPlan);
      this.cardPlan=cards;this.cardIds=cardIds;
      const labelLimit=z<=1.05&&g.lens!=='network'?(g.portrait?14:26):25;
      const max=Math.max(0,labelLimit-fields.length-callouts.length-notes.length-(z>4.6?cards.filter(p=>p.node.sx>=0&&p.node.sy>=0&&p.node.sx<=g.width&&p.node.sy<=g.height).length:0));
      let attempts=0,inside=0,beyond=0;
      // Close up, labels in a band beyond the canvas are placed too and pan in already shown.
      const reach=z>=2.55?labelReach:0;
      // A topic whose card is open under the pointer needs no name beside it.
      const carded=this.hoverTopic();
      const hotNode=z>=2.55?g.byId.get(g.focused):carded?null:(g.hovered&&!this.tacks?.has(g.hovered.id)?g.hovered:null)||g.byId.get(g.focused);
      for(let j=hotNode?-1:0;j<order.length;j++){
        if(j>=0)yield;
        const n=j<0?hotNode:order[j];if(n===carded||z<4.6&&this.tacks?.has(n.id)&&n.visible||z>=4.6&&cardIds.has(n.id)||j>=0&&n===hotNode||n===unit&&placed.some(l=>l.node===unit))continue;
        if(!n.inLens)continue;
        if(!n.layoutVisible){
          if(!reach||!n.displayed||n.sx<-reach||n.sx>g.width+reach||n.sy<-reach||n.sy>g.height+reach)continue;
          n.lx=n.sx;n.ly=n.sy;n.labelRadius=Math.max(n.sr,n.symbolSize/2)+1;
        }
        // A unit's name sits on top of its bubble, straddling the rim.
        // A unit's bubble and an open group's region carry the name on their rim.
        const ring=g.lens==='network'&&n.home&&n.hull||terrain&&n.groupMembers&&n.region,rim=!!ring;
        if(rim){n.lx=ring.sx;n.ly=ring.sy;n.labelRadius=0;}
        const onCanvas=n.lx>=0&&n.lx<=g.width&&n.ly>=this.minY-15&&n.ly<=this.bottom+15;
        if(!onCanvas&&!reach)continue;
        const hot=n===g.hovered||n.id===g.focused,connected=hot||g.neighbors?.has(n.id);
        const entity=['institution','team','person'].includes(n.kind);const early=g.lens==='network'||entity;
        // Main-line topics are named from the overview on; the rest appear as the reader zooms in.
        const closed=terrain&&z<1.65&&PanoramaModel.foldCount(g,n);
        // A drawn group region is always named, so no ring stands anonymous. Past the overview every
        // other topic is named wherever its label fits; the order above decides who wins a crowded spot.
        // Design value: Names of the rest come in from 1.48x.
        const threshold=z>=2.55||closed||terrain&&n.groupMembers&&n.region||n.stage==='主线'&&n.kind==='topic'?0:early?.54:1.48,alpha=connected?1:clamp((z-threshold)/.24,0,1);
        if(!alpha||n.toOpacity<=.2&&!hot&&z<2.55)continue;
        if(onCanvas){if(++attempts>max*2&&z<2.55||inside>=max){if(!reach||beyond>=10)break;continue;}}
        else if(beyond>=10){if(inside>=max)break;continue;}
        // Hover only lights a topic; its card after the rest carries stage and state.
        const count=g.lens==='network'&&n.unitLine?n.unitLine:z>=3.35?(n.stage||'待核')+' · '+(n.status==='done'?projectDate(n.updated):statusNames[n.status]):closed?(n.groupMembers?.some(m=>m.keyMember&&m.inLens)?'+':'')+closed+' 题':'';
        const d=yield* this.descriptor(PanoramaEditorial.shortName(n),entity?n.kind:'topic',n.id,count,z);
        const {w,h}=d,r=n.labelRadius+clamp(2+1.5*g.glyphZoom(),3,7);
        // Design value: The unit pill rests on its bubble's rim, overlapping it by 4 px:
        // top first, then round the sides; failing that, just inside the rim.
        const options=rim?[1,-1].flatMap(side=>[-90,-60,-120,-30,-150,90,60,120,0,180].map(a=>{
          const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180),e=Math.abs(c)*w/2+Math.abs(s)*h/2;
          const reach=ring.sr+side*(e-4)-(side<0?6:0);
          return [c*reach-w/2,s*reach-h/2];
        })):[[r,-h/2],[-r-w,-h/2],[-w/2,r],[-w/2,-h-r]];
        if(!rim&&(g.lens==='network'||z>=2.55)){
          const diag=r/Math.SQRT2;
          options.push([diag,diag],[-w-diag,diag],[diag,-h-diag],[-w-diag,-h-diag]);
        }
        if(hot&&!rim)for(const extra of [12,25,44,66])options.push([r+extra,-h/2],[-r-w-extra,-h/2],[-w/2,r+extra],[-w/2,-h-r-extra]);
        // An open group's region and a unit's bubble carry the name along the rim's upper
        // arc, glyph by glyph. A rim with no room for it keeps the flat label instead.
        if(rim&&window.PanoramaGeometry){
          const arc=yield* this.arcPlan(n,ring,count,z,used,onCanvas?0:reach);
          if(arc){
            for(const b of arc.boxes)used.add(b);
            placed.push({node:n,d,arc,dx:0,dy:0,threshold:connected?0:threshold,primed:!onCanvas});
            if(onCanvas)inside++;else beyond++;
            continue;
          }
        }
        const before=prior?.get(n.id);if(before&&before.d.key===d.key)options.unshift([before.dx,before.dy,true]);
        for(const [dx,dy,kept] of options){
          const box={x:n.lx+dx,y:n.ly+dy,w,h};
          // A label keeps its spot while the edge cuts it during a pan; only a fresh spot must lie fully inside.
          if(!this.fits(box,used,onCanvas&&!kept?0:reach))continue;
          // Planned beyond the edge: it enters already shown instead of fading up at the edge.
          used.add(box);placed.push({node:n,d,dx,dy,threshold:connected?0:threshold,primed:!onCanvas||!!(kept&&before.primed)});
          if(onCanvas)inside++;else beyond++;
          break;
        }
      }
      // After the topic names, the network's two sides are named along the upper rim of their topics. A rim with no
      // room keeps the flat caption above the side, where the layout first put it.
      if(g.lens==='network')for(const c of this.scene.regionList||[]){
        const arc=yield* this.shapeName(c,z,used);
        if(arc){for(const b of arc.boxes)used.add(b);placed.push({node:c,d:{key:c.id,w:0,h:0},arc,dx:0,dy:0,threshold:0});continue;}
        // Last, the caption spot the layout first gave the side, above all its topics.
        const d=yield* this.descriptor(c.name,'note',c.name),[fx,fy]=g.pos(c.fallback.x,c.fallback.y);
        const box={x:fx-d.w/2,y:fy-d.h/2,w:d.w,h:d.h};
        if(box.x<0||box.x+d.w>g.width||box.y<this.minY||box.y+d.h>this.bottom||!this.fits(box,used))continue;
        used.add(box);notes.push({...box,d});
      }
      if(g.lens==='network'&&(g.layerOn?.('partners')??true))placed.push(...yield* this.edgePlan(used));
      this.sidePlan=yield* this.placeTypes(order,used,cardIds,z);
      this.placed=placed;this.notes=notes;this.fieldLabels=fields;this.annotationPlan=callouts;this.planZoom=zoomKey;
      if(stable&&terrain&&(g.overview||z===1&&!g.camera[0]&&!g.camera[1])){
        g.fitLabels=fields;g.fitLabelField=g.field;g.updateBounds();
      }
      // Entering a lens preserves the previous camera. Warm additional cards
      // only once the reader has indicated an area of interest in this lens.
      const aimed=g.focused||g.hovered||g.mapTargeted||g.camera!==this.entryCamera;
      if(stable&&anticipate&&aimed)yield* this.cards.prime(order);
      if(stable&&terrain&&z<4.6&&!this.cards.layerReady){
        yield;
        this.cards.primeLayer(cards[0]?.node||order.find(n=>n.visible&&PanoramaModel.research(n)));
      }
    }
    pack(){
      // Keep the last complete placement live while the next one is composed.
      // Every attempt uses the same snapshot of circles and the same ranking.
      do{if(this.planTask.next().done){this.planTask=null;break;}}while(performance.now()<this.textDeadline);
    }
    labels(t){
      // A direct zoom can start a plan on the frame before the partner fade
      // begins. Reserve the newly visible badges as soon as the tier opens.
      const g=this.g,z=g.camera[2],key=g.lens+'|'+g.labelVersion+
        (g.lens==='terrain'?'|'+Number(this.scene.nodeShape>0)+Number(this.scene.nodeDetail>0):'');
      if(this.placedLens!==g.lens){this.placedLens=g.lens;this.placed=[];this.notes=[];this.fieldLabels=[];this.sidePlan=[];}
      const cameraMoved=this.lastZoom!==z||this.lastX!==g.camera[0]||this.lastY!==g.camera[1];
      const moved=this.lastPosition!==g.positionVersion||this.lastCamera!==g.cameraVersion||cameraMoved;
      const moving=g.physicsAwake||g.zoomGoal||g.gesture||g.pinch||g.coasting;
      // Callout sites are fixed throughout a gesture. Ordinary text can use
      // the existing bounded placement cadence as new nodes enter the viewport.
      // A pure pan keeps every relative distance, so near cards are planned
      // incrementally while the hand moves instead of all at once on release.
      const panning=(g.gesture?.mode==='pan'||g.coastPan)&&!g.zoomGoal&&!g.pinch;
      const cameraBusy=g.zoomGoal||g.pinch||g.gesture?.mode==='pan'||g.coasting;
      const frozen=z>=2.55&&moving;
      if((cameraBusy||frozen)&&this.planStable){this.planTask=null;this.planStable=false;}
      const cameraPack=cameraBusy&&(z<2.55||panning)&&cameraMoved&&!this.planTask&&t-this.lastPack>=(z<2.55?110:140);
      if(cameraPack||!cameraBusy&&!frozen&&(key!==this.planKey||!moving&&(this.needStablePlan||!this.planTask&&moved))){
        this.planStable=!moving;this.planTask=this.buildPlan(this.planStable,cameraPack&&panning&&z>=2.55);this.lastPack=t;
        this.planKey=key;this.lastPosition=g.positionVersion;this.lastCamera=g.cameraVersion;
        this.lastZoom=z;this.lastX=g.camera[0];this.lastY=g.camera[1];
      }
      this.needStablePlan=!!moving;
      // Placement and first-use uploads share a budget. When packing defers a
      // visible glyph, let the current plan upload first on the following frame.
      this.textDeadline=performance.now()+1.4;this.allowNew=maxNewGlyphs;
      this.packedThisFrame=!!this.planTask&&!this.glyphTurn;this.glyphTurn=false;
      if(this.packedThisFrame)this.pack();
      this.pendingText=!!this.planTask||!moving&&moved;
      if(this.drawPlan!==this.placed){this.drawPlan=this.placed;this.drawGrid=new LabelGrid(g.width);}
      const labels=[],occupied=this.drawGrid,batch=this.scene.leaders,data=batch.data;
      let count=0;
      // Leave room for the rail lines drawn into the same batch below.
      const room=data.length/8-(g.railLines?.length||0)-16;
      for(const a of this.scene.axes||[]){
        // A 'rule' entry is a solid hairline, an object carries its own paint, and the rest are dashed guides.
        if(count>=room)break;
        const k=count++*8,s=a[4],rule=s==='rule';data[k]=a[0];data[k+1]=a[1];data[k+2]=a[2];data[k+3]=a[3];
        if(s&&typeof s==='object'){data[k+4]=s.w;data[k+5]=s.a;data[k+6]=s.c;data[k+7]=s.d||0;}
        else{data[k+4]=rule?.7:.8;data[k+5]=rule?.14:.22;data[k+6]=this.scene.style.muted;data[k+7]=rule?0:1;}
      }
      // Text enters and leaves over a short fade instead of switching in one
      // frame. A label that drops out keeps following its anchor while it fades.
      const dt=this.fadeClock==null?0:clamp(t-this.fadeClock,0,64);this.fadeClock=t;this.frameDt=dt;
      const instant=g.reduce.matches,fades=this.fades,inStep=instant?1:dt/PanoramaModel.motion.labelIn,outStep=instant?1:dt/PanoramaModel.motion.labelOut;
      const place=(r,x,y,alpha,ratio=r.desc.ratio)=>{
        r.sprite.visible=true;r.sprite.scale.set(ratio);
        r.sprite.position.set(Math.round(x*g.dpr)/g.dpr,Math.round(y*g.dpr)/g.dpr);
        r.sprite.alpha=alpha*g.openAlpha;
      };
      const show=(d,x,y,alpha,anchor,primed=false)=>{
        const r=this.run(d);if(!r)return false;
        let f=fades.get(r);
        if(!f){f={a:instant||primed?1:0};fades.set(r,f);}
        f.a=Math.min(1,f.a+inStep);f.alpha=alpha;f.epoch=this.epoch;f.anchor=anchor||(()=>[x,y]);
        if(f.a<1)this.pendingText=true;
        this.nextRuns.push(r);place(r,x,y,alpha*f.a,d.ratio);return true;
      };
      const outside=(x,y,w,h)=>x+w<=0||y+h<=0||x>=g.width||y>=g.height;
      let rank=0;
      this.shownFields=[];
      for(const l of this.notes){rank++;if(show(l.d,l.x,l.y,1,()=>[l.x,l.y]))occupied.accept(l,l,rank);else occupied.remove(l);}
      for(const l of this.fieldLabels||[]){
        rank++;
        const [cx,cy]=g.pos(l.field.x,l.field.y),x=cx+l.dx,y=cy+l.dy,box={node:l.node,x,y,w:l.d.w,h:l.d.h};
        const hot=l.node&&(l.node===g.hovered||l.node.id===g.focused);
        const field=l.field;
        if(field.alphaVersion!==g.labelVersion||g.fadeAt!=null||field.wasFading){
          let peak=g.neighbors?0:1;
          if(g.neighbors)for(const n of field.members){peak=Math.max(peak,n.opacity);if(peak===1)break;}
          field.labelAlpha=.35+.65*peak;field.alphaVersion=g.labelVersion;field.wasFading=g.fadeAt!=null;
        }
        const alpha=(hot?1:clamp((2.05-z)/.35,0,1))*(g.dropTarget===field.name?1:field.labelAlpha);
        if(alpha<=.015||outside(x,y,l.d.w,l.d.h)){occupied.remove(l);continue;}
        if(!occupied.accept(l,box,rank)&&!l.unplaced)continue;
        const anchor=()=>{const [fx,fy]=g.pos(field.x,field.y);return [fx+l.dx,fy+l.dy];};
        if(!show(l.d,x,y,alpha,anchor)){occupied.remove(l);continue;}
        if(l.stats){
          field.statsFadeAt??=t;
          const remaining=g.reduce.matches?0:clamp(1-(t-field.statsFadeAt)/PanoramaModel.motion.fadeOut,0,1);
          if(remaining){show(l.stats,x,y,alpha*remaining,anchor);this.pendingText=true;}
        }else field.statsFadeAt=null;
        this.shownFields.push(box);
        if(l.node)labels.push(box);
      }
      if(g.lens==='terrain'&&z<1.8)for(const l of g.railLines||[]){
        const n=g.byId.get(l.id)||(l.id===g.emptyGroup?.id?g.emptyGroup:null);
        const heat=g.railEmphasis.get(l.id)?.value;
        if(n?.visible&&heat){
          data.set([n.sx,n.sy,g.width,l.y,1.75,(this.scene.style.dark?.90:.78)*heat,this.scene.style.muted,0],count++*8);
        }
      }
      this.calloutRank=rank;
      rank=this.drawCallouts();
      batch.upload(count);
      this.shownCardImages=0;
      if(this.cardPlan?.length||this.leaving.length)rank=this.drawCards(t,occupied,labels,rank);
      else this.cardsWereVisible=false;
      this.drawTacks();this.drawHover();
      let ahead=1; // Off-canvas labels rasterised ahead: one per frame.
      const arcs=[],arcHits=[];
      for(const l of this.placed){
        rank++;
        const n=l.node,x=n.sx+l.dx,y=n.sy+l.dy,alpha=clamp((z-l.threshold)/.24,0,1)*n.opacity;
        if(l.arc){
          const ring=n.kind==='edgetype'?n.ring():n.pseudo||n.kind==='cluster'?n.region:g.lens==='network'?n.hull:n.region,reachR=ring&&ring.sr+40;
          if(ring&&(n.visible||l.primed&&n.displayed)&&alpha>=.02&&!outside(ring.sx-reachR,ring.sy-reachR,2*reachR,2*reachR)){
            const k=(ring.sr+l.arc.lift+l.arc.pad)/(l.arc.r+l.arc.pad);
            arcs.push({key:n.id,arc:l.arc,cx:ring.sx,cy:ring.sy,k,
              alpha:(g.conceptPreview&&n.kind!=='cluster'&&!n.pseudo?clamp((z-l.threshold)/.24,0,1)*g.conceptOpacity(n):alpha)*g.openAlpha});
            // Every glyph of a curved name answers the pointer like a flat label would.
            if(n.kind!=='cluster'&&!n.pseudo)for(const p of l.arc.glyphs){
              if(!p.ch.trim())continue;
              const a=p.rot*Math.PI/180,s=p.size/2+1,x=ring.sx+p.x*k+Math.sin(a)*p.size*.37,y=ring.sy+p.y*k-Math.cos(a)*p.size*.37;
              arcHits.push({node:n,x:x-s,y:y-s,w:2*s,h:2*s});
            }
          }
          continue;
        }
        if(labels.length>=25||!(n.visible||l.primed&&n.displayed)||alpha<.02||outside(x,y,l.d.w,l.d.h)){
          // Rasterise ahead so it enters drawn. Only a missing run is made, and it stays hidden:
          // touching a run marks it seen, which would exempt it from the hide pass below.
          if(l.primed&&n.displayed&&alpha>=.02&&!g.zoomGoal&&!g.pinch&&!this.runs.has(l.d.key)&&ahead-->0){
            const r=this.run(l.d);if(r){r.sprite.visible=false;r.seen=-1;}
          }
          occupied.remove(l);continue;
        }
        const box={node:n,x,y,w:l.d.w,h:l.d.h};
        if(this.pictureBox&&overlap(this.pictureBox,box)){occupied.remove(l);continue;}
        if(occupied.accept(l,box,rank)){
          const paintAlpha=g.conceptPreview?clamp((z-l.threshold)/.24,0,1)*g.conceptOpacity(n):alpha;
          if(show(l.d,x,y,paintAlpha,()=>[n.sx+l.dx,n.sy+l.dy],l.primed))labels.push(box);else occupied.remove(l);
        }
      }
      if(g.canvas){this.arcs||=new Arcs(g);if(this.arcs.draw(arcs,dt,instant))this.pendingText=true;}
      this.badges?.draw(occupied,rank);
      // Curved names answer the pointer through their glyph boxes, kept apart from the flat labels.
      g.labels=labels;g.arcHits=arcHits;g.guide?.frame();
      for(const [r,f] of fades){
        if(f.epoch===this.epoch)continue;
        f.a-=outStep;
        if(f.a<=0||this.runs.get(r.desc.key)!==r){fades.delete(r);continue;}
        const [x,y]=f.anchor();
        if(outside(x,y,r.desc.w,r.desc.h)){fades.delete(r);continue;}
        r.seen=this.epoch;this.nextRuns.push(r);place(r,x,y,f.alpha*f.a);this.pendingText=true;
      }
      for(const run of this.activeRuns)if(run.seen!==this.epoch)run.sprite.visible=false;
      this.activeRuns.length=0;const reusable=this.activeRuns;this.activeRuns=this.nextRuns;this.nextRuns=reusable;
      if(this.runs.size>240&&this.epoch%16===0)for(const [key,run] of this.runs){
        if(run.seen<this.epoch-2){run.sprite.destroy({texture:true,textureSource:true});this.runs.delete(key);}
      }
    }
    cardEntrance(){
      // Each card now fades on its own; a node glyph is flagged only once its card covers it.
      return 1;
    }
    moveCard(p,x,y,scale=p.scale??1,ox=p.ox??0,oy=p.oy??0){
      const dpr=this.g.dpr,px=Math.round(x*dpr)/dpr,py=Math.round(y*dpr)/dpr,s=Math.round(scale*1000)/1000;
      if(p.px===px&&p.py===py&&p.scale===s&&(s===1||p.ox===ox&&p.oy===oy))return;
      const style=p.card.style;
      if(s!==1&&(p.ox!==ox||p.oy!==oy)){style.transformOrigin=ox+'px '+oy+'px';p.ox=ox;p.oy=oy;}
      style.transform='translate3d('+px+'px,'+py+'px,0)'+(s===1?'':' scale('+s+')');p.px=px;p.py=py;p.scale=s;
    }
    // Carry the visual state of cards that stay across a new placement, slide moved ones
    // to their new offset, and let dropped ones fade where they are.
    adoptCards(cards,cardIds){
      const now=performance.now(),previous=new Map();
      for(const p of this.leaving)previous.set(p.node.id,p);
      for(const p of this.cardPlan)previous.set(p.node.id,p);
      for(const p of cards){
        const o=previous.get(p.node.id);
        if(!o||o===p)continue;
        // A rebuilt element (new data) keeps only the presence; its own style starts unset.
        for(const k of o.card===p.card?['presence','shown','interactive','alpha','px','py','scale','ox','oy']:['presence'])p[k]=o[k];
        if(o.shown&&(Math.abs(o.dx-p.dx)>.5||Math.abs(o.dy-p.dy)>.5)){p.slideFrom=[o.dx,o.dy];p.slideAt=now;}
      }
      for(const p of this.cardPlan)if(p.shown&&!cardIds.has(p.node.id)){
        this.g.guide?.tips.retire(p.card);p.card.inert=true;p.interactive=false;
        this.leaving.push(p);
        if(p.node.cardVisible){p.node.cardVisible=false;this.scene.bufferPosition=-1;}
      }
      this.leaving=this.leaving.filter(p=>!cardIds.has(p.node.id));
    }
    drawCards(time,occupied,labels,rank){
      // Cards take over from labels at 4.6x. They fade in over time, not over zoom,
      // so no resting zoom leaves a half-transparent card beside its own label.
      const g=this.g,z=g.camera[2],v=Number(z>=4.6),fade=v,instant=g.reduce.matches,grow=1,dt=this.frameDt||0;
      const goal=g.zoomGoal;
      if(goal?.z>=4.6&&goal.z>g.camera[2]&&this.cards.loading.size<3){
        // Decode one already-prepared figure in the destination viewport.
        // The current card placements stay fixed until the gesture ends.
        const factor=Math.max(5.4,goal.z)/g.camera[2];
        let next=null;
        for(const [id,card] of this.cards.items){
          if(!card.figure||card.figure.dataset.tier)continue;
          const n=g.byId.get(id),x=goal.x+(n.sx-goal.x)*factor,y=goal.y+(n.sy-goal.y)*factor;
          if(!n.visible||x<0||x>g.width||y<0||y>g.height)continue;
          if(!next||nearOrder(g,n,next.n)<0)next={n,card};
        }
        if(next)this.cards.load(next.n,next.card);
      }
      if(!v&&!this.cardsWereVisible&&!this.leaving.length)return rank;
      // Below 4.6x the shown cards still fade out over their own exit time.
      this.cardsWereVisible=!!v||this.cardPlan.some(p=>p.presence>0);
      const zooming=g.zoomGoal||g.pinch||g.flight&&!g.coastPan;
      for(const p of this.cardPlan){
        const {node:n,card,w,h}=p;
        let {dx,dy}=p;
        if(p.slideFrom){
          const k=instant?1:clamp((time-p.slideAt)/240,0,1),e=1-(1-k)**3;
          dx=p.slideFrom[0]+(p.dx-p.slideFrom[0])*e;dy=p.slideFrom[1]+(p.dy-p.slideFrom[1])*e;
          if(k<1)this.pendingText=true;else p.slideFrom=null;
        }
        const x=n.sx+dx,y=n.sy+dy,box={x,y,w,h,node:n};
        // A card in the band beyond the canvas is already fully present, so a pan slides it in rather than fading it up.
        const onCanvas=x+w>0&&y+h>0&&x<g.width&&y<g.height;
        // While the scale changes the band is let go: off-canvas cards would only add layers to every zoom frame.
        const beyond=!onCanvas&&!zooming&&x+w>-nearReach&&y+h>-nearReach&&x<g.width+nearReach&&y<g.height+nearReach;
        const show=n.displayed!==false&&fade>0&&(onCanvas?(n.visible||n.displayed)&&occupied.accept(p,box,++rank):beyond);
        p.presence=instant?Number(show):clamp((p.presence||0)+(show?dt/cardIn:-dt/cardOut),0,1);
        const visible=p.presence>0;
        if(p.shown!==visible){
          card.style.visibility=visible?'visible':'hidden';p.shown=visible;
          if(!visible)g.guide?.tips.retire(card);
        }
        // While an expanded card slides across its dot, the breakdown must
        // not steal the canvas pointer and immediately close its own card.
        const interactive=show&&onCanvas&&!(p.slideFrom&&card.open&&n.activityText);
        if(p.interactive!==interactive){
          p.interactive=interactive;card.inert=!p.interactive;
          if(!p.interactive)g.guide?.tips.retire(card);
        }
        // Hide the node glyph only once the card is at least half opaque over it.
        const cover=show&&p.presence>=.5;
        if(n.cardVisible!==cover){n.cardVisible=cover;this.scene.bufferPosition=-1;g.paint();}
        if(!show)occupied.remove(p);
        if(!visible)continue;
        if(p.presence<1)this.pendingText=true;
        // Images on screen come first; a band card takes a load slot only when none is busy.
        if(show){if(onCanvas||!this.cards.loading.size)this.cards.load(n,card);if(onCanvas)labels.push(box);}
        if(card.figure?.readyForDisplay)this.shownCardImages++;
        const e=settleIn(p.presence);
        const lift=(1-e)*8,s=grow*(.96+.04*e);
        this.moveCard(p,x,y+lift,s,Math.round(n.sx-x),Math.round(n.sy-y));
        const alpha=e*(g.conceptPreview?g.conceptOpacity(n):n.opacity);
        if(p.alpha!==alpha){card.style.opacity=String(alpha);p.alpha=alpha;}
        // The card scales about the dot, lifted by its entrance offset.
        this.cards.neck(n,card,s*(x-n.sx),lift+s*(y-n.sy),s*w,s*h,alpha,n.id,this.cards.neckRoot,e);
      }
      for(let i=this.leaving.length-1;i>=0;i--){
        const p=this.leaving[i],n=p.node;
        p.presence=instant?0:p.presence-dt/cardOut;
        if(p.presence<=0){this.leaving.splice(i,1);p.shown=false;this.cards.retire(n.id,p.card,this.cardIds);continue;}
        this.pendingText=true;
        // Leaving cards sink back and shrink slightly as they fade, the reverse of their entrance.
        const e=settleIn(p.presence),x=n.sx+p.dx,y=n.sy+p.dy;
        const lift=(1-e)*6,s=(p.scale??1)>.9?.97+.03*e:p.scale;
        this.moveCard(p,x,y+lift,s,Math.round(n.sx-x),Math.round(n.sy-y));
        const alpha=e*(g.conceptPreview?g.conceptOpacity(n):n.opacity);
        if(p.alpha!==alpha){p.card.style.opacity=String(alpha);p.alpha=alpha;}
        this.cards.neck(n,p.card,s*(x-n.sx),lift+s*(y-n.sy),s*p.w,s*p.h,alpha,n.id,this.cards.neckRoot,e);
      }
      this.cards.sweepNecks();
      return rank;
    }
    // Below the card tier, the research topic under the pointer opens its card beside its dot.
    hoverTopic(){
      const g=this.g;this.dwell=null;
      if(!this.cards||g.camera[2]>=4.6||g.lens==='controllers'||g.gesture||g.pinch||g.zoomGoal||
        this.leaving.length||this.cardsWereVisible&&this.cardPlan.some(p=>p.shown))return null;
      const h=this.cards.hover,tacks=this.tacks,time=performance.now();
      // The card under the pointer, or holding a tip, stays; a settled one outlasts the pointer a moment.
      let kept=null;
      if(h&&!tacks?.has(h.node.id)){
        const tips=window.PanoramaGuide?.active,pt=tips?.point,b=this.hoverBox;
        // A card can vanish under a resting pointer without a pointerout; trust where the pointer is.
        if(h.held&&(!h.shown||pt&&b&&b.node===h.node&&!inBox(pt[0]-g.canvasLeft,pt[1]-g.canvasTop,b,3)))h.held=false;
        const touching=g.hovered===h.node||h.held||h.focused||!!tips?.holds(h.card);
        if(touching)h.wasTouching=true;else if(h.wasTouching){h.wasTouching=false;h.touched=time;}
        if(touching||h.locked&&time-(h.touched||0)<holdMs)kept=h.node;
        // Nothing else may repaint once the pointer has left: close the card on time.
        if(!touching&&kept){clearTimeout(this.holdTimer);this.holdTimer=setTimeout(()=>g.paint(),h.touched+holdMs-time+20);}
      }
      // Pointing first lights the dot and its neighbours; the label keeps its size.
      // The card follows only once the pointer rests there.
      const aim=g.hovered&&PanoramaModel.research(g.hovered)&&!tacks?.has(g.hovered.id)?g.hovered:null;
      if(aim!==this.aim){
        this.aim=aim;this.aimAt=time;clearTimeout(this.aimTimer);
        if(aim)this.aimTimer=setTimeout(()=>g.paint(),dwellMs+20);
      }
      // A middle click opens at once; otherwise the pointer must rest on the dot.
      const start=Math.max(this.aimAt,g.rest?.at??0),wait=start+dwellMs-time;
      if(aim&&this.aimAt!==-Infinity&&g.hoverDot&&wait>0){
        clearTimeout(this.restTimer);this.restTimer=setTimeout(()=>g.paint(),wait+20);
        if(aim.id!==g.focused&&!(h?.node===aim&&h.presence>0))this.dwell=this.lastDwell={n:aim,start,ms:dwellMs};
      }
      const n=kept||(aim&&(this.aimAt===-Infinity||g.hoverDot&&wait<=0)?aim:null);
      return n?.visible&&n.id!==g.focused?n:null;
    }
    // A floating card tries its original side first. Keep the dot clear even
    // on portrait screens where neither full-width side fits.
    hoverPlace(h,boxes){
      // Design value: The card keeps 14 px of leader beyond the dot's ring.
      const g=this.g,n=h.node,rr=Math.max(n.sr+4.2*g.glyphZoom()+7,ringRadius(g,n)+14),{w}=h,hh=h.h;
      const panel=g.focused&&g.detailBox,banner=g.guide?.bannerBox;
      const fits=([dx,dy],strict)=>{
        const box={x:n.sx+dx,y:n.sy+dy,w,h:hh};
        return box.x>=3&&box.y>=3&&box.x+w<=g.width-3&&box.y+hh<=g.height-3&&!(panel&&overlap(box,panel))&&
          !(banner&&overlap(box,banner))&&!boxes.some(b=>overlap(box,b))&&!(strict&&this.coversDot(box,n));
      };
      if(h.place&&fits(h.place,false))return h.place;
      const offsets=cardOffsets(rr,w,hh);
      const center=clamp(n.sx-w/2,3,g.width-w-3)-n.sx;
      offsets.push([center,rr],[center,-rr-hh]);
      // Keep the view: of the spots that fit, take the one hiding the fewest
      // other dots, a little further out if that clears them (the stem follows).
      // Design value: Second ring 40 px further out; one hidden dot outweighs 240 px of stem.
      offsets.push(...cardOffsets(rr+40,w,hh));
      let free=null,best=Infinity;
      for(const o of offsets){
        if(!fits(o,false))continue;
        const box={x:n.sx+o[0],y:n.sy+o[1],w,h:hh};
        const cost=this.hiddenDots(box,n)*4+Math.hypot(o[0]+w/2,o[1]+hh/2)/60;
        if(cost<best){best=cost;free=o;}
      }
      if(free)return free;
      // Try the open side of a neighbouring card before conceding a crowded spot.
      for(const b of boxes){
        for(const dy of [b.y-n.sy-hh-3,b.y+b.h+3-n.sy]){
          offsets.push([rr,dy],[-rr-w,dy]);
          if(dy>=rr||dy+hh<=-rr)offsets.push([center,dy]);
        }
      }
      return offsets.find(o=>fits(o,true))||offsets.find(o=>fits(o,false));
    }
    drawFloating(h,place,id,root,hide){
      const g=this.g,n=h.node,dt=this.frameDt||0;
      h.presence=hide?0:g.reduce.matches?Number(!!place):clamp(h.presence+(place?dt/cardIn:-dt/cardOut),0,1);
      const visible=h.presence>0;
      if(h.shown!==visible){
        h.card.style.visibility=visible?'visible':'hidden';h.shown=visible;
        if(!visible)g.guide?.tips.retire(h.card);
      }
      if(!visible){h.place=null;this.cards.hideNeck(id);return null;}
      if(h.presence<1)this.pendingText=true;
      if(place)h.place=place;
      const [dx,dy]=h.place,e=settleIn(h.presence),lift=(1-e)*8,s=.96+.04*e;
      const x=n.sx+dx,y=n.sy+dy;
      this.moveCard(h,x,y+lift,s,Math.round(-dx),Math.round(-dy));
      const alpha=e*(g.conceptPreview?g.conceptOpacity(n):n.opacity);
      if(h.alpha!==alpha){h.card.style.opacity=String(alpha);h.alpha=alpha;}
      this.cards.neck(n,h.card,s*dx,lift+s*dy,s*h.w,s*h.h,alpha,id,root,e);
      this.cards.load(n,h.card);
      return {node:n,x,y,w:h.w,h:h.h};
    }
    drawHover(){
      if(!this.cards)return;
      const g=this.g,n=this.hoverTopic();
      let h=this.cards.hover;
      if(n&&h?.node!==n)h=this.cards.hoverCard(n);
      // A press held on a card or label picks its topic up after 400 ms: the same ring counts it down.
      const hold=g.gesture?.holdAt&&g.gesture.mode==='pan'&&!g.gesture.moved&&g.gesture.n?.visible?{n:g.gesture.n,start:g.gesture.holdAt,ms:PanoramaModel.motion.grab}:null;
      // The closed ring stays until the card's own ring has come in over it.
      const handover=h&&n===h.node&&h.presence<1&&this.lastDwell?.n===h.node?this.lastDwell:null;
      this.cards.dwellRing(hold||this.dwell||handover);
      if(!h){this.hoverBox=null;return;}
      const place=n===h.node?this.hoverPlace(h,this.tackBoxes):null;
      const hide=g.camera[2]>=4.6||g.gesture?.dragging||h.node.id===g.focused||!h.node.visible||
        this.tacks.has(h.node.id)||!place&&(n===h.node||this.tackBoxes.length>0);
      this.hoverBox=this.drawFloating(h,place,'hover',this.cards.hoverRoot,hide);
      if(!this.hoverBox){
        h.wasTouching=h.held=false;
        if(h.locked||h.lockT){
          h.locked=false;h.button.disabled=true;h.lockT=0;h.lockShown=0;
          h.card.classList.remove('is-locked');h.card.style.setProperty('--lock','0');
        }
        return;
      }
      const touching=!!h.wasTouching;
      if(!h.locked&&h.presence>=1){
        if(touching)h.lockT=(h.lockT||0)+(this.frameDt||0);
        const k=clamp((h.lockT||0)/lockMs,0,1);
        if(k!==h.lockShown){h.card.style.setProperty('--lock',k.toFixed(3));h.lockShown=k;}
        if(k>=1)this.lockHover(h);else if(touching)this.pendingText=true;
      }
      if(h.locked&&!touching)this.pendingText=true;
    }
    lockHover(h=this.cards?.hover){
      if(!h||h.locked)return;h.locked=true;h.button.disabled=false;h.lockShown=1;h.touched=performance.now();
      if(h.full&&h.h!==h.full){
        // A card above its dot grows upward, so the dot stays clear.
        if(h.place&&h.place[1]+h.h<=0)h.place=[h.place[0],h.place[1]-(h.full-h.h)];
        h.h=h.full;h.card.style.height=h.full+'px';h.card.classList.remove('near-brief');
      }
      h.card.style.setProperty('--lock','1');h.card.classList.add('is-locked');this.g.paint();
    }
    lockAt(n){
      // A middle click asks for the card outright: it skips the resting wait.
      if(n&&n===this.aim)this.aimAt=-Infinity;
      if(!n||n!==this.hoverTopic())return false;
      const h=this.cards.hoverCard(n);this.lockHover(h);return true;
    }
    tack(n,save=true){
      if(!this.cards||!n||this.tacks.has(n.id))return;
      const h=this.cards.hover,from=h?.node===n&&h.presence>0?h:null;
      const t={id:n.id,node:n,presence:from?.presence||0,place:from?.place||null};
      this.tacks.set(n.id,t);this.buildTack(t);
      if(from)this.cards.dropHover();
      if(save)this.saveTacks();this.g.labelVersion++;this.g.paint();
    }
    untack(id){
      const t=this.tacks.get(id);if(!t)return;
      this.g.guide?.tips.retire(t.card);this.cards.loading.delete(t.card.figure);t.card.remove();
      this.cards.necks.get('tack:'+id)?.el.remove();this.cards.necks.delete('tack:'+id);
      this.tackBoxes=this.tackBoxes.filter(b=>b.node.id!==id);
      this.tacks.delete(id);this.saveTacks();this.g.labelVersion++;this.g.paint();
    }
    buildTack(t){
      if(t.card){
        this.g.guide?.tips.retire(t.card);this.cards.loading.delete(t.card.figure);t.card.remove();
      }
      const n=t.node,size=this.cards.size(n),card=this.cards.build(n,size),h=this.cards.openHeight(size);
      this.cards.showActivity(n,card);
      card.classList.add('near-expanded','near-hover','near-tacked','is-locked');card.style.height=h+'px';card.style.setProperty('--lock','1');
      this.cards.decorate(card,t,true);this.cards.tackRoot.append(card);
      Object.assign(t,{card,w:cardWidth,h,shown:false,alpha:null,px:null,py:null,scale:null,ox:null,oy:null});
    }
    saveTacks(){try{localStorage.setItem('atlas.tacks',JSON.stringify([...this.tacks.keys()]));}catch{}}
    drawTacks(){
      if(!this.cards||!this.tacks)return;
      const g=this.g;
      if(!this.tacksRestored&&g.byId?.size){
        this.tacksRestored=true;let ids=[];try{ids=JSON.parse(localStorage.getItem('atlas.tacks')||'[]');}catch{}
        if(Array.isArray(ids))for(const id of ids){const n=g.byId.get(id);if(n&&PanoramaModel.research(n))this.tack(n,false);}
      }
      const boxes=this.tackBoxes;boxes.length=0;
      if(!this.tacks.size&&!this.cards.hover)return;
      // On the way out of the near tier, let its last cards finish fading first.
      const near=g.camera[2]>=4.6||this.cardPlan.some(p=>p.shown)||this.leaving.length;
      if(near&&this.cards.hover)this.cards.dropHover();
      for(const t of this.tacks.values()){
        const n=t.node;
        if(!t.card.isConnected)this.buildTack(t);
        const want=n.visible&&!near&&g.lens!=='controllers'&&n.id!==g.focused&&!g.gesture?.dragging;
        const place=want&&this.hoverPlace(t,boxes);
        const box=this.drawFloating(t,place,'tack:'+t.id,this.cards.tackRoot,!place);
        if(box)boxes.push(box);
      }
    }
    drawCallouts(){
      const g=this.g,z=g.camera[2],occupied=this.drawGrid;
      let rank=this.calloutRank;
      const shown=new Set(),accepted=[];
      for(const l of this.annotationPlan||[]){
        const n=l.node,x=Math.round(n.sx+l.dx),y=Math.round(n.sy+l.dy);
        const box={x,y,w:l.w,h:l.h};rank++;
        if(z>=1.8||g.lens!=='terrain'||!n.visible||x<0||y<0||x+l.w>g.width||y+l.h>g.height||!g.callouts.includes(l.item)){occupied.remove(l);continue;}
        const wire=leader(n,box);
        if(!clearCallout(g,n,box,wire,this.shownFields,accepted)){occupied.remove(l);continue;}
        if(!occupied.accept(l,box,rank))continue;
        const item=l.item;shown.add(item);
        if(item.w!==l.w){item.w=l.w;item.box.style.width=l.w+'px';}
        if(x!==item.x||y!==item.y){item.x=x;item.y=y;item.box.style.transform='translate3d('+x+'px,'+y+'px,0)';}
        if(item.box.hidden)item.box.hidden=false;
        this.scene.calloutLines.data.set([...wire,1.5,this.scene.style.dark?.70:.65,this.scene.style.ink,-1],accepted.length*8);
        accepted.push({wire,box});
      }
      for(const item of g.callouts||[])if(!shown.has(item)&&!item.box.hidden)item.box.hidden=true;
      this.scene.calloutLines?.upload(accepted.length);
      return rank;
    }
    async load(entry){
      const {url,abort}=entry;let image;
      try{
        const src=new URL(url,document.baseURI);let source=url;
        if(src.protocol==='file:'&&src.pathname.endsWith('.image.js'))source=await window.panoramaOfflineImage(src.href);
        if(src.protocol==='file:'&&!source.startsWith('data:')){
          image=new Image();image.src=source;await image.decode();
        }else{
          const res=await fetch(source,{signal:abort.signal});if(!res.ok)throw Error(String(res.status));
          const w=Number(res.headers.get('X-Original-Width')),h=Number(res.headers.get('X-Original-Height'));
          if(w>0&&h>0)this.intrinsic.set(entry.original,[w,h]);
          image=await createImageBitmap(await res.blob());
        }
        if(this.g.ab.signal.aborted||abort.signal.aborted||this.resources.get(url)!==entry){image.close?.();return;}
        const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
        if(entry.tier==='original')this.intrinsic.set(entry.original,[w,h]);
        this.aspects.set(entry.original,[w,h]);entry.image=image;
      }catch(e){if(!abort.signal.aborted){entry.failed=true;this.retries.set(url,true);}image?.close?.();}
      finally{entry.loading=false;this.loads--;if(!this.g.ab.signal.aborted)this.g.paint();}
    }
    picturePlacement(){
      const g=this.g,z=g.camera[2];
      // The single figure gives way where the cards begin.
      if(z>=4.6||g.lens==='controllers')return null;
      if(!this.scene.transitions[1].value&&!(g.zoomGoal?.z>=2.55))return null;
      const eligible=n=>n?.visible&&!this.tacks?.has(n.id)&&n.links?.image&&n.sx>=0&&n.sy>=0&&n.sx<=g.width&&n.sy<=g.height&&n.opacity>.19;
      if(this.cards?.hover?.presence>0||this.hoverTopic())return null;
      // The figure belongs to the topic the reader chose. It never picks a topic on its
      // own (nearest the centre or under a passing pointer), so nothing pops up unasked.
      const n=g.byId.get(g.focused);
      if(!eligible(n))return null;
      if(!n)return null;
      const w=clamp(Math.round(z*25),g.portrait?120:148,g.portrait?155:250),inner=w-16;
      const dims=this.intrinsic.get(n.links.image)||this.aspects.get(n.links.image)||[n.links.thumbnails?.width||1,n.links.thumbnails?.height||1];
      const size=Math.min(inner/dims[0],150/dims[1]),iw=dims[0]*size,ih=dims[1]*size,h=Math.ceil(ih)+47;
      const gap=n.sr+4.4*g.glyphZoom()+12;
      const sites=[[n.sx+gap,n.sy-h/2],[n.sx-gap-w,n.sy-h/2],[n.sx-w/2,n.sy+gap],[n.sx-w/2,n.sy-gap-h],
        [g.width-w-3,3],[3,3],[g.width-w-3,g.height-h-3],[3,g.height-h-3]];
      const fits=([x,y])=>x>=2&&y>=2&&x+w<=g.width-2&&y+h<=g.height-2&&
        Math.hypot(n.sx-clamp(n.sx,x,x+w),n.sy-clamp(n.sy,y,y+h))>=gap-.01;
      const panel=g.focused&&g.detailBox;
      const free=([x,y])=>fits([x,y])&&!(panel&&overlap({x,y,w,h},panel));
      // Stay on the same side of the node while that side still fits.
      const side=this.pictureNode===n?this.pictureSide:-1;
      let index=side>=0&&free(sites[side])?side:sites.findIndex(free);
      if(index<0)index=sites.findIndex(fits);
      if(index<0)return null;
      this.pictureSide=index;
      const [x,y]=sites[index];return {n,x,y,w,h,iw,ih,cx:x+w/2,cy:y+23+ih/2,nx:n.sx,ny:n.sy};
    }
    photo(p){
      const n=p.n,links=n.links,v=links.thumbnails,original=v?.original||links.image;
      const cssSize=Math.max(p.iw,p.ih),required=Math.ceil(cssSize*this.g.dpr);
      const native=this.intrinsic.get(original)||(v?.width&&v.height?(n.nativeSize||=[v.width,v.height]):null);
      const desired=native?Math.min(required,Math.max(native[0],native[1])):required;
      let tier=desired<=192&&v?.['192']?'192':desired<=512&&v?.['512']?'512':'original';
      let url=tier==='original'?original:v[tier];
      if(this.retries.has(url)){
        const fallback=desired<=192?['192','512','original']:desired<=512?['512','original','192']:['original','512','192'];
        tier=fallback.find(t=>{const u=t==='original'?original:v?.[t];return u&&!this.retries.has(u);});
        if(!tier){this.captionHead.textContent=PanoramaEditorial.shortName(n)+' · 首图暂不可用';return;}
        url=tier==='original'?original:v[tier];
      }
      let entry=this.resources.get(url);
      if(!entry&&this.loads<3){
        entry={url,original,tier,abort:new AbortController(),loading:true,seen:this.epoch};
        this.resources.set(url,entry);this.loads++;this.load(entry);
      }
      if(entry)entry.seen=this.epoch;
      // Decode completes asynchronously. Admit a texture only when this draw
      // still needs it; Pixi's WebGL initSource performs the actual upload.
      if(entry?.image&&!entry.texture){
        if(this.uploads===0||this.uploads<2&&this.uploadMs+(this.lastUploadMs||0)<4){
          const start=performance.now();
          const source=new PIXI.ImageSource({resource:entry.image,scaleMode:'linear',autoGenerateMipmaps:false});
          entry.texture=new PIXI.Texture({source});this.scene.renderer.texture.initSource(source);
          this.lastUploadMs=performance.now()-start;this.uploadMs+=this.lastUploadMs;this.uploads++;
        }else this.pendingPhotos=true;
      }
      let instance=this.instances.get(n.id);
      if(!entry?.texture){
        if(!instance||instance.entry.original!==original)return;
        entry=instance.entry;entry.seen=this.epoch;
      }
      // A lower tier may still be visible while the camera crosses a threshold.
      // Keep the vector node visible until enough source pixels are available.
      const source=entry.texture.source;
      if(entry.tier!=='original'&&Math.max(source.pixelWidth,source.pixelHeight)<desired)return;
      if(!instance){
        instance={entry};this.instances.set(n.id,instance);
      }
      instance.entry=entry;instance.seen=this.epoch;instance.required=required;instance.cssSize=cssSize;instance.native=native;
      // The editorial view shows one uncropped figure. Reuse the sprite pipeline
      // already used by labels to present a new tier without a first-zoom shader compile.
      this.photos.visible=true;this.photos.position.set(p.cx,p.cy);
      if(this.pictureNode!==n){this.pictureNode=n;this.pictureSince=this.drawTime;}
      const fade=this.g.reduce.matches?1:clamp((this.drawTime-this.pictureSince)/cardIn,0,1);
      this.photos.alpha=(this.g.conceptPreview?this.g.conceptOpacity(n):n.opacity)*this.g.openAlpha*Math.min(fade,this.pictureAlpha);
      if(fade<1)this.pendingPhotos=true;
      // Design value: An 8 px rounded card in the card paper colour, rising 8 px as it fades in.
      const style=this.scene.style;
      if(this.paperStyle!==style){
        this.paperStyle=style;const ctx=this.measure;ctx.fillStyle='#000';
        ctx.fillStyle=getComputedStyle(this.caption).getPropertyValue('--near-bg').trim()||'#000';
        this.paperColor=ctx.fillStyle.startsWith('#')?parseInt(ctx.fillStyle.slice(1),16):style.panel;
      }
      const paper=[p.w,p.h,p.ih,this.paperColor].join();
      if(this.paperKey!==paper){
        this.paperKey=paper;this.paper.clear().roundRect(-p.w/2,-23-p.ih/2,p.w,p.h,8).fill({color:this.paperColor});
      }
      this.pictureLift=this.pictureOut<1?(1-this.pictureOut)*6:(1-settleIn(fade))*8;
      this.photos.position.set(p.cx,p.cy+this.pictureLift);
      this.image.texture=entry.texture;this.image.width=p.iw;this.image.height=p.ih;
    }
    draw(time){
      const dt=this.drawTime==null?0:clamp(time-this.drawTime,0,64);
      this.epoch++;this.drawTime=time;
      // Like the cards, the figure comes and goes over time, never over zoom: no resting
      // zoom leaves it half transparent. At 4.6x it fades out where the cards take over.
      const level=this.scene.transitions[1].value,card=this.caption;
      let placement=this.picturePlacement(),p=level?placement:null;
      // A figure that goes away fades where it was, following its node, instead of vanishing.
      if(p){this.pictureLast=p;this.pictureOut=1;this.pictureLevel=level;this.pictureAlpha=level;}
      else if(this.pictureLast&&!this.g.reduce.matches&&(this.pictureOut-=dt/PanoramaModel.motion.labelOut)>0&&this.pictureLast.n.visible){
        const q=this.pictureLast,dx=q.n.sx-q.nx,dy=q.n.sy-q.ny;
        p=placement=this.pictureLast={...q,x:q.x+dx,y:q.y+dy,cx:q.cx+dx,cy:q.cy+dy,nx:q.n.sx,ny:q.n.sy};
        this.pictureAlpha=this.pictureLevel*this.pictureOut;
      }else{this.pictureLast=null;this.pictureAlpha=0;}
      this.pictureBox=p&&this.pictureOut===1?p:null;
      if(!p)this.pictureNode=null;
      // Lay out only the hidden caption as the wheel approaches the image tier.
      // The visible frame computes its own current node, dimensions and position.
      const preparing=!!placement&&!p;
      if(this.captionPreparing!==preparing){
        this.captionPreparing=preparing;card.classList.toggle('is-preparing',preparing);
      }
      if(placement){
        const {n,x,y,w,h}=placement;
        if(this.captionW!==w){this.captionW=w;card.style.width=w+'px';}
        if(this.captionH!==h){this.captionH=h;card.style.height=h+'px';}
        const url=n.links.thumbnails?.original||n.links.image;
        if(this.captionNode!==n||this.captionUrl!==url){
          this.captionNode=n;this.captionUrl=url;
          // The head names the topic; the foot says what the picture is, and its file only when readable.
          this.captionHead.textContent=PanoramaEditorial.shortName(n);
          let name=url.split('/').pop().split('?')[0];try{name=decodeURIComponent(name);}catch{}
          const kind={toc:'TOC',fig1:'论文 Fig. 1'}[n.coverKind]||'首图';
          this.captionFile.textContent=/^[0-9a-f]{12,}/i.test(name)?kind:kind+' · '+name;
          card.style.setProperty('--field',cssColor(n.ink));
        }
      }
      const hidden=!p;
      if(card.hidden!==hidden)card.hidden=hidden;
      this.labels(time);this.photos.visible=false;
      this.uploadMs=0;this.uploads=0;this.pendingPhotos=false;
      const g=this.g;this.pictureLift=0;if(p)this.photo(p);
      if(placement){
        const xy='translate3d('+Math.round(placement.x)+'px,'+Math.round(placement.y+(p?this.pictureLift:0))+'px,0)';
        if(card.style.transform!==xy)card.style.transform=xy;
      }
      // The frame and its figure appear together, so an empty frame never flashes while decoding.
      const opacity=String(p&&this.photos.visible?Math.round(this.photos.alpha/Math.max(.001,g.openAlpha)*1000)/1000:0);
      if(card.style.opacity!==opacity)card.style.opacity=opacity;
      // The figure hangs from its dot by the same leader as the cards.
      if(p&&this.photos.visible){
        const {n}=p,lift=this.pictureLift,grow=this.pictureOut<1?this.pictureOut:1-lift/8;
        this.cards.neck(n,card,p.x-n.sx,p.y+lift-n.sy,p.w,p.h,Number(opacity),'picture',this.cards.neckRoot,grow);
      }else this.cards.hideNeck('picture');
      if(this.pictureLast&&this.pictureOut<1)this.pendingPhotos=true;
      if(!this.photos.visible&&this.image.texture!==PIXI.Texture.EMPTY)this.image.texture=PIXI.Texture.EMPTY;
      let count=0;
      for(const [id,i] of this.instances){if(i.seen===this.epoch){count++;continue;}
        this.instances.delete(id);}
      for(const [url,e] of this.resources)if(e.seen!==this.epoch){
        if(e.loading){e.abort.abort();this.resources.delete(url);}
        else{e.texture?.destroy(true);e.image?.close?.();this.resources.delete(url);}
      }
      g.drawnImages=count+this.shownCardImages;
    }
    diagnostics(){
      const labelSamples=[...this.runs.values()].filter(r=>r.sprite.visible).map(({sprite,desc})=>{
        const s=sprite.texture.source;
        return {title:desc.title,width:sprite.width,height:sprite.height,pixelWidth:s.pixelWidth,pixelHeight:s.pixelHeight,resolution:s.resolution,kind:s.constructor.name};
      });
      const thumbnailSamples=[...this.instances.entries()].map(([id,i])=>{
        const s=i.entry.texture.source;
        return {id,tier:i.entry.tier,url:i.entry.url,cssSize:i.cssSize,requiredPixels:i.required,pixelWidth:s.pixelWidth,pixelHeight:s.pixelHeight,originalSize:i.native,kind:s.constructor.name};
      });
      const nativeLabels=[];
      for(const {node,card} of this.cardPlan){
        if(card.style.visibility!=='visible')continue;
        const title=card.querySelector('.near-title'),matrix=new DOMMatrix(getComputedStyle(card).transform);
        nativeLabels.push({id:node.id,text:title.textContent,font:getComputedStyle(title).fontSize,scaleX:matrix.a,scaleY:matrix.d});
        const img=card.figure;
        if(!img?.naturalWidth||card.style.visibility!=='visible')continue;
        const rect=img.getBoundingClientRect(),cssSize=Math.max(rect.width,rect.height);
        thumbnailSamples.push({id:node.id,tier:img.dataset.tier,url:img.dataset.url,cssSize,requiredPixels:Math.ceil(cssSize*this.g.dpr),
          pixelWidth:img.naturalWidth,pixelHeight:img.naturalHeight,kind:'HTMLImageElement'});
      }
      return {labelSamples,nativeLabels,thumbnailSamples,imagesLoading:this.loads+this.cards.loading.size};
    }
    destroy(){
      this.arcs?.destroy();this.arcs=null;
      this.image.destroy();this.paper.destroy();this.caption.remove();this.instances.clear();
      for(const layer of [this.cards.root,this.cards.neckRoot,this.cards.hoverRoot,this.cards.tackRoot])layer.remove();
      for(const e of this.resources.values()){e.abort.abort();e.texture?.destroy(true);e.image?.close?.();}
      this.resources.clear();this.restyle();
    }
  }
  window.PanoramaMedia=Media;
})();
