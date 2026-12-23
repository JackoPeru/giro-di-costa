import * as THREE from '/vendor/three.module.js';
import {trackAt, TRACK_LENGTH, HALF_WIDTH, CURRENT_COURSE} from './track.mjs';
import {LAYOUT_SCALE} from './courses.mjs';

const TAU = Math.PI * 2;
const colors = new Map();
function linearColor(hex) {
  if (!colors.has(hex)) colors.set(hex, new THREE.Color(hex));
  return colors.get(hex);
}
function local(x, y, z, cx, cy, cz, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [cx + x * c + z * s, cy + y, cz - x * s + z * c];
}
class Batch {
  constructor(coarse=false) { this.positions = []; this.colors = []; this.coarse=coarse; }
  tri(a, b, c, hex, sa=1, sb=sa, sc=sa) {
    const col = linearColor(hex);
    this.positions.push(...a, ...b, ...c);
    this.colors.push(col.r*sa,col.g*sa,col.b*sa, col.r*sb,col.g*sb,col.b*sb, col.r*sc,col.g*sc,col.b*sc);
  }
  quad(a, b, c, d, hex, sa=1, sb=sa, sc=sa, sd=sa) {
    this.tri(a,b,c,hex,sa,sb,sc); this.tri(a,c,d,hex,sa,sc,sd);
  }
  box(x, y, z, w, h, d, hex, yaw = 0) {
    const p = (a, b, c) => local(a * w / 2, b * h / 2, c * d / 2, x, y, z, yaw);
    const v = [p(-1,-1,-1),p(1,-1,-1),p(1,1,-1),p(-1,1,-1),
      p(-1,-1,1),p(1,-1,1),p(1,1,1),p(-1,1,1)];
    const shades=[.96,.90,.88,1.02,1.07,.72];
    const shade=(i,f)=>shades[f]*((i & 2)===0 ? .76 : 1.02);
    for (let f=0;f<BOX_FACES.length;f++) {
      const [a,b,c,e]=BOX_FACES[f];
      this.quad(v[a],v[b],v[c],v[e],hex,shade(a,f),shade(b,f),shade(c,f),shade(e,f));
    }
  }
  pipe(a, b, r0, r1, n, hex, caps=true) {
    if(this.coarse) n=Math.min(n,4);
    const dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2], len=Math.hypot(dx,dy,dz);
    if (!len) return;
    const ux=dx/len, uy=dy/len, uz=dz/len;
    let vx,vy,vz;
    if (Math.abs(uy) < 0.9) { vx=-uz; vy=0; vz=ux; }
    else { vx=uy; vy=-ux; vz=0; }
    const vl=Math.hypot(vx,vy,vz); vx/=vl; vy/=vl; vz/=vl;
    const wx=uy*vz-uz*vy, wy=uz*vx-ux*vz, wz=ux*vy-uy*vx;
    const ring = (p,r,t) => [p[0]+r*(vx*Math.cos(t)+wx*Math.sin(t)),
      p[1]+r*(vy*Math.cos(t)+wy*Math.sin(t)), p[2]+r*(vz*Math.cos(t)+wz*Math.sin(t))];
    for (let i=0;i<n;i++) {
      const t=TAU*i/n, u=TAU*(i+1)/n, p=ring(a,r0,t), q=ring(a,r0,u);
      const m=(t+u)/2, nx=vx*Math.cos(m)+wx*Math.sin(m), ny=vy*Math.cos(m)+wy*Math.sin(m), nz=vz*Math.cos(m)+wz*Math.sin(m);
      const facet=.95+.09*(-.50*nx+.65*ny-.55*nz);
      const lo=facet*(uy>.7?.73:uy<-.7?1.04:.91), hi=facet*(uy>.7?1.04:uy<-.7?.73:.99);
      if(r1===0) {
        this.tri(p,q,b,hex,lo,lo,hi);
        if(caps) this.tri(a,q,p,hex,lo);
      } else {
        const r=ring(b,r1,u),s=ring(b,r1,t);
        this.quad(p,q,r,s,hex,lo,lo,hi,hi);
        if(caps && (!this.coarse || Math.max(r0,r1)>.5)) {
          this.tri(a,q,p,hex,lo);
          if(caps!=='base') this.tri(b,s,r,hex,hi);
        }
      }
    }
  }
  cone(x, y, z, r0, r1, h, n, hex, caps=true) {
    this.pipe([x,y,z],[x,y+h,z],r0,r1,n,hex,caps);
  }
  ellipsoid(x,y,z,rx,ry,rz,hex,n=8,rings=4,yaw=0) {
    if(this.coarse) { n=Math.min(n,5); rings=Math.min(rings,2); }
    const point = (i,j) => {
      const a=TAU*i/n, b=-Math.PI/2+Math.PI*j/rings, v=Math.cos(b);
      return local(rx*v*Math.cos(a),ry*Math.sin(b),rz*v*Math.sin(a),x,y,z,yaw);
    };
    for(let j=0;j<rings;j++) for(let i=0;i<n;i++) {
      const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1);
      const lo=.74+.32*j/rings,hi=.74+.32*(j+1)/rings;
      if(j===0) this.tri(a,c,d,hex,lo,hi,hi);
      else if(j===rings-1) this.tri(a,b,c,hex,lo,lo,hi);
      else this.quad(a,b,c,d,hex,lo,lo,hi,hi);
    }
  }
  bulb(x,y,z,rx,ry,rz,hex) {
    const top=[x,y+ry,z],bottom=[x,y-ry,z];
    const ring=i=>[x+rx*Math.cos(TAU*i/3),y,z+rz*Math.sin(TAU*i/3)];
    for(let i=0;i<3;i++) {
      const a=ring(i),c=ring(i+1);
      this.tri(a,c,top,hex,1.12,1.12,.95);
      this.tri(c,a,bottom,hex,1.12,1.12,.78);
    }
  }
  disk(x,y,z,rx,rz,hex,n=12,yaw=0,center=1,edge=center) {
    if(this.coarse) n=Math.min(n,8);
    const p = t => local(rx*Math.cos(t),0,rz*Math.sin(t),x,y,z,yaw);
    for(let i=0;i<n;i++) this.tri([x,y,z],p(TAU*i/n),p(TAU*(i+1)/n),hex,center,edge,edge);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
  chunks(size) {
    const chunks=new Map();
    for(let i=0;i<this.positions.length;i+=9) {
      const p=this.positions;
      const key=Math.floor((p[i]+p[i+3]+p[i+6])/(3*size))+','+
        Math.floor((p[i+2]+p[i+5]+p[i+8])/(3*size));
      if(!chunks.has(key)) chunks.set(key,new Batch());
      const b=chunks.get(key);
      for(let j=i;j<i+9;j++) { b.positions.push(p[j]); b.colors.push(this.colors[j]); }
    }
    return new Map([...chunks].map(([key,b])=>[key,b.geometry()]));
  }
}
const DRAW_GROUP_VERTICES=16*3;
function prepareWorldGeometry(geometry) {
  geometry.computeBoundingBox(); geometry.boundingBox.expandByScalar(.01);
  const positions=geometry.getAttribute('position');
  if(geometry.index || positions.count<=DRAW_GROUP_VERTICES) return;
  const bounds=[],point=new THREE.Vector3();
  for(let i=0;i<positions.count;) {
    const box=new THREE.Box3(),end=Math.min(i+DRAW_GROUP_VERTICES,positions.count);
    for(;i<end;i++) box.expandByPoint(point.fromBufferAttribute(positions,i));
    bounds.push(box.expandByScalar(.01));
  }
  geometry.userData.drawBounds=bounds;
}
function worldInView(geometry,frustum) {
  if(!frustum.intersectsSphere(geometry.boundingSphere)||!frustum.intersectsBox(geometry.boundingBox)) return false;
  const bounds=geometry.userData.drawBounds;
  if(!bounds) return true;
  let start=0,end=bounds.length;
  while(start<end&&!frustum.intersectsBox(bounds[start])) start++;
  while(end>start&&!frustum.intersectsBox(bounds[end-1])) end--;
  if(start===end) return false;
  const first=start*DRAW_GROUP_VERTICES,count=Math.min(end*DRAW_GROUP_VERTICES,geometry.getAttribute('position').count)-first;
  if(geometry.drawRange.start!==first||geometry.drawRange.count!==count) geometry.setDrawRange(first,count);
  return true;
}
const BOX_FACES = [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]];
function roadPoint(s, offset, rise=0) {
  const p=trackAt(s);
  return [p.x+p.rx*offset,p.y+rise,p.z+p.rz*offset];
}
function vergePoint(s, side) {
  const p=trackAt(s);
  const width=side*p.curvature>0 ? Math.min(HALF_WIDTH+3.4,.97/Math.abs(p.curvature)) : HALF_WIDTH+3.4;
  return [p.x+p.rx*side*width,CURRENT_COURSE.id==='5'?-.18:-.86,p.z+p.rz*side*width];
}
function strip(b,s,t,a,c,up,hex,sa=1,sb=sa,sc=sa,sd=sa) {
  b.quad(roadPoint(s,a,up),roadPoint(t,a,up),roadPoint(t,c,up),roadPoint(s,c,up),hex,sa,sb,sc,sd);
}
const ROAD_CELL=40;
let roadCells;
function indexRoad() {
  roadCells=new Map();
  for(let s=0;s<TRACK_LENGTH;s+=4) {
    const p=trackAt(s),key=Math.floor(p.x/ROAD_CELL)+','+Math.floor(p.z/ROAD_CELL);
    if(!roadCells.has(key)) roadCells.set(key,[]);
    roadCells.get(key).push({...p,s});
  }
}
function nearRoad(x,z,radius,accept=()=>true) {
  for(let i=Math.floor((x-radius)/ROAD_CELL);i<=Math.floor((x+radius)/ROAD_CELL);i++)
    for(let j=Math.floor((z-radius)/ROAD_CELL);j<=Math.floor((z+radius)/ROAD_CELL);j++)
      for(const p of roadCells.get(i+','+j)||[])
        if((p.x-x)**2+(p.z-z)**2<radius*radius && accept(p)) return true;
  return false;
}
function otherRoadNear(s,x,z,y,radius,lowerOnly=false) {
  return nearRoad(x,z,HALF_WIDTH+radius+1,p=>{
    const gap=Math.abs(p.s-s);
    return Math.min(gap,TRACK_LENGTH-gap)>HALF_WIDTH*5.2 &&
      (lowerOnly?p.y<y-3:Math.abs(p.y-y)<3);
  });
}
function makeRandom() {
  let n=19470923;
  return () => { n=(Math.imul(n,1664525)+1013904223)>>>0; return n/4294967296; };
}

