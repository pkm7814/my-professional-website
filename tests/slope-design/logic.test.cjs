// Run: node tests/logic.test.cjs
const fs=require("fs"),path=require("path"),assert=require("assert");
const L=require("../../static/slope-design/js/logic.js"),J=f=>JSON.parse(fs.readFileSync(path.join(__dirname,"../../static/slope-design/data",f)));
const R=J("rules.json"),SZ=J("seismic.json"),F=J("fields.json"),S=J("sources.json"),sites=J("sites.json");
const near=(a,b,t=1e-3)=>assert(Math.abs(a-b)<=t,`${a} vs ${b}`);
const eff=(site,v)=>{const b=L.baseline(R,site,v),e={...v};for(const k in b)if(b[k].kind!=="sug"&&e[k]===undefined)e[k]=b[k].v;return e};
globalThis.RSS_Z=SZ.Z;globalThis.RSS_SITES=sites;const K=require("../../static/slope-design/js/reco.js");
// zones
const z=(s,a,b)=>L.seismicZone(SZ,s,a,b);
assert.equal(z("Himachal Pradesh",31.71,76.93).zone,"V"); assert.equal(z("Himachal Pradesh",31.10,77.17).zone,"IV");
assert.equal(z("Rajasthan",26.92,75.79).zone,"II"); assert.equal(z("Assam",24.8,92.8).zone,"V");
let c=z("Uttarakhand",30.55,79.56); assert(c.zone==="V"&&c.confirm); assert.equal(z("Rajasthan",26.9,70.9).zone,null);
// IS 18591 cl. 43.9.2: Zone V gives 0.18; hand values
let v=eff(null,{zone:"V",H:12,beta:60,Tult:200,RFw:1.1,rt_c:10,rt_phi:30,rt_g:18,tc:"auto",tcw:"yes",face:"wrap"}),d=L.derive(R,SZ,v);
near(d.kh,0.18);near(d.kv,0.12,1e-3);near(d.RF,2.5*2.05*1.15*1.1);near(d.Tal,200/(2.5*2.05*1.15*1.1));
near(d.zc,2*10/(18*Math.tan(Math.PI/6)),1e-6);near(d.Pw,0.5*9.81*d.zc**2);near(v.L,8.4);near(v.D,1.0);near(d.run,12/Math.sqrt(3),1e-3);assert.equal(d.layers,24);
v=eff(null,{zone:"IV",smethod:"is1893"});near(L.derive(R,SZ,v).kh,0.12*2.5);
// every polymer and product has factors
for(const t of["ggu","ggb","wgt","ngt"])for(const p of["PET","PP","HDPE"])for(const f of["coarse","fine"]){const b=L.baseline(R,null,{rtype:t,poly:p,fsize:f});assert(b.RFcr.v&&b.RFid.v&&b.RFd.v)}
// checks fire
const ids=v=>L.checks(R,{terrain:"hilly"},eff(null,v),L.derive(R,SZ,eff(null,v)),F).filter(x=>x.level==="error").map(x=>x.key);
assert(ids({beta:75}).includes("beta"));assert(ids({bf_phi:28}).includes("bf_phi"));assert(ids({Sv:0.6,face:"wrap"}).includes("Sv"));assert(ids({bf_cls:"CH"}).includes("bf_cls"));assert(!ids({beta:60,Sv:0.5}).length);
// every citation resolves
for(const g of F)for(const f of g.fields){if(f.src)assert(!R.nonIS.includes(f.src),f.id);if(f.src)assert(S[f.src],f.src)}
for(const k in sites)assert(S["CGWB_"+k]);for(const c of J("codes.json"))assert(S[c[3]]);
const all=L.baseline(R,{seismic:{zone:"V",src:"PIB"},water:{shallow:1,src:"CGWB_mandi"}},{H:10});for(const k in all)if(all[k].src)assert(S[all[k].src],k);
console.log("all logic tests passed");
const sq={type:"Polygon",coordinates:[[[76,31],[77,31],[77,32],[76,32],[76,31]]]};
assert(L.nearGeom(77.04,31.5,sq,5)&&!L.nearGeom(77.1,31.5,sq,5));
assert(L.checks(R,{seismic:{zone:"V"}},eff(null,{zone:"IV"}),{},F).some(c=>/lower than Zone V/.test(c.msg)));
console.log("map and override tests passed");

