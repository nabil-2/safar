import{G as e,H as t,V as n,_ as r,b as i,l as a,o,r as s,s as c,z as l}from"./schedule-DWG9-keu.js";import{F as u,N as d,it as f,nt as p}from"./index-BikPIVjH.js";import{d as m,i as h,n as g,r as _,u as v}from"./Trips-B77--VXk.js";var y=`
  *{box-sizing:border-box}
  body{margin:0 auto;width:min(780px,92%);color:#163537;background:#f7f8f5;font:15px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
  header{margin:28px 0 18px}header b{font-size:13px;text-transform:uppercase;letter-spacing:.1em}
  header b,h2,a{color:#08685a}
  header nav{display:flex;flex-wrap:wrap;column-gap:20px;row-gap:5px;font-weight:630;font-size:14px;margin-top:12px}
  section,details{scroll-margin:15px}
  h1,h2{font-family:Georgia,serif;letter-spacing:-.03em;font-weight:500;line-height:1.15;margin:7px 0}
  h1{font-size:37px}h2{font-size:26px;margin-top:3px}
  p{margin:6px 0}
  small,figcaption,footer{font-size:13px;color:#516c6a}
  section,figure,details{margin:16px 0;padding:20px;border:1px solid #dfe7df;border-radius:17px;background:white}
  figure{overflow:hidden;padding:0;scroll-margin:16px}
  figcaption{padding:9px 18px}
  img{width:100%;display:block;height:auto}
  #map{position:relative}
  #map.pick{cursor:crosshair}
  #pin{pointer-events:none;position:absolute;transform:translate(-50%,-50%);border-radius:50%;width:17px;height:17px;background:#ac2949;border:3px solid white;box-shadow:0 0 0 5px #ac294933,0 1px 5px #38203780}
  #explore{background:#e6f4ee;padding:16px 20px}
  #explore p,#explore b{font-size:14px}
  #focus{font:500 25px/1.25 Georgia,serif;color:#0a4a43}
  #progress{font-size:14px;font-weight:600;display:block;margin-top:8px;font-variant-numeric:tabular-nums}
  #day{font-variant-numeric:tabular-nums}
  #back{font-size:14px;font-weight:620;padding:5px 0 0;text-decoration:underline;color:#08685a}
  #explore small{display:block;color:#415e5b}
  .entry[aria-current]{background:#e9f4ef;border-left:3px solid #087566;padding-left:9px}
  button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;text-align:left;padding:0}
  .entry{width:100%;display:grid;grid-template-columns:125px 155px 1fr;gap:14px;align-items:center;padding:11px 0;border-top:1px solid #dfe7df}
  button.entry:hover{color:#08685a}.entry small{display:block}
  .entry b{font-weight:650;font-size:16px}
  .entry span{overflow-wrap:anywhere}
  .times{font-variant-numeric:tabular-nums}
  .entry.mark{background:#f4f8f6;padding-inline:5px}
  #day{display:grid;grid-template-columns:repeat(6,1fr);margin:14px 0 5px;gap:8px}
  #day div{display:flex;flex-direction:column}
  #at{width:100%;accent-color:#08685a;cursor:pointer;height:24px;margin:2px 0}
  #now,#next{color:#08685a;font-weight:650}
  #now{float:right}
  #comparisons table{width:100%;text-align:left;border-spacing:0;font:inherit;font-variant-numeric:tabular-nums}
  #comparisons td,#comparisons th{font-size:14px;padding:8px 4px 8px 0;border-bottom:1px solid #dfe7df}
  #comparisons th{font-weight:650}
  #comparisons small{display:block}
  summary{cursor:pointer;font-weight:620}
  footer{margin-bottom:40px}
  @media screen and (max-width:610px){
   .entry{grid-template-columns:95px 1fr;gap:4px 10px}.entry span:last-child{grid-column:2}
   section,details,#explore{padding:15px}#day{grid-template-columns:repeat(3,1fr)}
   h1{font-size:30px}
   figcaption{font-size:12px;padding:8px 15px}
  }
  @media print{
    body{width:100%;font-size:12px;line-height:1.28;background:white}
    header{margin:0 0 8px}header b{font-size:11px}
    h1{font-size:25px}h2{font-size:21px}
    small,footer,figcaption{font-size:11.5px}
    section,figure,details{margin:10px 0;border-radius:12px}
    section,details{padding:10px 14px}
    figcaption{text-align:center;padding:5px}
    .entry{break-inside:avoid;padding:5px 0;grid-template-columns:20% 30% 1fr;gap:12px}
    .entry b{font-size:13px}
    .entry[aria-current]{background:none;padding-left:0;border-left:0}
    .entry small br{display:none}
    figure,footer,#nearby,#comparisons details,tr{break-inside:avoid}
    h2,summary{break-after:avoid}
    #explore,#pin,details,.interactive,#instructions,header nav{display:none}
    #comparisons details[open],details.drive[open]{display:block}
    img{max-height:175px;object-fit:contain}
  }
`,b=e=>e.replaceAll(`&`,`&amp;`).replaceAll(`<`,`&lt;`).replaceAll(`>`,`&gt;`).replaceAll(`"`,`&quot;`).replaceAll(`'`,`&#39;`);async function x(e,t){let[n,r]=await Promise.all([g(e),fetch(`./travel-script.js`)]);if(!r.ok)throw Error(`Offline travel script unavailable. Check your offline setup.`);let i=await r.text();if(i.trim().startsWith(`<`))throw Error(`Reload Safar to update the travel file.`);return S(e,t,n,i)}function S(g,x,S,C){let w=JSON.stringify({journey:g,twelve:x.twelve,feet:x.feet}).replaceAll(`<`,`\\u003c`),{legs:T,rules:E}=g,D=_(g),O=d(T),k=u(T),A=T[0].from.zone,j=e=>Math.round(x.feet?e/.3048:e)+(x.feet?` ft`:` m`),M=D.map(({name:e,zone:n,prayer:r,label:a,sunrise:l})=>{let u=e=>o(e,n,x.twelve)+` `+i(e,n),d=l?`Sunrise `+u(l.display)+(s(l.basis)?` *`:``):``;return`<div class="entry">
      <span class="times">${r?`<b>`+u(r.display)+`</b><small>`+c(r.display,n,!0)+`</small>`:`—`}</span>
      <span><b>${r?t[r.key]+(s(r.basis)?` *`:``):`—`}</b><small>${b(e)}</small></span>
      <span>${a}<small>${d}${r?.conflict?` Overlapping times.`:``}${r?.skippedOffset?` Offset skipped.`:``}</small></span>
      </div>`}).join(``),N=e=>{let n=e.event,r=n?.display??e.t,l=n?t[n.key]+(s(n.basis)?` *`:``):e.label,u=n?p(n.point)+` · `+j(n.point.altitude)+(n.point.gap?` · interpolated`:``)+(n.skippedOffset?` · offset skipped`:``)+(n.conflict?` · check overlapping times`:``)+(n.direction===`forward`?``:` · `+n.direction):m(T[e.leg]);return`<button class="entry ${n?``:`mark`}" data-at="${e.t}" data-leg="${e.leg}" data-name="${b(l)}">
      <span class="times"><b>${o(r,`UTC`,x.twelve)} UTC</b><small>${c(r,`UTC`,!0)}</small></span>
      <span><b>${b(l)}</b><small>${o(r,e.zone,x.twelve)} ${i(r,e.zone)} <br>${c(r,e.zone)}</small></span>
      <span>${b(u)}<small>${a(e.t-O)} from departure</small></span></button>`};return`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${b(g.name)} · Safar</title><style>${y}</style></head>
<body>
<header><b>Safar · Offline travel file</b><h1>${b(g.name)}</h1>
<p>${c(O,A,!0)} · ${a(k-O)} · ${f(T.reduce((e,t)=>e+(t.km??0),0))}</p>
<nav><a href="#events">Prayer timeline</a><a href="#nearby">Before &amp; after</a><a href="#itinerary">Itinerary</a></nav></header>
<main>
<figure id="overview">
<div id="map"><img alt="Map of this journey" width="1400" height="500" draggable="false" src="${S}"><span id="pin" hidden></span></div>
<div id="explore" hidden>
<div id="focus">Explore the route</div>
<button id="now">Jump to now</button><label for="at" id="progress"></label><input id="at" type="range" step="1" aria-label="Time along the journey">
<button id="next" hidden></button>
<p id="position"></p><b id="local"></b><div id="rounding" hidden><small>These clocks show the crossing instant. The heading uses your rounding settings.</small></div>
<p id="height"></p><p id="step"></p><p id="qibla"></p>
<div id="day"></div><small>Local times if you stayed at this point all day. * Estimated time.</small>
<button id="back" hidden>Return to selected row</button></div>
<figcaption>Green stops · Gold prayer and sunrise crossings · Dashed gaps · Natural Earth<span id="instructions" hidden><br>Tap the path or move the slider to explore your journey.</span></figcaption></figure>
<section id="events"><h2>Prayer timeline</h2><p>UTC and approximate local times. <span class="interactive">Select a row to inspect that position.</span></p>
${v(T,g.events).map(N).join(``)}
<p><small>* High-latitude estimate. Reverse crossings and rule changes need special consideration. Check local guidance.</small></p></section>
<section id="nearby"><h2>Before &amp; after the trip</h2><p>${h(D.some(e=>e.airport))}</p>
${M}</section>
<div id="comparisons"></div>
${T.filter(e=>e.directions?.length).map(e=>`<details class="drive">
<summary>Driving directions · ${b(m(e))}</summary>
<p><small>Select a step to see the planned position. Follow current road signs. OSRM · © OpenStreetMap contributors</small></p>
${e.directions.map((t,n)=>`<button class="entry" data-at="${t.t}" data-leg="${T.indexOf(e)}" data-name="Driving step ${n+1}">
<span>${n+1} · ${f(t.km)}</span>
<span>${o(t.t,`UTC`,x.twelve)} UTC<small>${r(t.t-O)}</small></span>
<span>${b(t.instruction)}</span></button>`).join(``)}
</details>`).join(``)}
<details><summary>All solar and prayer crossings</summary>${v(T,g.events,!0).map(N).join(``)}</details>
<section id="itinerary"><h2>Itinerary</h2>
${T.map(e=>`<p><b>${b(m(e))}</b> · ${e.source}</p><small>${b((e.notes||[]).join(` `))} ${e.evidence?`Track `+b(e.evidence.callsign)+` from `+b(e.evidence.date)+` · `+e.evidence.n+` observations.`:``}</small>`).join(``)}
</section></main>
<footer><p>${b(n[E.method].name)} · ${e[E.school]} · ${E.shadow===1?`One shadow`:`Two shadows`} · ${l[E.high]}. ${E.dip?`Height adjustment enabled.`:`Height adjustment disabled.`}</p>
<p>Plans use estimated positions and times. The travel file works offline. Open it in a browser with JavaScript to calculate times between stops. Keep your file private.</p>
<p><a href="https://nabil-2.github.io/safar/">Safar</a> · <a href="https://github.com/nabil-2/safar/blob/main/docs/data.md">Data sources</a> · Flight data from adsb.lol, adsb.aero and MrAirspace · © OpenStreetMap contributors · ODbL 1.0 · GeoNames CC BY 4.0 · NOAA ETOPO · Mapzen</p></footer>
<script id="data" type="application/json">${w}<\/script>
<script>${C.replace(/<\/script/gi,`<\\/script`)}<\/script></body></html>`}export{x as travelFile};