// Sky colors run from zenith to horizon to ground. Ridge colors run from foot to summit.
const THEMES={
  1:{sky:['#427eb6','#a8c9e0','#879db4'],ground:['#dcebf1','#e6f1f5','#d2e3ed'],
    ridge:['#758fa5','#8da6b9','#d5e5ee','#f0f7fa'],verge:'#bbcfd9',
    light:['#e4f2ff','#b3c9df',1.65,'#fff0d6',2.2,-.4,.75,-.8],orb:[-.38,.40,-1,'#fff2cd',19,false],fog:.0024},
  2:{sky:['#323961','#f1a567','#96647c'],ground:['#d9b8a0','#e4c8ad','#cfad98'],
    ridge:['#725b70','#936d79','#d1a493','#e5c4aa'],verge:'#b98e70',
    light:['#ffe0ae','#b98ca1',1.55,'#ffd09b',2.0,-.8,.65,-.4],orb:[-.5,.24,-1,'#ffd99e',18,false],fog:.0030},
  3:{sky:['#555b86','#d99c80','#9d7680'],ground:['#a99591','#b5a19a','#9d8c8d'],
    ridge:['#645a70','#806779','#a1828a','#c6a19e'],verge:'#88787a',
    light:['#ffdfce','#a79bb7',1.55,'#ffd3ab',2.0,-.6,.8,-.4],orb:[-.35,.34,-1,'#ffd4ab',16,false],fog:.0035},
  4:{sky:['#477c78','#a7c3ab','#819982'],ground:['#647d66','#71856d','#5f775f'],
    ridge:['#426653','#52735e','#688571','#829889'],verge:'#667e60',
    light:['#dae9dc','#a4b8aa',1.7,'#e1ead5',1.45,-.4,1,-.5],orb:[-.3,.35,1,'#e9ebd0',15,false],fog:.0052},
  5:{sky:['#45578f','#a6bace','#6b89a5'],ground:['#8ab768','#8db96b','#86b363'],
    ridge:['#78976b','#829d71','#8e9c73','#97a478'],verge:'#879c5d',
    light:['#d9e8ff','#a1b9c9',1.65,'#ffd7a3',2.0,-.8,.65,.6],orb:[-.45,.12,-1,'#ffe2ac',18,false],fog:.0026},
  6:{sky:['#3279ae','#b4deee','#7db6cb'],ground:['#75b9cb','#85c6d6','#69b0c5'],
    ridge:['#438aa6','#66afc3','#a8d7e3','#e2f4f4'],verge:'#69a4b6',
    light:['#d7f0ff','#9cc9df',1.7,'#e7f6ff',2.25,-.6,.9,-.6],orb:[-.45,.40,-1,'#f2fcff',20,false],fog:.0021},
  7:{sky:['#35465e','#8599ad','#607285'],ground:['#a8b8c5','#b4c3ce','#9facba'],
    ridge:['#49566b','#647487','#91a3b4','#d4e1eb'],verge:'#889cac',
    light:['#c9dded','#8799b0',1.7,'#d9e7f4',1.65,-.7,.9,-.3],orb:[-.4,.31,-1,'#c7d7e2',17,false],fog:.0034},
  8:{sky:['#111331','#414476','#24274d'],ground:['#3e4969','#465574','#384462'],
    ridge:['#303956','#40496c','#60698a','#888eae'],verge:'#505b7b',
    light:['#a7c7ff','#8d86b5',1.5,'#8fe6dc',1.7,.5,.75,-.7],orb:[.48,.36,-1,'#d1e6f8',17,true],fog:.0030},
  9:{sky:['#4f365d','#e59264','#9f5c5b'],ground:['#b66042','#c2704d','#a95841'],
    ridge:['#884c40','#a55d48','#bd7655','#d38b65'],verge:'#a4583e',
    light:['#ffd4b1','#c08583',1.55,'#ffb378',2.15,-.7,.55,.8],orb:[-.5,.23,1,'#ffe1a1',21,false],fog:.0026},
  10:{sky:['#8faac0','#d3e2e8','#aebfc8'],ground:['#dce5e8','#e7edef','#d7e1e6'],
    ridge:['#bccbd5','#cbd8e0','#dce6ea','#edf2f2'],verge:'#beced5',
    light:['#e9f1f5','#bdcbd3',1.8,'#e2edf2',1.5,-.4,1,.6],orb:[-.4,.36,1,'#f9f8ed',26,false],fog:.0060},
  11:{sky:['#596f94','#e2b588','#a38881'],ground:['#e4e9e9','#eef0ee','#d7e1e6'],
    ridge:['#6d8191','#8496a3','#b2bfc7','#e4e6df'],verge:'#aabcc4',
    light:['#e8efff','#bdcfe0',1.65,'#ffe4c5',1.9,-.6,.55,-.7],orb:[-.35,.20,-1,'#ffdea2',23,false],fog:.0037},
  12:{sky:['#111d37','#344360','#202c45'],ground:['#45566a','#506276','#3d5064'],
    ridge:['#303f52','#41526a','#566b80','#78879a'],verge:'#4a6070',
    light:['#a9c5ed','#777f9b',1.55,'#bfd5f5',1.55,.5,.9,-.8],orb:[.33,.33,-1,'#e6e9d8',24,true],fog:.0036}
};
function buildWater(b,random) {
  const water=['#269cb5','#289eb6','#2aa0b7','#2ca1b8','#2b9fb5'];
  const n=24, size=56*LAYOUT_SCALE;
  const p=(i,j)=>{
    const x=(i-n/2)*size,z=(j-n/2)*size;
    return [x,-5.7+Math.sin((x*.071+z*.035)/LAYOUT_SCALE)*.10+
      Math.cos((z*.10-x*.02)/LAYOUT_SCALE)*.08,z];
  };
  const tone=([x,,z])=>.96+.07*Math.sin(x*.018+z*.007)+.04*Math.cos(z*.023-x*.012);
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const a=p(i,j),c=p(i+1,j+1),e=p(i+1,j),d=p(i,j+1);
    b.tri(a,e,c,water[Math.floor(random()*water.length)],tone(a),tone(e),tone(c));
    b.tri(a,c,d,water[Math.floor(random()*water.length)],tone(a),tone(c),tone(d));
  }
  for(let i=n*n*2;i<48*48*2;i++) random();
}
function coastShape(a) { return 1+.045*Math.sin(3*a+.2)+.035*Math.sin(7*a+1.5); }
function coastPoint(a,r,y) {
  const v=coastShape(a)*r;
  return [142*LAYOUT_SCALE*v*Math.cos(a),y,119*LAYOUT_SCALE*v*Math.sin(a)];
}
function buildLand(b,random) {
  const grass=['#8ab768','#8db96b','#86b363','#89b565','#90b96a'];
  const rock=['#bb8b6d','#c49774','#ad8065','#c09778'];
  const rings=[
    [0,.28],[.30,.30],[.60,.28],[.85,.13],[.92,-.10],[.965,-1.0],[.995,-3.15],[1.055,-5.95]
  ];
  const n=96;
  const pt=(j,i)=>{
    const a=TAU*i/n, [r,y]=rings[j];
    return coastPoint(a,r,y+(j>0&&j<5?.07*Math.sin(11*a+j*2):0));
  };
  const shade=(j,i)=>j===0?1:.94+.06*Math.sin(TAU*i/n*5+j*.7);
  for(let j=0;j<rings.length-1;j++) for(let i=0;i<n;i++) {
    const palette=j<3?grass:j===3?['#c7ab7c','#cfb486']:rock;
    const a=pt(j,i),c=pt(j+1,i+1),col=palette[Math.floor(random()*palette.length)];
    b.tri(a,pt(j+1,i),c,col,shade(j,i),shade(j+1,i),shade(j+1,i+1));
    const next=palette[Math.floor(random()*palette.length)];
    if(j>0) b.tri(a,c,pt(j,i+1),next,shade(j,i),shade(j+1,i+1),shade(j,i+1));
  }
  for(let i=n*(rings.length-1)*2;i<160*10*2;i++) random();
  for(let i=0;i<84;i++) {
    const a=TAU*i/84+.025*random(), r=.99+random()*.045;
    const p=coastPoint(a,r,-3.1-random()*.9);
    b.ellipsoid(p[0],p[1],p[2],2+random()*3,1.4+random()*2,2+random()*3,
      rock[i%rock.length],5,2,random()*TAU);
    const f=coastPoint(a,1.075+random()*.04,-5.42);
    b.disk(f[0],f[1],f[2],1.3+random()*2.9,.18+random()*.42,'#9bdbd4',7,a);
  }
  for(let i=0;i<240;i++) {
    const a=random()*TAU,r=1.11+random()*.47,p=coastPoint(a,r,-5.39);
    b.disk(p[0],p[1],p[2],.5+random()*2.3,.035+random()*.11,
      i%3?'#57bfc8':'#8bd3d0',5,.1);
  }
}
// Road, curb, curb accent, edge, shoulder, rail, rail cap, post, paint, tire marks.
const ROAD_SURFACES={
  1:['#384550','#cbdce4','#748a9b','#e2edf0','#a4bac8','#829ba9','#dce9ec','#596f7d','#e3edf0','#293944'],
  2:['#67463e','#e7b45e','#b84736','#f3d09a','#9d7355','#a7784e','#efd197','#775744','#f1cd86','#503b38'],
  3:['#424950','#e3ad38','#353e46','#e9c368','#827469','#87949b','#eac063','#58636b','#f4c656','#303840'],
  4:['#34483e','#adb997','#597345','#d0d3a9','#697a57','#778771','#c4c6a4','#495c4d','#d5d3a3','#293b33'],
  5:['#495964','#f1d9a8','#bd6849','#f3dfb2','#a58869','#83a49b','#e8d5a5','#587974','#f4d28e','#384952'],
  6:['#467d93','#b5e3eb','#55afc9','#d6f1f3','#79b6c8','#76aabb','#c7edf1','#4f8295','#d5f3f4','#346c83'],
  7:['#536270','#b8c5ce','#768898','#d2dbe1','#8496a3','#8296a7','#cbd6dc','#586b78','#d2dee4','#404f5e'],
  8:['#252d48','#41c8bc','#9952ac','#a5dfe6','#404966','#5886a0','#80e6d9','#384964','#92dfeb','#20273e'],
  9:['#56383a','#f0a25b','#ae4536','#efb67a','#885341','#8f6660','#e4a77b','#653f3c','#f3bc79','#442b30'],
  10:['#8396a3','#e5eceb','#829aa9','#eaf1ed','#a9b7bf','#97a9b5','#dce5e7','#687d8b','#e3e8e4','#687e8d'],
  11:['#394752','#c3cbcb','#b99065','#dce0d8','#75848d','#82939e','#d1d9d8','#536674','#d6d5bd','#2c3944'],
  12:['#28384e','#eac082','#61768b','#e7c78e','#526276','#667b8d','#d6bd91','#415367','#ebc88f','#202e43']
};
function buildRoad(b,verge) {
  const n=Math.ceil(TRACK_LENGTH/(b.coarse?9:4.5)), W=HALF_WIDTH, id=Number(CURRENT_COURSE.id);
  const [asphalt,curb,accent,edge,shoulder,rail,cap,post,paint,tire]=ROAD_SURFACES[id];
  const tone=(d,o)=>{
    const phase=TAU*d/TRACK_LENGTH,edge=Math.abs(o/W);
    const grain=id===6 ? .94+.14*Math.sin(phase*36+o*.24)+.06*Math.cos(phase*15-o*.31) :
      id===10 ? .96+.09*Math.sin(phase*27+o*.18)+.04*Math.cos(phase*18-o*.20) :
      .97+.09*Math.sin(phase*19+o*.16)+.05*Math.cos(phase*43-o*.24);
    return grain*(1.08-.34*edge*edge);
  };
  const lanes=[-W,-W*.48,W*.48,W],start={},end={},mid={},first={},second={},ds=TRACK_LENGTH/n;
  for(let i=0;i<n;) {
    let step=1;
    if(!b.coarse && i%2===0 && i+1<n) {
      const a=i*ds,m=(i+1)*ds,c=(i+2)*ds;
      trackAt(a+ds*.5,first); trackAt(m+ds*.5,second);
      if((first.lift>.65)===(second.lift>.65) && Math.floor((a+m)/18)===Math.floor((m+c)/18)) {
        trackAt(a,start); trackAt(c,end); trackAt(m,mid);
        let error=0;
        for(const offset of [-W-3.4,0,W+3.4]) {
          const dx=mid.x+mid.rx*offset-(start.x+start.rx*offset+end.x+end.rx*offset)*.5;
          const dz=mid.z+mid.rz*offset-(start.z+start.rz*offset+end.z+end.rz*offset)*.5;
          const dy=mid.y-(start.y+end.y)*.5;
          error=Math.max(error,dx*dx+dy*dy+dz*dz);
        }
        if(error<.08**2 && Math.abs(mid.y-(start.y+end.y)*.5)<.012) step=2;
      }
    }
    const s=i*ds,t=(i+step)*ds;
    const elevated=trackAt((s+t)/2).lift>.65;
    for(let j=0;j<lanes.length-1;j++) {
      const a=lanes[j],c=lanes[j+1];
      strip(b,s,t,a,c,0,asphalt,tone(s,a),tone(t,a),tone(t,c),tone(s,c));
    }
    for(const sign of [-1,1]) {
      const pulse=Math.floor((s+t)/18)%2;
      strip(b,s,t,sign*(W-.53),sign*W,.025,pulse?curb:accent,.92,.99,1.04,1.01);
      if(id===6 || id===10) {
        const a=sign*W*.39+Math.sin(s*.037+sign)*W*.08;
        const c=sign*W*.39+Math.sin(t*.037+sign)*W*.08;
        const w=id===6?.26:.34, col=id===6?paint:tire;
        const sa=id===6?.61+.10*Math.sin(s*.19):.92;
        const sc=id===6?.61+.10*Math.sin(t*.19):.92;
        b.quad(roadPoint(s,a-w,.027),roadPoint(t,c-w,.027),
          roadPoint(t,c+w,.027),roadPoint(s,a+w,.027),col,sa,sc,sc,sa);
      } else strip(b,s,t,sign*(W-.80),sign*(W-.66),.026,edge);
      strip(b,s,t,sign*W,sign*(W+.65),-.025,shoulder);
      const p=roadPoint(s,sign*(W+.65),-.04),q=roadPoint(t,sign*(W+.65),-.04);
      const m=roadPoint(s,sign*(W+1.6),-.65),n=roadPoint(t,sign*(W+1.6),-.65);
      if(elevated) b.quad(p,q,n,m,shoulder,1,.98,.79,.79);
      else {
        const a=vergePoint(s,sign),c=vergePoint(t,sign);
        b.quad(p,q,c,a,verge,.82,.82,1.02,1.02);
      }
    }
    if(elevated) b.quad(roadPoint(s,-W-1.6,-.65),roadPoint(t,-W-1.6,-.65),
      roadPoint(t,W+1.6,-.65),roadPoint(s,W+1.6,-.65),shoulder);
    if(elevated && CURRENT_COURSE.id==='11') for(const side of [-1,1]) {
      const o=side*(W+1.60);
      b.quad(roadPoint(s,o,-.63),roadPoint(t,o,-.63),
        roadPoint(t,o,-1.55),roadPoint(s,o,-1.55),rail);
      b.quad(roadPoint(s,o,-1.53),roadPoint(t,o,-1.53),
        roadPoint(t,o,-1.72),roadPoint(s,o,-1.72),cap);
    }
    if(!b.coarse && i%4===0) for(const side of [-1,1]) {
      const o=side*(W-1.10);
      b.quad(roadPoint(s+.1,o-.08,.035),roadPoint(s+.72,o-.08,.035),
        roadPoint(s+1.12,o+.08,.035),roadPoint(s+.50,o+.08,.035),paint,.88,.94,1.04,.98);
    }
    i+=step;
  }
  if(!b.coarse && id!==6 && id!==10) for(let s=8;s<TRACK_LENGTH-5;s+=20) for(const side of [-1,1]) {
    const o=side*W*.42;
    if(id===7 || id===11) {
      b.quad(roadPoint(s,o-side*W*.39,.032),roadPoint(s+.12,o-side*W*.39,.032),
        roadPoint(s+.12,o+side*W*.39,.032),roadPoint(s,o+side*W*.39,.032),tire);
    } else strip(b,s,s+3,o-.055,o+.055,.032,paint,.56);
  }
  for(let s=24;s<TRACK_LENGTH-8;s+=52) {
    const p=(d,o)=>roadPoint(s+d,o,.035);
    for(const sign of [-1,1]) {
      b.quad(p(-1.3,sign*1.25),p(-.87,sign*1.25),p(.65,0),p(.18,0),paint,.76,.80,1,1);
    }
  }
  // Paired rubber traces on bends follow the racing line.
  if(!b.coarse && id!==6 && id!==10) for(let s=32;s<TRACK_LENGTH-12;s+=25) {
    const p=trackAt(s);
    if(Math.abs(p.curvature)<.01) continue;
    const line=Math.max(-4.5,Math.min(4.5,p.curvature*100));
    for(const side of [-1,1]) for(let j=0;j<2;j++) {
      const o=line+side*.66;
      strip(b,s+j*3,s+(j+1)*3,o-.14,o+.14,.027,tire,.86,.92,.92,.86);
    }
  }
  const checks=Math.ceil(2*W/.62);
  for(let row=0;row<4;row++) for(let col=0;col<checks;col++) {
    const a=-W+2*W*col/checks,c=-W+2*W*(col+1)/checks;
    strip(b,-1+row*.48,-1+(row+1)*.48,a,c,.04,(row+col)%2?paint:tire);
  }
  for(let s=0;s<TRACK_LENGTH;s+=6.8) {
    const p=trackAt(s),cur=p.curvature;
    if(s<13 || s>TRACK_LENGTH-13) continue;
    const sea=p.x*p.rx+p.z*p.rz>=0?1:-1;
    for(const side of [-1,1]) {
      if(side!==sea && !(Math.abs(cur)>=.018 && side===-Math.sign(cur))) continue;
      const off=side*(W+.95),a=roadPoint(s,off,.70),c=roadPoint(s+6.85,off,.70);
      if(otherRoadNear(s,a[0],a[2],p.y,.45)) continue;
      b.quad([a[0],a[1]-.13,a[2]],[c[0],c[1]-.13,c[2]],
        [c[0],c[1]+.13,c[2]],[a[0],a[1]+.13,a[2]],rail,.82,.86,1.06,1.02);
      b.quad([a[0]-.06,a[1]+.13,a[2]],[c[0]-.06,c[1]+.13,c[2]],
        [c[0]+.06,c[1]+.13,c[2]],[a[0]+.06,a[1]+.13,a[2]],cap);
      if(!b.coarse) b.box(a[0],a[1]-.36,a[2],.16,.85,.16,post);
    }
  }
  for(let s=27;CURRENT_COURSE.id==='5' && s<TRACK_LENGTH-14;s+=43) {
    const p=trackAt(s),side=p.x*p.rx+p.z*p.rz>=0?1:-1,off=side*(W+2.55);
    const x=p.x+p.rx*off,z=p.z+p.rz*off,y=.39*(p.y-.65)-.11;
    if(p.lift>.65 || otherRoadNear(s,x,z,p.y,1)) continue;
    const iron='#547474';
    b.cone(x,y,z,.27,.19,.32,7,iron);
    b.cone(x,y+.3,z,.105,.07,2.55,7,iron);
    b.cone(x,y+2.75,z,.26,.34,.15,6,iron);
    b.cone(x,y+2.90,z,.30,.40,.65,6,'#f1ce86');
    b.cone(x,y+3.55,z,.47,.07,.29,6,iron);
  }
  for(let s=6;s<TRACK_LENGTH;s+=28) {
    const p=trackAt(s);
    if(p.lift<3) continue;
    if(CURRENT_COURSE.id==='11' && !otherRoadNear(s,p.x,p.z,p.y,W,true))
      b.box(p.x,p.y-1.75,p.z,2*W+2,.65,1.65,'#8e9ba3',Math.atan2(p.tx,p.tz));
    for(const off of [-W+.7,-W/3,W/3,W-.7]) {
      const x=p.x+p.rx*off,z=p.z+p.rz*off;
      if(otherRoadNear(s,x,z,p.y,1.3,true)) continue;
      const base=CURRENT_COURSE.id==='5'?.15:-.85,h=p.y-.65-base;
      b.box(x,base+h/2,z,.65,h,.65,CURRENT_COURSE.id==='11'?'#9ba6ad':'#a5a08a');
    }
  }
  const whiteout=CURRENT_COURSE.id==='10',signScale=whiteout?1.5:1;
  for(let s=18;s<TRACK_LENGTH-15;s+=whiteout?24:40) {
    const p=trackAt(s);
    if(Math.abs(p.curvature)<.012) continue;
    const off=-Math.sign(p.curvature)*(W+1.65),x=p.x+p.rx*off,z=p.z+p.rz*off;
    const yaw=Math.atan2(p.tx,p.tz),y=p.y;
    if(otherRoadNear(s,x,z,y,1.2)) continue;
    b.box(x,y+.9,z,.14,1.8,.14,post);
    const signY=y+(whiteout?2.45:1.9);
    b.box(x,signY,z,2.1*signScale,1.03*signScale,.22,whiteout?'#386d92':curb,yaw);
    const dir=Math.sign(p.curvature);
    for(const face of [-1,1]) {
      const v=(a,h)=>local(a*dir*signScale,h*signScale,face*.125,x,signY,z,yaw);
      const col=whiteout?'#fff1c4':'#22333e';
      b.quad(v(-.74,-.35),v(-.35,-.35),v(.06,0),v(-.33,0),col);
      b.quad(v(-.33,0),v(.06,0),v(-.35,.35),v(-.74,.35),col);
      b.quad(v(.03,-.35),v(.42,-.35),v(.83,0),v(.44,0),col);
      b.quad(v(.44,0),v(.83,0),v(.42,.35),v(.03,.35),col);
    }
  }
}