// wedge equals Rankine Ka for a vertical face
near(K.wedgeForce(10,90,30,20,0,1,0).T,1000/3,.5);
const site=(k,t,r,z)=>({terrain:t,record:k,rain:{value:r},water:{shallow:1,src:"CGWB_"+k},seismic:{zone:z,src:"PIB",basis:""}});
let b=L.baseline(R,site("mandi","hilly",1331,"V"),{H:12,beta:60});
for(const[k,x]of Object.entries({rtype:"ggu",poly:"PET",face:"wrap",bench:"berms",drainOn:"yes",cat:"B",adv:"newmark",wcond:"seep"}))assert.equal(b[k].v,x,k);
b=L.baseline(R,site("jodhpur","plain",374,"II"),{H:8,beta:60,dw:40});for(const[k,x]of Object.entries({face:"mesh",bench:"none",drainOn:"no",cat:"A",adv:"none",wcond:"dry"}))assert.equal(b[k].v,x,k);
b=L.baseline(R,null,{ph:"out"});assert.equal(b.poly.v,"HDPE");
b=L.baseline(R,site("lucknow","plain",963,"III"),{H:8,beta:45,bf_cls:"CL",wcond:"seep"});assert.equal(b.rtype.v,"ngt");
// decisions: resolved, unresolved, accepted with a reason
const run=(v,ack)=>{const s=site("mandi","hilly",1331,"V"),b=L.baseline(R,s,v),e={...v};for(const k in b)if(b[k].kind!=="sug"&&e[k]===undefined)e[k]=b[k].v;return L.checks(R,s,e,L.derive(R,SZ,e),F,ack)};
const lv=(l,k)=>(l.find(c=>c.key===k)||{}).level,q={H:12,beta:60};
for(const k of["bench","face","cat","adv","drainOn"])assert.equal(lv(run(q),k),"ok",k);
const n0=run({...q,bench:"none",face:"veg",cat:"A",adv:"none",drainOn:"no"});assert.deepEqual(["bench","face","cat","adv","drainOn"].map(k=>lv(n0,k)),["warn","error","error","warn","warn"]);
const id=n0.find(c=>c.key==="bench").id;assert.equal(lv(run({...q,bench:"none"},{[id]:"narrow land"}),"bench"),"ack");
for(const l of[b])for(const k in l)if(l[k].src)assert(S[l[k].src],k);
console.log("recommendation and decision tests passed");

