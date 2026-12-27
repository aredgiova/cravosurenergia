'use strict';
const tau=Math.PI*2, sin=Math.sin, cos=Math.cos, clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const wrap=a=>Math.atan2(sin(a),cos(a));
function edge(i,n){if(i>=0&&i<n)return i;const f=Math.floor(n*.126),t=(i<0?-i:i-n+1)%(2*f),off=t>f?2*f-t:t;return i<0?off:n-1-off}
function groundImage(url){
 return new Promise((yes,no)=>{
 const img=new Image();img.onload=()=>{
 const temp=document.createElement('canvas'),ctx=temp.getContext('2d',{willReadFrequently:true});
 const tiles=[];
 for(let w=img.naturalWidth,h=img.naturalHeight;w>=320;w>>=1,h>>=1){
 temp.width=w;temp.height=h;ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,w,h);
 const data=ctx.getImageData(0,0,w,h);tiles.push({w,h,pixels:new Uint32Array(data.data.buffer),r:w/1536});
 }
 temp.width=768;temp.height=640;ctx.imageSmoothingQuality="high";ctx.drawImage(img,0,0,768,640);yes({tiles,img:temp})};img.onerror=no;img.src=url;});
}
function rng(s){return ()=>((s=Math.imul(s,1664525)+1013904223|0)>>>0)/4294967296}
function glow(){
 const el=document.createElement('canvas');el.width=el.height=96;const c=el.getContext('2d'),g=c.createRadialGradient(48,48,0,48,48,48);
 for(const [f,s] of [[0,'#fffff8'],[.06,'#ffffec'],[.13,'#ffe5a7d8'],[.27,'#ffc67276'],[.52,'#ffc5762a'],[1,'#ffa95a00']])g.addColorStop(f,s);
 c.fillStyle=g;c.fillRect(0,0,96,96);return el;
}
function canopy(id,day,high){
 const cvs=document.createElement('canvas'),c=cvs.getContext('2d'),rnd=rng(58191+id*4561);cvs.width=200;cvs.height=248;
 const bark=day?'#5d4835':'#181e23';
 if(!high){c.fillStyle=bark;c.beginPath();c.moveTo(92,246);c.lineTo(96,95);c.lineTo(104,102);c.lineTo(107,246);c.fill();
 c.lineWidth=6;c.strokeStyle=bark;
 for(let i=0;i<9;i++){c.beginPath();c.moveTo(100,194-rnd()*55);c.lineTo(25+rnd()*150,80+rnd()*56);c.stroke()}}
 const hue=day?88+id*4:154+id*5;
 for(let i=0;i<49;i++){
 const a=rnd()*tau,r=Math.sqrt(rnd())*70;
 const x=100+r*cos(a),y=101+r*sin(a)*(high?1:.84),size=15+17*rnd();
 const v=day?(22+15*rnd()+(70-r)*.11):(7+rnd()*5+(70-r)*.08);
 const g=c.createRadialGradient(x-7,y-12,1,x,y,size);
 g.addColorStop(0,'hsl('+hue+' 36% '+(v*1.17)+'%)');g.addColorStop(1,'hsl('+hue+' 44% '+v*.55+'%)');
 c.fillStyle=g;c.beginPath();c.arc(x,y,size*.91,0,tau);c.fill();
 for(let k=0;k<85;k++){
 const a=rnd()*tau,s=size*Math.sqrt(rnd());c.fillStyle='hsla('+(hue-14+rnd()*31)+',42%,'+v*(.64+rnd()*.8)+'%,.62)';
 c.beginPath();c.ellipse(x+s*cos(a),y+s*sin(a),2+rnd()*2,2,a,0,tau);c.fill()}}
 return cvs;
}
class Scene{
 constructor(canvas,layout){
  this.canvas=canvas;this.c=canvas.getContext('2d',{alpha:false});this.data=layout;
  this.spark=glow();this.woods=[];for(let j=0;j<24;j++)this.woods.push(canopy(j%6,j>=12,(j%12)>=6));
  this.noise=new Int32Array(65536);const rand=rng(451);
  for(let n=0;n<this.noise.length;n++)this.noise[n]=((rand()-.5)*22)|0;
  this.blocks=[];
  const groups=new Map();
  for(const l of layout.lots){
   if(!groups.has(l.m))groups.set(l.m,[]);
   groups.get(l.m).push(l)
  }
  for(const [name,rows] of groups){
   const x=rows.reduce((s,l)=>s+l.x,0)/rows.length,y=rows.reduce((s,l)=>s+l.y,0)/rows.length;
   const dist=l=>(l.x-x)**2+(l.y-y)**2;
   const mid=rows.reduce((u,v)=>dist(u)<dist(v)?u:v);
   this.blocks.push([name,mid.x,mid.y]);
  }
  this.terrain=[];this.sun=0;this.last={};this.skyCanvas=document.createElement('canvas');
 }
 project(x,y,z=0){
  const rx=x-this.ex,ry=y-this.ey,dy=rx*this.s+ry*this.k;
  const depth=dy*this.ct+(this.eh-z)*this.st;
  if(depth<.16)return null;
  const u=this.f/depth;return [this.cx+u*(rx*this.k-ry*this.s),this.cy-u*(dy*this.st+(z-this.eh)*this.ct),u,depth];
 }
 point(x,y){
  const u=(x-this.cx)/this.f,v=(this.cy-y)/this.f;
  const z=this.st-v*this.ct;if(z<.005)return null;
  const dep=this.eh/z,d=(this.ct+v*this.st)*dep;
  return [this.ex+dep*u*this.k+d*this.s,this.ey-dep*u*this.s+d*this.k];
 }
 sky(){
  const {w,h,c,sun:day,ct,st,f,cx,cy}=this,H=cy-f*st/ct;
  if(H<0)return;
  const g=c.createLinearGradient(0,Math.min(0,H-h*.63),0,H);
  const pal=day?['#4487bd','#93cdea','#ebe9d4']:['#071c3c','#305583','#e69976'];
  g.addColorStop(0,pal[0]);g.addColorStop(.72,pal[1]);g.addColorStop(1,pal[2]);c.fillStyle=g;c.fillRect(0,0,w,H+2);
  const l=wrap(-1.64-this.cam.a),sx=cx+f*Math.tan(l);
  if(Math.abs(l)<1.3){
   const sy=H-f*(day?.37:.096);
   c.globalAlpha=day?.68:.67;c.drawImage(this.spark,sx-f*.28,sy-f*.28,f*.56,f*.56);c.globalAlpha=1;
   c.fillStyle=day?'#fffef1':'#fff2bd';c.beginPath();c.arc(sx,sy,f*.016,0,tau);c.fill()}
  for(let k=0;k<3;k++){
    c.beginPath();c.moveTo(0,H);for(let x=0;x<=w+3;x+=3){
     const u=this.cam.a+Math.atan2(x-cx,f),r=sin(u*3+k)*.019+sin(7*u+k*6)*.009+cos(u*19+k)*.004+sin(u*43+k)*.003+sin(u*140+k)*.0012;
     const y=H-f*(.088-.026*k+r)*(1+.45*sq((x-cx)/f));c.lineTo(x,y)}
    c.lineTo(w,H+1);c.closePath();c.fillStyle=(day?['#92abb4','#64869a','#446b72']:['#44506a','#253f5a','#17374b'])[k];c.fill()}
 }
 ground(){
  const {w,h,c,sun,f,eh,ex,ey,s,k,ct,st,cx,cy}=this,{tiles}=this.terrain[sun];
  const top=clamp(Math.floor(cy-f*st/ct),0,h-1);
  this.sky();
  if(!this.im||this.im.width!==w||this.im.height!==h){this.im=c.createImageData(w,h);this.pix=new Uint32Array(this.im.data.buffer)}
  const out=this.pix,noise=this.noise;
  const fog=sun?[116,149,139]:[28,57,74];
  for(let j=top;j<h;j++){
    const v=(cy-j)/f,z=Math.max(.00001,st-v*ct),dep=eh/z,ds=dep/f;
    const level=clamp(Math.floor(Math.log2(ds*tiles[0].r*1.06)),0,tiles.length-1);
    const {w:n,h:m,pixels:tex,r}=tiles[level];
    let x=(ex+s*(ct+v*st)*dep-k*cx*ds+588)*r,y=(ey+k*(ct+v*st)*dep+s*cx*ds+676)*r;
    const dx=ds*k*r,dy=-ds*s*r, close=ds<.22,grain=Math.min(1,.06/ds);
    const amount=clamp((dep-Math.max(65,eh*1.1))/(240+eh*.94),0,1);
    const ff=(amount*256)|0, inv=256-ff;
    const fa=fog[0]*ff,fb=fog[1]*ff,fc=fog[2]*ff;
    let u=j*w;
    for(let i=0;i<w;i++,u++,x+=dx,y+=dy){
      const ix=x|0,iy=y|0;
      let v;
      if(ix>=0&&ix<n-1&&iy>=0&&iy<m-1)v=tex[iy*n+ix];
      else{
       
       v=tex[edge(iy,m)*n+edge(ix,n)]
      }
      if(close&&ix>0&&iy>0&&ix<n-1&&iy<m-1){
       const xx=(x-ix)*256|0,yy=(y-iy)*256|0,l=iy*n+ix;
       const a=v,b=tex[l+1],d=tex[l+n],e=tex[l+n+1];
       const A=(256-xx)*(256-yy),B=xx*(256-yy),D=(256-xx)*yy,E=xx*yy;
       const gn=(noise[(((x*9)|0)&255)|((((y*9)|0)&255)<<8)]*grain)|0;
       let r0=(((a&255)*A+(b&255)*B+(d&255)*D+(e&255)*E)>>16)+gn;
       let g0=((((a>>8)&255)*A+((b>>8)&255)*B+((d>>8)&255)*D+((e>>8)&255)*E)>>16)+gn;
       let b0=((((a>>16)&255)*A+((b>>16)&255)*B+((d>>16)&255)*D+((e>>16)&255)*E)>>16)+gn;
       v=0xff000000|clamp(r0,0,255)|(clamp(g0,0,255)<<8)|(clamp(b0,0,255)<<16)
      }
      if(ff)v=0xff000000|(((v&255)*inv+fa)>>8)|((((v>>8)&255)*inv+fb)&65280)|(((((v>>16)&255)*inv+fc)&65280)<<8);
      out[u]=v;
    }
  }
  c.putImageData(this.im,0,0,0,top,w,h-top);
 }
 features(){
  const {c,w,h,sun:day,eh,data,st}=this;
  const draw=[],high=st>.64,low=eh<100,far=eh<40?340:Math.max(470,eh*3.5);
  for(let j=0;j<data.trees.length;j++){
    const [x,y,size]=data.trees[j];if((x-this.ex)**2+(y-this.ey)**2>far*far&&low)continue;
    const a=this.project(x,y,size*(high?.66:.49));if(!a)continue;
    const r=size*a[2]*.82;if(r<1.1||r>w*2.7||a[0]<-r||a[0]>w+r||a[1]<-r||a[1]>h+r)continue;
    if(r<3.5&&j%2)continue;draw.push([a[3],0,a[0],a[1],r,j%6])
  }
  if(eh<95){
    c.lineWidth=clamp(this.f/(eh+12)*.041,.38,1.6);c.strokeStyle=day?'#2430399e':'#07151ea1';c.beginPath();
    for(const [x,y,X,Y] of data.wires){
      let a=this.project(x,y,8.23),b=this.project(X,Y,8.23),m=this.project((x+X)/2,(y+Y)/2,7.1);
      if(!a||!b||!m||m[3]>145)continue;
      c.moveTo(a[0],a[1]);c.quadraticCurveTo(m[0],m[1],b[0],b[1]);
    } c.stroke();
  }
  for(const p of data.lights){
    const [x,y,dx,dy]=p,a=this.project(x+dx*2.12,y+dy*2.12,7.65);
    if(!a||a[3]>far&&low||a[0]<-75||a[0]>w+75||a[1]<-70||a[1]>h+200)continue;
    draw.push([a[3],1,a[0],a[1],a[2],p]);
  }
  draw.sort((a,b)=>b[0]-a[0]);
  for(const [distance,kind,x,y,sz,q] of draw){
   c.globalAlpha=low?clamp((far-distance)/(far*.68),.04,1):1;
   if(!kind){c.drawImage(this.woods[q+(high?6:0)+(day?12:0)],x-sz*.5,y-sz*.62,sz,sz*1.24);continue}
   if(sz>1.22){
    const a=this.project(q[0],q[1]),b=this.project(q[0],q[1],8.52),d=this.project(q[0],q[1],7.17);
    if(a&&b&&d){
     c.strokeStyle=day?'#4e5149':'#17252c';c.lineWidth=Math.max(.71,sz*.22);
     c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.stroke();
     if(sz>5){c.strokeStyle=day?'#b4aea2':'#706959';c.lineWidth=sz*.077;c.stroke()}
     c.strokeStyle=day?'#3c5560':'#2f373b';c.lineWidth=Math.max(.68,sz*.083);c.beginPath();c.moveTo(d[0],d[1]);c.quadraticCurveTo(d[0],y,x,y);c.stroke();
     if(sz>3){c.fillStyle='#24343a';c.beginPath();c.ellipse(x,y-sz*.05,sz*.345,sz*.098,0,0,tau);c.fill()}
    }}
   if(!day){
    const gl=Math.max(4*this.ratio,Math.min(w*.24,sz*4.3))+this.ratio*2;
    c.drawImage(this.spark,x-gl*.5,y-gl*.5,gl,gl);
    c.fillStyle='#fff4c9';c.fillRect(x-Math.max(.58,sz*.128),y-.54,Math.max(1.16,sz*.26),Math.max(1.08,sz*.037))
   }
  }
  c.globalAlpha=1;
 }
 plot(row,active=false){
  const c=this.c,pt=this.project(row.x,row.y,.12);
  if(!pt)return;
  const scale=pt[2]/this.ratio;
  if(row.p&&(active||scale>3.3)){
   const path=row.p.map(p=>this.project(...p,.08));if(path.every(Boolean)){c.beginPath();for(let p of path)c.lineTo(p[0],p[1]);c.closePath();c.fillStyle=active?'#ffca464f':'#072c321a';c.fill();c.strokeStyle=active?'#ffda66':'#dae8c984';c.lineWidth=this.ratio*(active?2.35:.85);c.stroke()}
  }
  if(active){
   if(!row.p){c.beginPath();c.arc(pt[0],pt[1],11*this.ratio,0,tau);c.fillStyle='#ffda667d';c.fill();c.lineWidth=2*this.ratio;c.strokeStyle='#ffda66';c.stroke()}
   return;
  }
  if(this.cam.walk||scale<3.55)return;
  const font=Math.min(16,Math.max(12,scale*1.13))*this.ratio;
  c.font='700 '+font+'px Manrope, sans-serif';c.textAlign='center';c.textBaseline='middle';c.lineWidth=3*this.ratio;c.strokeStyle='#09232df0';c.fillStyle='#f8fffa';c.strokeText(row.n,pt[0],pt[1]);c.fillText(row.n,pt[0],pt[1]);
 }
 blockLabels(){
  const {c,ratio:r,w,h}=this;
  const spots=[];
  c.font='700 '+14*r+'px Manrope, sans-serif';c.textAlign='center';c.textBaseline='middle';
  for(const [block,X,Y] of this.blocks){
    let p=this.project(X,Y);
    if(!p||p[2]/r<1.62||p[2]/r>=3.55)continue;
    let [x,y]=p;
    if(x<28*r||x>w-28*r||y<14*r||y>h-14*r||spots.some(a=>Math.abs(a[0]-x)<58*r&&Math.abs(a[1]-y)<33*r))continue;
    c.fillStyle='#052530df';c.beginPath();
    if(c.roundRect)c.roundRect(x-23*r,y-12*r,46*r,24*r,7*r);
    else c.rect(x-23*r,y-12*r,46*r,24*r);
    c.fill();c.fillStyle='#f5fffa';c.fillText(block,x,y);spots.push([x,y]);
  }
 }
 draw(state,layout,size,selected,hover){
  const {w,h,r}=size;this.cam=state;
  if(w!==this.w||h!==this.h){this.w=this.canvas.width=w;this.h=this.canvas.height=h}
  this.ratio=r;this.cx=layout.cx*r;this.cy=layout.cy*r;this.f=layout.f*r;this.k=cos(state.a);this.s=sin(state.a);this.ct=cos(state.t);this.st=sin(state.t);
  this.ex=state.x-this.s*this.ct*state.d;this.ey=state.y-this.k*this.ct*state.d;this.eh=Math.max(1.4,state.z+state.d*this.st);
  this.ground();this.features();
  if(state.d<285&&!state.walk&&state.t>.42)for(const p of this.data.lots){
    if(p===selected)continue;
    const pos=this.project(p.x,p.y);
    if(pos&&pos[0]>-50&&pos[0]<w+50&&pos[1]>-60&&pos[1]<h+60)this.plot(p,p===hover)
  }
  if(!selected&&!state.walk&&state.t>.55)this.blockLabels();
  if(selected)this.plot(selected,true);
  const v=this.c.createRadialGradient(w*.5,h*.49,Math.min(w,h)*.22,w*.5,h*.5,Math.hypot(w,h)*.57);
  v.addColorStop(0,'#03141e00');v.addColorStop(1,'#00122074');this.c.fillStyle=v;this.c.fillRect(0,0,w,h);
 }
}
function sq(k){return k*k}
