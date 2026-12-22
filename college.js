/* Beat the line: college board engine (bowls.html and cfp.html).
   Data lives in a JSON file named by <body data-src="...">, refetched every 5 minutes so new lines show without a reload.
   Model (same as engine/college.txt, which precomputes the default numbers into the JSON):
   team rating R = rating - availability; margin = R_home - R_away + field + motivation + rest + your points,
   compressed by weather; blended W model / (1-W) market; integer margins, normal sd 15.5 scaled by total, no ties. */
(()=>{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const num=(v,d)=>{const n=parseFloat(v);return isFinite(n)?n:d};
const pct=x=>(x*100).toFixed(1)+'%';
const fl=x=>(x>0?'+':x<0?'−':'')+Math.abs(x).toFixed(1).replace(/\.0$/,'');
const ncdf=x=>{const t=1/(1+.2316419*Math.abs(x)),d=.3989423*Math.exp(-x*x/2),p=d*t*(.3193815+t*(-.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));return x>0?1-p:p};
const POUT={Out:1,Doubtful:.85,Questionable:.25};
const MOT={up:['Extra motivated (send-off, first bowl, rivalry)',.5],norm:['Normal',0],interim:['Interim coach or staff exodus',-.5],flat:['Flat spot or mass opt-outs',-1]};
const SRC=document.body.dataset.src,KEY='btl-cfb-'+SRC.replace(/\W/g,'');
let D=null,S={};
try{S=JSON.parse(localStorage.getItem(KEY)||'{}')||{}}catch(e){S={}}
S.g=S.g||{};
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}};
const P=()=>D.P;
const W=()=>S.w!=null?S.w/100:P().W;
const tn=k=>{const t=D.T[k];return t?t.n:k};
const tl=k=>{const t=D.T[k];return t?(t.seed?`No. ${t.seed} `:t.rk?`No. ${t.rk} `:'')+t.n:k};
const fs=(g,v)=>v===0?'Pick ’em':`${tn(v<0?g.h:g.a)} −${Math.abs(v)}`;

/* ---------- per-game state: market numbers always follow the data unless you typed your own ---------- */
function gs(g){let s=S.g[g.id];if(!s)s=S.g[g.id]={};
  s.io=s.io||{};s.ip=s.ip||{};s.cu=s.cu||[];s.wx=s.wx||{};
  if(!s.mktU)s.mkt=g.sp;if(!s.totU)s.tot=g.tot;
  if(!s.side)s.side=g.sp<=0?'h':'a';
  if(!s.lineU)s.line=s.side==='h'?s.mkt:-s.mkt;
  if(!s.tlU)s.tl=s.tot;
  if(s.odds==null)s.odds=-110;
  if(s.mh==null)s.mh=(D.T[g.h]||{}).mot||'norm';if(s.ma==null)s.ma=(D.T[g.a]||{}).mot||'norm';
  if(s.oh==null)s.oh=0;if(s.oa==null)s.oa=0;
  s.lv=s.lv||{on:false,hs:0,as:0,q:'1',c:'15:00'};
  return s}
const wxOf=(g,s)=>Object.assign({d:0,t:60,wd:0,pp:0,ty:'rain',c:''},g.w||{},s.wx);
const restOf=(g,s,k)=>num(s['r'+k],g['r'+k]??21);

function avail(g,s,k){let o=0,d=0;const t=D.T[k]||{};
  (t.out||[]).forEach((p,i)=>{const key=k+'|'+i,io=s.io[key],pts=num(s.ip[key],p[3]),w=io==='play'?0:io==='out'?1:(POUT[p[2]]??1);(p[4]==='d'?(d+=pts*w):(o+=pts*w))});
  s.cu.forEach(c=>{if(c.t===k){const v=num(c.p,0);c.s==='d'?d+=v:o+=v}});return{o,d,all:o+d}}

function model(g){const s=gs(g),H=D.T[g.h],A=D.T[g.a],ah=avail(g,s,g.h),aa=avail(g,s,g.a);
  const rate=H.r-A.r,inj=aa.all-ah.all,hfa=num(g.hfa,0);
  const w=wxOf(g,s);let adj=0;
  if(!w.d){const wd=num(w.wd,0),t=num(w.t,60),pp=clamp(num(w.pp,0),0,100)/100;
    if(wd>10)adj-=(wd-10)*.45;adj-=pp*(w.ty==='snow'?4:2.2);if(t<32)adj-=Math.min(1.5,(32-t)*.08)}
  const mkTot=num(s.tot,g.tot),adjTot=Math.max(25,mkTot+adj),comp=adjTot/mkTot;
  const mot=MOT[s.mh][1]-MOT[s.ma][1];
  const rest=clamp((Math.min(restOf(g,s,'h'),14)-Math.min(restOf(g,s,'a'),14))*.12,-1.2,1.2);
  const other=num(s.oh,0)-num(s.oa,0);
  const raw=rate+inj+hfa+mot+rest+other,mdl=raw*comp;
  const ttRaw=2*P().BASE+H.of-A.df+A.of-H.df-ah.o-aa.o+ah.d+aa.d-P().TB;
  const tt=ttRaw+adj;
  const mkt=-num(s.mkt,g.sp),wt=W();
  const mu=wt*mdl+(1-wt)*mkt,tmu=wt*tt+(1-wt)*mkTot;
  const sd=clamp(P().SDM*Math.sqrt(adjTot/52),12,19);
  return{rate,inj,hfa,mot,rest,other,wxe:mdl-raw,mdl,mkt,mu,tt,tmu,sd,adj,adjTot,mkTot,ah,aa}}