function roadClear(x,z,radius) {
  return !nearRoad(x,z,HALF_WIDTH+4.4+radius);
}
function buildVilla(b,x,z,w,d,h,wall,yaw,variant,glow) {
  const base=.43, top=base+h;
  const p=(a,y,c)=>local(a,y,c,x,0,z,yaw);
  const box=(a,y,c,ww,hh,dd,col)=>{
    const q=p(a,y,c); b.box(q[0],q[1],q[2],ww,hh,dd,col,yaw);
  };
  const rect=(a,y,c,ww,hh,col,batch=b)=>{
    batch.quad(p(a-ww/2,y-hh/2,c),p(a+ww/2,y-hh/2,c),
      p(a+ww/2,y+hh/2,c),p(a-ww/2,y+hh/2,c),col);
  };
  b.disk(x,.39,z,w*.76,d*.78,'#6f9956',12,yaw,.62,.97);
  box(0,base+.24,0,w+.18,.48,d+.18,'#c6a579');
  box(0,base+h/2,0,w,h,d,wall);
  box(0,top-.10,0,w+.35,.22,d+.35,'#f4d8a4');
  const rw=w/2+.48,rd=d/2+.48,ry=top+.1,peak=top+1.55;
  const roof=variant%3===0?'#b9523c':'#c86145';
  b.quad(p(-rw,ry,-rd),p(rw,ry,-rd),p(rw,peak,0),p(-rw,peak,0),roof,.76,.80,1.08,1.04);
  b.quad(p(rw,ry,rd),p(-rw,ry,rd),p(-rw,peak,0),p(rw,peak,0),roof,.76,.80,1.08,1.04);
  b.tri(p(-w/2,top,-d/2),p(-w/2,top,d/2),p(-w/2,peak-.15,0),wall);
  b.tri(p(w/2,top,d/2),p(w/2,top,-d/2),p(w/2,peak-.15,0),wall);
  for(const sign of [-1,1]) for(let i=1;i<4;i++) {
    const f=i/4, zz=sign*rd*(1-f),yy=ry+(peak-ry)*f+.015;
    b.quad(p(-rw,yy,zz),p(rw,yy,zz),p(rw,yy+.035,zz-sign*.095),
      p(-rw,yy+.035,zz-sign*.095),'#d47751');
  }
  box(0,peak+.025,0,w+1,.13,.20,'#a94e37');
  if(b.coarse) {
    const floors=h>7.5?3:2, count=w>7.4?3:2;
    for(let f=0;f<floors;f++) {
      const y=base+h/floors*(f+.58);
      for(const side of [-1,1]) {
        for(let i=0;i<count;i++) {
          const a=(i-(count-1)/2)*(w/(count+.25));
          rect(a,y,side*(d/2+.045),.85,1.18,'#e6b778',glow);
        }
        for(const c of [-d*.24,d*.24]) {
          const a=side*(w/2+.035);
          glow.quad(p(a,y-.53,c-.34),p(a,y-.53,c+.34),p(a,y+.52,c+.34),p(a,y+.52,c-.34),'#e6b778');
        }
      }
    }
    rect(0,base+1.02,d/2+.08,.72,1.90,'#735447');
    return;
  }
  const floors=h>7.5?3:2, floorH=h/floors, count=w>7.4?3:2;
  for(let f=1;f<floors;f++) box(0,base+floorH*f,0,w+.09,.10,d+.09,'#e1bd8b');
  for(const a of [-1,1]) for(const c of [-1,1])
    box(a*(w/2-.05),base+h/2,c*(d/2-.05),.19,h,.19,'#ebc996');
  for(let f=0;f<floors;f++) for(let i=0;i<count;i++) {
    const a=(i-(count-1)/2)*(w/(count+.25)),y=base+floorH*(f+.58),c=d/2+.045;
    if(f===0 && count===3 && i===1) continue;
    rect(a,y,c,1.14,1.49,'#f3d9aa');
    rect(a,y,c+.015,.85,1.18,'#e6b778',glow);
    rect(a,y,c+.03,.045,1.18,'#d7c697');
    for(const side of [-1,1]) {
      rect(a+side*.76,y,c+.015,.34,1.26,variant%2?'#478f83':'#568d9b');
      rect(a+side*.76,y+.22,c+.03,.27,.055,'#84b1a1');
    }
    box(a,y-.76,c+.07,1.26,.12,.27,'#edc891');
  }
  for(const side of [-1,1]) for(let f=0;f<floors;f++) for(let j=0;j<2;j++) {
    const a=side*(w/2+.035),c=(j-.5)*d*.48,y=base+floorH*(f+.58);
    b.quad(p(a,y-.70,c-.50),p(a,y-.70,c+.50),p(a,y+.70,c+.50),p(a,y+.70,c-.50),'#e9cd9f');
    glow.quad(p(a+side*.015,y-.53,c-.34),p(a+side*.015,y-.53,c+.34),
      p(a+side*.015,y+.52,c+.34),p(a+side*.015,y+.52,c-.34),'#e6b778');
    for(const shutter of [-1,1]) {
      const zz=c+shutter*.65,xx=a+side*.02;
      b.quad(p(xx,y-.57,zz-.19),p(xx,y-.57,zz+.19),
        p(xx,y+.57,zz+.19),p(xx,y+.57,zz-.19),variant%2?'#478f83':'#568d9b');
    }
  }
  for(let f=0;f<floors;f++) for(const side of [-1,1]) {
    const a=side*w*.24,y=base+floorH*(f+.58),c=-d/2-.045;
    rect(a,y,c,1.08,1.42,'#e9cd9f');
    rect(a,y,c-.015,.80,1.12,'#e6b778',glow);
    rect(a,y,c-.03,.045,1.12,'#d7c697');
    for(const shutter of [-1,1])
      rect(a+shutter*.69,y,c-.03,.30,1.14,variant%2?'#478f83':'#568d9b');
  }
  const front=d/2+.08;
  rect(0,base+1.02,front,.98,2.04,'#ead09b');
  rect(0,base+.99,front+.015,.72,1.90,'#735447');
  rect(.22,base+1.05,front+.03,.08,.08,'#f4c66b');
  if(variant%2===0) {
    const y=base+floorH+.08,c=d/2+.44;
    box(0,y-.08,c,2.55,.18,.95,'#d6b780');
    box(0,y+.82,c+.43,2.5,.075,.075,'#436d71');
    for(let i=-2;i<=2;i++) box(i*.54,y+.42,c+.43,.055,.82,.055,'#436d71');
  } else {
    for(let i=0;i<6;i++) {
      const a=-1.24+i*2.48/6,c=a+2.48/6;
      b.quad(p(a,base+2.45,d/2+.07),p(c,base+2.45,d/2+.07),
        p(c,base+2.15,d/2+.95),p(a,base+2.15,d/2+.95),i%2?'#f5dba8':'#cf7253');
    }
  }
  if(variant%3===1) box(-w*.27,top+1.2,-d*.20,.65,1.55,.65,'#d9aa7d');
}
function clockDial(b,x,y,z,yaw) {
  const p=(a,c)=>local(a,c,0,x,y,z,yaw);
  for(let i=0;i<16;i++) {
    const a=TAU*i/16,c=TAU*(i+1)/16;
    b.tri(p(0,0),p(.91*Math.cos(a),.91*Math.sin(a)),p(.91*Math.cos(c),.91*Math.sin(c)),'#f8e6b8');
  }
  const line=(a,c,w,col)=>{
    const dx=c[0]-a[0],dy=c[1]-a[1],l=Math.hypot(dx,dy),u=-dy*w/l,v=dx*w/l;
    const q=(xx,yy)=>local(xx,yy,.018,x,y,z,yaw);
    b.quad(q(a[0]+u,a[1]+v),q(c[0]+u,c[1]+v),q(c[0]-u,c[1]-v),q(a[0]-u,a[1]-v),col);
  };
  for(let i=0;i<12;i++) {
    const a=TAU*i/12;
    line([.69*Math.cos(a),.69*Math.sin(a)],[.80*Math.cos(a),.80*Math.sin(a)],.034,'#5a6660');
  }
  line([0,0],[.12,.52],.055,'#42595c'); line([0,0],[.48,-.19],.045,'#42595c');
}
function buildPiazza(b,x,z) {
  b.disk(x,.43,z,15,12,'#d6b888',36);
  for(let i=0;i<48;i++) {
    const a=TAU*i/48,c=TAU*(i+1)/48;
    const p=(t,r)=>[x+15*r*Math.cos(t),.45,z+12*r*Math.sin(t)];
    b.quad(p(a,.88),p(c,.88),p(c,.91),p(a,.91),'#b5936c');
  }
  const stone='#e6b778',trim='#f3d69a',shade='#bd885c';
  b.box(x,.72,z,7,.55,7,shade);
  b.box(x,5.75,z,5.7,10.1,5.7,stone);
  b.box(x,2.0,z,6.1,.35,6.1,trim);
  b.box(x,9.8,z,6.2,.38,6.2,trim);
  for(let i=0;i<4;i++) {
    const yaw=TAU*i/4,dx=Math.sin(yaw),dz=Math.cos(yaw);
    clockDial(b,x+dx*2.87,8.0,z+dz*2.87,yaw);
    const q=(a,y,c)=>local(a,y,c,x,0,z,yaw);
    b.quad(q(-.58,.95,2.87),q(.58,.95,2.87),q(.58,3.55,2.87),q(-.58,3.55,2.87),'#775b45');
  }
  for(const dx of [-2.35,2.35]) for(const dz of [-2.35,2.35]) b.box(x+dx,11.65,z+dz,.65,3.5,.65,stone);
  b.box(x,13.4,z,5.9,.45,5.9,trim);
  b.cone(x,10.05,z,.80,.36,1.2,8,'#b88b4b');
  b.cone(x,13.65,z,4.35,.04,2.1,4,'#b7543b');
  b.cone(x,15.7,z,.12,.06,.65,6,'#ddbb72');
  b.cone(x+9,.45,z+4,2.1,2.1,.45,16,'#c5a77c');
  b.cone(x+9,.90,z+4,1.75,1.75,.12,16,'#4db3b5');
  b.cone(x+9,1.0,z+4,.46,.29,1.5,8,trim);
  b.cone(x+9,2.35,z+4,.75,.22,.35,8,trim);
}
function buildLighthouse(b,x,z,glow) {
  const cream='#f2dab1',red='#c65d49';
  b.ellipsoid(x,-.7,z,6,2.0,6,'#b79070',8,3);
  b.cone(x,.3,z,3.7,3.25,.8,12,'#b39676');
  for(let i=0;i<7;i++) b.cone(x,1.1+i*1.65,z,2.65-i*.115,2.65-(i+1)*.115,
    1.65,12,i%3===1?red:cream);
  b.cone(x,12.65,z,2.45,2.45,.38,12,'#9b795a');
  glow.cone(x,13.0,z,1.65,1.65,2.2,8,'#ffca78',false);
  for(let i=0;i<8;i++) {
    const a=TAU*i/8;
    b.box(x+1.65*Math.cos(a),14.1,z+1.65*Math.sin(a),.13,2.25,.13,'#536c65');
  }
  b.cone(x,15.2,z,2.05,.05,1.7,10,red);
  b.cone(x,16.9,z,.13,.06,.55,6,'#9c7355');
  for(let i=0;i<16;i++) {
    const a=TAU*i/16,c=TAU*(i+1)/16;
    const p=(t,y)=>[x+2.32*Math.cos(t),y,z+2.32*Math.sin(t)];
    b.quad(p(a,13.42),p(c,13.42),p(c,13.50),p(a,13.50),'#536c65');
    b.quad(p(a,13.02),p(a+.025,13.02),p(a+.025,13.49),p(a,13.49),'#536c65');
  }
}
function buildTown(b,random,glow) {
  const walls=['#efaa78','#f0cc83','#e68a71','#f1d4a0','#86bdb0','#dc9787'];
  const scaled=([x,z])=>[x*LAYOUT_SCALE,z*LAYOUT_SCALE];
  const shore=Array.from({length:12},(_,i)=>{
    const p=coastPoint(TAU*i/12,1.04,0); return [p[0],p[2]];
  });
  const lighthouse=[...[[127,-18],[158,-30],[-155,0],[0,-140]].map(scaled),...shore]
    .find(([x,z])=>roadClear(x,z,6));
  const plaza=[[0,-3],[-32,-32],[30,-34],[-36,33],[36,33],[-60,0],[60,0],[0,56],[0,-56]]
    .map(scaled).find(([x,z])=>roadClear(x,z,15) && Math.hypot(x-lighthouse[0],z-lighthouse[1])>23);
  const anchors=[
    [17,69],[35,66],[53,57],[69,46],[83,27],[82,9],
    [68,-39],[52,-52],[33,-55],[4,-61],[-21,-53],[-54,-64],
    [-77,-44],[-72,-21],[-55,5],[-63,40],[-57,60],[-31,66],
    [116,23],[116,-2],[107,-31],[91,-52],
    [-34,-24],[-20,-30],[-5,-31],[11,-30],[27,-27],[40,-18],
    [-44,-8],[-29,-8],[-18,4],[-31,12],[-42,23],[-27,29],[-12,23],
    [5,23],[21,23],[37,18],[45,3],[26,1],[21,-12],[-52,-35],[-55,34],
    [55,-26],[55,28],[-4,-48],[25,-46],[-30,-47],[5,43],[-17,43],[34,42]
  ].map(scaled);
  const candidates=anchors.flatMap(([x,z],i)=>i%3===0?[[x,z],[x+12,z+4],[x-8,z+12]]
    :i%3===1?[[x,z],[x-11,z+5]]:[[x,z]]);
  const occupied=[[...lighthouse,6],...(plaza?[[...plaza,15]]:[])];
  for(let i=0;i<candidates.length;i++) {
    const [x,z]=candidates[i],w=6.0+random()*2.6,d=5.0+random()*1.7;
    const radius=Math.hypot(w,d)/2;
    if(!roadClear(x,z,radius+.8)||occupied.some(([a,c,r])=>Math.hypot(x-a,z-c)<radius+r+.9)) continue;
    occupied.push([x,z,radius]);
    const h=5.0+(i%4===0?3.5:random()*1.5);
    let nearest=Infinity,nx=0,nz=0;
    const p={};
    for(let s=0;s<TRACK_LENGTH;s+=4) {
      trackAt(s,p);
      const d=(p.x-x)**2+(p.z-z)**2;
      if(d<nearest) {nearest=d;nx=p.x;nz=p.z;}
    }
    buildVilla(b,x,z,w,d,h,walls[i%walls.length],Math.atan2(nx-x,nz-z),i,glow);
  }
  if(plaza) buildPiazza(b,...plaza);
  buildLighthouse(b,...lighthouse,glow);
  return occupied;
}
function buildHarbour(b,glow) {
  for(let i=0;i<180;i++) {
    const p=coastPoint(TAU*i/180,.98,0);
    if(!roadClear(p[0],p[2],.4)) continue;
    b.cone(p[0],-2.0,p[2],.12,.08,1.9,5,'#786755');
    glow.bulb(p[0],-.02,p[2],.22,.25,.22,'#ffcb78');
  }
  for(let i=0;i<12;i++) {
    const a=TAU*(i+.22)/12,start=coastPoint(a,.965,0),end=coastPoint(a,1.14,0);
    const dx=end[0]-start[0],dz=end[2]-start[2],len=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
    const x=(start[0]+end[0])/2,z=(start[2]+end[2])/2;
    if(!roadClear(x,z,4)) continue;
    let blocked=false;
    for(let d=-len/2;d<=len/2;d+=3) {
      const q=local(0,0,d,x,0,z,yaw);
      if(nearRoad(q[0],q[2],HALF_WIDTH+7)) blocked=true;
    }
    if(blocked) continue;
    const p=(u,y,v)=>local(u,y,v,x,0,z,yaw);
    for(let d=-len/2;d<len/2;d+=1.2) {
      const q=p(0,-4.55,d);
      b.box(q[0],q[1],q[2],3.5,.20,1.10,'#b68c63',yaw);
    }
    for(let d=-len/2;d<=len/2;d+=6) for(const side of [-1,1]) {
      const q=p(side*1.65,-5.7,d);
      b.cone(q[0],q[1]-1,q[2],.22,.19,2.1,6,'#765b49');
      if(Math.round((d+len/2)/6)%3===0) {
        b.cone(q[0],-4.7,q[2],.09,.07,1.3,5,'#5d655a');
        glow.bulb(q[0],-3.20,q[2],.21,.26,.21,'#ffd079');
      }
    }
    const q=p(4.4,-5.10,len*.22);
    b.ellipsoid(q[0],q[1],q[2],1.2,.48,3.8,'#e1c4a0',7,3,yaw);
    b.ellipsoid(q[0],q[1]+.20,q[2],.82,.22,2.9,'#825c4b',7,3,yaw);
  }
}
function palm(b,x,z,scale=1,y=.35) {
  const top=[x+.72*scale,y+6.6*scale,z-.23*scale];
  b.disk(x,y+.01,z,1.05*scale,.75*scale,'#6c9754',9);
  const mid=[x+.25*scale,y+3.4*scale,z];
  b.pipe([x,y,z],mid,.25*scale,.20*scale,6,'#a67a4c');
  b.pipe(mid,top,.20*scale,.14*scale,6,'#ba9057');
  for(let i=1;i<5;i++) {
    const f=i/5,xx=x+.72*scale*f,zz=z-.23*scale*f;
    b.cone(xx,y+6.6*scale*f,zz,.23*scale,.22*scale,.10*scale,6,'#947044');
  }
  b.ellipsoid(top[0],top[1],top[2],.54*scale,.45*scale,.54*scale,'#71974b',6,3);
  for(let i=0;i<8;i++) {
    const a=TAU*i/8,dx=Math.cos(a),dz=Math.sin(a),sx=-dz,sz=dx;
    const p=(r,h,side)=>[top[0]+scale*(dx*r+sx*side),top[1]+scale*h,top[2]+scale*(dz*r+sz*side)];
    const col=i%2?'#549b53':'#76ad56';
    b.tri(p(0,0,0),p(1.45,.36,-.45),p(1.45,.52,0),col);
    b.tri(p(0,0,0),p(1.45,.52,0),p(1.45,.36,.45),col);
    b.tri(p(1.45,.36,-.45),p(2.65,-.42,0),p(1.45,.52,0),col);
    b.tri(p(1.45,.52,0),p(2.65,-.42,0),p(1.45,.36,.45),col);
  }
}
function buildPlants(b,random,occupied) {
  const used=occupied.map(q=>[...q]);
  const free=(x,z,r)=>roadClear(x,z,r)&&!used.some(([a,c,v])=>Math.hypot(x-a,z-c)<v+r+.4);
  for(let s=9,i=0;s<TRACK_LENGTH;s+=27,i++) {
    const p=trackAt(s),side=i%2?1:-1,off=side*(HALF_WIDTH+6.7);
    const x=p.x+p.rx*off,z=p.z+p.rz*off;
    if(x*x/(130*LAYOUT_SCALE)**2+z*z/(106*LAYOUT_SCALE)**2<1 && free(x,z,1.45)) {
      palm(b,x,z,.82+random()*.23,.35); used.push([x,z,1.45]);
    }
  }
  for(let i=0;i<180;i++) {
    const a=random()*TAU,r=.48+random()*.48,p=coastPoint(a,r,0),x=p[0],z=p[2];
    if(!free(x,z,1.4)) continue;
    used.push([x,z,1.0]);
    if(i%3===0) palm(b,x,z,.75+random()*.35,r>.92?-.1:.35);
    else {
      const h=3.0+random()*2.6;
      b.cone(x,.35,z,.12,.11,1.3,5,'#8e7349');
      b.ellipsoid(x,1.15+h*.52,z,.68+random()*.28,h*.57,.76,'#518455',7,4);
      b.ellipsoid(x+.1,1.7+h*.67,z,.52,h*.43,.56,'#63945a',6,3);
    }
  }
  for(let i=0;i<70;i++) {
    const a=TAU*i/70,p=coastPoint(a,.89,0);
    if(free(p[0],p[2],1.5)) {
      palm(b,p[0],p[2],.77+random()*.27,.10);
      used.push([p[0],p[2],1.5]);
    }
  }
  for(let i=0;i<180;i++) {
    const a=random()*TAU,r=.20+random()*.67,p=coastPoint(a,r,0);
    if(!free(p[0],p[2],.5)) continue;
    b.ellipsoid(p[0],.72,p[2],.70+random()*.5,.53,.73,'#619b52',6,3);
    if(i%2===0) b.ellipsoid(p[0]+.13,.99,p[2],.48,.34,.45,'#d87b83',6,3);
  }
}


const GLYPHS={
  G:['01111','10000','10000','10111','10001','10001','01111'],
  I:['11111','00100','00100','00100','00100','00100','11111'],
  R:['11110','10001','10001','11110','10100','10010','10001'],
  O:['01110','10001','10001','10001','10001','10001','01110'],
  D:['11110','10001','10001','10001','10001','10001','11110'],
  C:['01111','10000','10000','10000','10000','10000','01111'],
  S:['01111','10000','10000','01110','00001','00001','11110'],
  T:['11111','00100','00100','00100','00100','00100','00100'],
  A:['01110','10001','10001','11111','10001','10001','10001']
};
function buildArch(b) {
  const a=trackAt(0),yaw=Math.atan2(a.tx,a.tz),outer=HALF_WIDTH+1.75,span=2*outer,lift=3;
  const p=(x,y,z)=>local(x,y,z,a.x,a.y,a.z,yaw);
  const box=(x,y,z,w,h,d,col)=>{const q=p(x,y,z);b.box(q[0],q[1],q[2],w,h,d,col,yaw);};
  for(const x of [-outer,outer]) {
    box(x,.20,0,1.48,.65,1.85,'#ae8260');
    box(x,3.55+lift/2,0,.79,6.6+lift,1.08,'#e1aa6d');
    box(x,1.06,0,1.08,.32,1.4,'#f1cb88');
    box(x,5.48+lift,0,1.12,.33,1.40,'#f1cb88');
  }
  box(0,6.62+lift,0,span+1.1,2.15,1.22,'#257b83');
  box(0,5.58+lift,0,span+1.5,.19,1.36,'#e6aa56');
  box(0,7.67+lift,0,span+1.5,.22,1.4,'#e6aa56');
  const label='GIRO DI COSTA',sx=Math.min(.19,span/82),sy=.20,total=(label.length*6-1)*sx;
  for(const face of [-1,1]) for(let i=0;i<label.length;i++) {
    const glyph=GLYPHS[label[i]];
    if(!glyph) continue;
    for(let row=0;row<7;row++) for(let col=0;col<5;col++) {
      if(glyph[row][col]!=='1') continue;
      const x=-total/2+(i*6+col)*sx,y=7.30-row*sy;
      const q=(xx,yy)=>p(face===-1?-xx:xx,yy+lift,face*.622);
      b.quad(q(x,y),q(x+sx*.92,y),q(x+sx*.92,y-sy*.92),q(x,y-sy*.92),'#fff0c7');
    }
  }
  for(const x of [-outer,outer]) for(const face of [-1,1]) for(let j=0;j<4;j++) {
    const z=face*.63,yy=6.10+j*.27+lift;
    b.quad(p(x-.30,yy,z),p(x+.30,yy,z),p(x+.30,yy+.23,z),p(x-.30,yy+.23,z),
      j%2?'#f4db9d':'#315f66');
  }
}
function buildDistance(b,random) {
  for(const [cx,cz,ax,az,height] of [
    [-310,-170,55,33,27],[235,-290,56,30,31],[345,125,66,34,25],[-285,265,50,27,22]
  ]) {
    const [x,z,rx,rz,h]=[cx,cz,ax,az,height].map(v=>v*LAYOUT_SCALE);
    const radii=[1.05,.94,.76,.53,.27,.07],levels=[-5.8,-3.7,-.5,h*.34,h*.69,h*.93];
    const p=(j,i)=>{
      const a=TAU*i/12,r=radii[j]*(1+.12*Math.sin(3*a+.8)+.07*Math.sin(5*a));
      return [x-rx*(1-radii[j])*.24+rx*r*Math.cos(a),
        levels[j]+(j>1?h*.055*Math.sin(3*a+j):0),z+rz*r*Math.sin(a)];
    };
    for(let j=0;j<radii.length-1;j++) for(let i=0;i<12;i++) {
      const palette=j===0?['#c4a47b','#bfa179']:j<3?['#78976b','#829d71']:
        ['#8e9c73','#97a478','#849469'];
      b.tri(p(j,i),p(j+1,i),p(j+1,i+1),palette[Math.floor(random()*palette.length)]);
      b.tri(p(j,i),p(j+1,i+1),p(j,i+1),palette[Math.floor(random()*palette.length)]);
    }
    for(let i=0;i<12;i++) b.tri(p(5,i),[x-rx*.24,h,z],p(5,i+1),'#98a27b');
  }
  for(const [cx,cz,yaw] of [[169,55,.6],[-169,35,-.3],[85,-156,1.2],[-72,-155,.2]]) {
    const x=cx*LAYOUT_SCALE,z=cz*LAYOUT_SCALE;
    const p=(a,y,c)=>local(a*1.7,y*1.7,c*1.7,x,-5.30,z,yaw);
    b.ellipsoid(x,-5.05,z,1.7,.65,5.1,'#e4c894',7,3,yaw);
    b.pipe(p(0,0,0),p(0,5.8,0),.10,.055,5,'#8e6a4b');
    b.tri(p(0,5.5,.05),p(0,.85,.05),p(0,1.15,2.7),'#fff0ce');
    b.tri(p(0,4.2,-.08),p(0,.92,-.08),p(0,1.2,-1.8),'#f1d599');
  }
  for(let i=0;i<7;i++) {
    const a=TAU*i/7+.25,x=260*LAYOUT_SCALE*Math.cos(a),z=245*LAYOUT_SCALE*Math.sin(a);
    const y=(52+random()*22)*LAYOUT_SCALE;
    for(let j=0;j<4;j++) b.ellipsoid(x+(j-1.5)*12*LAYOUT_SCALE,y+(j===1?5:0),z,
      (13+random()*5)*LAYOUT_SCALE,(1.8+random()*1.8)*LAYOUT_SCALE,
      (6+random()*3)*LAYOUT_SCALE,'#fff5df',8,3);
  }
}

