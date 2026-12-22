"use strict";
/* Draws a saved map picture with live pins. Drag to move it, scroll or pinch to zoom. */
const toScreen=q=>{location.hash=q;location.reload()};
const still=s=>{const p=PICS["driver/"+s],e=document.getElementById("map");if(p)e.style.background=`url(../maps/${p.f}) center/cover`};
const picMap=m=>{
 const dir=location.pathname.split("/").at(-2),s=typeof T==="undefined"?(S[Q.get("s")]?Q.get("s"):"quiet"):(T[AL[Q.get("s")]||Q.get("s")]?AL[Q.get("s")]||Q.get("s"):"need"),p=PICS[dir+"/"+s],box=document.getElementById("map");
 const X=c=>(c[0]+180)/360,Y=c=>(1-Math.asinh(Math.tan(c[1]*Math.PI/180))/Math.PI)/2,pts=m.route?L:m.fit,xs=pts.map(X),ys=pts.map(Y);
 const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),[t,b,l,r]=m.pad,W=box.clientWidth,H=box.clientHeight;
 let k=Math.min((W-l-r)/(x1-x0),(H-t-b)/(y1-y0)),ox=l+(W-l-r)/2-k*(x0+x1)/2,oy=t+(H-t-b)/2-k*(y0+y1)/2;
 const k0=512*2**p.z,pc=[X([p.x,p.y]),Y([p.x,p.y])];if(!(k>k0*.4))k=k0*.8,ox=W/2-k*(x0+x1)/2,oy=t+(H-t-b)/2-k*(y0+y1)/2;
 box.style.cssText+=";overflow:hidden;touch-action:none;cursor:grab;background:#e9ebec";
 const im=new Image();im.src="../maps/"+p.f;im.alt="Map of Halifax and Dartmouth";im.draggable=false;im.style.cssText="position:absolute;left:0;top:0;transform-origin:0 0;max-width:none;width:"+p.w+"px";box.append(im);
 const pins=[];const mk=(c,cls,h)=>{const e=document.createElement("div");e.className=cls;e.innerHTML=h;e.style.position="absolute";e.style.left=e.style.top=0;box.append(e);pins.push([e,X(c),Y(c),h==="Maya"?22:0])};
 if(m.route){mk(L[0],"pin",I("store"));mk(L.at(-1),"pin d",I("pin"))}if(m.hot)mk(m.hot,"pin hot",I("store"));Object.entries(m.dr).forEach(([n,c])=>mk(DR[n],"dm "+c,n));
 const cr=document.createElement("span");cr.textContent="© OpenStreetMap · OpenFreeMap";cr.style.cssText="position:absolute;right:6px;bottom:"+(typeof T==="undefined"?Math.max(4,b-34):4)+"px;font-size:10px;color:#5b6576;background:rgba(255,255,255,.7);padding:0 4px;border-radius:3px";box.append(cr);
 const draw=()=>{const q=k/k0;im.style.transform=`translate(${ox+k*pc[0]-p.w*q/2}px,${oy+k*pc[1]-p.h*q/2}px) scale(${q})`;pins.forEach(([e,x,y,d])=>e.style.transform=`translate(${ox+k*x+d}px,${oy+k*y}px) translate(-50%,-50%)`)};
 const zoom=(f,x,y)=>{const n=Math.min(k0*3,Math.max(k0*.7,k*f));ox=x-(x-ox)*n/k;oy=y-(y-oy)*n/k;k=n;draw()};
 const P=new Map();box.onpointerdown=e=>{P.set(e.pointerId,[e.clientX,e.clientY]);box.setPointerCapture(e.pointerId)};box.onpointerup=box.onpointercancel=e=>P.delete(e.pointerId);
 box.onpointermove=e=>{const a=P.get(e.pointerId);if(!a)return;const o=[...P.entries()].find(([i])=>i!==e.pointerId),B=box.getBoundingClientRect();
  if(o){const d=(u,v)=>Math.hypot(u[0]-v[0],u[1]-v[1]);zoom(d([e.clientX,e.clientY],o[1])/(d(a,o[1])||1),(e.clientX+o[1][0])/2-B.x,(e.clientY+o[1][1])/2-B.y)}else{ox+=e.clientX-a[0];oy+=e.clientY-a[1];draw()}P.set(e.pointerId,[e.clientX,e.clientY])};
 box.addEventListener("wheel",e=>{e.preventDefault();const B=box.getBoundingClientRect();zoom(2**(-e.deltaY/400),e.clientX-B.x,e.clientY-B.y)},{passive:false});
 draw();im.decode().catch(()=>{}).then(done)};
