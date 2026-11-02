// Checks TAP format against FCNC's, path correctness, SVG round trip and the ZIP writer.
const fs=require('fs'),E=require('./engine.js');
const dir='C:/Users/Le221/Documents/Ba+1 ';
(async()=>{
 const parts=[];for(const n of ['01','02','03','04'])parts.push(...E.buildParts(E.parseSVG(fs.readFileSync(dir+n+'.svg','utf8')).shapes).parts);
 const box={x:1.5,y:1,w:15,h:18};
 const r=await E.nest(parts,{sheetW:1000,sheetH:480,gap:5,margin:8,seconds:2,startBox:box});
 const files=[];let bad=0;
 r.sheets.forEach((items,i)=>{
  const st=E.buildStroke(items,{box});
  const tap=E.toTAP(st.path,{name:'Foam '+i+'.tap',feed:500,power:300,date:'11/1/2026 5:00:00 AM'});
  const L=tap.split('\r\n');
  if(i==0){console.log(JSON.stringify(L.slice(0,8)));console.log(JSON.stringify(L.slice(-4)));}
  const lineRe=/^N\d{5,} G1 X-?\d+\.\d\d +Y-?\d+\.\d\d $/;
  const g=L.filter(l=>/ G1 /.test(l)); if(!g.every(l=>lineRe.test(l)&&l.indexOf('Y')>=0))bad++;
  const col=new Set(g.slice(0,2000).map(l=>l.replace(/^N\d+ /,'').indexOf('Y')));
  const P=g.map(l=>{const m=/X(-?[\d.]+) +Y(-?[\d.]+)/.exec(l);return[+m[1],+m[2]]});
  // bounds, every contour vertex on the path, bridges cross no other shape
  const b=E.bboxOf(P);const key=q=>q[0].toFixed(1)+','+q[1].toFixed(1);
  const set=new Set();for(let k=0;k<P.length-1;k++){const a=P[k],c=P[k+1],d=Math.hypot(c[0]-a[0],c[1]-a[1]),n=Math.ceil(d/0.05);for(let t=0;t<=n;t+=1)set.add(key([a[0]+(c[0]-a[0])*t/n,a[1]+(c[1]-a[1])*t/n]));}
  let miss=0,total=0;const near=q=>{for(const dx of[-.1,0,.1])for(const dy of[-.1,0,.1])if(set.has(key([q[0]+dx,q[1]+dy])))return true;return false};
  for(const it of items)for(const c of it.outers.concat(it.holes))for(const q of c){total++;if(!near(q))miss++;}
  let cross=0;for(const [a,c] of st.bridges){for(const it of items)for(const poly of it.outers.concat(it.holes))for(let k=0;k<poly.length;k++){const p=poly[k],q=poly[(k+1)%poly.length];const end=(u)=>{const vx=q[0]-p[0],vy=q[1]-p[1],t=Math.max(0,Math.min(1,((u[0]-p[0])*vx+(u[1]-p[1])*vy)/(vx*vx+vy*vy)));return Math.hypot(u[0]-p[0]-t*vx,u[1]-p[1]-t*vy)<0.02;}; if(E.segCross(a,c,p,q)&&!end(a)&&!end(c)){cross++;console.log('   X',a,c,'near',p);}}}
  const closed=Math.hypot(P[0][0]-P[P.length-1][0],P[0][1]-P[P.length-1][1]);
  console.log('sheet',i+1,'lines',g.length,'bbox',[b.x0,b.y0,b.x1,b.y1].join(' '),'contour pts missed',miss+'/'+total,'bridge crossings',cross,'bridges',st.bridges.length,'maxBridge',Math.max(...st.bridges.map(([a,c])=>Math.hypot(a[0]-c[0],a[1]-c[1]))).toFixed(1),'end-start',closed.toFixed(2));
  // round trip through exported SVG
  const svg=E.toSVG(items,1000,480,box);const back=E.parseSVG(svg);const bp=E.buildParts(back.shapes);
  console.log('   SVG round trip parts',bp.parts.length,'of',items.length,'markers',back.markers.length,'page',back.page.w,back.page.h);
  files.push({name:`Foam ${i+1}.tap`,text:tap},{name:`Foam ${i+1}.svg`,text:svg});
 });
 console.log('bad format sheets',bad);
 const buf=Buffer.from(await E.makeZip(files).arrayBuffer());fs.writeFileSync(process.argv[2],buf);
 // no-box and qty paths
 const one=E.buildStroke(r.sheets[0],{x:0,y:0});console.log('no-box stroke start/end',one.path[0],one.path[one.path.length-1],'unlinked',one.unlinked);
 const q=[...parts.slice(0,3),...parts.slice(0,3)];const r2=await E.nest(q,{seconds:.3});console.log('copies placed',r2.sheets.flat().length,'of',q.length);
 const huge={outers:[[[0,0],[2000,0],[2000,100],[0,100]]],holes:[],area:2e5,bbox:{x0:0,y0:0,x1:2000,y1:100}};const r3=await E.nest([huge,parts[0]],{seconds:.2});console.log('oversize unplaced',r3.unplaced.length,'sheets',r3.sheets.length);
 const r4=await E.nest([huge],{seconds:.1});console.log('only oversize: sheets',r4.sheets.length,'unplaced',r4.unplaced.length);
})();