// ---- IS codes only: a value from any other document is offered, marked, and never filled in
{const v={H:12,beta:60,bf_cls:"GM",rt_cls:"SM",fn_cls:"CL",bf_phi:34,rt_c:8,rt_phi:30},st=site("mandi","hilly",1331,"V");const all={};
for(let i=0;i<5;i++){const q=L.baseline(R,st,v,all,true);for(const k in q){if(R.nonIS.includes(q[k].src))assert(q[k].alt&&q[k].kind==="sug",k);if(q[k].kind==="sug"&&!q[k].alt)all[k]=1}}
for(const k in all)assert(!R.nonIS.includes(L.baseline(R,st,v,all,true)[k].src),k);
let q=L.baseline(R,st,v,{},true);for(const k of["RFcr","RFid","RFd","RFw","rt_g","rt_phi"])assert(q[k].alt&&q[k].kind==="sug",k);assert(!q.Tult);assert.equal(q.rtype.v,"ggu");assert.equal(q.poly.v,"PET");assert.equal(q.tc.v,"no");
for(let i=0;i<5;i++){q=L.baseline(R,st,v,all,true);for(const k in q)if(q[k].kind==="sug")all[k]=1}assert(q.Tult.alt&&q.Tult.v>=40);
const loose=L.baseline(R,st,v,{},false);for(const k in loose)assert(!loose[k].alt,k);assert.equal(loose.RFcr.kind,"code");}
// suggestions from the soil and water read in Part 1
{const g=(sand,silt,clay,stones)=>K.groupOf({sand,silt,clay,stones});assert.deepEqual([g(33,25,43,11),g(38,34,28,8),g(20,70,10,0),g(51,30,19,31),g(60,18,22,5),g(92,5,3,2),g(50,25,25,60)],["CH","CL","ML","SM","SC","SP","GC"]);
const st={terrain:"plain",soil:{tex:{sand:33,silt:25,clay:43,stones:11}},water:{value:null},rain:{value:815},seismic:{zone:"II",src:"PIB",basis:""}};let q=L.baseline(R,st,{H:8},{rt_cls:1},true);
assert.equal(q.rt_cls.v,"CH");assert(/clay 43%/.test(q.rt_cls.note));assert.equal(q.rt_phi.v,19);assert(q.dw.kind==="sug"&&q.dw.v===8);assert(!L.baseline(R,st,{},{},true).dw);assert.equal(q.drainOn.v,"yes");assert(/No water level is known/.test(q.wcond.note));assert.equal(L.baseline(R,st,{H:8,dw:12},{},true).drainOn.v,"no");
q=L.baseline(R,{...st,soil:{}},{H:8,rt_cls:"SP"},{},true);assert.equal(q.rt_phi.v,34);assert(/no SP row/.test(q.rt_phi.note));
const e=J("example.json");assert(e.site&&e.site.seismic.zone==="V"&&e.site.cover&&e.site.physio);for(const k of["soil","geology","water","rain","cover","physio","seismic"])assert(S[e.site[k].src],k);
const v=eff(e.site,e.v);assert.equal(L.checks(R,e.site,v,L.derive(R,SZ,v),F,{},true).filter(c=>c.level==="missing"||c.level==="error").length,0);}
near(L.derive(R,SZ,{zone:"IV",smethod:"is18591",pga:0.30}).kh,.15);near(L.derive(R,SZ,{zone:"IV",smethod:"is18591",pga:0.1}).kh,.12);
// ---- site response, hand values
const W=require("../../static/slope-design/js/site.js");
near(W.spectrum(1,.05),1.75);near(W.spectrum(2,.5),2.5);near(W.spectrum(2,1),1.36);near(W.spectrum(3,5),.42);near(W.rd(6),.9541);near(W.msf(7.5),1,.002);near(W.msf(7),1.193,.001);
{const r=W.respond({strata:[{from:0,to:12,cls:"SP",N:12,g:19,fc:3}],dw:0,Z:.24,Mw:7.5,gw:9.81});const q=r.layers[3];// 0-12 m in 8 sublayers, z = 5.25
near(q.z,5.25);near(q.tot,99.75);near(q.eff,99.75-51.5025);const C=Math.min(1.7,Math.sqrt(100/q.eff)),N=12*C,csr=.65*.24*q.tot/q.eff*(1-.00765*5.25),crr=1/(34-N)+N/135+50/(10*N+45)**2-1/200;near(q.csr,csr,1e-9);near(q.fs,crr/csr,.003);assert.equal(r.type,2)}
near(W.fines(35)[0],W.fines(34.999)[0],.03);
// ---- stability
const T=require("../../static/slope-design/js/stab.js"),u=a=>({bf:a,rt:a,fn:a}),h0={kh:0,kv:0,q:0};
{const m=T.model({H:10,beta:60,toe:0,L:0,Tal:0,Sv:0,g:u(20),gs:u(20),c:u(40),phi:u(0)});const r=T.search(m,[h0],true);near(.2/Math.min(...Object.values(r).filter(Boolean).map(x=>x.F)),.191,.001)} // Taylor
{// one circle against a separate fine integration of the IS 7894 equation, dry and with kh
const m=T.model({H:10,beta:45,toe:0,L:0,Tal:0,Sv:0,g:u(18),gs:u(18),c:u(10),phi:u(25)}),X=1,Y=16,Rr=16.2;for(const kh of[0,.15]){const r=T.circle(m,X,Y,Rr,{kh,kv:0,q:0},400,true);let a=0,b=0;const n=40000,x0=X-Math.sqrt(Rr*Rr-Y*Y),x1=X+Math.sqrt(Rr*Rr-36),w=(x1-x0)/n;for(let i=0;i<n;i++){const x=x0+(i+.5)*w,yb=Y-Math.sqrt(Rr*Rr-(x-X)**2),yt=x<0?0:Math.min(10,x),h=Math.max(0,yt-yb),s=(x-X)/Rr,c=Math.sqrt(1-s*s),q=18*h*w;a+=10*w/c+q*c*Math.tan(25*Math.PI/180);b+=q*s+kh*q*(Y-yb-h/2)/Rr}near(r.F,a/b,.004)}}
{// reinforcement moment: F rises by sum(T y)/M_D
const g={H:10,beta:60,toe:0,Sv:1,g:u(18),gs:u(18),c:u(5),phi:u(30),wrap:true},a=T.circle(T.model({...g,L:30,Tal:10}),-2,16,16.2,h0,60),z=T.circle(T.model({...g,L:30,Tal:0}),-2,16,16.2,h0,60);let M=0;for(let y=.5;y<10;y++)if(16-y<16.2)M+=10*(16-y);near(a.F-z.F,M/a.D,.02)}
{// sliding of a near-vertical block against Rankine thrust
const m=T.model({H:8,beta:89.9,toe:0,L:8,Sv:.5,Tal:10,g:u(18),gs:u(18),c:u(0),phi:u(30)}),F=T.slideAt(m,h0,0),f=Math.atan(Math.tan(Math.PI/6)/F);near(.5*18*64*Math.tan(Math.PI/4-f/2)**2,18*64*Math.tan(Math.PI/6)*2/3/F,3)}
console.log("site response and stability tests passed");