function frame(b,x,z,yaw=0) {
  const p=(a,y,c)=>local(a,y,c,x,0,z,yaw);
  const box=(a,y,c,w,h,d,col)=>{const q=p(a,y,c); b.box(q[0],q[1],q[2],w,h,d,col,yaw);};
  const face=(a,y,c,w,h,col)=>b.quad(p(a-w/2,y-h/2,c),p(a+w/2,y-h/2,c),
    p(a+w/2,y+h/2,c),p(a-w/2,y+h/2,c),col);
  return {p,box,face};
}

function buildTerrain(b,theme,random) {
  const coords=[-800,-640,-520];
  for(let x=-480;x<=480;x+=80) coords.push(x);
  coords.push(520,640,800);
  const n=coords.length-1,ground=(i,j)=>{
    const x=coords[i],z=coords[j];
    return [x,-.80+.045*Math.sin(x*.025+z*.013)*Math.cos(z*.022),z];
  };
  const shade=([x,,z])=>.92+.06*Math.sin(x*.024+z*.009)*Math.cos(z*.018-x*.007)+.035*Math.sin(x*.016-z*.025);
  for(let i=0;i<n;i++) for(let j=0;j<n;j++) {
    const a=ground(i,j),e=ground(i+1,j),c=ground(i+1,j+1),d=ground(i,j+1),col=theme.ground;
    const v=Math.sin(coords[i]*.017+coords[j]*.0068)+Math.cos(coords[j]*.0203-coords[i]*.0055);
    const k=v>1.0?1:v<-.95?2:0;
    b.tri(a,e,c,col[k],shade(a),shade(e),shade(c));
    b.tri(a,c,d,col[random()<.15?(k+1)%3:k],shade(a),shade(c),shade(d));
  }
  // Keep the scenery seed independent of the outer terrain resolution.
  for(let i=n*n;i<1600;i++) random();
  // An uneven ring of ridges closes the horizon, well beyond every road.
  const count=72,rad=[515,557,607,653,692],id=Number(CURRENT_COURSE.id);
  const height=[0,125,83,56,48,0,86,103,103,66,55,80,82][id];
  const jag=[0,1.3,.65,.45,.4,0,1.05,.72,1.2,.35,.3,.85,.7][id];
  const crest=a=>height*(.73+.20*Math.sin(a*7+.4)+.14*Math.sin(a*13+2)+
    jag*.12*Math.sin(a*17+.7));
  const pt=(j,i)=>{
    const a=TAU*i/count,r=rad[j]*(1+.035*Math.sin(a*5+.6)+.025*Math.cos(a*9));
    const y=[-1,crest(a)*.12,crest(a)*.48,crest(a),crest(a)*.73][j];
    return [r*Math.cos(a),y,r*Math.sin(a)];
  };
  const ridgeShade=(j,i)=>[.72,.82,.96,1.10,.92][j]*(.95+.10*Math.cos(TAU*i/count-.7));
  for(let j=0;j<rad.length-1;j++) for(let i=0;i<count;i++) {
    const k=Math.min(3,j),a=pt(j,i),c=pt(j+1,i+1);
    const sa=ridgeShade(j,i),sb=ridgeShade(j+1,i),sc=ridgeShade(j+1,i+1),sd=ridgeShade(j,i+1);
    b.tri(a,pt(j+1,i),c,theme.ridge[k],sa,sb,sc);
    b.tri(a,c,pt(j,i+1),theme.ridge[Math.max(0,k-(random()<.38?1:0))],sa,sc,sd);
  }
  for(let i=(rad.length-1)*count;i<4*96;i++) random();
  if([1,4,6,9,10,11].includes(id)) for(let i=0;i<(id===9?75:150);i++) {
    const x=(random()-.5)*1050,z=(random()-.5)*760;
    if(id===6) {
      // Narrow, branching fractures sit just above the frozen surface.
      let a=[x,-.71,z],angle=random()*TAU;
      for(let j=0;j<4;j++) {
        angle+=(random()-.5)*1.3;
        const c=[a[0]+Math.cos(angle)*(2+random()*5),-.71,a[2]+Math.sin(angle)*(2+random()*5)];
        b.quad(a,c,[c[0]+.13,-.71,c[2]+.12],[a[0]+.13,-.71,a[2]+.12],'#4b98b1');
        a=c;
      }
    } else {
      const col=id===9?'#a9533c':id===4?'#5c725c':id===10?'#ccd9df':'#cadde4';
      b.disk(x,-.71,z,2+random()*6,.12+random()*.42,col,6,.45);
    }
  }
}

function pine(b,x,z,h,snow=false,dark=false,turn=0) {
  const bark=dark?'#4b4648':'#715648',leaf=dark?['#263d47','#314956','#385260']:
    ['#385d51','#456e5b','#547d65'];
  b.disk(x+h*.045,-.70,z+h*.035,h*.25,h*.18,THEMES[CURRENT_COURSE.id].ground[0],6,turn,.58,.94);
  b.cone(x,-.8,z,h*.033,h*.022,h*.48,4,bark,false);
  for(let j=0;j<3;j++) {
    const y=-.8+h*(.18+j*.20),r=h*(.25-j*.045),hh=h*(.40-j*.025);
    b.cone(x,y,z,r,0,hh,6,leaf[(j+turn)%3],'base');
    if(snow) b.cone(x,y+hh*.24,z,r*.78,0,hh*.77,6,'#d7e8ee',false);
  }
}
function forestPine(b,x,z,h,turn=0) {
  const bark='#655449',leaf=['#345848','#416451','#52765b'];
  b.disk(x+h*.035,-.70,z+h*.025,h*.23,h*.17,THEMES[CURRENT_COURSE.id].ground[0],6,turn,.58,.94);
  b.cone(x,-.8,z,h*.033,h*.015,h*.81,4,bark,false);
  for(let j=0;j<4;j++) {
    const y=-.8+h*(.37+j*.135),r=h*(.19-j*.028),hh=h*(.24-j*.018);
    b.cone(x+(j%2?1:-1)*h*.014,y,z,r,0,hh,5,leaf[(j+turn)%3],'base');
  }
}

function chalet(b,x,z,yaw,town=false) {
  const {p,box,face}=frame(b,x,z,yaw),w=town?7.4:9.2,d=town?6:7.2;
  const h=town?8.2:5.7,top=h-.15,wood=town?'#654942':'#765346';
  const wall=town?'#dca27a':'#ae8061';
  box(0,-.25,0,w+.3,1.0,d+.3,'#9b9285');
  box(0,h/2-.2,0,w,h,d,wall);
  for(const a of [-1,1]) for(const c of [-1,1])
    box(a*(w/2-.08),h/2-.2,c*(d/2-.08),.24,h,.24,wood);
  for(const yy of [1.0,h*.53,top]) box(0,yy,0,w+.10,.20,d+.10,wood);
  const rw=w/2+.6,rd=d/2+.6,peak=top+(town?3.5:2.9);
  for(const sign of [-1,1]) {
    b.quad(p(sign*rw,top,-rd),p(sign*rw,top,rd),p(0,peak,rd),p(0,peak,-rd),'#654a48');
    b.quad(p(sign*(rw+.03),top+.14,-rd),p(sign*(rw+.03),top+.14,rd),
      p(0,peak+.18,rd),p(0,peak+.18,-rd),'#e2edf0');
    b.tri(p(-w/2,top,sign*d/2),p(w/2,top,sign*d/2),p(0,peak-.22,sign*d/2),wall);
    b.pipe(p(-w/2,top,sign*(d/2+.035)),p(0,peak-.22,sign*(d/2+.035)),.12,.12,4,wood);
    b.pipe(p(w/2,top,sign*(d/2+.035)),p(0,peak-.22,sign*(d/2+.035)),.12,.12,4,wood);
  }
  box(-w*.24,peak-.20,-d*.20,.72,2.1,.72,'#a17865');
  box(-w*.24,peak+.88,-d*.20,.88,.18,.88,'#d4c3b1');
  for(const side of [-1,1]) for(const a of [-w*.30,0,w*.30])
    for(let f=0;f<(town?2:1);f++) {
      const y=2.2+f*3.1,c=side*(d/2+.04);
      if(a===0 && f===0) continue;
      face(a,y,c,1.35,1.60,wood);
      face(a,y,c+side*.015,1.05,1.28,'#f3c477');
      if(!b.coarse) {
        face(a,y,c+side*.025,.075,1.3,wood);
        face(a,y,c+side*.03,1.06,.07,wood);
      }
    }
  for(const side of [-1,1]) for(const c of [-d*.26,d*.26]) {
    const a=side*(w/2+.045),y=2.3;
    const panel=(xx,ww,hh,col)=>b.quad(p(xx,y-hh/2,c-ww/2),p(xx,y-hh/2,c+ww/2),
      p(xx,y+hh/2,c+ww/2),p(xx,y+hh/2,c-ww/2),col);
    panel(a,1.35,1.65,wood);
    panel(a+side*.015,1.05,1.30,'#f3c477');
    if(!b.coarse) panel(a+side*.03,.075,1.31,wood);
  }
  face(0,1.3,d/2+.07,1.1,2.6,wood);
  if(!b.coarse) for(const side of [-1,1]) {
    const c=side*(d/2+.06);
    b.pipe(p(side*w*.47,1.1,c),p(side*w*.19,h*.53,c),.10,.10,4,wood);
  }
  if(!town) {
    box(0,h*.53-.08,d/2+.53,w*.78,.20,1.1,wood);
    box(0,h*.53+.78,d/2+1.02,w*.78,.15,.13,wood);
    for(let a=-3;a<=3;a++) box(a*w*.11,h*.53+.36,d/2+1.02,.12,.87,.12,wood);
  }
}

function stall(b,x,z,yaw,variant,glow) {
  const {p,box}=frame(b,x,z,yaw),w=5.8,d=3.4;
  const stripe=variant%3===0?'#b84243':variant%3===1?'#317c65':'#c06a38';
  box(0,-.45,0,w+.4,.5,d+.4,'#a48870');
  box(0,.35,d*.25,w,1.35,.8,'#895d43');
  box(0,1.06,d*.25,w+.3,.18,1.0,'#c29a6d');
  for(const a of [-1,1]) for(const c of [-1,1])
    box(a*w*.47,1.5,c*d*.45,.16,4.4,.16,'#805e47');
  for(let i=0;i<8;i++) {
    const a=-w/2-.34+i*(w+.68)/8,c=a+(w+.68)/8,col=i%2?'#f0d7a4':stripe;
    for(const s of [-1,1]) {
      b.quad(p(a,2.82,s*(d/2+.35)),p(c,2.82,s*(d/2+.35)),p(c,3.8,0),p(a,3.8,0),col);
      b.quad(p(a,2.82,s*(d/2+.35)),p(c,2.82,s*(d/2+.35)),
        p(c,2.48,s*(d/2+.35)),p(a,2.48,s*(d/2+.35)),col);
    }
  }
  for(let i=0;i<4;i++) {
    const q=p((i-1.5)*1.12,1.35,d*.25);
    b.ellipsoid(q[0],q[1],q[2],.40,.26,.38,['#d54f3d','#d5a540','#669c57','#e5b271'][i],5,2);
  }
  for(let i=0;i<7;i++) {
    const q=p((i-3)*.82,2.52,d/2+.40);
    glow.bulb(q[0],q[1],q[2],.14,.19,.14,'#ffcf70');
  }
}

function lantern(b,x,z,tall=4,glow=b) {
  const y=-.8;
  b.cone(x,y,z,.32,.19,.34,6,'#48575a');
  b.cone(x,y+.30,z,.12,.08,tall,6,'#43565a');
  b.cone(x,y+tall+.27,z,.31,.38,.16,6,'#45565a');
  glow.cone(x,y+tall+.43,z,.31,.29,.62,4,'#f1bf68',false);
  b.cone(x,y+tall+1.05,z,.46,.05,.27,6,'#48575a');
}
function garland(b,glow,side,s) {
  const pts=[];
  for(let i=0;i<=8;i++) {
    const p=trackAt(s+i*2.15),off=side*(HALF_WIDTH+7.5);
    const x=p.x+p.rx*off,z=p.z+p.rz*off;
    if(!roadClear(x,z,.35)) return;
    pts.push([x,5.7-1.10*Math.sin(Math.PI*i/8),z]);
  }
  for(const p of [pts[0],pts[8]]) b.cone(p[0],-.8,p[2],.14,.095,6.65,5,'#765646');
  for(let i=0;i<8;i++) {
    b.pipe(pts[i],pts[i+1],.035,.035,4,'#645645');
    const p=pts[i],col=['#ffcf76','#f47959','#f5d894','#8bcf9c'][i%4];
    glow.bulb(p[0],p[1]-.21,p[2],.19,.25,.19,col);
  }
}
function fallenLog(b,x,z,yaw) {
  const {p}=frame(b,x,z,yaw),a=p(-2.6,-.26,0),c=p(2.6,-.26,0);
  b.pipe(a,c,.48,.36,7,'#705546');
  b.pipe(p(-2.63,-.26,0),p(-2.59,-.26,0),.34,.34,7,'#b4956f');
  b.pipe(p(.4,-.23,0),p(.9,.65,.25),.16,.045,5,'#715749');
}
function beacon(b,glow,x,z) {
  b.cone(x,-.8,z,.85,.58,.72,6,'#687686');
  b.cone(x,-.1,z,.20,.14,5.7,6,'#58616a');
  b.cone(x,5.47,z,.62,.68,.26,6,'#606978');
  glow.cone(x,5.73,z,.58,.50,1.0,4,'#ffc471',false);
  b.cone(x,6.70,z,.75,.10,.48,6,'#596576');
}
function factory(b,x,z,yaw) {
  const {p,box,face}=frame(b,x,z,yaw),brick='#a75f50',trim='#d18c6c',iron='#555765';
  box(0,-.45,0,20,.65,12,'#786d70');
  box(0,3.8,0,18,8.0,10,brick);
  box(0,7.65,0,18.6,.38,10.6,trim);
  for(let i=0;i<4;i++) {
    const a=-9+i*4.5,c=a+4.5;
    b.quad(p(a,7.9,-5.3),p(c,10.2,-5.3),p(c,10.2,5.3),p(a,7.9,5.3),iron);
    b.quad(p(c,7.9,-5.3),p(c,10.2,-5.3),p(c,10.2,5.3),p(c,7.9,5.3),'#9bb2b4');
  }
  for(const s of [-1,1]) {
    for(let i=0;i<7;i++) {
      const a=(i-3)*2.35,c=s*5.045;
      face(a,6.1,c,1.98,1.54,'#705856');
      face(a,6.1,c+s*.015,1.72,1.22,'#d7ad87');
      if(!b.coarse) face(a,6.1,c+s*.03,.10,1.24,iron);
    }
    for(const a of [-5.7,0,5.7]) {
      face(a,2.0,s*5.06,3.5,4.0,'#705859');
      face(a,2.0,s*5.08,3.12,3.7,'#705e62');
      if(!b.coarse) for(let j=0;j<4;j++) face(a,.65+j*.85,s*5.10,3.05,.10,trim);
    }
  }
  for(const a of [-6.4,5.8]) {
    const q=p(a,0,-3.6),h=a<0?12:9;
    b.cone(q[0],8.0,q[2],.87,.60,h,8,brick);
    b.cone(q[0],8+h*.68,q[2],.72,.70,.65,8,'#e1ac88');
    b.cone(q[0],8+h-.5,q[2],.79,.79,.55,8,iron);
  }
  for(let i=0;i<3;i++) {
    box(-7+i*1.1,.10,6.1,1.0,1.25,1.0,'#b78958');
    if(i===1) box(-7+i*1.1,1.20,6.1,.95,.95,.95,'#c29b67');
  }
}
function fort(b,x,z,yaw) {
  const {p,box,face}=frame(b,x,z,yaw),stone='#66778a',edge='#8f9eae',ice='#cedce6';
  box(0,-.40,0,25,.75,12,'#798b99');
  box(0,3.0,0,21,6.6,3.5,stone);
  box(0,6.25,0,21.5,.30,4.0,edge);
  for(let i=-5;i<=5;i++) {
    box(i*1.9,6.92,0,1.0,1.2,3.7,edge);
    box(i*1.9,7.55,0,1.03,.15,3.76,ice);
  }
  face(0,1.8,1.78,3.0,3.8,'#344959');
  for(let i=0;i<5;i++) box((i-2)*.52,1.8,1.82,.12,3.7,.12,'#75828b');
  for(const a of [-10.2,10.2]) {
    const q=p(a,0,0);
    b.cone(q[0],-.75,q[2],3.7,3.15,15.2,8,stone);
    b.cone(q[0],12.85,q[2],3.52,3.52,.46,8,edge);
    b.cone(q[0],14.10,q[2],3.55,3.55,.18,8,ice);
    for(let i=0;i<8;i++) {
      const t=TAU*i/8,xx=q[0]+2.95*Math.cos(t),zz=q[2]+2.95*Math.sin(t);
      b.box(xx,13.8,zz,1.03,1.0,1.03,edge,t);
      b.box(xx,14.32,zz,1.06,.12,1.06,ice,t);
    }
    face(a,9.6,3.35,.48,2.4,'#344959');
    b.cone(q[0],14.25,q[2],2.20,.04,3.5,8,'#8294a8');
    b.cone(q[0],17.55,q[2],.14,.08,1.0,6,'#a6bac9');
  }
  box(0,6.6,-2.5,7.6,12.7,5.5,stone);
  box(0,12.8,-2.5,8.1,.38,6.0,edge);
  for(const a of [-2.4,0,2.4]) face(a,10.3,.28,.58,2.1,'#344959');
  for(const s of [-1,1])
    b.quad(p(s*4.2,13,-5.7),p(s*4.2,13,.7),p(0,16.9,.7),p(0,16.9,-5.7),ice);
}
function spire(b,x,z,h,r,colors,yaw=0) {
  const n=5,ring=(i,y,scale)=>{
    const a=TAU*i/n+yaw,rr=r*scale*(1+.14*Math.sin(i*3+.4));
    return [x+rr*Math.cos(a)+r*(y/h)*.22,-.8+y,z+rr*Math.sin(a)];
  };
  const tip=[x+r*.48,-.8+h,z-r*.18];
  for(let i=0;i<n;i++) {
    const a=ring(i,0,1),c=ring(i+1,0,1),d=ring(i,h*.64,.65),e=ring(i+1,h*.64,.65);
    b.quad(a,c,e,d,colors[i%colors.length]);
    b.tri(d,e,tip,colors[(i+1)%colors.length]);
  }
}
function crystalCluster(b,x,z,h,yaw=0) {
  const cols=['#5299b7','#78c8da','#a7e2e8','#5eaec6','#8ad3de'];
  spire(b,x,z,h,h*.22,cols,yaw);
  for(const s of [-1,1]) spire(b,x+s*h*.24,z+h*.12,h*(s===1?.59:.43),h*.13,cols,yaw+s);
}
function iceRidge(b,x,z,yaw) {
  const {p}=frame(b,x,z,yaw),heights=[.4,4.8,3.0,8.5,4.1,6.6,.3];
  for(let i=0;i<heights.length-1;i++) {
    const a=-11+i*22/6,c=a+22/6;
    const top=(u,j)=>p(u,-.8+heights[j],Math.sin(j*2.1)*.65);
    for(const s of [-1,1]) {
      const base=(u,j)=>p(u,-.8,s*(2.5+Math.sin(j*1.7)*.7));
      b.tri(base(a,i),base(c,i+1),top(c,i+1),s>0?'#62adc6':'#79c1d2');
      b.tri(base(a,i),top(c,i+1),top(a,i),s>0?'#8ed2df':'#a9dce6');
    }
  }
}
function mesa(b,x,z,rx,rz,h,yaw=0) {
  const n=9,levels=[0,.18,.48,.54,.88,1],scales=[1,.94,.75,.73,.60,.58];
  const cols=['#984d3c','#b15e44','#d28960','#a95640','#c87853'];
  const p=(j,i)=>{
    const a=TAU*i/n,r=scales[j]*(1+.13*Math.sin(i*2.7+.3));
    return local(rx*r*Math.cos(a),-.8+levels[j]*h,rz*r*Math.sin(a),x,0,z,yaw);
  };
  for(let j=0;j<levels.length-1;j++) for(let i=0;i<n;i++)
    b.quad(p(j,i),p(j,i+1),p(j+1,i+1),p(j+1,i),cols[j]);
  for(let i=0;i<n;i++) b.tri([x,-.8+h,z],p(5,i),p(5,i+1),'#d58a60');
}
function crater(b,x,z,r) {
  const n=16,pt=(i,s,y)=>{
    const a=TAU*i/n,rr=r*s*(1+.10*Math.sin(i*2+.6));
    return [x+rr*Math.cos(a),-.8+y,z+rr*Math.sin(a)];
  };
  for(let i=0;i<n;i++) {
    b.quad(pt(i,1,0),pt(i+1,1,0),pt(i+1,.78,2.6),pt(i,.78,2.6),'#b36146');
    b.quad(pt(i,.78,2.6),pt(i+1,.78,2.6),pt(i+1,.53,.2),pt(i,.53,.2),'#874d3f');
    b.tri([x,-.54,z],pt(i,.53,.2),pt(i+1,.53,.2),'#a85b43');
  }
}
function rock(b,x,z,h,r,col,yaw=0) {
  b.ellipsoid(x,-.8+h*.40,z,r,h*.60,r*.76,col,6,3,yaw);
}
function den(b,x,z,yaw,glow) {
  const p=(a,y,c)=>local(a*1.35,(y+.8)*1.5-.8,c*1.35,x,0,z,yaw);
  const stone=['#526477','#607387','#708598'];
  const front=p(0,1.4,2.5);
  b.ellipsoid(front[0],front[1],front[2],4.05,3.6,.95,'#293849',8,3,yaw);
  for(let i=0;i<7;i++) {
    const a=Math.PI*i/6,q=p(Math.cos(a)*3.15,Math.sin(a)*3.0+.45,1.8);
    b.ellipsoid(q[0],q[1],q[2],1.70,2.4,2.3,stone[i%3],6,3,yaw);
  }
  const back=p(0,1.3,-1.7);
  b.ellipsoid(back[0],back[1],back[2],6.2,5.7,5.1,stone[1],7,3,yaw);
  const lamp=p(4.6,0,3.0); lantern(b,lamp[0],lamp[2],4.3,glow);
}
function rockArch(b,x,z,yaw) {
  const {p}=frame(b,x,z,yaw),cols=['#49577a','#59658b','#707599'];
  for(let i=0;i<=8;i++) {
    const a=Math.PI*i/8,q=p(5.5*Math.cos(a),-.1+7.5*Math.sin(a),0);
    b.ellipsoid(q[0],q[1],q[2],1.9,2.3,2.2,cols[i%3],6,3,yaw);
  }
  for(const s of [-1,1]) {
    const q=p(s*5.7,0,1.1);
    spire(b,q[0],q[2],4.3,1.0,['#6676a3','#7d83b6','#8b8bca'],yaw);
  }
}

