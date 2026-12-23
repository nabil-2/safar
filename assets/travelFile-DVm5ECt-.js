import{B as e,F as t,R as n,V as r,W as i,k as a,l as o,o as s,r as c,s as l,y as u}from"./base-CsrMF7GX.js";import{F as d,N as f,nt as p}from"./index-Bm7HmIX_.js";import{a as m,i as h,o as g}from"./Trips-DrA7pgtT.js";import{a as _,i as v,o as y,r as b,s as x}from"./Map-CqvyY4xM.js";async function S(e){let n=v(e.legs.map(e=>e.points)),{vector:r}=await b(n),i=document.createElement(`canvas`),o=1400;i.width=o,i.height=500;let s=i.getContext(`2d`);s.fillStyle=`#d5e7eb`,s.fillRect(0,0,o,500);let c=1/0,l=1/0,u=-1/0,d=-1/0,f=e.legs[0].from.lon,p=e.legs.map(e=>e.points.map(e=>{let r=n?x(n,e.lat,e.lon):e;f=n?r.lon:f+t(r.lon-f);let i=(f+180)/360,o=_(a(r.lat,-85.05113,85.05113));return c=Math.min(i,c),u=Math.max(i,u),l=Math.min(o,l),d=Math.max(o,d),{x:i,y:o,gap:e.gap}})),m=Math.min(3e6,1240/(u-c),380/(d-l)),g=a(Math.round(Math.log2(m/480)),0,11),S=2**g,C=o/2-(c+u)*m/2,w=250-(l+d)*m/2,T=m/S;s.lineWidth=1,s.strokeStyle=`#acbdb2`,s.fillStyle=`#f8f6e9`;for(let e=Math.floor(-C/T);e<Math.ceil((o-C)/T);e++)if(!(n&&(e<0||e>=S)))for(let t=Math.max(0,Math.floor(-w/T));t<Math.min(S,Math.ceil((500-w)/T));t++){let n=r.getTile(g,e,t);s.save(),s.beginPath(),s.rect(C+T*e-.5,w+T*t-.5,T+1,T+1),s.clip();for(let r of n?.features??[])if(r.type===3){s.beginPath();for(let n of r.geometry)n.forEach(([n,r],i)=>{let a=C+T*(e+n/4096),o=w+T*(t+r/4096);i?s.lineTo(a,o):s.moveTo(a,o)}),s.closePath();s.fill(`evenodd`),s.stroke()}s.restore()}n&&(y(s,C+m/2,w+m/2,m,!1),s.fillStyle=`#294846`,s.font=`600 23px sans-serif`,s.fillText((n===1?`North`:`South`)+` polar view`,22,37)),s.lineJoin=`round`,s.lineCap=`round`,s.lineWidth=6,s.strokeStyle=`#087364`;for(let e of p){let t=!1;s.setLineDash([]),s.beginPath(),s.moveTo(C+e[0].x*m,w+e[0].y*m),e.slice(1).forEach((n,r)=>{t!==!!n.gap&&(s.stroke(),s.beginPath(),t=!!n.gap,s.setLineDash(t?[8,12]:[]),s.moveTo(C+e[r].x*m,w+e[r].y*m)),s.lineTo(C+n.x*m,w+n.y*m)}),s.stroke()}s.setLineDash([]),s.strokeStyle=`#ffffff`,s.lineWidth=3;let E=(e,t,n,r)=>{s.beginPath(),s.arc(C+e*m,w+t*m,r,0,Math.PI*2),s.fillStyle=n,s.fill(),s.stroke()};for(let t of e.events.filter(e=>h(e.key))){let r=p[t.leg],i=n?x(n,t.point.lat,t.point.lon):t.point,a=(i.lon+180)/360,o=r[e.legs[t.leg].points.findIndex(e=>e.t>=t.t)]??r.at(-1);E(n?a:a+Math.round(o.x-a),_(i.lat),`#ecaa33`,9)}for(let e of p)for(let t of[e[0],e.at(-1)])E(t.x,t.y,`#036055`,12);return i.toDataURL(`image/png`)}var C=`
  *{box-sizing:border-box}
  body{margin:0 auto;width:min(760px,92%);color:#163537;background:#f7f8f5;font:15px/1.5 system-ui,sans-serif}
  header{margin:28px 0 18px}
  header b,h2,a{color:#08685a}
  h1,h2{font-family:Georgia,serif;letter-spacing:-.03em;font-weight:500;line-height:1.15;margin:7px 0}
  h1{font-size:37px}h2{font-size:26px;margin-top:3px}
  p{margin:6px 0}
  small,figcaption,footer{font-size:13px;color:#516c6a}
  section,figure,details{margin:16px 0;padding:20px;border:1px solid #dfe7df;border-radius:17px;background:white}
  figure{overflow:hidden;padding:0}
  figcaption{padding:10px 15px}
  img{width:100%;display:block}
  #explore{scroll-margin:20px;background:#e6f4ee}
  button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;text-align:left;padding:0}
  .entry{width:100%;display:grid;grid-template-columns:125px 155px 1fr;gap:14px;align-items:center;padding:11px 0;border-top:1px solid #dfe7df}
  .entry:hover{color:#08685a}.entry small{display:block}
  .entry b{font-weight:650;font-size:16px}
  .entry span{overflow-wrap:anywhere}
  .times{font-variant-numeric:tabular-nums}
  .entry.mark{background:#f4f8f6;padding-inline:5px}
  #day{display:grid;grid-template-columns:repeat(6,1fr);margin:14px 0 5px;gap:8px}
  #day div{display:flex;flex-direction:column}
  #at{width:100%;accent-color:#08685a;cursor:pointer}
  #now{float:right;color:#08685a;font-weight:650}
  summary{cursor:pointer;font-weight:620}
  footer{margin-bottom:40px}
  @media(max-width:610px){
   .entry{grid-template-columns:95px 1fr;gap:4px 10px}.entry span:last-child{grid-column:2}
   section,details{padding:15px}#day{grid-template-columns:repeat(3,1fr)}
   h1{font-size:30px}
  }
  @media print{
    body{width:100%;font-size:12px;background:white}
    .entry{break-inside:avoid}
    figure,footer{break-inside:avoid}
    #at,#now,details{display:none}
    img{max-height:230px;object-fit:contain}
  }
`,w=e=>e.replaceAll(`&`,`&amp;`).replaceAll(`<`,`&lt;`).replaceAll(`>`,`&gt;`).replaceAll(`"`,`&quot;`).replaceAll(`'`,`&#39;`);async function T(t,a){let[h,_]=await Promise.all([S(t),fetch(`./travel-script.js`)]);if(!_.ok)throw Error(`Offline travel script unavailable. Check your offline setup.`);let v=await _.text();if(v.trim().startsWith(`<`))throw Error(`Reload Safar to update the travel file.`);let y=JSON.stringify({journey:t,twelve:a.twelve,feet:a.feet}).replaceAll(`<`,`\\u003c`),{legs:b,rules:x}=t,T=f(b),E=d(b),D=b[0].from.zone,O=e=>Math.round(a.feet?e/.3048:e)+(a.feet?` ft`:` m`),k=e=>{let t=e.event,n=t?.display??e.t,i=t?r[t.key]+(c(t.basis)?` *`:``):e.label,d=t?p(t.point)+` · `+O(t.point.altitude)+(t.point.gap?` · interpolated`:``)+(t.skippedOffset?` · offset skipped`:``)+(t.conflict?` · check overlapping times`:``)+(t.direction===`forward`?``:` · `+t.direction):g(b[e.leg]);return`<button class="entry ${t?``:`mark`}" data-at="${e.t}">
      <span class="times"><b>${s(n,`UTC`,a.twelve)} UTC</b><small>${l(n,`UTC`,!0)}</small></span>
      <span><b>${w(i)}</b><small>${s(n,e.zone,a.twelve)} ${u(n,e.zone)}<br>${l(n,e.zone)}</small></span>
      <span>${w(d)}<small>${o(e.t-T)} from departure</small></span></button>`};return`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${w(t.name)} · Safar</title><style>${C}</style></head>
<body>
<header><b>Safar · Offline travel file</b><h1>${w(t.name)}</h1>
<p>${l(T,D,!0)} · ${o(E-T)} · ${Math.round(b.reduce((e,t)=>e+(t.km??0),0)).toLocaleString(`en-US`)} km</p></header>
<figure><img alt="Map of this journey" src="${h}"><figcaption>Green stops · Gold prayer and sunrise crossings · Dotted gaps · Natural Earth</figcaption></figure>
<section><h2>Prayer timeline</h2><p>UTC and approximate local times. Select a row to inspect that position.</p>
${m(b,t.events).map(k).join(``)}
<p><small>* High-latitude estimate. Reverse crossings and rule changes need special consideration. Check local guidance.</small></p></section>
<section id="explore" hidden><h2>Explore the route</h2>
<button id="now">Jump to now</button><label for="at" id="progress"></label><input id="at" type="range" step="1">
<p id="position"></p><b id="local"></b><p id="height"></p><p id="qibla"></p>
<div id="day"></div><small>Local times if you stayed at this point all day. * Estimated time.</small></section>
<details><summary>All solar and prayer crossings</summary>${m(b,t.events,!0).map(k).join(``)}</details>
<section><h2>Itinerary</h2>
${b.map(e=>`<p><b>${w(g(e))}</b> · ${e.source}</p><small>${w((e.notes||[]).join(` `))} ${e.evidence?`Track `+w(e.evidence.callsign)+` from `+w(e.evidence.date)+` · `+e.evidence.n+` observations.`:``}</small>`).join(``)}
</section>
<footer><p>${w(e[x.method].name)} · ${i[x.school]} · ${x.shadow===1?`One shadow`:`Two shadows`} · ${n[x.high]}. ${x.dip?`Height adjustment enabled.`:`Height adjustment disabled.`}</p>
<p>Plans use estimated positions and times. The travel file works offline. Open it in a browser with JavaScript to calculate times between stops. Keep your file private.</p>
<p><a href="https://nabil-2.github.io/safar/">Safar</a> · <a href="https://github.com/nabil-2/safar/blob/main/docs/data.md">Data sources</a> · Flight data from adsb.lol, adsb.aero and MrAirspace · © OpenStreetMap contributors · ODbL 1.0 · GeoNames CC BY 4.0 · NOAA ETOPO · Mapzen</p></footer>
<script id="data" type="application/json">${y}<\/script>
<script>${v.replace(/<\/script/gi,`<\\/script`)}<\/script></body></html>`}export{T as travelFile};