/* Published cases. Centrifuge slopes that failed (Zornberg 1994, Table 4.5): true factor 1.0, so the IS slice equation must give less than 1. */
{
  const assert = require("assert"), Stab = require("../../static/slope-design/js/stab.js"), z = x => ({ bf: x, rt: x, fn: x });
  for (const [k, phi, g, T, N] of [[18, 39.5, 15.64, .1225, 76.5], [12, 39.5, 15.64, .1225, 60], [9, 39.5, 15.64, .1225, 37], [6, 39.5, 15.64, .1225, 21], [12, 42.5, 16.21, .1225, 66], [6, 42.5, 16.21, .1225, 29], [9, 39.5, 15.64, .18375, 52.5], [6, 39.5, 15.64, .18375, 32]]) {
    const H = .2286 * N, r = Stab.analyse({ H, beta: 63.435, i: 0, toe: 0, L: .203 * N, Sv: H / k, Tal: T * N, wrap: true, gwt: 9.81, zc: 0, g: z(g), gs: z(g), c: z(0), phi: z(phi), kh: 0, kv: 0, q: 0, qe: 0 });
    assert(r.static.internal.F > .62 && r.static.internal.F < .76, "centrifuge " + k + " " + r.static.internal.F);
  }
  /* A circle whose centre is level with the crest leaves almost vertically and must be counted (missed before version 3.2). */
  const o = { H: 12, beta: 60, i: 0, toe: 0, L: 20.9, Sv: .7, Tal: 28.7, wrap: true, gwt: 9.81, zc: 0, g: { bf: 19, rt: 19, fn: 16 }, gs: { bf: 19, rt: 19, fn: 16 }, c: { bf: 0, rt: 0, fn: 5 }, phi: { bf: 28, rt: 28, fn: 27 }, kh: 0, kv: 0, q: 0, qe: 0 };
  assert(Stab.analyse(o).static.internal.F < .98); console.log("published case tests passed");
}