function dist(mu,sd){const N=90;let a=mu,p=[];
  for(let k=0;k<3;k++){p=[];let sm=0;for(let m=-N;m<=N;m++){const v=m===0?0:Math.exp(-((m-a)**2)/(2*sd*sd));p.push(v);sm+=v}
    let mean=0;for(let i=0;i<p.length;i++){p[i]/=sm;mean+=p[i]*(i-N)}a+=mu-mean}
  return p.map((v,i)=>[i-N,v])}
function clockSecs(c){const m=String(c||'').trim().match(/^(\d{1,2})(?::(\d{1,2}))?$/);return m?clamp(+m[1]*60+(+(m[2]||0)),0,900):900}
function outcome(g,M){const L=gs(g).lv;if(!L.on)return dist(M.mu,M.sd);
  const diff=num(L.hs,0)-num(L.as,0),q=+L.q,cs=clockSecs(L.c),rem=q>=5?cs*.6:(4-q)*900+cs,f=rem/3600;
  if(f<=0)return[[diff,1]];return dist(M.mu*f,Math.max(M.sd*Math.sqrt(f),1.2)).map(([m,p])=>[m+diff,p])}
function liveTot(g,M){const L=gs(g).lv;if(!L.on)return{mu:M.tmu,sd:P().SDT};const q=+L.q,cs=clockSecs(L.c),f=Math.max(0,(q>=5?cs*.6:(4-q)*900+cs)/3600);
  return{mu:num(L.hs,0)+num(L.as,0)+M.tmu*f,sd:Math.max(P().SDT*Math.sqrt(f),1)}}
const cover=(o,side,L)=>{let c=0,pu=0;for(const[m,p]of o){const x=(side==='h'?m:-m)+L;if(Math.abs(x)<1e-9)pu+=p;else if(x>0)c+=p}return{c,pu,l:Math.max(0,1-c-pu)}};
const dec=o=>o>=100?1+o/100:o<=-100?1+100/Math.abs(o):1.909;
const winP=(o,k)=>o.reduce((a,[m,p])=>a+(m>0?p:0),0)*(k==='h'?1:0)+o.reduce((a,[m,p])=>a+(m<0?p:0),0)*(k==='a'?1:0);

/* ---------- board rows (default state of every game, recomputed live with your edits) ---------- */
const live=g=>Date.now()<Date.parse(g.ko)+4*36e5&&!g.final;
function rowsOf(g){const M=model(g),s=gs(g),o=dist(M.mu,M.sd),L=num(s.mkt,g.sp),r=cover(o,'h',L),ph=r.c/(r.c+r.l||1);
  const T=num(s.tot,g.tot),po=1-ncdf((T-M.tmu)/P().SDT);
  const sideH=ph>=.5,line=sideH?L:-L;
  return[{g,mk:'Spread',pick:`${tn(sideH?g.h:g.a)} ${line>0?'+':''}${line===0?'pk':line}`,team:sideH?g.h:g.a,line,p:Math.max(ph,1-ph),gap:Math.abs(M.mdl+L),M},
    {g,mk:'Total',pick:`${po>=.5?'Over':'Under'} ${T}`,over:po>=.5,line:T,p:Math.max(po,1-po),gap:Math.abs(M.tt-T),M}]}
const allRows=()=>D.games.filter(live).flatMap(rowsOf);

let PK;try{PK=new Set(JSON.parse(localStorage.getItem(KEY+'-pk')||'null')||['Spread','Total'])}catch(e){PK=new Set(['Spread','Total'])}
let SORT='lean',PX=new Set(),OPEN=null;
const realP=r=>.5+(r.p-.5)/2;

function explain(r){const g=r.g,M=r.M,o={};
  if(r.mk==='Spread'){const L=r.line,need=L>0?Math.ceil(L)-1:Math.floor(-L)+1,t=tn(r.team);
    o.bet=`${t} ${L>0?'+':''}${L===0?'pk':L}`;
    o.plain=L>0?(need>0?`Wins if ${t} win or lose by ${need} or fewer.`:`Wins if ${t} win.`):L===0?`Wins if ${t} win.`:`Wins if ${t} win by ${need} or more.`;
    o.num=`Our ratings make it ${M.mdl>=0?tn(g.h):tn(g.a)} by ${Math.abs(M.mdl).toFixed(1)}; blended with the line, ${M.mu>=0?tn(g.h):tn(g.a)} by ${Math.abs(M.mu).toFixed(1)}. Cover chance ${pct(r.p)}.`;
    o.why=`Rating gap ${fl(M.rate)}, availability ${fl(M.inj)}${M.hfa?`, field ${fl(M.hfa)}`:''}${M.mot?`, motivation ${fl(M.mot)}`:''}${Math.abs(M.wxe)>=.1?`, weather ${fl(M.wxe)}`:''} (home view).`;
  }else{o.bet=`${r.over?'Over':'Under'} ${r.line} (${tn(g.a)} vs ${tn(g.h)})`;
    o.plain=r.over?`Wins if they combine for ${Math.floor(r.line)+1} or more.`:`Wins if they combine for ${Math.ceil(r.line)-1} or fewer.`;
    o.num=`Ratings project ${M.tt.toFixed(1)} points; blended ${M.tmu.toFixed(1)}. ${r.over?'Over':'Under'} chance ${pct(r.p)}.`;
    o.why=`Each offense against the other defense, minus absences${Math.abs(M.adj)>=.1?`; weather ${fl(M.adj)} points (${wxOf(g,gs(g)).c})`:''}.`}
  const w=[];const n=[D.T[g.h].qb,D.T[g.a].qb].filter(Boolean);
  if(r.mk==='Spread'&&r.gap>=7)w.push('A gap this big usually means the market knows something about opt-outs or depth charts that the ratings miss.');
  if(r.mk==='Total')w.push('Totals are the shakiest part of this model.');
  w.push('College model is not backtested.');o.warn=w.join(' ');
  o.conf=r.p>=P().MIN/100?['c3','Pick']:r.p>=.53?['c2','Lean']:['c1','Coin flip'];return o}

