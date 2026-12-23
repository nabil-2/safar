import{B as e,F as t,R as n,V as r,W as i,k as a,l as o,o as s,r as c,s as l,y as u}from"./base-DJpOtNz-.js";import{A as d,M as f,Q as p}from"./index-BkIpe8BM.js";import{a as m,i as h,o as g}from"./Trips-5I9GF006.js";import{r as _}from"./Map-DvhXbA5L.js";async function v(e){let{vector:n}=await _(),r=document.createElement(`canvas`),i=1400;r.width=i,r.height=500;let o=r.getContext(`2d`);o.fillStyle=`#d5e7eb`,o.fillRect(0,0,i,500);let s=e=>.5-Math.asinh(Math.tan(a(e,-85.05,85.05)*Math.PI/180))/(2*Math.PI),c=1/0,l=1/0,u=-1/0,d=-1/0,f=e.legs[0].from.lon,p=e.legs.map(e=>e.points.map(e=>{f+=t(e.lon-f);let n=(f+180)/360,r=s(e.lat);return c=Math.min(n,c),u=Math.max(n,u),l=Math.min(r,l),d=Math.max(r,d),{x:n,y:r,gap:e.gap}})),m=Math.min(3e6,1240/(u-c),380/(d-l)),g=a(Math.round(Math.log2(m/480)),0,11),v=2**g,y=i/2-(c+u)*m/2,b=250-(l+d)*m/2,x=m/v;o.lineWidth=1,o.strokeStyle=`#acbdb2`,o.fillStyle=`#f8f6e9`;for(let e=Math.floor(-y/x);e<Math.ceil((i-y)/x);e++)for(let t=Math.max(0,Math.floor(-b/x));t<Math.min(v,Math.ceil((500-b)/x));t++){let r=n.getTile(g,e,t);for(let n of r?.features??[])if(n.type===3){o.beginPath();for(let r of n.geometry)r.forEach(([n,r],i)=>{let a=y+x*(e+n/4096),s=b+x*(t+r/4096);i?o.lineTo(a,s):o.moveTo(a,s)}),o.closePath();o.fill(`evenodd`),o.stroke()}}o.lineJoin=`round`,o.lineCap=`round`,o.lineWidth=6,o.strokeStyle=`#087364`;for(let e of p){let t=!1;o.setLineDash([]),o.beginPath(),o.moveTo(y+e[0].x*m,b+e[0].y*m),e.slice(1).forEach((n,r)=>{t!==!!n.gap&&(o.stroke(),o.beginPath(),t=!!n.gap,o.setLineDash(t?[8,12]:[]),o.moveTo(y+e[r].x*m,b+e[r].y*m)),o.lineTo(y+n.x*m,b+n.y*m)}),o.stroke()}o.setLineDash([]),o.strokeStyle=`#ffffff`,o.lineWidth=3;let S=(e,t,n,r)=>{o.beginPath(),o.arc(y+e*m,b+t*m,r,0,Math.PI*2),o.fillStyle=n,o.fill(),o.stroke()};for(let t of e.events.filter(e=>h(e.key))){let e=p[t.leg],n=(t.point.lon+180)/360;S(n+Math.round(e[Math.floor(e.length/2)].x-n),s(t.point.lat),`#ecaa33`,9)}for(let e of p)for(let t of[e[0],e.at(-1)])S(t.x,t.y,`#036055`,12);return r.toDataURL(`image/png`)}var y=`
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
`,b=e=>e.replaceAll(`&`,`&amp;`).replaceAll(`<`,`&lt;`).replaceAll(`>`,`&gt;`).replaceAll(`"`,`&quot;`).replaceAll(`'`,`&#39;`);async function x(t,a){let[h,_]=await Promise.all([v(t),fetch(`./travel-script.js`)]);if(!_.ok)throw Error(`Offline travel script unavailable. Check your offline setup.`);let x=await _.text();if(x.trim().startsWith(`<`))throw Error(`Reload Safar to update the travel file.`);let S=JSON.stringify({journey:t,twelve:a.twelve,feet:a.feet}).replaceAll(`<`,`\\u003c`),{legs:C,rules:w}=t,T=d(C),E=f(C),D=C[0].from.zone,O=e=>Math.round(a.feet?e/.3048:e)+(a.feet?` ft`:` m`),k=e=>{let t=e.event,n=t?.display??e.t,i=t?r[t.key]+(c(t.basis)?` *`:``):e.label,d=t?p(t.point)+` · `+O(t.point.altitude)+(t.point.gap?` · interpolated`:``)+(t.direction===`forward`?``:` · `+t.direction):g(C[e.leg]);return`<button class="entry ${t?``:`mark`}" data-at="${e.t}">
      <span class="times"><b>${s(n,`UTC`,a.twelve)} UTC</b><small>${l(n,`UTC`,!0)}</small></span>
      <span><b>${b(i)}</b><small>${s(n,e.zone,a.twelve)} ${u(n,e.zone)}<br>${l(n,e.zone)}</small></span>
      <span>${b(d)}<small>${o(e.t-T)} from departure</small></span></button>`};return`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${b(t.name)} · Safar</title><style>${y}</style></head>
<body>
<header><b>Safar · Offline travel file</b><h1>${b(t.name)}</h1>
<p>${l(T,D,!0)} · ${o(E-T)} · ${Math.round(C.reduce((e,t)=>e+(t.km??0),0)).toLocaleString(`en-US`)} km</p></header>
<figure><img alt="Map of this journey" src="${h}"><figcaption>Green stops · Gold prayer and sunrise crossings · Dotted gaps · Natural Earth</figcaption></figure>
<section><h2>Prayer timeline</h2><p>UTC and approximate local times. Select a row to inspect that position.</p>
${m(C,t.events).map(k).join(``)}
<p><small>* High-latitude estimate. Reverse crossings and rule changes need special consideration. Check local guidance.</small></p></section>
<section id="explore" hidden><h2>Explore the route</h2>
<button id="now">Jump to now</button><label for="at" id="progress"></label><input id="at" type="range" step="1">
<p id="position"></p><b id="local"></b><p id="height"></p><p id="qibla"></p>
<div id="day"></div><small>Local times if you stayed at this point all day. * Estimated time.</small></section>
<details><summary>All solar and prayer crossings</summary>${m(C,t.events,!0).map(k).join(``)}</details>
<section><h2>Itinerary</h2>
${C.map(e=>`<p><b>${b(g(e))}</b> · ${e.source}</p><small>${b((e.notes||[]).join(` `))} ${e.evidence?`Track `+b(e.evidence.callsign)+` from `+b(e.evidence.date)+` · `+e.evidence.n+` observations.`:``}</small>`).join(``)}
</section>
<footer><p>${b(e[w.method].name)} · ${i[w.school]} · ${w.shadow===1?`One shadow`:`Two shadows`} · ${n[w.high]}. ${w.dip?`Height adjustment enabled.`:`Height adjustment disabled.`}</p>
<p>Plans use estimated positions and times. The travel file works offline. Open it in a browser with JavaScript to calculate times between stops. Keep your file private.</p>
<p><a href="https://nabil-2.github.io/safar/">Safar</a> · <a href="https://github.com/nabil-2/safar/blob/main/docs/data.md">Data sources</a> · Flight data from adsb.lol via adsb.aero or the Safar archive · © OpenStreetMap contributors · ODbL 1.0 · GeoNames CC BY 4.0 · NOAA ETOPO · Mapzen</p></footer>
<script id="data" type="application/json">${S}<\/script>
<script>${x.replace(/<\/script/gi,`<\\/script`)}<\/script></body></html>`}export{x as travelFile};