/* Liquefaction: IIT Gandhinagar solved examples (IITGN-WB-EQ03), Example 14 (CPT) and 13 (SPT). */
{
  const assert = require("assert"), Q = require("../../static/slope-design/js/liq.js"), S = require("../../static/slope-design/js/site.js"), ok = (a, b, t, m) => assert(Math.abs(a - b) <= t, `${m}: ${a} against ${b}`);
  // depth, qc MPa, fs kPa, Ic, Kc, (qc1N)cs, CSR, FS
  const D = [[3, 5.55, 59.5, 2.01, 1.31, 105.02, .25, .75], [4.5, 3.369, 29.7, 2.19, 1.64, 70.77, .31, .36], [6, 5.143, 23.3, 1.92, 1.21, 72.45, .33, .36], [8, 3.939, 13.5, 2.02, 1.33, 55.18, .36, .28], [10, 4.639, 19.3, 2.02, 1.33, 59.94, .36, .27], [12, 5.393, 19.3, 1.97, 1.26, 61.23, .35, .27], [15, 4.677, 15.5, 2.06, 1.38, 53.24, .34, .25], [18, 10.449, 34.6, 1.75, 1.07, 85.35, .31, .39], [20, 11.502, 37.5, 1.73, 1.06, 88.47, .29, .40]];
  const r = Q.assess({ strata: [{ from: 0, to: 25, cls: "SP", g: 18 }], dw: 2.35, Z: .36, Mw: 7.5, gw: 9.8, fK: .7, cpt: "depth qc fs\n" + D.map(d => d.slice(0, 3).join(", ")).join("\n") });
  D.forEach((d, i) => { const q = r.cpt[i]; ok(q.Ic, d[3], .011, "Ic"); ok(q.Kc, d[4], .011, "Kc"); ok(q.cs, d[5], .6, "qc1Ncs"); ok(q.csr, d[6], .01, "CSR"); ok(q.fs, d[7], .031, "FS"); });
  const base = { strata: [{ from: 0, to: 20, cls: "SM", g: 18.5, fc: 8 }], dw: 6, Z: .24, Mw: 7.5, gw: 9.8, fK: .8, C60: .75, spt: "12.75 17 8" };
  const a = Q.assess({ ...base, ksAll: true }).spt[0]; ok(a.tot, 235.9, .1, "sv"); ok(a.eff, 169.7, .1, "sv'"); ok(a.r, .83, .005, "rd"); ok(a.C, .77, .005, "CN"); ok(a.n1, 10, .3, "N1"); ok(a.csr, .18, .005, "CSR"); ok(a.ks, .9, .005, "Ks"); ok(a.fs, .56, .02, "FS");
  // the blow count reported as needed gives exactly 1.2
  const n = Q.assess(base).spt[0].req; ok(Q.assess({ ...base, spt: `12.75 ${n} 8` }).spt[0].fs, 1.2, .001, "needed N");
  // SPT layer route agrees with the older code in site.js
  const L = { strata: [{ from: 0, to: 12, cls: "SP", N: 12, g: 19, fc: 3 }], dw: 0, Z: .24, Mw: 7.5, gw: 9.81 }; ok(Q.assess(L).minFS, S.respond(L).minFS, 1e-9, "site.js");
  // shear wave velocity, by hand: Vs1 160, clean sand; and limits, bad lines, soil choice, zone PGA floor
  ok(Q.crrV(160, 215), .022 * 2.56 + 2.8 * (1 / 55 - 1 / 215), 1e-12, "Vs"); assert.equal(Q.vlim(5), 215); assert.equal(Q.vlim(20), 207.5); assert.equal(Q.vlim(40), 200);
  assert.deepEqual(Q.readings("depth N\n3 10\nabc\n1 5 7", 3), { rows: [[1, 5, 7], [3, 10]], bad: [3] });
  const c = { ...L, strata: [{ from: 0, to: 9, cls: "CL", N: 6, g: 19 }] }; assert.equal(Q.assess(c).assessed, false); assert.deepEqual(Q.assess(c).unread, ["CL"]); assert(Q.assess({ ...c, all: true }).minFS < 1);
  assert.equal(Q.assess({ ...L, pga: .1 }).amax, .24); assert.equal(Q.assess({ ...L, dw: 30 }).assessed, false); assert.equal(Q.assess({ ...L, method: "cpt" }).assessed, false);
  assert(Q.assess({ ...L, dt: 5 }).minFS < Q.assess(L).minFS); assert(Q.assess({ ...L, Z: undefined }).errors.length);
  console.log("liquefaction tests passed");
}