/* ---------- drawing ---------- */
function drawTop(rows){
  $('pkChips').innerHTML=[['Spread','Spreads'],['Total','Over/unders']].map(([k,l])=>`<button data-pk="${k}" aria-pressed="${PK.has(k)}">${l} <small style="opacity:.7">${rows.filter(r=>r.mk===k).length}</small></button>`).join('');
  const top=rows.filter(r=>PK.has(r.mk)).sort((a,b)=>b.p-a.p).slice(0,10);
  $('pk10').innerHTML=top.length?top.map((r,i)=>{const x=explain(r),ko=new Date(r.g.ko);return `<div class="p10"><span class="rk">${i+1}</span><div><div class="t"><span class="conf ${x.conf[0]}">${x.conf[1]}</span>${esc(x.bet)}</div><div class="ctx">${esc(r.g.lab)} · <b style="color:var(--ink)">${esc(ko.toLocaleString([], {weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}</b> · ${r.mk}</div></div><div class="g">${pct(r.p)}<small>chance</small><small style="margin-top:3px">${r.gap.toFixed(1)} pt gap</small></div><div class="plain">${esc(x.plain)}</div><dl><dt>Our number</dt><dd>${esc(x.num)}</dd><dt>Why</dt><dd>${esc(x.why)}</dd><dt>Watch out</dt><dd class="warn">${esc(x.warn)}</dd></dl></div>`}).join(''):'<p class="empty">Pick at least one bet type.</p>';
  return top}
function drawParlay(top){const box=$('parBox');if(!top.length){box.innerHTML='<p class="pnote">No legs yet.</p>';return}
  const id=r=>r.g.id+r.mk,on=top.filter(r=>!PX.has(id(r))),pm=on.reduce((a,r)=>a*r.p,1),pr=on.reduce((a,r)=>a*realP(r),1),d=Math.pow(1+100/110,on.length);
  const same=on.length-new Set(on.map(r=>r.g.id)).size,one=p=>p>0?`1 in ${Math.round(1/p).toLocaleString()}`:'–',pc=p=>p>=.01?(p*100).toFixed(1)+'%':(p*100).toFixed(2)+'%';
  box.innerHTML=`<div class="pbig"><div><small>Model's chance it hits</small><b>${pc(pm)}</b><span>${one(pm)}</span></div><div><small>Realistic chance</small><b>${pc(pr)}</b><span>${one(pr)}, each leg pulled halfway back to 50%</span></div><div><small>Payout at −110 a leg</small><b>+${Math.round((d-1)*100).toLocaleString()}</b><span>$10 returns $${(10*d).toFixed(0)} · ${on.length} legs</span></div></div>`+
  top.map(r=>{const off=PX.has(id(r));return `<label class="leg${off?' off':''}"><input type="checkbox" data-leg="${esc(id(r))}" ${off?'':'checked'}><div><div class="lt">${esc(explain(r).bet)}</div><div class="ls">${esc(r.g.lab)} · ${r.mk}</div></div><div class="lp"><b>${Math.round(r.p*100)}%</b>realistic ${Math.round(realP(r)*100)}%</div></label>`}).join('')+
  `<p class="pnote"><b>How to read this.</b> The college model has no tested track record, so the realistic chance pulls each leg halfway back toward a coin flip. ${same?`<b>${same} leg${same>1?'s share':' shares'} a game with another leg</b>, so those tend to win or lose together. `:''}Long parlays are long shots by design.</p>`}
function drawSure(){const c=[];D.games.filter(g=>live(g)&&Date.parse(g.ko)>Date.now()).forEach(g=>{const M=model(g),o=dist(M.mu,M.sd),ph=winP(o,'h'),fav=ph>=.5?'h':'a',p=Math.max(ph,1-ph);
    const pm=winP(dist(M.mkt,M.sd),fav);c.push({g,p,pm,fav:fav==='h'?g.h:g.a,dog:fav==='h'?g.a:g.h,M})});
  const top=c.filter(x=>x.p>.5).sort((a,b)=>b.p-a.p).slice(0,3),ml=p=>p>=.5?`−${Math.round(p/(1-p)*100)}`:`+${Math.round((1-p)/p*100)}`;
  $('sureList').innerHTML=top.length?top.map((x,i)=>`<div class="sc"><div class="sch"><span class="n">${i+1}</span><div><h3>${esc(tn(x.fav))} beat ${esc(tn(x.dog))}</h3><span class="k">${esc(x.g.lab)} · ${esc(new Date(x.g.ko).toLocaleString([], {weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))} · moneyline, fair price about ${ml(x.p)}</span></div><div class="p"><b>${Math.round(x.p*100)}%</b><span>chance</span></div></div><dl><dt>The numbers</dt><dd>The line alone implies ${Math.round(x.pm*100)}%; blended with our ratings, ${Math.round(x.p*100)}%.</dd>${x.g.story?`<dt>Why</dt><dd>${esc(x.g.story)}</dd>`:''}<dt>What could go wrong</dt><dd class="warn">Roughly ${Math.round((1-x.p)*10)} times in 10 this loses outright. Bowl rosters change late with opt-outs.</dd><dt>What it pays</dt><dd>At a fair price $100 wins about $${Math.round(100*(1-x.p)/x.p)}; books pay a little less.</dd></dl></div>`).join(''):'<p class="empty">No games left to rank.</p>'}