function festiveFir(b,x,z,glow) {
  pine(b,x,z,12,true,false);
  for(let j=0;j<4;j++) {
    const r=2.3-j*.43,y=1.8+j*2.35,n=8-j;
    for(let i=0;i<n;i++) {
      const a=TAU*(i+j*.35)/n;
      glow.bulb(x+r*Math.cos(a),y,z+r*Math.sin(a),.18,.24,.18,
        ['#ffcc6d','#ed7563','#e5b878'][i%3]);
    }
  }
  for(const yaw of [0,Math.PI/2]) {
    const p=(u,v)=>local(u,v,0,x,12,z,yaw);
    for(let i=0;i<10;i++) {
      const a=TAU*i/10,c=TAU*(i+1)/10,r=i%2?.28:.65,rr=(i+1)%2?.28:.65;
      glow.tri(p(0,0),p(r*Math.sin(a),r*Math.cos(a)),p(rr*Math.sin(c),rr*Math.cos(c)),'#ffdb85');
    }
  }
}
function cargo(b,x,z,yaw) {
  const {p,box}=frame(b,x,z,yaw),wood='#a87b52',trim='#d0a875';
  for(const [a,y,c] of [[-1,-.15,0],[1,-.15,0],[0,1.45,0]]) {
    box(a,y,c,1.65,1.6,1.65,wood);
    for(const s of [-1,1]) {
      box(a,y,c+s*.83,1.68,.14,.08,trim);
      box(a+s*.68,y,c+.83,.13,1.58,.08,trim);
    }
    if(!b.coarse) b.pipe(p(a-.65,y-.63,c+.87),p(a+.65,y+.63,c+.87),.10,.10,4,trim);
  }
}
function snowBank(b,x,z,h,r,yaw) {
  const p=(u,v)=>{
    const rise=Math.max(0,1-u*u),c=v===0?-.04*r:v<0?-.39*r:.30*r;
    return local(u*r,-.86+(v===0?h*rise:0),c*rise,x,0,z,yaw);
  };
  for(let i=0;i<4;i++) for(const side of [-1,1]) {
    const a=-1+i*.5,c=a+.5;
    b.quad(p(a,side),p(c,side),p(c,0),p(a,0),side<0?'#d8e4ea':'#e5edf0');
  }
}
function marker(b,x,z,yaw) {
  const {p,box}=frame(b,x,z,yaw);
  b.cone(x,-.8,z,.10,.08,3.7,5,'#a75243');
  b.cone(x,1.90,z,.11,.11,.54,5,'#efe5cf');
  b.quad(p(0,2.7,0),p(1.0,2.54,.06),p(.85,1.98,.08),p(0,2.12,0),'#ce624d');
}
function train(b,x,z,yaw) {
  const {p,box}=frame(b,x,z,yaw),green='#375d60',red='#a34e43',metal='#47535a';
  box(0,.27,0,2.45,.40,7.7,metal);
  const a=p(0,1.20,.7),c=p(0,1.20,3.55);
  b.pipe(a,c,.90,.90,10,green);
  box(0,1.40,-2.35,2.55,2.35,2.5,red);
  box(0,2.68,-2.35,2.95,.28,2.85,'#d8dfdf');
  for(const s of [-1,1]) {
    const q=p(s*1.29,1.9,-2.35);
    b.box(q[0],q[1],q[2],.06,.92,1.42,'#e6bb7e',yaw);
    for(const c of [-3,-1,1,3]) {
      const q=p(s*1.15,.42,c),r=p(s*1.35,.42,c);
      b.pipe(q,r,.38,.38,8,metal);
    }
  }
  const stack=p(0,0,2.65);
  b.cone(stack[0],1.85,stack[2],.30,.26,.95,8,metal);
  b.cone(stack[0],2.65,stack[2],.40,.40,.22,8,metal);
  for(const c of [-6.6,-11.6]) {
    box(0,.28,c,2.42,.37,4.7,metal);
    box(0,1.37,c,2.35,1.85,4.25,'#a95f49');
    box(0,2.38,c,2.68,.22,4.56,'#d3dce0');
    for(const s of [-1,1]) for(const d of [-1.25,0,1.25]) {
      const q=p(s*1.19,1.58,c+d);
      b.box(q[0],q[1],q[2],.055,.79,.90,'#e2ba80',yaw);
    }
  }
}
function station(b,x,z,yaw) {
  const {p,box,face}=frame(b,x,z,yaw),wall='#bb805d',roof='#795b50';
  box(0,-.36,0,15,.55,7.8,'#ad9e88');
  box(0,1.75,0,12,4.1,5.4,wall);
  box(0,3.75,0,13,.30,6.1,roof);
  for(const s of [-1,1])
    b.quad(p(-6.7,3.85,s*3.2),p(6.7,3.85,s*3.2),p(6.7,5.5,0),p(-6.7,5.5,0),'#d8e2e4');
  for(const a of [-4.3,-1.7,1.7,4.3]) {
    face(a,2.0,2.73,1.65,1.65,roof);
    face(a,2.0,2.75,1.32,1.32,'#e0ad71');
  }
  face(0,1.3,2.77,1.25,2.65,roof);
  box(0,3.10,3.9,13,.22,2.5,roof);
  for(const a of [-5.7,0,5.7]) box(a,1.32,4.85,.16,3.55,.16,roof);
}
function tunnel(b,x,z,yaw) {
  const {p,box}=frame(b,x,z,yaw),stone='#758595',edge='#a4b2bc';
  const hill=p(0,1.0,-9);
  b.ellipsoid(hill[0],hill[1],hill[2],7.5,5.2,8.0,'#8293a1',9,4,yaw);
  const dark=[p(-2.2,-.7,1.15),p(2.2,-.7,1.15)];
  for(let i=0;i<=12;i++) {
    const a=Math.PI*i/12;
    dark.push(p(2.2*Math.cos(a),1.2+2.7*Math.sin(a),1.15));
  }
  for(let i=1;i<dark.length-1;i++) b.tri(dark[0],dark[i],dark[i+1],'#394957');
  for(let i=0;i<11;i++) {
    const a=Math.PI*i/10,q=p(3.0*Math.cos(a),.8+3.45*Math.sin(a),0);
    b.box(q[0],q[1],q[2],1.18,1.28,2.5,i%2?stone:edge,yaw);
  }
  for(const s of [-1,1]) box(s*3.1,-.05,0,1.5,2.0,2.65,stone);
  box(0,4.9,0,7.8,.30,3.0,'#d6e0e5');
}
function railway(b) {
  for(let s=0;s<TRACK_LENGTH-4;s+=3) {
    const side=Math.floor(s/240)%2?1:-1,off=side*(HALF_WIDTH+21);
    const a=trackAt(s),c=trackAt(s+3);
    const x=a.x+a.rx*off,z=a.z+a.rz*off,xx=c.x+c.rx*off,zz=c.z+c.rz*off;
    if(!roadClear(x,z,2.0)||!roadClear(xx,zz,2.0)) continue;
    const q=(p,o,y)=>[p.x+p.rx*(off+o),y,p.z+p.rz*(off+o)];
    b.quad(q(a,-2,-.71),q(c,-2,-.71),q(c,2,-.71),q(a,2,-.71),'#a29689');
    if(!b.coarse || Math.round(s/3)%2===0)
      b.box(x,-.52,z,3.15,.20,.32,'#786050',Math.atan2(a.tx,a.tz));
    for(const o of [-.90,.90]) {
      b.quad(q(a,o-.075,-.30),q(c,o-.075,-.30),q(c,o+.075,-.30),q(a,o+.075,-.30),'#7a878c');
      b.quad(q(a,o,-.46),q(c,o,-.46),q(c,o,-.30),q(a,o,-.30),'#626f79');
    }
  }
}

function buildTheme(b,random,glow) {
  const id=Number(CURRENT_COURSE.id),used=[];
  const free=(x,z,r)=>roadClear(x,z,r)&&!used.some(([a,c,v])=>(x-a)**2+(z-c)**2<(r+v+1)**2);
  function at(s,side,r,extra,draw) {
    const p=trackAt(s),off=side*(HALF_WIDTH+4.4+r+extra);
    const x=p.x+p.rx*off,z=p.z+p.rz*off;
    if(!free(x,z,r)) return false;
    used.push([x,z,r]);
    draw(x,z,Math.atan2(-side*p.rx,-side*p.rz));
    return true;
  }
  function landmark(start,spacing,r,draw) {
    for(let s=start,i=0;s<TRACK_LENGTH-12;s+=spacing,i++)
      for(let k=0;k<8;k++)
        if(at(s+k*8,(i+k)%2?1:-1,r,2.0,draw)) break;
  }
  if(id===1) landmark(30,58,8.0,(x,z,y)=>chalet(b,x,z,y));
  if(id===2) {
    landmark(35,125,5.6,(x,z)=>festiveFir(b,x,z,glow));
    landmark(65,32,6.5,(x,z,y)=>chalet(b,x,z,y,true));
    for(let s=14,i=0;s<TRACK_LENGTH-20;s+=37,i++) garland(b,glow,i%2?1:-1,s);
  }
  if(id===3) landmark(34,125,13.2,(x,z,y)=>factory(b,x,z,y));
  if(id===4) landmark(46,55,3.0,(x,z,y)=>fallenLog(b,x,z,y));
  if(id===6) landmark(46,110,12.0,(x,z,y)=>iceRidge(b,x,z,y));
  if(id===7) landmark(33,115,16.0,(x,z,y)=>fort(b,x,z,y));
  if(id===8) landmark(34,105,8.5,(x,z,y)=>rockArch(b,x,z,y));
  if(id===9) {
    landmark(35,115,13.0,(x,z,y)=>mesa(b,x,z,12,7,17+random()*11,y));
    landmark(75,150,9.0,(x,z)=>crater(b,x,z,8.5));
  }
  if(id===11) {
    railway(b);
    for(let s=95;s<TRACK_LENGTH-20;s+=170) for(let k=0;k<10;k++) {
      const t=s+k*9,p=trackAt(t);
      if(Math.abs(p.curvature)>.008) continue;
      const side=Math.floor(t/240)%2?1:-1,off=side*(HALF_WIDTH+21),x=p.x+p.rx*off,z=p.z+p.rz*off;
      const sx=x+p.rx*side*11,sz=z+p.rz*side*11,yaw=Math.atan2(p.tx,p.tz);
      if(!free(x,z,14.5)||!free(sx,sz,10)) continue;
      used.push([x,z,14.5],[sx,sz,10]);
      train(b,x,z,yaw); station(b,sx,sz,Math.atan2(-side*p.rx,-side*p.rz));
      break;
    }
    for(let s=220;s<TRACK_LENGTH-20;s+=350) for(let k=0;k<9;k++) {
      const t=s+k*6,p=trackAt(t),side=Math.floor(t/240)%2?1:-1,off=side*(HALF_WIDTH+21);
      const x=p.x+p.rx*off,z=p.z+p.rz*off;
      const hx=x+p.tx*9,hz=z+p.tz*9;
      if(Math.abs(p.curvature)>.01 || !free(x,z,9.5) || !free(hx,hz,8.5)) continue;
      used.push([x,z,9.5],[hx,hz,8.5]); tunnel(b,x,z,Math.atan2(-p.tx,-p.tz)); break;
    }
  }
  if(id===12) {
    landmark(32,115,9.5,(x,z,y)=>den(b,x,z,y,glow));
    landmark(94,90,9.5,(x,z,y)=>den(b,x,z,y,glow));
    for(let s=18,i=0;s<TRACK_LENGTH-10;s+=24,i++)
      at(s,i%2?1:-1,1.0,1,(x,z)=>beacon(b,glow,x,z));
  }
  const step={1:15,2:14,3:22,4:10,6:18,7:21,8:15,9:23,10:22,11:26,12:12}[id];
  for(let s=12,i=0;s<TRACK_LENGTH-8;s+=step,i++) for(const side of [-1,1]) {
    const v=random(),w=random(),turn=Math.floor(random()*3);
    if(id===1) {
      const h=7+v*6;
      at(s,side,h*.26,1+w*29,(x,z)=>pine(b,x,z,h,true,false,turn));
    } else if(id===2) {
      if(i%2===(side===1?0:1)) at(s,side,3.7,1+w*5,(x,z,y)=>stall(b,x,z,y,i,glow));
      else at(s,side,.65,1+w*3,(x,z)=>lantern(b,x,z,3.4,glow));
    } else if(id===3) {
      if(i%3===0) at(s,side,2.5,1+w*10,(x,z,y)=>cargo(b,x,z,y));
      else if(i%3===1) at(s,side,.65,1+w*3,(x,z)=>lantern(b,x,z,4,glow));
    } else if(id===4) {
      const h=8+v*9;
      at(s,side,h*.21,1+w*23,(x,z)=>forestPine(b,x,z,h,turn));
      if(i%2===0) at(s+4,side,2.5,26+w*18,(x,z)=>forestPine(b,x,z,9+v*6,turn));
      if(i%4===0) at(s+4,side,.7,1,(x,z)=>lantern(b,x,z,2.8,glow));
    } else if(id===6) {
      const h=4+v*8;
      at(s,side,h*.40,1+w*19,(x,z,y)=>{
        b.disk(x,-.69,z,h*.42,h*.30,'#a3d4dc',8,y); crystalCluster(b,x,z,h,y);
      });
    } else if(id===7) {
      if(i%3===0) at(s,side,1.5,1+w*10,(x,z)=>rock(b,x,z,2+v*3,1.5,'#8394a4'));
      else if(i%3===1) at(s,side,.65,1+w*3,(x,z)=>lantern(b,x,z,3.2,glow));
    } else if(id===8) {
      const h=3+v*8;
      at(s,side,h*.23,1+w*25,(x,z,y)=>{
        spire(b,x,z,h,h*.22,['#435174','#566085','#72749a','#597e91'],y);
        rock(b,x+h*.19,z,h*.27,h*.17,'#485575',y);
      });
    } else if(id===9) {
      if(i%3===0) at(s,side,1.3,1+w*12,(x,z,y)=>rock(b,x,z,2+v*3,1.3,'#ac654b',y));
      else at(s,side,1.1,1+w*18,(x,z,y)=>{
        b.cone(x,-.8,z,.27,.12,2.3,5,'#80734d');
        for(const a of [-1,0,1]) {
          const q=local(a*.8,1.1,0,x,0,z,y);
          b.pipe([x,.2,z],q,.19,.09,5,'#89945b');
        }
      });
    } else if(id===10) {
      at(s,side,8.0,1+w*13,(x,z,y)=>snowBank(b,x,z,1.1+v*1.6,8.0,y));
      if(i%3===0) at(s+5,side,.35,1,(x,z,y)=>marker(b,x,z,y));
    } else if(id===11) {
      if(i%3===0) at(s,side,1.5,1+w*8,(x,z,y)=>rock(b,x,z,2+v*2,1.5,'#8e9ba4',y));
      else if(i%3===1) at(s,side,.65,1,(x,z)=>lantern(b,x,z,3.2,glow));
      else at(s,side,2.8,1+w*11,(x,z)=>pine(b,x,z,5+v*5,true,false,turn));
    } else if(id===12) {
      if(i%5===0) at(s,side,9.5,2+w*12,(x,z,y)=>den(b,x,z,y,glow));
      else {
        const h=8+v*8;
        at(s,side,h*.26,1+w*32,(x,z)=>pine(b,x,z,h,false,true,turn));
        if(i%4===0) at(s+4,side,.65,1,(x,z)=>lantern(b,x,z,3,glow));
      }
    }
  }
  // Fill the middle distance without covering roads or competing with landmarks.
  const extras={1:160,2:34,3:36,4:250,6:90,7:45,8:90,9:55,10:42,11:65,12:180}[id];
  for(let i=0;i<extras;i++) {
    const x=(random()-.5)*850,z=(random()-.5)*470,v=random(),yaw=random()*TAU;
    const r=[1,4,11,12].includes(id)?2.5:id===6?2.8:2.0;
    if(!free(x,z,r)) continue;
    used.push([x,z,r]);
    if(id===1 || id===11) pine(b,x,z,6+v*7,true,false,i%3);
    else if(id===4) forestPine(b,x,z,9+v*9,i%3);
    else if(id===12) pine(b,x,z,7+v*9,false,true,i%3);
    else if(id===6) crystalCluster(b,x,z,3+v*5,yaw);
    else if(id===8) spire(b,x,z,3+v*6,1.6,['#465374','#626889','#7383a1'],yaw);
    else if(id===9) rock(b,x,z,1+v*3,2,'#ac654b',yaw);
    else if(id===10) snowBank(b,x,z,.4+v,3.5,yaw);
    else rock(b,x,z,1+v*2,2,id===2?'#b18d78':id===3?'#8f7976':'#8292a2',yaw);
  }
}
function buildScenery() {
  const b=new Batch(),random=makeRandom();
  buildWater(b,random);
  buildLand(b,random);
  buildDistance(b,random);
  return b.geometry();
}
function buildCourseWorld(coarse=false) {
  const b=new Batch(coarse),glow=new Batch(coarse),random=makeRandom();
  let terrain;
  indexRoad();
  const theme=THEMES[CURRENT_COURSE.id];
  buildRoad(b,theme.verge);
  if(CURRENT_COURSE.id==='5') {
    const occupied=buildTown(b,random,glow);
    buildPlants(b,random,occupied);
    buildHarbour(b,glow);
  } else {
    const ground=new Batch();
    buildTerrain(ground,theme,random);
    buildTheme(b,random,glow);
    terrain=ground.geometry();
  }
  buildArch(b);
  const chunks=b.chunks(120);
  if(terrain) chunks.set('terrain',terrain);
  if(glow.positions.length) {
    if(CURRENT_COURSE.id==='12') chunks.set('glow:all',glow.geometry());
    else for(const [key,g] of glow.chunks(240)) chunks.set('glow:'+key,g);
  }
  return chunks;
}
const chaseBack = {}, chaseAhead = {}, chaseCurrent = {};
const CHASE = { behind: 9.3, ahead: 9.2, height: 4.65, lookHeight: 1.05, follow: .64,
  tauOffset: .32, tauY: .2, tauRoll: .32, tauAim: .25, maxKartAngle: .44 };
