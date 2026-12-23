import{A as e,G as t,H as n,I as r,V as i,_ as a,b as o,l as s,o as c,r as l,s as u,z as d}from"./base-CryDflNV.js";import{M as f,P as p,rt as m,tt as h}from"./index-Bvra0cmG.js";import{c as g,l as _,n as v,r as y,u as b}from"./Trips-DWu43TMy.js";import{a as x,i as S,o as C,r as w,s as T}from"./Map-iZTVlXhT.js";async function E(t){let n=S(t.legs.map(e=>e.points)),{vector:i}=await w(n),a=document.createElement(`canvas`),o=1400;a.width=o,a.height=500;let s=a.getContext(`2d`);s.fillStyle=`#d5e7eb`,s.fillRect(0,0,o,500);let c=1/0,l=1/0,u=-1/0,d=-1/0,f=t.legs[0].from.lon,p=t.legs.map(t=>t.points.map(t=>{let i=n?T(n,t.lat,t.lon):t;f=n?i.lon:f+r(i.lon-f);let a=(f+180)/360,o=x(e(i.lat,-85.05113,85.05113));return c=Math.min(a,c),u=Math.max(a,u),l=Math.min(o,l),d=Math.max(o,d),{x:a,y:o,gap:t.gap}})),m=Math.min(3e6,1240/(u-c),380/(d-l)),h=e(Math.round(Math.log2(m/480)),0,11),_=2**h,v=o/2-(c+u)*m/2,y=250-(l+d)*m/2,b=m/_;s.lineWidth=1,s.strokeStyle=`#acbdb2`,s.fillStyle=`#f8f6e9`;for(let e=Math.floor(-v/b);e<Math.ceil((o-v)/b);e++)if(!(n&&(e<0||e>=_)))for(let t=Math.max(0,Math.floor(-y/b));t<Math.min(_,Math.ceil((500-y)/b));t++){let n=i.getTile(h,e,t);s.save(),s.beginPath(),s.rect(v+b*e-.5,y+b*t-.5,b+1,b+1),s.clip();for(let r of n?.features??[])if(r.type===3){s.beginPath();for(let n of r.geometry)n.forEach(([n,r],i)=>{let a=v+b*(e+n/4096),o=y+b*(t+r/4096);i?s.lineTo(a,o):s.moveTo(a,o)}),s.closePath();s.fill(`evenodd`),s.stroke()}s.restore()}n&&(C(s,v+m/2,y+m/2,m,!1),s.fillStyle=`#294846`,s.font=`600 23px sans-serif`,s.fillText((n===1?`North`:`South`)+` polar view`,22,37)),s.lineJoin=`round`,s.lineCap=`round`,s.lineWidth=6,s.strokeStyle=`#087364`;for(let e of p){let t=!1;s.setLineDash([]),s.beginPath(),s.moveTo(v+e[0].x*m,y+e[0].y*m),e.slice(1).forEach((n,r)=>{t!==!!n.gap&&(s.stroke(),s.beginPath(),t=!!n.gap,s.setLineDash(t?[8,12]:[]),s.moveTo(v+e[r].x*m,y+e[r].y*m)),s.lineTo(v+n.x*m,y+n.y*m)}),s.stroke()}s.setLineDash([]),s.strokeStyle=`#ffffff`,s.lineWidth=3;let E=(e,t,n,r)=>{s.beginPath(),s.arc(v+e*m,y+t*m,r,0,Math.PI*2),s.fillStyle=n,s.fill(),s.stroke()};for(let e of t.events.filter(e=>g(e.key))){let r=p[e.leg],i=n?T(n,e.point.lat,e.point.lon):e.point,a=(i.lon+180)/360,o=r[t.legs[e.leg].points.findIndex(t=>t.t>=e.t)]??r.at(-1);E(n?a:a+Math.round(o.x-a),x(i.lat),`#ecaa33`,9)}for(let e of p)for(let t of[e[0],e.at(-1)])E(t.x,t.y,`#036055`,12);return a.toDataURL(`image/png`)}var D=`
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
  button.entry:hover{color:#08685a}.entry small{display:block}
  .entry b{font-weight:650;font-size:16px}
  .entry span{overflow-wrap:anywhere}
  .times{font-variant-numeric:tabular-nums}
  .entry.mark{background:#f4f8f6;padding-inline:5px}
  #day{display:grid;grid-template-columns:repeat(6,1fr);margin:14px 0 5px;gap:8px}
  #day div{display:flex;flex-direction:column}
  #at{width:100%;accent-color:#08685a;cursor:pointer}
  #now,#next{color:#08685a;font-weight:650}
  #now{float:right}
  #comparisons table{width:100%;text-align:left;border-spacing:0;font:inherit;font-variant-numeric:tabular-nums}
  #comparisons td,#comparisons th{font-size:14px;padding:8px 4px 8px 0;border-bottom:1px solid #dfe7df}
  #comparisons th{font-weight:650}
  #comparisons small{display:block}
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
    #at,#now,#next,details{display:none}
    #comparisons details[open],details.drive[open]{display:block}
    img{max-height:230px;object-fit:contain}
  }
`,O=e=>e.replaceAll(`&`,`&amp;`).replaceAll(`<`,`&lt;`).replaceAll(`>`,`&gt;`).replaceAll(`"`,`&quot;`).replaceAll(`'`,`&#39;`);async function k(e,r){let[g,x]=await Promise.all([E(e),fetch(`./travel-script.js`)]);if(!x.ok)throw Error(`Offline travel script unavailable. Check your offline setup.`);let S=await x.text();if(S.trim().startsWith(`<`))throw Error(`Reload Safar to update the travel file.`);let C=JSON.stringify({journey:e,twelve:r.twelve,feet:r.feet}).replaceAll(`<`,`\\u003c`),{legs:w,rules:T}=e,k=v(e),A=f(w),j=p(w),M=w[0].from.zone,N=e=>Math.round(r.feet?e/.3048:e)+(r.feet?` ft`:` m`),P=k.map(({name:e,zone:t,prayer:i,label:a,sunrise:s})=>{let d=e=>c(e,t,r.twelve)+` `+o(e,t),f=s?`Sunrise `+d(s.display)+(l(s.basis)?` *`:``):``;return`<div class="entry">
      <span class="times">${i?`<b>`+d(i.display)+`</b><small>`+u(i.display,t,!0)+`</small>`:`—`}</span>
      <span><b>${i?n[i.key]+(l(i.basis)?` *`:``):`—`}</b><small>${O(e)}</small></span>
      <span>${a}<small>${f}${i?.conflict?` Overlapping times.`:``}${i?.skippedOffset?` Offset skipped.`:``}</small></span>
      </div>`}).join(``),F=e=>{let t=e.event,i=t?.display??e.t,a=t?n[t.key]+(l(t.basis)?` *`:``):e.label,d=t?h(t.point)+` · `+N(t.point.altitude)+(t.point.gap?` · interpolated`:``)+(t.skippedOffset?` · offset skipped`:``)+(t.conflict?` · check overlapping times`:``)+(t.direction===`forward`?``:` · `+t.direction):b(w[e.leg]);return`<button class="entry ${t?``:`mark`}" data-at="${e.t}">
      <span class="times"><b>${c(i,`UTC`,r.twelve)} UTC</b><small>${u(i,`UTC`,!0)}</small></span>
      <span><b>${O(a)}</b><small>${c(i,e.zone,r.twelve)} ${o(i,e.zone)}<br>${u(i,e.zone)}</small></span>
      <span>${O(d)}<small>${s(e.t-A)} from departure</small></span></button>`};return`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${O(e.name)} · Safar</title><style>${D}</style></head>
<body>
<header><b>Safar · Offline travel file</b><h1>${O(e.name)}</h1>
<p>${u(A,M,!0)} · ${s(j-A)} · ${m(w.reduce((e,t)=>e+(t.km??0),0))}</p></header>
<figure><img alt="Map of this journey" src="${g}"><figcaption>Green stops · Gold prayer and sunrise crossings · Dotted gaps · Natural Earth</figcaption></figure>
<section><h2>Prayer timeline</h2><p>UTC and approximate local times. Select a row to inspect that position.</p>
${_(w,e.events).map(F).join(``)}
<p><small>* High-latitude estimate. Reverse crossings and rule changes need special consideration. Check local guidance.</small></p></section>
<section id="nearby"><h2>Before &amp; after the trip</h2><p>${y(k.some(e=>e.airport))}</p>
${P}</section>
<section id="explore" hidden><h2>Explore the route</h2>
<button id="now">Jump to now</button><label for="at" id="progress"></label><input id="at" type="range" step="1">
<button id="next" hidden></button>
<p id="position"></p><b id="local"></b><p id="height"></p><p id="step"></p><p id="qibla"></p>
<div id="day"></div><small>Local times if you stayed at this point all day. * Estimated time.</small></section>
<div id="comparisons"></div>
${w.filter(e=>e.directions?.length).map(e=>`<details class="drive">
<summary>Driving directions · ${O(b(e))}</summary>
<p><small>Select a step to see the planned position. Follow current road signs. OSRM · © OpenStreetMap contributors</small></p>
${e.directions.map((e,t)=>`<button class="entry" data-at="${e.t}">
<span>${t+1} · ${m(e.km)}</span>
<span>${c(e.t,`UTC`,r.twelve)} UTC<small>${a(e.t-A)}</small></span>
<span>${O(e.instruction)}</span></button>`).join(``)}
</details>`).join(``)}
<details><summary>All solar and prayer crossings</summary>${_(w,e.events,!0).map(F).join(``)}</details>
<section><h2>Itinerary</h2>
${w.map(e=>`<p><b>${O(b(e))}</b> · ${e.source}</p><small>${O((e.notes||[]).join(` `))} ${e.evidence?`Track `+O(e.evidence.callsign)+` from `+O(e.evidence.date)+` · `+e.evidence.n+` observations.`:``}</small>`).join(``)}
</section>
<footer><p>${O(i[T.method].name)} · ${t[T.school]} · ${T.shadow===1?`One shadow`:`Two shadows`} · ${d[T.high]}. ${T.dip?`Height adjustment enabled.`:`Height adjustment disabled.`}</p>
<p>Plans use estimated positions and times. The travel file works offline. Open it in a browser with JavaScript to calculate times between stops. Keep your file private.</p>
<p><a href="https://nabil-2.github.io/safar/">Safar</a> · <a href="https://github.com/nabil-2/safar/blob/main/docs/data.md">Data sources</a> · Flight data from adsb.lol, adsb.aero and MrAirspace · © OpenStreetMap contributors · ODbL 1.0 · GeoNames CC BY 4.0 · NOAA ETOPO · Mapzen</p></footer>
<script id="data" type="application/json">${C}<\/script>
<script>${S.replace(/<\/script/gi,`<\\/script`)}<\/script></body></html>`}export{k as travelFile};