const KEYS=[3,7];
const crossKey=(o,n)=>o!==n&&KEYS.some(k=>Math.min(Math.abs(o),Math.abs(n))<=k&&Math.max(Math.abs(o),Math.abs(n))>=k&&Math.sign(o||n)===Math.sign(n||o));
function mvInfo(g){if(g.so==null)return null;const M=model(g),ds=g.sp-g.so,dt=g.tot-g.to,hp=M.mdl,tp=M.tt;
  const dir=ds?(Math.abs(hp+g.sp)<Math.abs(hp+g.so)?'to':Math.abs(hp+g.sp)>Math.abs(hp+g.so)?'aw':null):null;
  const tdir=dt?(Math.abs(tp-g.tot)<Math.abs(tp-g.to)?'to':Math.abs(tp-g.tot)>Math.abs(tp-g.to)?'aw':null):null;
  const flip=Math.sign(g.so)!==Math.sign(g.sp)&&g.so&&g.sp,key=crossKey(g.so,g.sp)||flip;
  return{ds,dt,dir,tdir,key,flip,score:Math.abs(ds)*(key?2:1)+Math.abs(dt)*.4}}
function mvHTML(g,inner){const x=mvInfo(g);if(!x)return '';
  const tags=(x.dir?`<span class="tg ${x.dir}">Spread moved ${x.dir==='to'?'toward':'away from'} our ratings</span>`:'')+(x.tdir?`<span class="tg ${x.tdir}">Total moved ${x.tdir==='to'?'toward':'away from'} our ratings</span>`:'')+(x.key?`<span class="tg key">${x.flip?'Flipped favorite':'Crossed a key number'}</span>`:'');
  return `${inner?'':'<div class="mv">'}<div class="ml"><span><small>Spread</small>${esc(fs(g,g.so))}${x.ds?` → ${esc(fs(g,g.sp))}`:' (no change)'}</span><span><small>Total</small>${g.to}${x.dt?` → ${g.tot}`:' (no change)'}</span></div>${tags?`<div>${tags}</div>`:''}${g.read?`<p>${esc(g.read)}</p>`:''}${g.bets?`<p class="bets">Betting: ${esc(g.bets)}</p>`:''}${inner?'':'</div>'}`}
function drawSwings(){const ks=D.games.filter(live).map(g=>[g,mvInfo(g)]).filter(([,x])=>x&&x.score>0).sort((a,b)=>b[1].score-a[1].score).slice(0,6);
  $('swList').innerHTML=ks.length?ks.map(([g])=>`<div class="swi"><h3>${esc(tn(g.a))} vs ${esc(tn(g.h))} <small>${esc(g.lab)}</small></h3>${mvHTML(g,true)}</div>`).join(''):'<p class="empty">No line moves yet.</p>'}