/* Real sites. Visakhapatnam SA-1 (Reddy, Rao and Harika), M 5 in Zone II, and earthquake case histories (Idriss and Boulanger 2010, Table 3.1). */
{
  const assert = require("assert"), Q = require("../../static/slope-design/js/liq.js");
  const v = Q.assess({ strata: [{ from: 0, to: 15, cls: "SP", g: 1.83 * 9.81, fc: 3 }], dw: 0, Z: .1, zone: "II", Mw: 5, C60: .8525, rod: true, spt: "3 5 3\n4.5 7 3\n6 14 3\n7.5 12 3\n9 12 3\n10.5 11 3\n12 14 3" });
  [1.60, 2.12, 3.29, 2.92, 2.76, 2.60, 2.83].forEach((f, i) => assert(Math.abs(v.spt[i].fs / f - 1) < .09, `SA-1 ${v.spt[i].fs} against ${f}`));
  // magnitude, amax, depth, water, total stress, N, C60, fines; liquefied or not
  const E = [[7.6, .16, 7, .9, 132, 8, 1.0355, 2, 1], [7.6, .18, 7, 1.8, 132, 18, 1.1495, 2, 0], [6.93, .37, 6, 4.5, 106, 9, 1.0735, 8, 1], [6.9, .35, 8.9, 3, 173, 5.4, 1.22, 1, 1], [7.6, .22, 3.5, 1.1, 62, 19.3, .85, 5, 0]];
  for (const [Mw, pga, z, dw, sv, N, C60, fc, y] of E) { const r = Q.assess({ strata: [{ from: 0, to: z + 3, cls: "SP", g: sv / z, fc }], dw, Z: .1, pga, Mw, C60, spt: `${z} ${N} ${fc}` }); assert.equal(r.minFS < 1, !!y); }
  console.log("real site tests passed");
}

{ // trend charts pass through the design point; longer layers never lower the earthquake factor much
  const assert = require("assert"), T = require("../../static/slope-design/js/stab.js"), u = a => ({ bf: a, rt: a, fn: a }), o = { H: 12, beta: 60, i: 0, toe: 0, L: 14, Sv: .5, Tal: 50, wrap: true, gwt: 9.81, zc: 0, g: u(19), gs: u(20), c: { bf: 0, rt: 5, fn: 10 }, phi: u(32), kh: .1, kv: 0, q: 0, qe: 0, ywR: -4, ywF: -4 }, s = T.study(o);
  assert(s.length[8][2] > s.length[0][2]); assert(s.earthquake.every((p, i, a) => !i || p[2] <= a[i - 1][2] + .01)); assert(s.water[8][1] < s.water[0][1]); assert(s.ky > .1); console.log("trend chart tests passed"); }

{ // terrain classes by ground slope (IRC cross-slope limits) and the India limit
  const assert = require("assert"), L = require("../../static/slope-design/js/logic.js"), t = (p, s) => L.terrainOf(p, s).t;
  assert.equal(t(3), "plain"); assert.equal(t(10), "plain"); assert.equal(t(12), "rolling"); assert.equal(t(25), "rolling"); assert.equal(t(26), "hilly"); assert.equal(t(3, true), "coastal"); assert.equal(t(40, true), "hilly"); console.log("terrain tests passed"); }
