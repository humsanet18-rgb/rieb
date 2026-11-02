// Nests all sample letters, then independently checks spacing, bounds and the cut path.
const fs = require('fs'), E = require('./engine.js');
const dir = 'C:/Users/Le221/Documents/Ba+1 ';
const distPolys = (A, B) => { let b = 1e9; const n=(P)=>{const o=[];P.forEach((q,i)=>{const r=P[(i+1)%P.length],d=Math.hypot(r[0]-q[0],r[1]-q[1]),k=Math.max(1,Math.ceil(d/1));for(let t=0;t<k;t++)o.push([q[0]+(r[0]-q[0])*t/k,q[1]+(r[1]-q[1])*t/k]);});return o;}; const a=n(A),c=n(B); const cs=20,G=new Map(); for(const q of c){const k=Math.floor(q[0]/cs)+','+Math.floor(q[1]/cs);(G.get(k)||G.set(k,[]).get(k)).push(q);} for(const q of a){const cx=Math.floor(q[0]/cs),cy=Math.floor(q[1]/cs);for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const r of G.get((cx+i)+','+(cy+j))||[]){const d=Math.hypot(q[0]-r[0],q[1]-r[1]);if(d<b)b=d;}} return b; };
function gapStats(items){ let min=1e9,hits=0; for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){ const a=E.bboxOf([].concat(...items[i].outers)),b=E.bboxOf([].concat(...items[j].outers)); if(a.x0>b.x1+30||b.x0>a.x1+30||a.y0>b.y1+30||b.y0>a.y1+30)continue; for(const p of items[i].outers)for(const q of items[j].outers){ if(E.pointInPoly(p[0],q)||E.pointInPoly(q[0],p))hits++; const d=distPolys(p,q); if(d<min)min=d; } } return {min,hits}; }
(async()=>{
  const all=[]; 
  for(const n of ['01','02','03','04']){ const s=E.parseSVG(fs.readFileSync(dir+n+'.svg','utf8')); const b=E.buildParts(s.shapes); const g=gapStats(b.parts); const bb=E.bboxOf([].concat(...b.parts.flatMap(p=>p.outers))); console.log('manual',n,'parts',b.parts.length,'min gap',g.min.toFixed(1),'bbox',[bb.x0,bb.y0,bb.x1,bb.y1].map(v=>v.toFixed(1)).join(' '),'fill',(b.parts.reduce((s,p)=>s+p.area,0)/480000*100).toFixed(1)+'%'); all.push(...b.parts); }
  const total=all.reduce((s,p)=>s+p.area,0); console.log('total parts',all.length,'area m2',(total/1e6).toFixed(3),'in sheets',(total/480000).toFixed(2));
  for(const cfg of JSON.parse(process.argv[2]||'[{}]')){
    const o=Object.assign({sheetW:1000,sheetH:480,gap:5,margin:8,angles:[0,90,180,270],cell:3,fineCell:1.25,seconds:6,startBox:{x:2,y:2,w:14,h:18}},cfg);
    const t0=Date.now(); const r=await E.nest(all,o); const dt=Date.now()-t0;
    console.log('\ncfg',JSON.stringify(cfg),'time',dt,'passes',r.passes,'sheets',r.sheets.length,'unplaced',r.unplaced.length);
    r.sheets.forEach((items,i)=>{ const g=gapStats(items); const bb=E.bboxOf([].concat(...items.flatMap(p=>p.outers))); const st=E.buildStroke(items,{box:o.startBox});
      console.log(' sheet',i+1,'parts',items.length,'fill',(items.reduce((s,p)=>s+p.area,0)/480000*100).toFixed(1)+'%','minGap',g.min.toFixed(2),'contained',g.hits,'bbox',[bb.x0,bb.y0,bb.x1,bb.y1].map(v=>v.toFixed(0)).join(' '),'cut',(E.pathLength(st.path)/1000).toFixed(1)+'m','unlinked',st.unlinked,'pts',st.path.length); });
    if(process.argv[3]) fs.writeFileSync(process.argv[3],JSON.stringify({sheets:r.sheets.map(items=>({items,stroke:E.buildStroke(items,{box:o.startBox})}))}));
  }
})();
