"use strict";
/* Laptop mockups: same words and sample data as the phone and tablet, laid out for a desk. */
const BUSY={Priya:["P","2 jobs · delivering QFC266"],Sam:["S","1 job · delivering QFC270"],Ali:["A","1 job · going to Spring Kitchen"],You:["You","1 job · delivering QFC268"],Maya:["M","1 job · going to Shawarma House"]};
const SAY={unseen:{Ali:"Hasn't tapped Got it"},problem:{Sam:"Can't find the address",Priya:"1 job · going to Spring Kitchen"},quiet:{Sam:"1 job · delivering QFC261",Ali:"1 job · going to Harbour Kitchen"}};
const KM={Maya:"0.8 km",You:"1.6 km",Ali:"2.5 km",Sam:"2.7 km",Priya:"4.2 km"};
const crew=(id,dr,hot)=>{const n=Object.keys(dr),o=["Maya","You","Ali","Sam","Priya"].filter(x=>n.includes(x)),free=n.filter(x=>dr[x]==="free").length;
 const red=x=>dr[x]==="hot",off=[["Omar","Offline · last seen 4:40"],["Leah","Paused by you"],["Tom","Code sent, not joined yet"]];
 const rows=o.sort((a,b)=>(red(b)-red(a))||((dr[b]==="free")-(dr[a]==="free"))).map(x=>person(x,BUSY[x][0],dr[x]==="free"?"free":x==="You"?"me":"",dr[x]==="free"?"Free now":red(x)?`<b style="color:var(--rt)">${(SAY[id]||SAY.problem)[x]}</b>`:(SAY[id]||{})[x]||BUSY[x][1],hot?`<span class="s t2">${KM[x]}</span>`:"")).join("");
 const away=n.length?(n.includes("Priya")?off:[["You","Offline"],["Priya","Offline"],...off]):[["Maya","Offline"],["You","Offline"],["Ali","Offline"],["Sam","Offline"],["Priya","Offline"],...off];
 return `<header class="hd"><h1 class="g">Drivers</h1><span class="t2 s" style="padding-right:10px"><b style="color:${free?"var(--gt)":"inherit"}">${free} free</b> of ${n.length}</span></header><div class="in2">${rows}<p class="sec ${n.length?"sp":""}">Not on shift · ${away.length}</p>${away.map(([x,s])=>person(x,x==="You"?"You":x[0],x==="You"?"me":"",s,"")).join("")}</div>`};
/* Move the panel out of the map into its own column. */
const split=(h,rest)=>{const m=h.match(/<aside class="side">([^]*)<\/aside><\/main>/);const r=`<aside class="right">${m?m[1]:rest}</aside>`;return (m?h.replace(m[0],"</main>"+r):h.replace("</main>","</main>"+r)).replace(/<button class="pill"[^]*?<\/button>/,"")};
const PAD=[70,60,70,70];
for(const k of ["need","choose","details","given","quiet","unseen","problem","chat","nodrivers","ptime","cover"]){const [t,h,m,sel]=T[k];T[k]=[t,()=>split(h(),crew(k,m.dr,m.hot)),{...m,pad:m.route?[170,170,110,110]:PAD},sel]}
for(const k of ["driver1","code"]){const [t,h,m,sel]=T[k];T[k]=[t,()=>split(h(),""),{...m,pad:PAD},sel]}
for(const k of ["rests","accept","prices","jobs","team","company","areas"]){const h=T[k][1];T[k][1]=()=>h().replace(/<main class="main[^"]*"/,'<main class="main w1"')}
/* Money: everything on one page, paid from the row. */
const pay=(n,c,a)=>`<tr><td><b>${n}</b></td><td class="n">${c}</td><td class="n"><b>${a}</b></td><td class="n"><button class="mini" data-go="paid">Mark paid</button></td></tr>`;
const tbl=(who,amt,rows)=>`<table><thead><tr><th>${who}</th><th class="n">Deliveries</th><th class="n">${amt}</th><th></th></tr></thead><tbody>${rows.map(r=>pay(...r)).join("")}</tbody></table>`;
const moneyL=d=>`${rail("Money")}<main class="main w2"><div class="pane"><header class="hd"><h1>Money</h1></header><div class="bar3">${[["You keep this week","$57.00"],["Restaurants owe you","$255.50"],["You owe drivers","$198.50"]].map(([l,v])=>`<div class="box"><span class="s t2">${l}</span><br><b>${v}</b></div>`).join("")}</div><div class="two">${tbl("Restaurant","Owes you",[["Harbour Kitchen",17,"$112.50"],["Shawarma House",12,"$84.25"],["Spring Kitchen",9,"$58.75"]])}${tbl("Driver","You owe",[["You",12,"$85.25"],["Priya",9,"$41.50"],["Sam",7,"$32.25"],["Ali",6,"$24.00"],["Maya",4,"$15.50"]])}</div></div></main>${d||""}`;
T.money=["Money",()=>moneyL()];T.paid=["Mark as paid",()=>moneyL(dlg("paid"))];
/* Past deliveries: a real table you can search. */
const PAST=[["QFC263","Harbour Kitchen","Ali","7:04","$6.00","$2.50"],["QFC265","Shawarma House","Sam","7:02","$7.00","$2.00"],["QFC264","Harbour Kitchen","Priya","6:58","$5.00","$3.00"],["QFC261","Shawarma House","Sam","6:47","$5.00","$0.00"],["QFC262","Spring Kitchen",0,"6:41","$0.00","$0.00"],["QFC260","Spring Kitchen","Maya","6:32","$8.50","$4.00"],["QFC259","Harbour Kitchen","You","6:10","$6.00","$2.25"]],YEST=[["QFC258","Shawarma House","Priya","9:48","$5.00","$1.50"]];
const pastT=(open,sd)=>{const tr=r=>`<tr data-go="past1" class="${open===r[0]?"pk":""}"><td><b>${r[0]}</b></td><td>${r[1]}</td><td>${r[2]||'<span style="color:var(--rt)">Cancelled</span>'}</td><td class="n">${r[3]}</td><td class="n"><b>${r[4]}</b></td><td class="n cx">${r[5]}</td><td class="n cx">${r[2]?"$1.50":"$0.00"}</td></tr>`,day=d=>`<tr class="day"><td colspan="7">${d}</td></tr>`;
 return moreT(`<div class="pane ${sd?"tight":""}"><header class="hd"><h1>Past deliveries</h1></header><div class="tools"><span class="find">Order, restaurant or driver</span>${seg(["All","Problems"],0)}</div><table class="pt"><thead><tr><th>Order</th><th>Restaurant</th><th>Driver</th><th class="n">Time</th><th class="n">Price</th><th class="n cx">Tip</th><th class="n cx">You keep</th></tr></thead><tbody>${day("Today")}${PAST.map(tr).join("")}${day("Yesterday")}${YEST.map(tr).join("")}</tbody></table></div>`,sd?"":"w1")+(sd?`<aside class="right">${sd}</aside>`:"")};
T.pastl=["Past deliveries",()=>pastT(),0,"Past deliveries"];
T.past1=["Proof of delivery",()=>pastT("QFC265",swapBack(noBar(phone("past1")),"pastl")),0,"Past deliveries"];
T.timeline=["Timeline of an order",()=>pastT("QFC265",swapBack(noBar(phone("timeline")),"past1")),0,"Past deliveries"];
startWide();
