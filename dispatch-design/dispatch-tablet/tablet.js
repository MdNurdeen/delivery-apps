"use strict";
const phone=k=>S[k][1](),noBar=h=>h.replace(/<div class="stat[^]*?<\/div>/,""),noMap=h=>h.replace(/<div class="map[^]*?<\/div>/,"");
const inner=(k,c)=>phone(k).match(new RegExp(`<section class="${c}"[^>]*>([^]*)</section>`))[1].replace('<div class="handle"></div>',"");
const swapBack=(h,to)=>h.replace(/<button class="ib" data-go="[^"]*" aria-label="Back">[^]*?<\/button>/,"").replace("</header>",to?`<button class="ib" data-go="${to}" aria-label="Close">${I("x")}</button></header>`:"</header>");
const rail=on=>`<nav class="rail">${[["need","map","Live",/^(Live)$/.test(on)&&QUIET?0:1],["driver1","users","Drivers"],["money","money","Money"],["rests","menu","More",1]].map(([s,i,l,k])=>`<button class="${l===on?"on":""}" data-go="${s}">${I(i)}${l}${k?`<span class="new">${k}</span>`:""}</button>`).join("")}<button class="swd" data-go="driver"><span>${I("swap")}</span>Switch to driver</button></nav>`;
let QUIET=0;
const stat=t=>`<div class="ts"><span>${t}</span><span>${SIG}<svg width="26" height="12" viewBox="0 0 26 12"><rect x=".5" y=".5" width="22" height="11" rx="3.5" fill="none" stroke="currentColor" opacity=".5"/><rect x="2" y="2" width="16" height="8" rx="2"/></svg></span></div>`;
const side=h=>`<aside class="side">${h}</aside>`;
const dlg=(k)=>`<div class="dlg"><div>${inner(k,"panel")}</div></div>`;
const liveT=(t,k,free,o={})=>{QUIET=!!o.q;return `${stat(t)}${rail("Live")}<section class="col"><header class="hd"><h1 class="g">Live</h1><button class="auto">Autopilot<span class="sw ${o.auto?"on":""}"></span></button></header><div class="in2">${o.list||inner(k,"sheet")}</div></section><main class="main"><div class="map" id="map"></div><button class="pill" data-go="driver1"><span class="dot ${free[0]?"on":""}"></span>${free[0]} free<span class="t2" style="font-weight:500">of ${free[1]} drivers</span></button>${o.side?side(o.side):""}</main>${o.dlg||""}`};
const BOX=[[-63.612,44.632],[-63.545,44.686]],ALL={Maya:"free",Sam:"",Ali:"",Priya:"",You:"me"},pd=[80,60,70,70],ps=[80,60,60,450];
const N1=S.need[2],drvList=()=>noBar(phone("drivers")).match(/<div class="page"[^>]*>([^]*)<\/div><nav/)[1];
const drvT=(sd)=>`${stat("7:12")}${rail("Drivers")}<section class="col"><header class="hd"><h1 class="g">Drivers</h1><button class="btn add" data-go="code">${I("plus")}Add</button></header><div class="in2">${drvList()}</div></section><main class="main"><div class="map" id="map"></div>${side(sd)}</main>`;
const monT=(sd)=>`${stat("7:12")}${rail("Money")}<main class="main wide"><div class="pane"><header class="hd"><h1>Money</h1></header>${(()=>{const k=moneyBody.indexOf('<p class="sec tot"><span class="g">You owe'),a=moneyBody.indexOf('<p class="sec tot">');return `<div class="mon">${moneyBody.slice(0,a)}<div>${moneyBody.slice(a,k)}</div><div>${moneyBody.slice(k)}</div></div>`})()}</div></main>${sd||""}`;
const menu=()=>noBar(phone("more")).match(/<div class="page"[^>]*>([^]*)<\/div><nav/)[1].replace(/<button class="mr" data-go="driver"[^]*?<\/button>/,"");
const moreT=(body,cls="")=>`${stat("7:12")}${rail("More")}<section class="col"><header class="hd"><h1>Harbour Couriers</h1></header><div class="in2">${menu()}</div></section><main class="main ${cls}">${body}</main>`;
const pane=k=>`<div class="pane">${swapBack(noBar(phone(k)).replace(/<nav class="tabs">[^]*<\/nav>/,""))}</div>`;
const det=()=>swapBack(noMap(noBar(phone("details"))),"given");
const home=k=>`${stat("9:3"+(/su(\d)/.exec(k)||[0,0])[1])}<div class="home"><div class="${/driver/.test(k)?"phone":""}">${noBar(phone(k)).replace("from your phone","from one screen")}</div></div>`;
const busy=()=>inner("given","sheet")+J.p272+sec("Later",1,0,1)+job("QFC269","Harbour Kitchen","To Fairview","8:30","scheduled");
const RT={route:"ali",dr:{Ali:"",Sam:"",Priya:"",You:"me",Maya:""},pad:[130,110,90,480]};
const T={
need:["Live, a job needs a driver",()=>liveT("7:12","full",[1,5]),{dr:ALL,hot:N1.hot,fit:BOX,pad:pd},"QFC274"],
choose:["Choose a driver",()=>liveT("7:12","full",[1,5],{side:`<div class="panelin">${inner("choose","panel")}</div>`}),{dr:ALL,hot:N1.hot,fit:BOX,pad:ps},"QFC274"],
details:["An order opened",()=>liveT("7:14","given",[0,5],{q:1,list:busy(),side:det()}),RT,"QFC271"],
given:["Live, busy",()=>liveT("7:13","given",[0,5],{q:1,list:busy()}),{dr:{...ALL,Maya:""},fit:BOX,pad:pd}],
quiet:["Live, all quiet",()=>liveT("6:40","quiet",[1,3],{q:1,auto:1}),{dr:{Maya:"free",Sam:"",Ali:""},fit:BOX,pad:pd}],
unseen:["A driver hasn't seen the job",()=>liveT("7:12","unseen",[1,5]),{dr:{...ALL,Ali:"hot"},fit:BOX,pad:pd}],
problem:["A driver reports a problem",()=>liveT("7:22","problem",[1,5]),{dr:{...ALL,Sam:"hot"},fit:BOX,pad:pd}],
chat:["Messages with a driver",()=>liveT("7:24","problem",[1,5],{side:`<div class="cht">${swapBack(noBar(phone("chat")),"problem")}</div>`}),{dr:{...ALL,Sam:"hot"},fit:BOX,pad:ps}],
nodrivers:["No drivers on shift",()=>liveT("4:02","nodrivers",[0,0],{q:1}),{dr:{},fit:BOX,pad:pd}],
ptime:["Change pickup time",()=>liveT("7:14","given",[0,5],{q:1,list:busy(),side:det(),dlg:dlg("ptime")}),RT,"QFC271"],
cover:["Can't cover a job",()=>liveT("7:12","full",[1,5],{dlg:dlg("cover")}),{dr:ALL,hot:N1.hot,fit:BOX,pad:pd},"QFC274"],
driver1:["Drivers",()=>drvT(swapBack(noBar(phone("driver1")))),{dr:{...ALL,Priya:"pick"},fit:BOX,pad:ps},"Priya"],
code:["Add a driver",()=>drvT(swapBack(noBar(phone("code")),"driver1")),{dr:ALL,fit:BOX,pad:ps}],
money:["Money",()=>monT()],
paid:["Mark as paid",()=>monT(dlg("paid"))],
rests:["More: Restaurants",()=>moreT(pane("rests")),0,"Restaurants"],
accept:["Accept a restaurant",()=>moreT(pane("rests"))+`<div class="dlg"><div class="frm">${swapBack(noBar(phone("accept")),"rests")}</div></div>`,0,"Restaurants"],
past1:["More: Past deliveries",()=>moreT(pane("pastl")+side(swapBack(noBar(phone("past1")),"pastl"))),0,"Past deliveries"],
pastl:["More: Past deliveries, none opened",()=>moreT(pane("pastl")),0,"Past deliveries"],
timeline:["Timeline of an order",()=>moreT(pane("pastl")+side(swapBack(noBar(phone("timeline")),"past1"))),0,"Past deliveries"],
areas:["More: Service areas",()=>moreT(`<div class="map" id="map"></div><div class="own" style="top:14px;left:14px;right:14px;bottom:auto;padding:12px 14px;display:block"><div class="row"><span class="g"><b>Tap an area to deliver there</b><br><span class="t2">10 on · saves right away</span></span></div><p class="s b" style="margin:10px 0 6px">Or turn on everything within</p><div class="rad">${[3,5,10,15,25].map(k=>`<button>${k} km</button>`).join("")}</div></div>`),{...S.areas[2],pad:[180,20,20,20]},"Service areas"],
prices:["More: Prices and your cut",()=>moreT(pane("prices")),0,"Prices and your cut"],
jobs:["More: Giving out jobs",()=>moreT(pane("jobs")),0,"Giving out jobs"],
team:["More: Team",()=>moreT(pane("team")),0,"Team"],
company:["More: Company details",()=>moreT(pane("company")),0,"Company details"],
signin:["Sign in",()=>home("signin")],
...Object.fromEntries([1,2,3,4,5].map(n=>["su"+n,[S["su"+n][0],()=>home("su"+n),n===2?{...S.su2[2],pad:[150,170,10,10]}:0]])),
wait:["Waiting for approval",()=>home("wait")]
};
/* The Driver app opens at phone size, with its own way back. */
T.driver=["Driver app, with the switch back",()=>`<div class="home"><div class="phone"><iframe src="../dispatch-phone/screen.html#s=driver" title="Driver app" style="width:100%;height:100%;border:0"></iframe></div></div>`];
addEventListener("message",e=>{if(Q.get("s")==="driver"&&e.data&&e.data.s&&e.source===document.querySelector("iframe")?.contentWindow&&!/^driver/.test(e.data.s)){Q.set("s","need");toScreen(Q)}});
const AL={full:"need",drivers:"driver1",more:"rests",driveroff:"driver"};
if(!window.LAPTOP)startWide();
function startWide(){
 let id=Q.get("s")||"need";id=AL[id]||id;
 if(!T[id])id="need";
 const [t,h,m,sel]=T[id];document.title=t+" · Dispatch mockup";A.innerHTML=h();
 if(sel){const e=[...A.querySelectorAll(".col .job,.col .who,.col .mr")].find(b=>b.querySelector("b")?.textContent===sel);if(e)e.classList.add("sel")}
 document.addEventListener("click",e=>{const b=e.target.closest("[data-go]");if(b){Q.set("s",b.dataset.go);toScreen(Q)}});
 if(parent!==window)parent.postMessage({s:id},"*");
 if(m)mapUp(m);else done();
}