export function stepChase(state, r, dt) {
  const snap = !state.ready;
  trackAt(r.s - CHASE.behind, chaseBack);
  trackAt(r.s + CHASE.ahead, chaseAhead);
  trackAt(r.s, chaseCurrent);
  const offTarget = r.offset * CHASE.follow;
  const rollTarget = Math.max(-.075, Math.min(.075, -(r.slip || 0) * .14));
  if (snap) {
    state.ready = true;
    state.off = offTarget; state.roll = rollTarget; state.y = chaseBack.y + CHASE.height;
  } else {
    const t = Math.min(.1, Math.max(0, dt));
    state.off += (offTarget - state.off) * (1 - Math.exp(-t / CHASE.tauOffset));
    state.roll += (rollTarget - state.roll) * (1 - Math.exp(-t / CHASE.tauRoll));
    state.y += (chaseBack.y + CHASE.height - state.y) * (1 - Math.exp(-t / CHASE.tauY));
  }
  state.px = chaseBack.x + chaseBack.rx * state.off;
  state.py = state.y;
  state.pz = chaseBack.z + chaseBack.rz * state.off;
  // The view follows the road parallel to itself: steering corrections move the camera sideways, not its aim.
  let tx = chaseAhead.x + chaseAhead.rx * state.off;
  let tz = chaseAhead.z + chaseAhead.rz * state.off;
  // Pull the aim toward the kart only when it would otherwise leave very narrow split-screen tiles.
  const kx = chaseCurrent.x + chaseCurrent.rx * r.offset, kz = chaseCurrent.z + chaseCurrent.rz * r.offset;
  const toKart = Math.atan2(kx - state.px, kz - state.pz);
  const toLook = Math.atan2(tx - state.px, tz - state.pz);
  let diff = toKart - toLook;
  while (diff > Math.PI) diff -= TAU;
  while (diff < -Math.PI) diff += TAU;
  const aim = diff - Math.max(-CHASE.maxKartAngle, Math.min(CHASE.maxKartAngle, diff));
  if (snap) state.aim = aim;
  else state.aim += (aim - state.aim) * (1 - Math.exp(-Math.min(.1, Math.max(0, dt)) / CHASE.tauAim));
  if (state.aim) {
    const c = Math.cos(state.aim), s = Math.sin(state.aim);
    const dx = tx - state.px, dz = tz - state.pz;
    tx = state.px + dx * c + dz * s;
    tz = state.pz + dz * c - dx * s;
  }
  state.tx = tx;
  state.ty = chaseAhead.y + CHASE.lookHeight;
  state.tz = tz;
  return state;
}
// Shared kart parts. Body vertices are white/grey so the per-kart material color tints them;
// details keep fixed colors. Each vehicle reuses the same driver/wheel helpers.
function hull(body, sections, livery=true) {
  const profile=([z,w,lo,hi])=>[
    [-w*.78,lo,z],[w*.78,lo,z],[w,(lo+hi)/2,z],[w*.76,hi,z],
    [-w*.76,hi,z],[-w,(lo+hi)/2,z]
  ];
  for(let i=0;i<sections.length-1;i++) {
    const a=profile(sections[i]),c=profile(sections[i+1]);
    const shade=[.72,.72,.95,1.12,1.12,.95];
    const gloss=(j,section)=>shade[j]*(j===3||j===4 ? 1.04+.10*Math.cos(section*1.7) : 1);
    for(let j=0;j<a.length;j++) {
      const k=(j+1)%a.length;
      body.quad(a[j],a[k],c[k],c[j],j===0?'#d1d1d1':j===1||j===5?'#e4e4e4':'#ffffff',
        gloss(j,i),gloss(k,i),gloss(k,i+1),gloss(j,i+1));
    }
    if(livery) for(const side of [-1,1]) {
      const stripe=([z,w,lo,hi],t)=>[side*(w*(1-.24*t)+.026),(lo+hi)/2+(hi-lo)*t/2,z];
      body.quad(stripe(sections[i],.27),stripe(sections[i+1],.27),
        stripe(sections[i+1],.43),stripe(sections[i],.43),'#ffffff',1.22,1.08,1.20,1.35);
    }
  }
  for(const section of [sections[0],sections[sections.length-1]]) {
    const a=profile(section);
    for(let i=1;i<a.length-1;i++) body.tri(a[0],a[i],a[i+1],'#eeeeee');
  }
}
function addWheel(detail, x, z, r, side, width=.34, n=10) {
  const y=r+.025, half=width/2;
  detail.pipe([x-half,y,z],[x+half,y,z],r,r,n,'#18262f');
  const outer=x+side*(half+.006);
  detail.pipe([outer-side*.018,y,z],[outer+side*.025,y,z],r*.57,r*.57,8,'#bdc9c7');
  detail.pipe([outer+side*.025,y,z],[outer+side*.041,y,z],r*.22,r*.22,6,'#f1b85a');
}
function addDriver(detail, body, ox, oy, oz, s=1) {
  detail.box(ox,oy-.20*s,oz-.18*s,.69*s,.15*s,.65*s,'#30434e');
  detail.box(ox,oy-.07*s,oz-.41*s,.69*s,.39*s,.14*s,'#34434a');
  detail.ellipsoid(ox,oy,oz,.29*s,.32*s,.25*s,'#e4af65',7,3);
  body.ellipsoid(ox,oy+.39*s,oz+.09*s,.34*s,.36*s,.33*s,'#ffffff',8,4);
  detail.ellipsoid(ox,oy+.43*s,oz+.27*s,.29*s,.17*s,.20*s,'#235566',8,3);
  for(let i=0;i<6;i++) {
    const p=(x,zr)=>[ox+x*s,oy+(.39+.36*Math.sqrt(Math.max(0,1-(x/.34)**2-((zr-.09)/.33)**2))+.012)*s,oz+zr*s];
    const a=-.20+i*.09,c=a+.09;
    detail.quad(p(-.052,a),p(.052,a),p(.052,c),p(-.052,c),'#f5e8cb',.87,.98,1.18,1.05);
  }
  for(const side of [-1,1]) {
    detail.pipe([ox+side*.32*s,oy+.02*s,oz+.06*s],[ox+side*.26*s,oy-.06*s,oz+.40*s],.10*s,.085*s,6,'#e5b973');
  }
  detail.pipe([ox-.27*s,oy-.07*s,oz+.45*s],[ox+.27*s,oy-.07*s,oz+.45*s],.065*s,.065*s,7,'#394951');
}
function rearLamp(b,x,y,z,w,h) {
  const face=(dx,dy,dz)=>[x+dx,y+dy,z+dz];
  b.quad(face(-w/2,-h/2,0),face(w/2,-h/2,0),face(w/2,h/2,0),face(-w/2,h/2,0),
    '#263743');
  b.quad(face(-w*.39,-h*.32,-.008),face(w*.39,-h*.32,-.008),
    face(w*.39,h*.32,-.008),face(-w*.39,h*.32,-.008),'#ff6947',1.15,1.15,1.85,1.85);
  b.quad(face(-w*.30,h*.13,-.010),face(w*.30,h*.13,-.010),
    face(w*.30,h*.23,-.010),face(-w*.30,h*.23,-.010),'#ffe3a2',1.35);
}
const KART_SHAPES={
  classico:[[-1.02,.58,.30,.53],[-.58,.74,.27,.68],[.24,.64,.27,.62],[1.06,.34,.29,.45]],
  razzo:[[-1.24,.52,.26,.50],[-.72,.66,.24,.56],[-.10,.62,.24,.52],[.52,.42,.24,.42],[1.20,.26,.24,.34],[1.48,.16,.24,.29]],
  rally:[[-1.12,.64,.42,.74],[-.70,.80,.40,.90],[.24,.72,.40,.82],[1.10,.44,.42,.64]],
  agilita:[[-.82,.56,.34,.66],[-.52,.72,.32,.84],[.16,.70,.32,.80],[.78,.44,.34,.56]]
};
function buildClassico() {
  const body=new Batch(),detail=new Batch();
  hull(body,KART_SHAPES.classico);
  body.box(0,.66,-.91,1.47,.10,.26,'#ffffff');
  body.box(0,.91,-1.03,1.55,.09,.25,'#ffffff');
  for(const x of [-.50,.50]) body.box(x,.78,-1.01,.07,.29,.07,'#e5e5e5');
  for(const x of [-.60,.60]) body.box(x,.48,-.10,.29,.19,.68,'#ffffff');
  detail.box(0,.27,-.03,1.22,.13,1.73,'#263843');
  addDriver(detail,body,0,.89,-.29,1);
  detail.quad([-.16,1.42,.09],[.04,1.44,.14],[.04,1.39,.16],[-.16,1.37,.11],'#78aeb0');
  detail.quad([-.09,.635,.25],[.09,.635,.25],[.065,.466,1.02],[-.065,.466,1.02],'#f4db9e');
  for(const side of [-1,1]) for(const z of [-.66,.68]) addWheel(detail,side*.73,z,z<0?.34:.29,side,.34,10);
  detail.box(0,.31,1.02,.79,.12,.17,'#48555b');
  detail.box(0,.30,-1.01,1.21,.13,.14,'#38474d');
  for(const x of [-.47,.47]) rearLamp(detail,x,.48,-1.055,.25,.14);
  for(const x of [-.40,.40]) detail.pipe([x,.32,-.94],[x,.32,-1.19],.105,.10,7,'#929f9b');
  return [body.geometry(),detail.geometry()];
}
// Razzo: low, long formula-style chassis with front wing, rear wing and big rear wheels.
function buildRazzo() {
  const body=new Batch(),detail=new Batch();
  hull(body,KART_SHAPES.razzo);
  for(const side of [-1,1]) body.box(side*.56,.36,-.18,.24,.20,1.02,'#ffffff');
  body.box(0,.21,1.42,1.30,.055,.26,'#ffffff');
  for(const side of [-1,1]) body.box(side*.66,.29,1.42,.055,.20,.30,'#f4f4f4');
  for(const side of [-1,1]) body.box(side*.30,.74,-1.14,.06,.38,.10,'#ffffff');
  body.box(0,.96,-1.14,1.30,.075,.32,'#ffffff');
  body.box(0,.78,-.66,.36,.22,.34,'#ffffff');
  detail.box(0,.23,0,1.10,.10,2.38,'#263843');
  detail.ellipsoid(0,.46,-.86,.30,.24,.42,'#33454e',7,3);
  addDriver(detail,body,0,.72,-.16,.86);
  for(const side of [-1,1]) detail.box(side*.42,.68,.28,.13,.07,.08,'#263843');
  for(const side of [-1,1]) addWheel(detail,side*.72,-.74,.36,side,.38,12);
  for(const side of [-1,1]) addWheel(detail,side*.64,.84,.275,side,.26,10);
  rearLamp(detail,0,.46,-1.255,.55,.12);
  for(const side of [-1,1]) detail.pipe([side*.20,.38,-1.18],[side*.20,.38,-1.42],.09,.085,7,'#929f9b');
  return [body.geometry(),detail.geometry()];
}
// Rally: raised off-road buggy with big wheels, roll bar with light pods, spare wheel and bull bar.
function buildRally() {
  const body=new Batch(),detail=new Batch();
  hull(body,KART_SHAPES.rally);
  body.box(0,.74,-1.06,1.52,.10,.28,'#ffffff');
  body.box(0,.62,1.02,1.26,.09,.20,'#ffffff');
  for(const side of [-1,1]) {
    body.box(side*.80,.62,-.74,.24,.10,.92,'#ffffff');
    body.box(side*.80,.62,.72,.24,.10,.92,'#ffffff');
  }
  detail.box(0,.37,-.02,1.18,.15,2.10,'#263843');
  addDriver(detail,body,0,1.02,-.22,1);
  detail.pipe([-.54,1.0,-.66],[-.50,1.46,-.62],.06,.06,6,'#394951');
  detail.pipe([.54,1.0,-.66],[.50,1.46,-.62],.06,.06,6,'#394951');
  detail.pipe([-.50,1.46,-.62],[.50,1.46,-.62],.06,.06,6,'#394951');
  for(const x of [-.32,-.11,.11,.32]) detail.box(x,1.53,-.60,.16,.12,.14,'#ffe38a');
  for(const side of [-1,1]) rearLamp(detail,side*.53,.63,-1.15,.22,.12);
  detail.pipe([0,.94,-1.22],[0,.94,-1.38],.30,.30,10,'#273842');
  detail.pipe([0,.94,-1.38],[0,.94,-1.41],.17,.17,8,'#a8b6a8');
  detail.pipe([-.48,.52,1.14],[.48,.52,1.14],.055,.055,7,'#394951');
  detail.pipe([-.48,.78,1.14],[.48,.78,1.14],.055,.055,7,'#394951');
  for(const side of [-1,1]) detail.pipe([side*.48,.44,1.14],[side*.48,.86,1.14],.055,.055,7,'#394951');
  detail.pipe([-.40,.86,-.72],[-.40,1.34,-.80],.075,.065,6,'#929f9b');
  for(const side of [-1,1]) addWheel(detail,side*.76,-.72,.38,side,.36,10);
  for(const side of [-1,1]) addWheel(detail,side*.76,.70,.36,side,.34,10);
  return [body.geometry(),detail.geometry()];
}
// Agilita: short, compact pod with small wheels, roll hoop, round headlights and a tall pennant.
function buildAgilita() {
  const body=new Batch(),detail=new Batch();
  hull(body,KART_SHAPES.agilita);
  body.box(0,.58,-.78,1.16,.09,.20,'#ffffff');
  body.box(0,.50,.74,.98,.10,.20,'#ffffff');
  detail.box(0,.30,-.02,1.02,.13,1.56,'#263843');
  addDriver(detail,body,0,.90,-.16,.86);
  detail.pipe([-.36,.92,-.54],[-.34,1.34,-.54],.05,.05,6,'#394951');
  detail.pipe([.36,.92,-.54],[.34,1.34,-.54],.05,.05,6,'#394951');
  detail.pipe([-.34,1.34,-.54],[.34,1.34,-.54],.05,.05,6,'#394951');
  detail.pipe([.28,.84,-.74],[.34,1.78,-.82],.028,.022,5,'#394951');
  detail.tri([.34,1.78,-.82],[.34,1.56,-.82],[.72,1.68,-.86],'#f6df69');
  for(const side of [-1,1]) detail.pipe([side*.26,.52,.62],[side*.26,.52,.73],.095,.09,7,'#ffe38a');
  for(const side of [-1,1]) rearLamp(detail,side*.30,.60,-.835,.18,.10);
  for(const side of [-1,1]) detail.pipe([side*.22,.33,-.72],[side*.22,.33,-.92],.075,.07,7,'#929f9b');
  for(const side of [-1,1]) addWheel(detail,side*.68,-.54,.27,side,.30,10);
  for(const side of [-1,1]) addWheel(detail,side*.68,.56,.26,side,.28,10);
  return [body.geometry(),detail.geometry()];
}


// Distant karts retain each model’s outline, wheels, helmet and rear lamps.
const KART_DETAILS={
  classico:{wheel:[-.66,.68,.73,.34,.29,.34],head:[.89,-.29,1],wing:[.91,-1.03,1.55],lamp:[.47,.48,-1.055,.25,.14]},
  razzo:{wheel:[-.74,.84,.72,.36,.275,.32],head:[.72,-.16,.86],wing:[.96,-1.14,1.30],lamp:[0,.46,-1.255,.55,.12]},
  rally:{wheel:[-.72,.70,.76,.38,.36,.35],head:[1.02,-.22,1],wing:[.74,-1.06,1.52],lamp:[.53,.63,-1.15,.22,.12]},
  agilita:{wheel:[-.54,.56,.68,.27,.26,.29],head:[.90,-.16,.86],wing:[.58,-.78,1.16],lamp:[.30,.60,-.835,.18,.10]}
};
function buildDistantKart(name) {
  const body=new Batch(),detail=new Batch(),spec=KART_DETAILS[name];
  const [rear,front,x,rr,fr,width]=spec.wheel,[hy,hz,hs]=spec.head,[wy,wz,ww]=spec.wing;
  hull(body,KART_SHAPES[name],false);
  body.box(0,wy,wz,ww,.09,.24,'#ffffff');
  body.ellipsoid(0,hy+.39*hs,hz+.09*hs,.34*hs,.36*hs,.33*hs,'#ffffff',5,2);
  detail.ellipsoid(0,hy+.43*hs,hz+.27*hs,.29*hs,.17*hs,.20*hs,'#235566',5,2);
  detail.box(0,.29,0,1.08,.11,1.60,'#263843');
  for(const side of [-1,1]) for(const [z,r] of [[rear,rr],[front,fr]]) {
    const cx=side*x,y=r+.025,outer=cx+side*width/2;
    detail.pipe([cx-width/2,y,z],[cx+width/2,y,z],r,r,5,'#18262f');
    detail.pipe([outer,y,z],[outer+side*.025,y,z],r*.52,r*.52,5,'#bdc9c7');
  }
  const [lx,ly,lz,lw,lh]=spec.lamp;
  if(lx) for(const side of [-1,1]) rearLamp(detail,side*lx,ly,lz,lw,lh);
  else rearLamp(detail,0,ly,lz,lw,lh);
  if(name==='razzo') body.box(0,.21,1.42,1.30,.055,.26,'#ffffff');
  if(name==='rally') {
    detail.pipe([-.50,1.02,-.62],[-.50,1.46,-.62],.06,.06,4,'#394951',false);
    detail.pipe([.50,1.02,-.62],[.50,1.46,-.62],.06,.06,4,'#394951',false);
    detail.pipe([-.50,1.46,-.62],[.50,1.46,-.62],.06,.06,4,'#394951',false);
    detail.pipe([0,.94,-1.22],[0,.94,-1.40],.30,.30,5,'#18262f');
  }
  if(name==='agilita') {
    detail.pipe([.28,.84,-.74],[.34,1.78,-.82],.028,.022,4,'#394951',false);
    detail.tri([.34,1.78,-.82],[.34,1.56,-.82],[.72,1.68,-.86],'#f6df69');
  }
  return [body.geometry(),detail.geometry()];
}
const layouts=Array.from({length:9},(_,n)=>{
  if(!n) return [];
  const rows=n<=2?[n]:[Math.ceil(n/2),Math.floor(n/2)],out=[];
  for(let row=0;row<rows.length;row++) for(let col=0;col<rows[row];col++) {
    const count=rows[row];
    out.push({x:col/count,y:row/rows.length,w:1/count,h:1/rows.length,
      col:col*12/count+1,span:12/count,row:row+1,rows:rows.length});
  }
  return out;
});
export function viewLayout(n) { return layouts[n] || layouts[1]; }

