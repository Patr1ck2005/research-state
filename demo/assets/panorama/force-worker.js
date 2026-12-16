/* Demand-driven d3 ticks for large online graphs. One request owns one buffer. */
'use strict';
importScripts('../vendor/d3-dispatch.min.js','../vendor/d3-quadtree.min.js','../vendor/d3-timer.min.js','../vendor/d3-force.min.js');
let simulation,nodes,links,epoch=0,sequence=0,regions=false;
// Mirrors regionForce in graph.js: an open group's disk belongs to it.
function region(alpha){
  if(!regions)return;
  const hubs=new Map();
  for(const n of nodes)if(n.group>=0){const h=nodes[n.group];if(!h)continue;
    const d=Math.hypot(n.x-h.x,n.y-h.y)+n.r;hubs.set(h,Math.max(hubs.get(h)||0,d));}
  for(const [h,R] of hubs)for(const n of nodes){
    if(n===h||n.group>=0||n.fx!=null||n.kind==='category')continue;
    const dx=n.x-h.x,dy=n.y-h.y,d=Math.hypot(dx,dy)||1e-6,lim=R+n.r+10;
    if(d>=lim)continue;
    const k=(lim-d)*.7*alpha;n.vx+=dx/d*k;n.vy+=dy/d*k;
  }
}
function coefficients(m){
  simulation.velocityDecay(m.velocityDecay).alphaDecay(m.alphaDecay);
  simulation.force('charge').strength(n=>-m.repulsion*n.chargeScale);
  simulation.force('link').strength(e=>m.linkStrength*e.factor);
}
onmessage=({data:d})=>{
  if(d.op==='init'){
    nodes=d.nodes;links=d.links;epoch=d.epoch;sequence=d.seq;regions=!!d.regions;
    simulation=d3.forceSimulation(nodes).stop().alpha(d.alpha).alphaMin(.009)
      .force('link',d3.forceLink(links).distance(e=>e.distance))
      .force('charge',d3.forceManyBody().theta(.98).distanceMin(12).distanceMax(155))
      .force('collide',d3.forceCollide(n=>(n.cr??n.r)+3).strength(.8).iterations(1))
      .force('x',d3.forceX(n=>n.tx).strength(n=>n.pull??.13)).force('y',d3.forceY(n=>n.ty).strength(n=>n.pull??.14))
      .force('region',region);
    coefficients(d.motion);return;
  }
  if(d.op==='targets'){
    epoch=d.epoch;sequence=d.seq;regions=!!d.regions;
    for(let i=0;i<nodes.length;i++){
      const n=nodes[i],k=i*5;n.tx=d.values[k];n.ty=d.values[k+1];
      n.fx=Number.isFinite(d.values[k+2])?d.values[k+2]:null;n.fy=Number.isFinite(d.values[k+3])?d.values[k+3]:null;
      n.pull=Number.isFinite(d.values[k+4])?d.values[k+4]:null;
    }
    simulation.force('x').x(n=>n.tx).strength(n=>n.pull??.13);simulation.force('y').y(n=>n.ty).strength(n=>n.pull??.14);return;
  }
  if(d.op==='motion'){coefficients(d.motion);return;}
  if(d.op==='heat'){sequence=d.seq;simulation.alpha(Math.max(simulation.alpha(),d.alpha)).alphaTarget(d.target);return;}
  if(d.op==='pins'){
    sequence=d.seq;simulation.alphaTarget(d.target);
    for(const p of d.values){const [i,x,y,fx,fy]=p,n=nodes[i];n.x=x;n.y=y;n.fx=fx;n.fy=fy;n.vx=n.vy=0;}
    return;
  }
  if(d.op==='step'){
    simulation.tick();
    const alpha=simulation.alpha(),awake=!!simulation.alphaTarget()||alpha>simulation.alphaMin();
    if(!awake)simulation.alpha(0);
    const points=new Float32Array(d.buffer||nodes.length*2);
    for(let i=0;i<nodes.length;i++){points[2*i]=nodes[i].x;points[2*i+1]=nodes[i].y;}
    postMessage({epoch,seq:sequence,alpha:simulation.alpha(),awake,buffer:points.buffer},[points.buffer]);
  }
};