function card(g){const rs=rowsOf(g),M=rs[0].M,H=D.T[g.h],A=D.T[g.a],s=gs(g),ko=new Date(g.ko).toLocaleString([], {weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const cmp=[['Record',H.rec,A.rec,0],['Rating (pts vs. average team)',H.r.toFixed(1),A.r.toFixed(1),1],['Offense (pts vs. avg)',H.of.toFixed(1),A.of.toFixed(1),1],['Defense (pts saved vs. avg)',H.df.toFixed(1),A.df.toFixed(1),1],['Availability (pts)',(-M.ah.all).toFixed(1),(-M.aa.all).toFixed(1),1],['Days since last game',restOf(g,s,'h'),restOf(g,s,'a'),0]];
  const best=r=>{if(!r[3])return[0,0];const a=+r[1],b=+r[2];return a===b?[0,0]:a>b?[1,0]:[0,1]};
  const outL=(k,t)=>`<div><h4>${esc(t.n)}${t.qb?`<small> · QB: ${esc(t.qb)}</small>`:''}</h4><ul>${(t.out||[]).map(p=>`<li class="${p[2]==='Out'?'out':''}">${esc(p[0])}: ${esc(p[1])} <small>(${esc(p[2])}, ${p[3]} pts)</small></li>`).join('')||'<li>No absences reported.</li>'}${t.coach?`<li class="co">${esc(t.coach)}</li>`:''}</ul></div>`;
  const pk=rs.map(r=>`<div class="gr"><div><div class="pk"><span class="mk">${r.mk}</span>${esc(r.pick)}${r.p>=P().MIN/100?' <span class="pick">Pick</span>':''}</div><div class="sub">${r.mk==='Spread'?`ratings ${esc(M.mdl>=0?tn(g.h):tn(g.a))} by ${Math.abs(M.mdl).toFixed(1)} · blended ${esc(M.mu>=0?tn(g.h):tn(g.a))} by ${Math.abs(M.mu).toFixed(1)}`:`ratings ${M.tt.toFixed(1)} · blended ${M.tmu.toFixed(1)}`} · gap ${r.gap.toFixed(1)}</div></div><div class="v">${pct(r.p)}</div><div class="bar"><i style="width:${Math.min(100,(r.p-.5)*400)}%"></i></div></div>`).join('');
  const w=wxOf(g,s);
  return `<div class="gc" data-game="${esc(g.id)}"><div class="gh"><div><div class="bw">${esc(g.lab)}</div><h3>${esc(tl(g.a))} vs. ${esc(tl(g.h))}</h3><span class="k">${esc(ko)} · ${esc(g.tv||'')} · ${esc(g.v||'')}${g.next?' · winner plays '+esc(g.next):''}</span><span class="k" style="display:block">Line ${esc(fs(g,num(s.mkt,g.sp)))} · total ${num(s.tot,g.tot)} · ${esc(w.c||'')}</span></div><div class="top"><b>${pct(Math.max(rs[0].p,rs[1].p))}</b>strongest lean</div></div>${g.story?`<p class="gs">${esc(g.story)}</p>`:''}${mvHTML(g)}${pk}
  <details class="more"><summary>Ratings, absences and coaching news</summary><table class="cmp"><thead><tr><th></th><th>${esc(H.n)}</th><th>${esc(A.n)}</th></tr></thead><tbody>${cmp.map(r=>{const b=best(r);return `<tr><td>${r[0]}</td><td class="${b[0]?'best':''}">${esc(r[1])}</td><td class="${b[1]?'best':''}">${esc(r[2])}</td></tr>`}).join('')}</tbody></table><div class="pl">${outL(g.h,H)}${outL(g.a,A)}</div></details>
  <div class="gf"><span>Cover chance, total, lineup, weather, rest and live score</span><button data-open="${esc(g.id)}">${OPEN===g.id?'Hide calculator':'Open calculator'}</button></div></div>`}
function drawGames(){$('sortChips').innerHTML=[['lean','Strongest lean'],['picks','Picks only'],['gap','Biggest gap'],['date','Date']].map(([k,l])=>`<button data-sort="${k}" aria-pressed="${SORT===k}">${l}</button>`).join('');
  let G=D.games.filter(live).map(g=>({g,rs:rowsOf(g)}));const st=x=>Math.max(x.rs[0].p,x.rs[1].p);
  if(SORT==='picks')G=G.filter(x=>st(x)>=P().MIN/100);
  G.sort(SORT==='date'?(a,b)=>a.g.ko.localeCompare(b.g.ko):SORT==='gap'?(a,b)=>b.rs[0].gap-a.rs[0].gap:(a,b)=>st(b)-st(a));
  const det=$('detail');det.hidden=true;document.body.appendChild(det);
  $('gList').innerHTML=G.map(x=>card(x.g)).join('')||'<p class="empty">No games left on this board. Finished games are in the track record below.</p>';
  if(OPEN){const c=document.querySelector(`.gc[data-game="${CSS.escape(OPEN)}"]`);if(c){c.after(det);det.hidden=false;fill()}else OPEN=null}}

/* ---------- calculator (same layout as the NFL page) ---------- */
const cur=()=>D.games.find(g=>g.id===OPEN);
function fill(){const g=cur();if(!g)return;const s=gs(g),w=wxOf(g,s);
  $('dTitle').textContent=`${tn(g.a)} (${D.T[g.a].rec}) vs. ${tn(g.h)} (${D.T[g.h].rec})`;
  $('sides').innerHTML=['a','h'].map(k=>`<button data-side="${k}" aria-pressed="${s.side===k}">${esc(tn(k==='h'?g.h:g.a))}</button>`).join('');
  $('line').value=s.line;$('odds').value=s.odds;$('mkt').value=s.mkt;$('mtot').value=s.tot;$('tl').value=s.tl;$('wt').value=Math.round(W()*100);
  $('dome').checked=!!w.d;$('wtemp').value=w.t;$('wwind').value=w.wd;$('wpp').value=w.pp;$('wtype').value=w.ty;
  $('mot').innerHTML=[[g.a,'ma'],[g.h,'mh']].map(([k,f])=>`<div style="margin-bottom:10px"><label for="m${f}">${esc(tn(k))}</label><select id="m${f}" data-mot="${f}">${Object.entries(MOT).map(([v,a])=>`<option value="${v}"${s[f]===v?' selected':''}>${a[0]} (${fl(a[1])||'0'})</option>`).join('')}</select></div>`).join('');
  $('restBox').innerHTML=[[g.a,'ra','oa'],[g.h,'rh','oh']].map(([k,r,o])=>`<div><label for="${r}">${esc(tn(k))} days since last game</label><input id="${r}" data-n="${r}" type="number" min="3" max="60" value="${restOf(g,s,r.slice(1))}"></div><div><label for="${o}">${esc(tn(k))} other pts</label><input id="${o}" data-n="${o}" type="number" step="0.5" value="${s[o]}"></div>`).join('');
  $('fieldNote').textContent=num(g.hfa,0)?`${tn(g.h)} get ${g.hfa} points of field edge: ${g.hfaw||'home crowd'}.`:'Neutral field: no home edge.';
  const L=s.lv;$('lon').checked=L.on;$('lhs').value=L.hs;$('las').value=L.as;$('lq').value=L.q;$('lclk').value=L.c;$('lhsL').textContent=tn(g.h)+' score';$('lasL').textContent=tn(g.a)+' score';
  teams();calc()}
function teams(){const g=cur(),s=gs(g);
  $('teams').innerHTML=[g.a,g.h].map(k=>{const t=D.T[k],list=t.out||[];
    const rows=list.map((p,i)=>{const key=k+'|'+i,o=s.io[key]||'auto';return `<div class="pl2"><div class="nm">${esc(p[0])}<span class="tag ${p[2]}">${p[2]}</span><small>${esc(p[1])} · ${p[4]==='d'?'defense':'offense'}</small></div><div class="ctrls"><span class="seg" role="group" aria-label="${esc(p[0])} status">${['auto','play','out'].map(v=>`<button data-io="${esc(key)}" data-v="${v}" aria-pressed="${o===v}">${v==='auto'?'Auto':v==='play'?'Plays':'Out'}</button>`).join('')}</span><input class="pts" type="number" step="0.1" min="0" aria-label="Points ${esc(p[0])} is worth" data-ip="${esc(key)}" value="${num(s.ip[key],p[3])}"></div></div>`}).join('');
    const cu=s.cu.map((c,i)=>c.t===k?`<div class="pl2"><div class="nm">${esc(c.n)}<span class="tag Out">Added</span><small>Your entry · ${c.s==='d'?'defense':'offense'}</small></div><div class="ctrls"><input class="pts" type="number" step="0.1" aria-label="Points" data-cu="${i}" value="${num(c.p,0)}"><button data-rm="${i}" aria-label="Remove ${esc(c.n)}">Remove</button></div></div>`:'').join('');
    return `<div><h3>${esc(t.n)}</h3>${t.qb?`<p class="note" style="margin:0 0 6px">QB: ${esc(t.qb)}</p>`:''}${rows||cu?rows+cu:'<div class="empty">No absences reported.</div>'}<div class="add"><input id="an${esc(k)}" placeholder="Add an absence (name)" aria-label="Player name"><select id="as${esc(k)}" aria-label="Side"><option value="o">Offense</option><option value="d">Defense</option></select><input id="ap${esc(k)}" type="number" step="0.5" value="1" aria-label="Points"><button data-add="${esc(k)}">Add</button></div></div>`}).join('')}
function calc(){const g=cur();if(!g)return;const s=gs(g),M=model(g),o=outcome(g,M);
  const L=num(s.line,0),r=cover(o,s.side,L),me=s.side==='h'?g.h:g.a,them=s.side==='h'?g.a:g.h;
  $('pc').textContent=pct(r.c);$('pcText').textContent=`chance ${tn(me)} cover ${L>0?'+':''}${L}`;
  $('splits').innerHTML=`<i style="width:${r.c*100}%;background:var(--acc)"></i><i style="width:${r.pu*100}%;background:#f3d36b"></i><i style="width:${r.l*100}%;background:rgba(255,255,255,.35)"></i>`;
  $('pushText').textContent=`Push ${pct(r.pu)} · ${tn(them)} cover ${pct(r.l)} · ${tn(me)} win outright ${pct(winP(o,s.side))}`;
  const d=dec(num(s.odds,-110)),be=1/d,dc=r.c+r.l>0?r.c/(r.c+r.l):0,ev=r.c*(d-1)-r.l;
  let fair=L,best=9;for(let x=-40;x<=40;x+=.5){const q=cover(o,s.side,x),v=q.c/(q.c+q.l||1);if(Math.abs(v-.5)<best){best=Math.abs(v-.5);fair=x}}
  const mk=s.side==='h'?num(s.mkt,g.sp):-num(s.mkt,g.sp);
  $('kv').innerHTML=`<dt>Win rate needed at ${s.odds>0?'+':''}${s.odds}</dt><dd>${pct(be)}</dd><dt>Win rate on decided bets</dt><dd class="${dc>=be?'edge-pos':'edge-neg'}">${pct(dc)}</dd><dt>Expected return per $100</dt><dd class="${ev>=0?'edge-pos':'edge-neg'}">${ev>=0?'+':'−'}$${Math.abs(ev*100).toFixed(2)}</dd><dt>Fair line for ${esc(tn(me))}</dt><dd>${fair>0?'+':''}${fair}</dd><dt>Market line for ${esc(tn(me))}</dt><dd>${mk>0?'+':''}${mk}</dd>`;
  const lt=liveTot(g,M),TL=num(s.tl,g.tot),po=1-ncdf((TL-lt.mu)/lt.sd);
  $('tpc').innerHTML=`<b>${pct(po)}</b> over ${TL} · <b>${pct(1-po)}</b> under · projected ${lt.mu.toFixed(1)} points (ratings ${M.tt.toFixed(1)}, market ${M.mkTot})`;
  draw(o,s,mk);bars(M);proj(M,o);wxNote(M);liveOut(o);save()}
function bars(M){const g=cur(),rows=[['Team ratings',M.rate],['Field',M.hfa],["Who's out",M.inj],['Weather',M.wxe],['Motivation',M.mot],['Rest',M.rest],['Your adjustments',M.other]];
  const mx=Math.max(6,...rows.map(r=>Math.abs(r[1])),Math.abs(M.mdl),Math.abs(M.mkt));
  const bar=(l,v,c,cls)=>`<div class="bar2 ${cls||''}"><span>${l}</span><div class="track"><i style="${v>=0?'left:50%':'right:50%'};width:${Math.abs(v)/mx*50}%;background:${c}"></i></div><span class="v">${fl(v)||'0'}</span></div>`;
  $('bars').innerHTML=rows.map(r=>bar(r[0],r[1],'var(--field)')).join('')+bar('Ratings margin',M.mdl,'var(--acc)','tot')+bar('Market margin',M.mkt,'var(--mute)','tot');
  $('axL').textContent='← '+tn(g.a);$('axR').textContent=tn(g.h)+' →';$('wtv').textContent=Math.round(W()*100)+'% ratings'}
function proj(M,o){const g=cur(),mean=o.reduce((a,[m,p])=>a+m*p,0),say=x=>Math.abs(x)<.05?'Even':(x>0?tn(g.h):tn(g.a))+' by '+Math.abs(x).toFixed(1);
  $('proj').innerHTML=`<div><small>Ratings</small><b>${say(M.mdl)}</b></div><div><small>Market</small><b>${say(M.mkt)}</b></div><div><small>Blended${gs(g).lv.on?', with live score':''}</small><b>${say(mean)}</b></div><div><small>Typical miss</small><b>±${M.sd.toFixed(1)}</b></div>`}
function wxNote(M){const g=cur(),w=wxOf(g,gs(g));$('wxNote').textContent=w.d?'Indoors: weather has no effect.':`${(g.w&&g.w.c)||'No forecast'}. Expected scoring ${M.adj<-.05?'drops '+(-M.adj).toFixed(1)+' points':'is unaffected'} (total ${M.adjTot.toFixed(1)} vs. ${M.mkTot}); lower scoring also narrows margins.`}
function liveOut(o){const s=gs(cur()),t=$('liveOut');if(!s.lv.on){t.textContent='';return}t.textContent=`${tn(cur().h)} win chance from here: ${pct(winP(o,'h'))}`}
let lastO=null,lastS=null,lastMk=0;
function draw(o,s,mk){lastO=o;lastS=s;lastMk=mk;const svg=$('chart'),Wd=svg.clientWidth||600,H=240,pl=40,pr=14,pt=14,pb=34;
  const c0=Math.round(mk),xs=[];for(let x=c0-14;x<=c0+14;x+=.5)xs.push(x);const ys=xs.map(x=>cover(o,s.side,x).c);
  const X=x=>pl+(x-xs[0])/(xs[xs.length-1]-xs[0])*(Wd-pl-pr),Y=y=>pt+(1-y)*(H-pt-pb);let h='';
  [0,.25,.5,.75,1].forEach(v=>{h+=`<line x1="${pl}" x2="${Wd-pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pl-6}" y="${Y(v)+4}" text-anchor="end">${v*100}%</text>`});
  const step=Wd<420?7:Wd<700?4:2;for(let x=c0-14;x<=c0+14;x+=step)h+=`<text x="${X(x)}" y="${H-14}" text-anchor="middle">${x>0?'+':''}${x}</text>`;
  h+=`<path d="${xs.map((x,i)=>(i?'L':'M')+X(x).toFixed(1)+' '+Y(ys[i]).toFixed(1)).join('')}" fill="none" stroke="var(--field)" stroke-width="3"/>`;
  const ln=num(s.line,0);if(ln>=xs[0]&&ln<=xs[xs.length-1]){const yy=cover(o,s.side,ln).c,right=X(ln)<Wd-120;h+=`<line x1="${X(ln)}" x2="${X(ln)}" y1="${pt}" y2="${H-pb}" stroke="var(--acc)" stroke-width="2"/><circle cx="${X(ln)}" cy="${Y(yy)}" r="6" fill="var(--acc)"/><text x="${X(ln)+(right?8:-8)}" y="${pt+12}" text-anchor="${right?'start':'end'}" style="fill:var(--acc2);font-weight:600">Your line ${ln>0?'+':''}${ln}</text>`}
  h+=`<line x1="${X(mk)}" x2="${X(mk)}" y1="${pt+20}" y2="${H-pb}" stroke="var(--mute)" stroke-dasharray="3 3"/><text x="${X(mk)}" y="${H-2}" text-anchor="middle" style="font-weight:600">market</text>`;
  svg.setAttribute('viewBox',`0 0 ${Wd} ${H}`);svg.innerHTML=h;$('chTitle').textContent=`${tn(s.side==='h'?cur().h:cur().a)} cover chance at every line`}
new ResizeObserver(()=>{if(lastO&&OPEN)draw(lastO,lastS,lastMk)}).observe(document.getElementById('chart'));

/* ---------- track record ---------- */
function record(){const rows=D.done||[],t={l:[0,0,0],o:[0,0,0]},ix={W:0,L:1,P:2};
  const G=rows.map(r=>{const m=r.sh-r.sa,c=m+r.sp,pickH=r.pcov>=50,ls=c===0?'P':((c>0)===pickH?'W':'L'),tp=r.sh+r.sa,ov=r.pover>=50,os=tp===r.tot?'P':((tp>r.tot)===ov?'W':'L');
    const v=pickH?r.sp:-r.sp;t.l[ix[ls]]++;t.o[ix[os]]++;return{r,ls,os,lp:(pickH?r.hn:r.an)+' '+(v===0?'pk':v>0?'+'+v:v),op:(ov?'Over ':'Under ')+r.tot,tp}});
  const c=[0,1,2].map(i=>t.l[i]+t.o[i]),pc=a=>a[0]+a[1]?(100*a[0]/(a[0]+a[1])).toFixed(1)+'%':'–',wl=a=>a[0]+'-'+a[1]+(a[2]?'-'+a[2]:'');
  $('rec').innerHTML=[['Against the line',t.l],['Over/under',t.o],['Total (line + over/under)',c]].map(([n,a])=>`<div><small>${n}</small><b>${pc(a)}</b><span>${wl(a)}${a[2]?' (pushes not counted)':''}</span></div>`).join('');
  const sym={W:'Win',L:'Loss',P:'Push'};
  $('rtb').innerHTML=G.length?G.sort((a,b)=>b.r.ko.localeCompare(a.r.ko)).map(x=>`<tr><td>${esc(x.r.an)} vs. ${esc(x.r.hn)}<small>${esc(x.r.lab)}</small></td><td>${esc(x.r.an)} ${x.r.sa}, ${esc(x.r.hn)} ${x.r.sh}<small>Total ${x.tp}</small></td><td><span class="${x.ls.toLowerCase()}">${sym[x.ls]}</span> ${esc(x.lp)}<small>${Math.max(x.r.pcov,100-x.r.pcov).toFixed(1)}% lean</small></td><td><span class="${x.os.toLowerCase()}">${sym[x.os]}</span> ${esc(x.op)}<small>${Math.max(x.r.pover,100-x.r.pover).toFixed(1)}% lean${x.r.tt!=null?', ratings '+(+x.r.tt).toFixed(1):''}</small></td></tr>`).join(''):'<tr><td colspan="4">No games finished yet.</td></tr>'}
function extras(){const el=$('extra');if(!el||!D.sim){if(el)el.hidden=true;return}el.hidden=false;
  $('odds').innerHTML=Object.entries(D.sim).sort((a,b)=>b[1].champ-a[1].champ).map(([k,v])=>`<div class="or"><span>${D.T[k].seed}. ${esc(D.T[k].n)}</span><div class="bar"><i style="width:${v.semi}%;background:var(--line)"></i><i style="width:${v.final}%;background:#7fb99a"></i><i style="width:${v.champ}%;background:var(--field)"></i></div><span class="v">${v.champ.toFixed(1)}%</span></div>`).join('');
  if(D.bracket)$('bracket').textContent=D.bracket}

function drawAll(){const rows=allRows();$('made').textContent=`Updated ${D.made}`;
  const top=drawTop(rows);drawParlay(top);drawSure();drawSwings();drawGames();record();extras();
  $('src').textContent=`Data as of ${D.made}. ${D.source} Your edits are saved in this browser only; market lines update automatically unless you typed your own.`}

/* ---------- events ---------- */
document.addEventListener('click',e=>{
  const pk=e.target.closest('[data-pk]');if(pk){const k=pk.dataset.pk;PK.has(k)?PK.delete(k):PK.add(k);try{localStorage.setItem(KEY+'-pk',JSON.stringify([...PK]))}catch(_){}drawAll();return}
  const so=e.target.closest('[data-sort]');if(so){SORT=so.dataset.sort;drawGames();return}
  const op=e.target.closest('[data-open]');if(op){OPEN=OPEN===op.dataset.open?null:op.dataset.open;drawGames();if(OPEN)$('detail').scrollIntoView({block:'nearest'});return}
  if(e.target.id==='dClose'){OPEN=null;drawGames();return}
  const g=cur();if(!g)return;const s=gs(g),b=e.target.closest('button');if(!b)return;
  if(b.dataset.side){if(b.dataset.side!==s.side){s.side=b.dataset.side;s.line=-num(s.line,0)}fill()}
  else if(b.id==='lup'||b.id==='ldn'){s.line=num(s.line,0)+(b.id==='lup'?.5:-.5);s.lineU=1;$('line').value=s.line;calc()}
  else if(b.id==='tup'||b.id==='tdn'){s.tl=num(s.tl,g.tot)+(b.id==='tup'?.5:-.5);s.tlU=1;$('tl').value=s.tl;calc()}
  else if(b.id==='mktReset'){s.mktU=0;s.totU=0;s.lineU=0;s.tlU=0;s.mkt=g.sp;s.tot=g.tot;s.line=s.side==='h'?g.sp:-g.sp;s.tl=g.tot;fill();drawTopOnly()}
  else if(b.id==='allReset'){delete S.g[g.id];save();fill();drawTopOnly()}
  else if(b.dataset.io){s.io[b.dataset.io]=b.dataset.v==='auto'?undefined:b.dataset.v;teams();calc();drawTopOnly()}
  else if(b.dataset.add){const k=b.dataset.add,n=$('an'+k).value.trim();if(!n)return;s.cu.push({t:k,n:n.slice(0,60),s:$('as'+k).value,p:num($('ap'+k).value,1)});teams();calc();drawTopOnly()}
  else if(b.dataset.rm!=null){s.cu.splice(+b.dataset.rm,1);teams();calc();drawTopOnly()}});
document.addEventListener('change',e=>{const l=e.target.dataset&&e.target.dataset.leg;if(l!==undefined){e.target.checked?PX.delete(l):PX.add(l);drawParlay(drawTop(allRows()))}
  if(e.target.dataset&&e.target.dataset.mot){const s=gs(cur());s[e.target.dataset.mot]=e.target.value;calc();drawTopOnly()}});
let tmr=null;const drawTopOnly=()=>{clearTimeout(tmr);tmr=setTimeout(()=>{const t=drawTop(allRows());drawParlay(t);drawSure()},250)};
document.addEventListener('input',e=>{const t=e.target,g=cur();if(!g||!t.closest('#detail'))return;const s=gs(g),v=t.value,wx=s.wx;
  if(t.id==='line'){s.line=num(v,s.line);s.lineU=1}else if(t.id==='odds')s.odds=num(v,-110)
  else if(t.id==='mkt'){s.mkt=num(v,g.sp);s.mktU=1}else if(t.id==='mtot'){s.tot=num(v,g.tot);s.totU=1}else if(t.id==='tl'){s.tl=num(v,g.tot);s.tlU=1}
  else if(t.id==='wt')S.w=num(v,25)
  else if(t.id==='dome')wx.d=t.checked?1:0;else if(t.id==='wtemp')wx.t=num(v,60);else if(t.id==='wwind')wx.wd=num(v,0);else if(t.id==='wpp')wx.pp=num(v,0);else if(t.id==='wtype')wx.ty=v
  else if(t.dataset.n)s[t.dataset.n]=num(v,0);else if(t.dataset.ip)s.ip[t.dataset.ip]=num(v,0);else if(t.dataset.cu!=null)s.cu[+t.dataset.cu].p=num(v,0)
  else if(t.id==='lon')s.lv.on=t.checked;else if(t.id==='lhs')s.lv.hs=num(v,0);else if(t.id==='las')s.lv.as=num(v,0);else if(t.id==='lq')s.lv.q=v;else if(t.id==='lclk')s.lv.c=v
  else return;calc();drawTopOnly()});

/* ---------- load + auto-refresh ---------- */
function load(first){fetch(SRC+(SRC.includes('?')?'&':'?')+'t='+Date.now(),{cache:'no-store'}).then(r=>r.ok?r.json():Promise.reject(r.status)).then(j=>{const ch=!D||j.made!==D.made;D=j;if(ch)drawAll()})
  .catch(err=>{if(first)$('gList').innerHTML=`<p class="empty">Couldn't load the game data (${esc(err)}). Try reloading.</p>`})}
load(true);setInterval(()=>load(false),5*60e3);
setInterval(()=>{if(D)drawAll()},10*60e3);
})();