let sceneryGeometry, kartGeometry, distantKartGeometry, shadowGeometry;
const KART_VARIANTS=['classico','razzo','rally','agilita'];
function sharedGeometry() {
  if(!kartGeometry) {
    kartGeometry={classico:buildClassico(),razzo:buildRazzo(),rally:buildRally(),agilita:buildAgilita()};
    distantKartGeometry=Object.fromEntries(KART_VARIANTS.map(name=>[name,buildDistantKart(name)]));
  }
  if(!shadowGeometry) {
    const b=new Batch(); b.disk(0,0,0,1.04,1.38,'#ffffff',12);
    for(const x of [-.70,.70]) for(const z of [-.65,.65]) b.disk(x,.001,z,.23,.37,'#ffffff',6);
    shadowGeometry=b.geometry();
    const rgba=[];
    for(let i=0;i<b.positions.length/3;i++) {
      const center=i%3===0,alpha=center?(i<12*3?.72:1):0;
      rgba.push(1,1,1,alpha);
    }
    shadowGeometry.setAttribute('color',new THREE.Float32BufferAttribute(rgba,4));
  }
}
function makeSky() {
  const g=new THREE.SphereGeometry(510,24,12);
  const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide,depthWrite:false,fog:false}));
  mesh.frustumCulled=false; mesh.renderOrder=-10;
  return mesh;
}
function skyColor(h,theme,x=0,z=0) {
  const [top,horizon,low]=theme.sky.map(linearColor),o=theme.orb;
  const color=new THREE.Color().copy(horizon).lerp(h>=0?top:low,THREE.MathUtils.smoothstep(Math.abs(h),0,h>=0?.47:.38));
  const length=Math.hypot(o[0],o[1],o[2]),dot=(x*o[0]+h*o[1]+z*o[2])/length;
  const halo=Math.max(0,Math.min(1,(dot-(o[5]?.84:.74))/(o[5]?.16:.26)));
  const shape=o[5]?Math.exp(-((h-o[1]/length)**2)/.075):1;
  return color.lerp(linearColor(o[5]?'#617fb9':o[3]),halo*halo*(3-2*halo)*shape*(o[5]?.08:.12));
}
function paintSky(sky,theme) {
  const g=sky.geometry,p=g.getAttribute('position'),rgb=[];
  for(let i=0;i<p.count;i++) {
    const col=skyColor(p.getY(i)/510,theme,p.getX(i)/510,p.getZ(i)/510);
    rgb.push(col.r,col.g,col.b);
  }
  const color=g.getAttribute('color');
  if(color) { color.array.set(rgb); color.needsUpdate=true; }
  else g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
}
function skyDecoration(id,theme,sky) {
  const b=new Batch(),random=makeRandom();
  if([5,8,9,12].includes(id)) for(let i=0;i<(id===8?850:id===12?480:id===5?180:260);i++) {
    const a=random()*TAU,e=.04+random()*1.08,r=465;
    const c=[r*Math.cos(e)*Math.cos(a),r*Math.sin(e),r*Math.cos(e)*Math.sin(a)];
    const right=[-Math.sin(a),0,Math.cos(a)];
    const up=[-Math.sin(e)*Math.cos(a),Math.cos(e),-Math.sin(e)*Math.sin(a)];
    const size=.30+random()**3*1.35;
    const p=(u,v)=>c.map((x,k)=>x+right[k]*u+up[k]*v);
    const col=id===9?'#f8d3ad':i%3?'#c5dafa':'#e8e4fa';
    if(size<1.10) b.tri(p(-size*.82,-size*.48),p(size*.82,-size*.48),p(0,size),col,.90,.90,1.08);
    else b.quad(p(-size,0),p(0,size),p(size,0),p(0,-size),col);
    if(size>1.3) b.quad(p(-size*.24,0),p(0,size*2.7),p(size*.24,0),p(0,-size*2.7),col);
  }
  if(id===9) {
    const dir=new THREE.Vector3(-.25,.14,1).normalize();
    const right=new THREE.Vector3(dir.z,0,-dir.x).normalize();
    const up=new THREE.Vector3().crossVectors(dir,right).normalize();
    const p=(u,v)=>{
      const q=dir.clone().multiplyScalar(440).addScaledVector(right,u).addScaledVector(up,v);
      return q.normalize().multiplyScalar(440).toArray();
    };
    b.quad(p(0,-3.6),p(105,23),p(64,17),p(2,2),'#e68867');
    b.quad(p(0,-2.4),p(91,20),p(49,12),p(2,1.8),'#ffc083');
    b.tri(p(2,0),p(70,16),p(-1,2.1),'#fff0c0');
    b.quad(p(-3,-2),p(2,-2.5),p(4,1),p(-1,3),'#fff3d4');
  }
  if([1,2,3,4,7,10,11].includes(id)) {
    const cloud={1:'#e5f0f3',2:'#d6a394',3:'#bd9ca5',4:'#b9cbbf',7:'#697b91',10:'#e5ebeb',11:'#d3c3b9'}[id];
    for(let i=0;i<9;i++) {
      const a=TAU*(i+.22)/9,r=420,x=r*Math.cos(a),z=r*Math.sin(a),y=44+random()*57;
      for(let j=0;j<3;j++)
        b.ellipsoid(x+Math.sin(a)*(j-1)*23,y+(j===1?2:0),z-Math.cos(a)*(j-1)*23,
          23+random()*9,id===10?1.8:id===7?5.0:3.0,12,cloud,6,2,a);
    }
  }
  const geometries=b.positions.length?[b.geometry()]:[];
  if(id===8) {
    // Match the sky triangle at each faded edge of the aurora.
    const sg=sky.geometry,sp=sg.getAttribute('position'),sc=sg.getAttribute('color'),si=sg.index;
    const ws=sg.parameters.widthSegments,hs=sg.parameters.heightSegments;
    const ray=new THREE.Ray(),a=new THREE.Vector3(),b0=new THREE.Vector3(),c0=new THREE.Vector3();
    const hit=new THREE.Vector3(),weight=new THREE.Vector3();
    const background=p=>{
      ray.direction.set(p[0],p[1],p[2]).normalize();
      const d=ray.direction,phi=(Math.atan2(d.z,-d.x)+TAU)%TAU;
      const ix=Math.min(ws-1,Math.floor(phi/TAU*ws));
      const iy=Math.min(hs-1,Math.floor(Math.acos(d.y)/Math.PI*hs));
      const count=iy===0||iy===hs-1?1:2;
      const first=iy===0?ix:ws+(iy-1)*ws*2+ix*count;
      for(let j=0;j<count;j++) {
        const k=(first+j)*3,ia=si.getX(k),ib=si.getX(k+1),ic=si.getX(k+2);
        a.fromBufferAttribute(sp,ia); b0.fromBufferAttribute(sp,ib); c0.fromBufferAttribute(sp,ic);
        if(!ray.intersectTriangle(a,b0,c0,false,hit)) continue;
        THREE.Triangle.getBarycoord(hit,a,b0,c0,weight);
        return new THREE.Color().setRGB(
          sc.getX(ia)*weight.x+sc.getX(ib)*weight.y+sc.getX(ic)*weight.z,
          sc.getY(ia)*weight.x+sc.getY(ib)*weight.y+sc.getY(ic)*weight.z,
          sc.getZ(ia)*weight.x+sc.getZ(ib)*weight.y+sc.getZ(ic)*weight.z);
      }
      return skyColor(d.y,theme,d.x,d.z);
    };
    const pos=[],rgb=[];
    const tri=(a,c,d)=>{for(const [p,col] of [a,c,d]) {pos.push(...p);rgb.push(col.r,col.g,col.b);}};
    for(let band=0;band<3;band++) {
      const center=-Math.PI/2+band*TAU/3,span=1.98;
      const sample=(i,j)=>{
        const t=i/60,v=[0,.12,.34,.67,1][j],a=center+(t-.5)*span;
        const bottom=23+9*Math.sin(a*7+band)+6*Math.sin(a*15);
        const h=bottom+v*(66+17*Math.sin(a*4+.7));
        const r=Math.sqrt(449**2-h*h),p=[r*Math.cos(a),h,r*Math.sin(a)];
        const fade=Math.sin(Math.PI*t)**.5*[0,.52,1,.48,0][j];
        const fold=.67+.20*Math.sin(a*57)+.13*Math.sin(a*91);
        const hue=new THREE.Color().copy(linearColor(j===3?'#73a7df':'#59d9b8'))
          .lerp(linearColor('#d487da'),Math.max(0,Math.sin(a*4+1))*.82);
        return [p,background(p).lerp(hue,Math.max(0,fade*fold))];
      };
      for(let i=0;i<60;i++) for(let j=0;j<4;j++) {
        const a=sample(i,j),c=sample(i+1,j+1);
        tri(a,sample(i+1,j),c); tri(a,c,sample(i,j+1));
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
    geometries.push(g);
  }
  return geometries;
}
function colorFor(value) {
  return typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value)?linearColor(value):linearColor('#ff735e');
}

export function createRenderer(canvas) {
  sharedGeometry();
  const gl=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,stencil:false,powerPreference:'high-performance'});
  gl.setPixelRatio(1);
  gl.outputColorSpace=THREE.SRGBColorSpace;
  gl.autoClear=false;
  gl.info.autoReset=false;
  const scene=new THREE.Scene();
  scene.fog=new THREE.FogExp2(0xffffff,.0026/LAYOUT_SCALE);
  const sky=makeSky();
  scene.add(sky);
  const decor=new THREE.Group(),decorMaterial=new THREE.MeshBasicMaterial({
    vertexColors:true,side:THREE.DoubleSide,depthWrite:false,fog:false});
  scene.add(decor);
  const orb=new THREE.Group(),disc=new THREE.CircleGeometry(1,32);
  const orbMat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,fog:false});
  const markMat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,fog:false});
  const orbFace=new THREE.Mesh(disc,orbMat);
  orbFace.renderOrder=-8; orb.add(orbFace);
  const marks=new THREE.Group(); orb.add(marks);
  for(const [x,y,r] of [[-.40,.30,.19],[.24,.47,.12],[.36,-.22,.21],[-.18,-.48,.13],[-.64,-.10,.08]]) {
    const mark=new THREE.Mesh(disc,markMat);
    mark.position.set(x,y,.012); mark.scale.set(r,r*.79,1); mark.renderOrder=-7; marks.add(mark);
  }
  scene.add(orb);
  const orbDirection=new THREE.Vector3();
  const hemi=new THREE.HemisphereLight(0xffffff,0xffffff,1.65);
  const light=new THREE.DirectionalLight(0xffffff,2);
  scene.add(hemi,light);
  const lit=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  const luminous=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  let coastMesh=null;
  function atmosphere() {
    const id=Number(CURRENT_COURSE.id),theme=THEMES[id],l=theme.light,o=theme.orb;
    gl.setClearColor(theme.sky[1],1);
    scene.fog.color.set(theme.sky[1]); scene.fog.density=theme.fog/LAYOUT_SCALE;
    paintSky(sky,theme);
    for(const node of [...decor.children]) {decor.remove(node); node.geometry.dispose();}
    for(const g of skyDecoration(id,theme,sky)) {
      const mesh=new THREE.Mesh(g,decorMaterial);
      mesh.frustumCulled=false; mesh.renderOrder=-9; decor.add(mesh);
    }
    orbDirection.set(o[0],o[1],o[2]).normalize();
    orb.scale.setScalar(o[4]); orbMat.color.set(o[3]);
    markMat.color.set(o[3]).lerp(linearColor('#667b95'),.28); marks.visible=o[5];
    hemi.color.set(l[0]); hemi.groundColor.set(l[1]); hemi.intensity=l[2]*([8,12].includes(id)?.94:.88);
    light.color.set(l[3]); light.intensity=l[4]*1.04; light.position.set(l[5],l[6],l[7]);
  }
  atmosphere();
  function courseWorld() {
    if(CURRENT_COURSE.id==='5' && !coastMesh) {
      if(!sceneryGeometry) { sceneryGeometry=buildScenery(); prepareWorldGeometry(sceneryGeometry); }
      coastMesh=new THREE.Mesh(sceneryGeometry,lit); scene.add(coastMesh);
    }
    if(coastMesh) coastMesh.visible=CURRENT_COURSE.id==='5';
    const group=new THREE.Group(),full=buildCourseWorld(),coarse=buildCourseWorld(true);
    group.matrixAutoUpdate=group.matrixWorldAutoUpdate=false;
    for(const key of new Set([...full.keys(),...coarse.keys()])) {
      const detail=full.get(key)||coarse.get(key),low=coarse.get(key)||detail;
      prepareWorldGeometry(detail);
      if(low!==detail) prepareWorldGeometry(low);
      const mesh=new THREE.Mesh(detail,key.startsWith('glow:')?luminous:lit);
      // Static chunks and their bounds are already in world space.
      mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false; mesh.frustumCulled=false;
      mesh.userData.detail=detail; mesh.userData.coarse=low;
      group.add(mesh);
    }
    return group;
  }
  function worldDetail(camera,views,frustum) {
    const distance=quality==='high'?480:quality==='balanced'?290:views>=7?145:views>=4?185:235;
    if(coastMesh && CURRENT_COURSE.id==='5') coastMesh.visible=worldInView(coastMesh.geometry,frustum);
    for(let i=0;i<world.children.length;i++) {
      const mesh=world.children[i];
      const full=mesh.userData.detail,low=mesh.userData.coarse,sphere=full.boundingSphere;
      const limit=distance+sphere.radius;
      const geometry=camera.position.distanceToSquared(sphere.center)>limit*limit?low:full;
      mesh.geometry=geometry;
      mesh.visible=worldInView(geometry,frustum);
    }
  }
  let world=courseWorld();
  scene.add(world);
  const kartObjects=Array.from({length:8},()=>{
    const group=new THREE.Group(),body=new THREE.Mesh(kartGeometry.classico[0],lit.clone());
    const detail=new THREE.Mesh(kartGeometry.classico[1],lit);
    group.matrixAutoUpdate=false; group.visible=false;
    group.add(body,detail); scene.add(group);
    return {group,body,detail,variant:'classico',distant:new Uint8Array(8)};
  });
  const shadows=new THREE.InstancedMesh(shadowGeometry,
    new THREE.MeshBasicMaterial({color:0x101923,vertexColors:true,transparent:true,opacity:.78,depthWrite:false,side:THREE.DoubleSide}),8);
  shadows.material.forceSinglePass=true;
  const sparks=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1,0),
    new THREE.MeshBasicMaterial({color:0xffffff}),40);
  // Cubi magici: cubo giallo con "?" rosso su ogni faccia, luminoso.
  const boxCanvas=document.createElement('canvas');
  boxCanvas.width=boxCanvas.height=256;
  const boxCtx=boxCanvas.getContext('2d');
  boxCtx.fillStyle='#ffcc2e'; boxCtx.fillRect(0,0,256,256);
  boxCtx.strokeStyle='#f0a516'; boxCtx.lineWidth=14; boxCtx.strokeRect(13,13,230,230);
  boxCtx.fillStyle='#e32222'; boxCtx.font='900 190px "Arial Black", "Segoe UI", sans-serif';
  boxCtx.textAlign='center'; boxCtx.textBaseline='middle'; boxCtx.fillText('?',128,136);
  const boxTexture=new THREE.CanvasTexture(boxCanvas);
  boxTexture.colorSpace=THREE.SRGBColorSpace; boxTexture.anisotropy=4;
  const boxMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),
    new THREE.MeshBasicMaterial({map:boxTexture}),40);
  const boxGlow=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),
    new THREE.MeshBasicMaterial({color:0xffe36a,transparent:true,opacity:.2,depthWrite:false,blending:THREE.AdditiveBlending}),40);
  // Banana mezza sbucciata: frutto intero in piedi e buccia aperta a treppiede.
  const mergeParts=parts=>{
    const positions=[],normals=[];
    for(const part of parts) {
      const g=part.geometry.index?part.geometry.toNonIndexed():part.geometry.clone();
      if(part.matrix) g.applyMatrix4(part.matrix);
      positions.push(...g.getAttribute('position').array);
      normals.push(...g.getAttribute('normal').array);
      g.dispose();
    }
    const merged=new THREE.BufferGeometry();
    merged.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    merged.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    return merged;
  };
  const bananaFruit=mergeParts([
    {geometry:new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0,.46,0),new THREE.Vector3(.02,.68,.02),new THREE.Vector3(.06,.9,.03),
      new THREE.Vector3(.15,1.08,.02),new THREE.Vector3(.28,1.18,0)
    ]),16,.12,8,false)},
    {geometry:new THREE.SphereGeometry(.125,10,8),matrix:new THREE.Matrix4().makeTranslation(.28,1.18,0)},
    {geometry:new THREE.SphereGeometry(.19,10,8),matrix:new THREE.Matrix4().makeTranslation(0,.47,0)}
  ]);
  const flapCurve=()=>new THREE.CatmullRomCurve3([
    new THREE.Vector3(.02,.50,0),new THREE.Vector3(.17,.47,0),new THREE.Vector3(.3,.33,0),
    new THREE.Vector3(.4,.19,0),new THREE.Vector3(.47,.1,0)
  ]);
  const bananaPeel=mergeParts([0,2*Math.PI/3,4*Math.PI/3].map(angle=>({
    geometry:new THREE.TubeGeometry(flapCurve(),12,.105,7,false),
    matrix:new THREE.Matrix4().makeRotationY(angle)
  })));
  const fruitMat=new THREE.MeshLambertMaterial({color:0xffe066}),peelMat=new THREE.MeshLambertMaterial({color:0xf2c230});
  const hazardObjects=Array.from({length:24},()=>{
    const group=new THREE.Group(); group.matrixAutoUpdate=false; group.visible=false;
    group.add(new THREE.Mesh(bananaFruit,fruitMat),new THREE.Mesh(bananaPeel,peelMat)); scene.add(group); return group;
  });
  const shotMesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.52,0),
    new THREE.MeshBasicMaterial({color:0xcdf3ff}),16);
  const bubbleMesh=new THREE.InstancedMesh(new THREE.SphereGeometry(1.35,12,8),
    new THREE.MeshBasicMaterial({color:0x8be8ff,transparent:true,opacity:.24,depthWrite:false}),8);
  const confetti=new THREE.InstancedMesh(new THREE.BoxGeometry(.17,.02,.09),
    new THREE.MeshBasicMaterial({color:0xffffff}),140);
  for(const mesh of [shadows,sparks,boxMesh,boxGlow,shotMesh,bubbleMesh,confetti]) {
    mesh.frustumCulled=false; mesh.count=0; scene.add(mesh);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  const confettiColors=['#ffd36f','#8be8ff','#ff9ecb','#b7f08a','#c7a6ff','#fff4d8'];
  for(let i=0;i<140;i++) confetti.setColorAt(i,colorFor(confettiColors[i%confettiColors.length]));
  confetti.instanceColor.needsUpdate=true;
  const cameras=Array.from({length:8},()=>new THREE.PerspectiveCamera(63,1,.15,4000));
  const frusta=Array.from({length:8},()=>new THREE.Frustum()),projection=new THREE.Matrix4();
  const bounds=new THREE.Sphere(),viewports=Array.from({length:8},()=>({}));
  const matrix=new THREE.Matrix4(),pos=new THREE.Vector3(),scale=new THREE.Vector3(1,1,1);
  const rotation=new THREE.Quaternion(),euler=new THREE.Euler(),look=new THREE.Vector3();
  const p={},back={},ahead={};
  const camStates=Array.from({length:8},()=>({ready:false}));
  let lastRace=null,lastElapsed=0;
  const blue=linearColor('#80e4f0'),gold=linearColor('#ffd36f'),hot=linearColor('#fff2cb');
  const starColor=new THREE.Color(),sparkColor=new THREE.Color();
  sparks.setColorAt(0,sparkColor);
  sparks.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const boxMasks=new Uint8Array(40),shotMasks=new Uint8Array(16);
  const effects=[
    [shadows,1.4],[sparks,.4],[boxMesh,1.6,boxMasks],[boxGlow,1.6,boxMasks],
    [shotMesh,1.1,shotMasks],[bubbleMesh,1.43]
  ].map(([mesh,radius,masks])=>({
    mesh,radius,providedMasks:!!masks,masks:masks||new Uint8Array(mesh.instanceMatrix.count),
    matrices:new Float32Array(mesh.instanceMatrix.array.length),
    colors:mesh.instanceColor?new Float32Array(mesh.instanceColor.array.length):null,
    matrixRange:{start:0,count:0},colorRange:{start:0,count:0},count:0
  }));
  const previewRacers=[
    {index:0,color:'#ed745a',s:0,offset:0,speed:20,lateral:0,steer:0,drifting:false,charge:0,boost:0,loadout:{vehicle:'razzo'}},
    {index:1,color:'#57bec0',s:0,offset:0,speed:20,lateral:0,steer:0,drifting:false,charge:0,boost:0,loadout:{vehicle:'classico'}},
    {index:2,color:'#efba58',s:0,offset:0,speed:20,lateral:0,steer:0,drifting:false,charge:0,boost:0,loadout:{vehicle:'rally'}}
  ];
  let quality='balanced',width=0,height=0;
  canvas.style.width='100%'; canvas.style.height='100%'; canvas.style.display='block';
  function resize(views) {
    let ratio=Math.min(window.devicePixelRatio || 1,1.25)*({eco:.62,balanced:.8,high:1}[quality]);
    if(quality==='eco') {
      const limit=views>=7?960*540:views>=4?1120*630:1280*720;
      ratio=Math.min(ratio,Math.sqrt(limit/Math.max(1,canvas.clientWidth*canvas.clientHeight)));
    }
    const w=Math.max(1,Math.round(canvas.clientWidth*ratio));
    const h=Math.max(1,Math.round(canvas.clientHeight*ratio));
    if(w!==width || h!==height) { width=w;height=h;gl.setSize(w,h,false); }
  }
  function pose(x,y,z,yaw,sx=1,sy=1,sz=1,roll=0) {
    pos.set(x,y,z); euler.set(0,yaw,roll,'YXZ'); rotation.setFromEuler(euler);
    scale.set(sx,sy,sz); matrix.compose(pos,rotation,scale);
  }
  function transform(mesh,i,x,y,z,yaw,sx=1,sy=1,sz=1,roll=0) {
    pose(x,y,z,yaw,sx,sy,sz,roll); mesh.setMatrixAt(i,matrix);
  }
  function karts(racers,time) {
    let count=0,shields=0,shadowCount=0;
    for(let i=0;i<racers.length;i++) {
      const r=racers[i],kart=kartObjects[i],{group,body}=kart;
      group.visible=!r.retired;
      if(r.retired) continue;
      trackAt(r.s,p);
      const x=p.x+p.rx*r.offset,z=p.z+p.rz*r.offset,y=p.y+.058;
      const slip=r.slip||0, spinTurn=r.spin>0?r.spin*TAU*2:0;
      const yaw=Math.atan2(p.tx,p.tz)-Math.atan2(r.lateral,Math.max(8,r.speed))*.85-slip+spinTurn;
      const lean=-slip*.18;
      const wanted=KART_VARIANTS.includes(r.loadout?.vehicle)?r.loadout.vehicle:'classico';
      if(kart.variant!==wanted) {
        body.geometry=kartGeometry[wanted][0]; kart.detail.geometry=kartGeometry[wanted][1];
        kart.variant=wanted; kart.distant.fill(0);
      }
      pose(x,y,z,yaw,1,1,1,lean); group.matrix.copy(matrix); group.matrixWorldNeedsUpdate=true;
      trackAt(r.s+1,ahead);
      const slope=ahead.y-p.y,angle=yaw-Math.atan2(p.tx,p.tz);
      pos.set(x,y-.008,z);
      euler.set(-Math.atan(slope*Math.cos(angle)),yaw,-Math.atan(slope*Math.sin(angle)),'YXZ');
      rotation.setFromEuler(euler); scale.set(1,1,1); matrix.compose(pos,rotation,scale);
      shadows.setMatrixAt(shadowCount++,matrix);
      if(r.star>0) {
        starColor.setHSL((time*1.6+i*.11)%1,.9,.6);
        body.material.color.copy(starColor);
      } else body.material.color.copy(colorFor(r.color));
      if(r.boost>0 || r.star>0 || (r.drifting && r.charge>.20)) {
        const boost=r.boost>0, star=r.star>0, heat=Math.max(0,Math.min(1,(r.charge-.2)/.3));
        const hotness=Math.max(0,Math.min(1,(r.charge-.5)/1.1));
        const strength=boost||star?1:.25+.75*heat;
        for(let j=0;j<5;j++) {
          const phase=(time*2.7+j*.197+i*.113)%1,side=j%2?1:-1;
          const d=1.0+phase*(boost?2.4:1.55),l=side*(boost?.27:.65+phase*.50);
          transform(sparks,count,x-p.tx*d+p.rx*l,y+.20+Math.sin(phase*Math.PI)*.44,
            z-p.tz*d+p.rz*l,yaw,.075*(1-phase)*strength,.12*(1-phase)*strength,
            (.16+Number(boost||star)*.20)*(1-phase)*strength);
          if(star) { sparkColor.setHSL((time*2.2+j*.21+i*.13)%1,.95,.62); sparks.setColorAt(count,sparkColor); }
          else {
            if(boost) sparkColor.copy(gold).lerp(hot,(1-phase)*.35);
            else sparkColor.copy(blue).lerp(gold,heat).lerp(hot,hotness*(.3+.35*(1-phase)));
            sparks.setColorAt(count,sparkColor);
          }
          count++;
        }
      }
      if(r.shield>0) {
        const size=1+.05*Math.sin(time*4+i);
        transform(bubbleMesh,shields,x,y+.72,z,0,size,size,size,0); shields++;
      }
    }
    for(let i=racers.length;i<kartObjects.length;i++) kartObjects[i].group.visible=false;
    shadows.count=shadowCount;
    sparks.count=count; sparks.visible=count>0;
    bubbleMesh.count=shields;
  }
  function kartDetail(view) {
    const camera=cameras[view].position;
    for(let k=0;k<kartObjects.length;k++) {
      const kart=kartObjects[k];
      if(!kart.group.visible) continue;
      const m=kart.group.matrix.elements;
      bounds.center.set(m[12],m[13]+.8,m[14]); bounds.radius=2;
      if(!frusta[view].intersectsSphere(bounds)) continue;
      const dx=m[12]-camera.x,dy=m[13]-camera.y,dz=m[14]-camera.z;
      const distant=dx*dx+dy*dy+dz*dz>(kart.distant[view]?46*46:54*54);
      const geometry=distant?distantKartGeometry[kart.variant]:kartGeometry[kart.variant];
      if(kart.body.geometry!==geometry[0]) { kart.body.geometry=geometry[0]; kart.detail.geometry=geometry[1]; }
      kart.distant[view]=Number(distant);
    }
  }
  function chase(camera,r,state,dt) {
    stepChase(state,r,dt);
    const boost=r.boost>0?1:0, t=Math.min(.1,Math.max(0,dt));
    state.boostFov??=0;
    state.boostFov+=(boost-state.boostFov)*(1-Math.exp(-t/(boost?.24:.42)));
    if(Math.abs(boost-state.boostFov)<.001) state.boostFov=boost;
    camera.position.set(state.px,state.py,state.pz);
    look.set(state.tx,state.ty,state.tz);
    camera.lookAt(look);
    camera.rotateZ(state.roll);
  }
  function preview(camera,time) {
    const s=100+time*24;
    trackCamera(camera,time,s);
    for(let i=0;i<previewRacers.length;i++) {
      const r=previewRacers[i];
      r.s=s+i*3.1; r.offset=(i-1)*1.8+Math.sin(time*.7+i)*.22;
    }
    karts(previewRacers,time);
  }
  function trackCamera(camera,time,s) {
    trackAt(s-23,back); trackAt(s+7,ahead);
    const off=5.1*Math.sin(time*.23);
    camera.position.set(back.x+back.rx*off,back.y+8.1+Math.sin(time*.35)*.7,back.z+back.rz*off);
    look.set(ahead.x,ahead.y+1.0,ahead.z); camera.lookAt(look);
  }
  function viewMask(x,y,z,r,views) {
    bounds.center.set(x,y,z); bounds.radius=r;
    let mask=0;
    for(let i=0;i<views;i++) if(frusta[i].intersectsSphere(bounds)) mask|=1<<i;
    return mask;
  }
  function captureEffects(views) {
    for(const effect of effects) {
      const {mesh,matrices,colors,masks,radius}=effect,array=mesh.instanceMatrix.array;
      effect.count=mesh.count;
      // Keep Three's transparent sort bounds based on the unfiltered instances.
      if(mesh.boundingSphere===null && (mesh!==sparks||mesh.count)) mesh.computeBoundingSphere();
      matrices.set(array);
      if(colors) colors.set(mesh.instanceColor.array);
      if(!effect.providedMasks) for(let i=0;i<effect.count;i++) {
        const k=i*16;
        masks[i]=viewMask(array[k+12],array[k+13],array[k+14],radius,views);
      }
    }
  }
  function updateEffectRange(attribute,range,count) {
    range.count=count;
    attribute.updateRanges[0]=range; attribute.updateRanges.length=1;
    attribute.needsUpdate=true;
  }
  function compactEffects(view) {
    const bit=1<<view,previous=view?bit>>1:0;
    for(const effect of effects) {
      const {mesh,masks,matrices,colors}=effect;
      let changed=!previous;
      if(!changed) for(let i=0;i<effect.count;i++) {
        if(!!(masks[i]&bit)!==!!(masks[i]&previous)) { changed=true; break; }
      }
      if(!changed) continue;
      const dest=mesh.instanceMatrix.array,colorDest=colors&&mesh.instanceColor.array;
      let count=0;
      for(let i=0;i<effect.count;i++) if(masks[i]&bit) {
        for(let j=0;j<16;j++) dest[count*16+j]=matrices[i*16+j];
        if(colors) for(let j=0;j<3;j++) colorDest[count*3+j]=colors[i*3+j];
        count++;
      }
      mesh.count=count; mesh.visible=count>0;
      if(count) {
        updateEffectRange(mesh.instanceMatrix,effect.matrixRange,count*16);
        if(colors) updateEffectRange(mesh.instanceColor,effect.colorRange,count*3);
      }
    }
  }
  function worldItems(race,time,views) {
    let count=0;
    for(let i=0;i<race.boxes.length && count<40;i++) {
      const box=race.boxes[i];
      if(!box.active) continue;
      trackAt(box.s,p);
      const pulse=.5+.5*Math.sin(time*3.2+i*.7);
      const size=1.12+.06*Math.sin(time*3.4+i*.7), y=p.y+1.28+Math.sin(time*2.6+i*1.1)*.22;
      const x=p.x+p.rx*box.offset, z=p.z+p.rz*box.offset, yaw=time*1.25+i*.8;
      const mask=viewMask(x,y,z,1.6,views);
      if(!mask) continue;
      boxMasks[count]=mask;
      transform(boxMesh,count,x,y,z,yaw,size,size,size,.42);
      const glow=size*(1.15+.10*pulse);
      transform(boxGlow,count,x,y,z,yaw,glow,glow,glow,.42);
      count++;
    }
    boxMesh.count=boxGlow.count=count;
    count=0;
    for(let i=0;i<race.hazards.length && i<24;i++) {
      const hazard=race.hazards[i];
      trackAt(hazard.s,p);
      const x=p.x+p.rx*hazard.offset, z=p.z+p.rz*hazard.offset, yaw=time*1.4+i;
      const group=hazardObjects[i]; group.visible=true;
      pose(x,p.y+.02,z,yaw,1.05,1.05,1.05); group.matrix.copy(matrix); group.matrixWorldNeedsUpdate=true;
      count++;
    }
    for(let i=count;i<hazardObjects.length;i++) hazardObjects[i].visible=false;
    count=0;
    for(let i=0;i<race.shots.length && i<16;i++) {
      const shot=race.shots[i];
      trackAt(shot.s,p);
      const size=shot.big?1.8:1.15,x=p.x+p.rx*shot.offset,z=p.z+p.rz*shot.offset;
      const y=p.y+1.0+Math.sin(time*7+i)*.12;
      const mask=viewMask(x,y,z,1.1,views);
      if(!mask) continue;
      shotMasks[count]=mask;
      transform(shotMesh,count,x,y,z,time*4+i,size,size,size);
      count++;
    }
    shotMesh.count=count;
  }
  const cineP={};
  function cinematicCamera(camera,race,cine,time) {
    const r=race.racers[cine.focus]||race.racers[0];
    trackAt(r.s,cineP);
    const kx=cineP.x+cineP.rx*r.offset, ky=cineP.y, kz=cineP.z+cineP.rz*r.offset;
    const u=Math.max(0,Math.min(1,cine.segT/cine.segDur)), ease=u*u*(3-2*u);
    const angle=Math.PI*(1.12-.86*ease), radius=5.8-1.4*ease;
    const height=2.8-.75*ease+Math.sin(time*.9)*.12;
    const side=Math.sin(angle)*radius, along=Math.cos(angle)*radius;
    camera.position.set(kx+cineP.rx*side+cineP.tx*along,ky+height,kz+cineP.rz*side+cineP.tz*along);
    look.set(kx,ky+.92,kz);
    camera.lookAt(look);
    camera.rotateZ((ease-.45)*.045);
  }
  function confettiShow(race,cine,time) {
    const r=race.racers[cine.focus]||race.racers[0];
    trackAt(r.s,cineP);
    const kx=cineP.x+cineP.rx*r.offset, ky=cineP.y, kz=cineP.z+cineP.rz*r.offset;
    for(let i=0;i<140;i++) {
      const a=i*2.39996+time*(.35+(i%5)*.08), rad=1.1+(i%9)*.52;
      const fall=((time*(.55+(i%4)*.16)+i*.137)%1);
      const y=ky+4.4-fall*4.3;
      transform(confetti,i,kx+Math.cos(a)*rad*(.7+.3*fall),y,kz+Math.sin(a)*rad*(.7+.3*fall),
        time*(2.2+(i%3))+i,1,1,1,time*3+i);
    }
    confetti.count=140; confetti.instanceMatrix.needsUpdate=true;
  }
  function draw(race,time,dt=1/60,cine=null) {
    const humans=race?.humans ?? [];
    const views=viewLayout(cine?1:humans.length||1);
    resize(views.length);
    gl.info.reset();
    gl.setScissorTest(false);
    gl.setViewport(0,0,width,height);
    gl.clear(true,true,true);
    if(race) {
      if(race!==lastRace || race.elapsed<lastElapsed) for(const state of camStates) { state.ready=false; state.boostFov=0; }
      lastRace=race; lastElapsed=race.elapsed;
      karts(race.racers,time);
    } else {
      preview(cameras[0],time);
      boxMesh.count=boxGlow.count=shotMesh.count=bubbleMesh.count=0;
      for(const group of hazardObjects) group.visible=false;
    }
    if(cine) confettiShow(race,cine,time); else confetti.count=0;
    for(let i=0;i<views.length;i++) {
      const camera=cameras[i],v=views[i],port=viewports[i];
      const x=Math.round(v.x*width),x2=Math.round((v.x+v.w)*width);
      const y=height-Math.round((v.y+v.h)*height),y2=height-Math.round(v.y*height);
      port.x=x; port.y=y; port.w=x2-x; port.h=y2-y;
      if(cine) cinematicCamera(camera,race,cine,time);
      else if(humans.length) chase(camera,humans[i],camStates[i],dt);
      else if(race) trackCamera(camera,time,100+time*24);
      const aspect=port.w/Math.max(1,port.h),logicalAspect=width*v.w/Math.max(1,height*v.h);
      const fov=cine?58:(logicalAspect<1?74:63)+(humans.length?camStates[i].boostFov*4.5:0);
      if(camera.aspect!==aspect || camera.fov!==fov) {camera.aspect=aspect;camera.fov=fov;camera.updateProjectionMatrix();}
      camera.updateMatrixWorld();
      frusta[i].setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    if(race) worldItems(race,time,views.length);
    captureEffects(views.length);
    for(let i=0;i<views.length;i++) {
      const camera=cameras[i],{x,y,w,h}=viewports[i];
      worldDetail(camera,views.length,frusta[i]);
      kartDetail(i);
      sky.position.copy(camera.position);
      decor.position.copy(camera.position);
      orb.position.copy(camera.position).addScaledVector(orbDirection,410);
      orb.lookAt(camera.position);
      gl.setViewport(x,y,w,h);
      gl.setScissor(x,y,w,h);
      gl.setScissorTest(true);
      compactEffects(i);
      gl.render(scene,camera);
    }
    gl.setScissorTest(false);
  }
  return {draw,
    rebuildCourse() {
      scene.remove(world);
      for(const node of world.children) {
        node.userData.detail.dispose();
        if(node.userData.coarse!==node.userData.detail) node.userData.coarse.dispose();
      }
      atmosphere();
      world=courseWorld();
      scene.add(world);
    },
    setQuality(value) { if(['eco','balanced','high'].includes(value)) quality=value; }
  };
}