/* Regional site data: the answers of the map services, as they came in December 2026 */
{const r=L.read,f=a=>({features:[{attributes:a}]});
let g=r.geology(f({index_:"DAGSHAI = LOWER DHARAMSHALA / LOWER MUR*",age:"EOCENE - MIOCENE",group_:"SIRMUR = DHARAMSHALA Gp."}));
assert.equal(g.value,"Dagshai = Lower Dharamshala / Lower Mur…; Sirmur = Dharamshala Group");assert(/^Age: Eocene to Miocene\./.test(g.note));
assert.equal(r.geology(f({index_:"UNDIFF.FLUVIAL / AEOLIAN / COASTA & GLACIAL SEDIMENTS",age:"QUATERNARY",group_:" "})).value,"Undifferentiated Fluvial / Aeolian / Coastal & Glacial Sediments");
assert.equal(r.geology(f({index_:"CHITRADURGA Gp. (DHARWAR SGp.)",age:"ARCHAEAN",group_:"CHITRADURGA"})).value,"Chitradurga Group (Dharwar Supergroup)");
assert.equal(r.geology(f({index_:"GARHWAL Gp.(BERINAG = CHAMOLI = NAGNITHANK Fm.)",age:"MESOPROTEROZOIC",group_:"GARHWAL"})).value,"Garhwal Group (Berinag = Chamoli = Nagnithank Formation)");
g=r.geology(f({index_:"PENINSULAR GNEISSIC COMPLEX-II (GRANITE DOMINATED)",age:"ARCHAEAN- PALAEOPROTEROZOIC",group_:""}));assert.equal(g.value+g.note,"Peninsular Gneissic Complex-II (Granite Dominated)Age: Archaean to Palaeoproterozoic.");
assert.equal(r.landform(f({description_final:"Piedmont Alluvial Plain"})).value,"Piedmont alluvial plain");
assert.equal(r.bhuvan({features:[{properties:{DESCR_1:"Builtup",DESCR_2:"Urban"}}]}).value,"Built-up land, urban");
assert.equal(r.sentinel({histograms:[{counts:[0,2490,16639,0,0,0,0,34825,387,0,0,1355]}]},2024).value,"Built-up land 63%, trees 30%");
const lay=(n,m)=>({name:n,unit_measure:{d_factor:10},depths:[{values:{mean:m}}]}),tx=(...a)=>({properties:{layers:[lay("cfvo",a[0]),lay("clay",a[1]),lay("sand",a[2]),lay("silt",a[3])]}});
let s=r.soil({wrb_class_probability:[["Cambisols",23],["Luvisols",18],["Leptosols",18],["Regosols",12]]},tx(83,282,383,335));
assert.equal(s.value,"Cambisols (young, weakly developed soil), 23% likely; Luvisols, 18% likely; Leptosols, 18% likely");assert(/sand 38%, silt 34%, clay 28%, stones 8%/.test(s.note));
assert(/No grain-size value/.test(r.soil({wrb_class_probability:[["Cambisols",23]]},tx(null,null,null,null)).note));
assert.equal(r.power({properties:{parameter:{PRECTOTCORR:{ANN:3.08}}}}).value,1125);
for(const k of["soil","geology","landform","bhuvan","sentinel","power"])for(const x of[null,{},{features:[]},{error:{code:400}}])assert.equal(r[k](x,x),null);
const rn=J("rain.json");for(const[a,b,c]of[["Himachal Pradesh","Mandi",1506.9],["Himachal Pradesh","Shimla",1041.4],["Rajasthan","Jodhpur",308.1],["Uttar Pradesh","Prayagraj",902.6]])assert.equal(rn[a][b],c);
for(const k of["SOILGRIDS","GSI_GEO","GSI_GM","BHUVAN","S2LC","IMD","POWER"])assert(S[k]&&/^https:/.test(S[k].url)&&S[k].by);
const cfg=fs.readFileSync(path.join(__dirname,"../../static/slope-design/js/config.js"),"utf8"),csp=fs.readFileSync(path.join(__dirname,"../../static/slope-design/index.html"),"utf8").match(/connect-src ([^;]+)/)[1];
for(const m of cfg.match(/services: \{[\s\S]*?\n  \}/)[0].matchAll(/https:\/\/[^/"]+/g))assert(csp.includes(m[0]),m[0]);
console.log("site data readers passed");}
