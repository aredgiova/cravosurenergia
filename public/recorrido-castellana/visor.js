'use strict';
const $=s=>document.getElementById(s);
const iconPaths={
 sun:'M12 2v2m0 16v2m10-10h-2M4 12H2M4.9 4.9l1.5 1.5m11.2 11.2 1.5 1.5M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5 M17 12a5 5 0 1 0-10 0a5 5 0 1 0 10 0',
 moon:'M21 14A9.2 9.2 0 0 1 10 3a9.4 9.4 0 1 0 11 11Z',
 map:'m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5m6-2v16m6-14v16',
 walk:'M15.7 4a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0 M5 13l1-4 5.5-2 4 5 4 .8M12 8l-2 6 5 3 2 5 M10 14l-2 5-4 2',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4.5 2.6Q12 12.4 12 14m0 3v.1',
 full:'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5',
 x:'M6 6l12 12M6 18 18 6',search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
 locate:'M12 22s7.4-7.5 7.4-13a7.4 7.4 0 1 0-14.8 0c0 5.5 7.4 13 7.4 13Zm2.6-13a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 1 1 5.2 0Z',
 home:'m3 10 9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
 plus:'M12 5v14M5 12h14',minus:'M5 12h14',down:'m6 9 6 6 6-6',up:'m6 15 6-6 6 6',right:'m9 6 6 6-6 6',left:'m15 6-6 6 6 6',
 cw:'M20 10a8.4 8.4 0 1 0-.3 6M20 4v6h-6',ccw:'M4 10a8.4 8.4 0 1 1 .3 6M4 4v6h6',
 hand:'M6 14V7a1.5 1.5 0 1 1 3 0v5-8a1.5 1.5 0 1 1 3 0v8-7a1.5 1.5 0 1 1 3 0v7-5a1.5 1.5 0 1 1 3 0v8c0 9-10 8-12 5l-4-6q-1-3 2-2Z'
};
const svg=key=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+iconPaths[key]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=svg(el.dataset.icon));
const main=$('mapa'),canvas=$('vista'),mz=$('mz'),lt=$('lt'),guide=$('guide'),mini=$('overview');
const small=()=>matchMedia('(max-width:800px),(max-height:555px)').matches;
const slow=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
let scene,data,selected,over,phase=1,blocks=new Map(),roads=[],cam,flight,dirty=true,lastT=0,stage=0,noticeT,walking=false,ready=false,detail=0,raf,hiTimer,zoom=1;
let W,H,points=new Map(),press=new Set(),lastGesture,downInfo,dragging=false;
function showNotice(s){clearTimeout(noticeT);$('notice').textContent=s;$('notice').style.display='block';noticeT=setTimeout(()=>$('notice').style.display='',3500)}
function measure(){W=main.clientWidth;H=main.clientHeight}
const open=()=>main.classList.contains('open');
function panel(on){main.classList.toggle('open',on);$('buscar').setAttribute('aria-expanded',on+'');invalidate()}
function perf(){return !small()&&open()&&!walking?(W>1020?302:262):0}
function viewData(){
 let left=perf();
 let cx=walking?W/2:(W+left-(W>800?87:28))*.5;
 let cy=walking?H*(H<380?.575:.51):H*.5+(small()?8:10);
 return {cx,cy,f:walking?Math.max(W*.735,H*.57)*zoom:Math.max(W*.88,H*.92)};
}
function overview(stage=0){
 const u=viewData(),w=W-perf()-(small()?70:130),h=H-(small()?147:154);
 let vertical=H>W*1.15,t=vertical?1.31:1.13,a=vertical?-Math.PI/2:-.096;
 if(stage){t=1.24;a=0}
 const d=stage?u.f*Math.max(563/Math.max(190,w),682/Math.max(180,h)):u.f*Math.max((vertical?706:1170)/Math.max(232,w),(vertical?1120:720)/Math.max(195,h));
 return {x:stage===1?477:stage===2?-18:164,y:stage===1?-10:stage===2?-29:-52,a,t,d:d*(small()?1.055:1.07),z:0,walk:false};
}
function planFor(l){
 const f=viewData().f;return{x:l.x,y:l.y,t:1.31,a:0,d:f*Math.max((W<500?48:63)/Math.max(210,W-perf()-(W<500?70:110)),69/Math.max(190,H-170)),z:0,walk:false};
}
function updateHint(){
 const label=walking?(small()?'Arrastra para mirar':'Arrastra para mirar · W A S D para moverte'):(small()?'Arrastra o amplía con dos dedos':'Arrastra para explorar · Usa la rueda para acercarte');
 $('tip').innerHTML='<i>'+svg('hand')+'</i>'+label;
}
function mode(on){
 walking=on;zoom=1;press.clear();main.classList.toggle('walk',on);$('andar').setAttribute('aria-pressed',String(on));$('aerea').setAttribute('aria-pressed',String(!on));updateHint();
 canvas.style.cursor="";if(on)panel(false);
}
function goto(target,ms=740){
 over=null;flight=null;detail=0;
 if(!cam||slow()||!ms){cam={...target};invalidate();return}
 flight={start:performance.now(),len:ms,from:{...cam},to:target};invalidate();
}
function region(id){if(!ready)return;mode(false);stage=id;selected=null;results(false);choosePhase(id||1);if(small())panel(false);goto(overview(id));}
function results(show){
 $('result').hidden=!show;$('form').hidden=show;
 $('titulo').textContent=show?selected.m+' · Lote '+selected.n:'Ubica tu lote';
 if(show){
  $('detalle').textContent='Etapa '+which(selected)+' · '+(selected.p?'Contorno de referencia':'Punto de referencia');
  $('go').querySelector('span').textContent='Ver desde la vía';
  $('buscar').querySelector('span').textContent=selected.m+' · Lote '+selected.n;
 }else $('buscar').querySelector('span').textContent='Buscar lote';
}
function which(l){return 'AB'.includes(l.m[0])?1:2}
function choosePhase(i){
 phase=i;
 document.querySelectorAll('[data-phase]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.phase===i)));
 mz.replaceChildren(new Option('Elegir',''));
 [...blocks].filter(([k,ls])=>which(ls[0])===phase).forEach(([m])=>mz.add(new Option(m,m)));
 options();$('ejemplo').textContent=i===1?'Probar con A11 · Lote 7':'Probar con D5 · Lote 5';
}
function options(){lt.replaceChildren(new Option('Elegir',''));for(const p of blocks.get(mz.value)||[])lt.add(new Option(p.n,p.n));lt.disabled=!mz.value}
function select(l){
 if(!l)return showNotice('Elige una manzana y un lote del listado.');
 selected=l;stage=-1;mode(false);results(true);panel(!small());goto(planFor(l),930);
}
function toAir(){
 if(!ready||!walking)return;
 interrupt();const x=cam.x,y=cam.y,a=cam.a;mode(false);stage=-1;goto({x,y,a,t:1.24,d:Math.max(115,viewData().f*.196),z:0,walk:false},550);
}
function nearest(x,y){
 let best=null,ds=Infinity;
 for(const a of roads){
  const {u,v,dx,dy,len,w,side}=a;
  let s=clamp(((x-u)*dx+(y-v)*dy)/len,0,1),ex=u+s*dx,ey=v+s*dy;
  const b=(x-ex)**2+(y-ey)**2;
  if(b<ds){ds=b;const n=Math.sqrt(len);best={x:ex,y:ey,dx:dx/n,dy:dy/n,w,side,dist:Math.sqrt(b)}}
 }return best;
}
function street(x,y,aim=false){
 if(!ready)return;
 let p,angle;
 if(aim&&selected){
  p=nearest(selected.x,selected.y);
  angle=Math.atan2(selected.x-p.x,selected.y-p.y);
  if(p.side===2){p.x-=sin(angle)*3.3;p.y-=cos(angle)*3.3}
 }else if(x!==undefined){
  p=nearest(x,y);angle=Math.atan2(p.dx,p.dy);
  if(p.side===2){p.x+=p.dy*4.25;p.y-=p.dx*4.25}
 }else if(stage>0||cam.d<495){street(cam.x,cam.y);return}
 else{p={x:128,y:-18.4};angle=-1.39}
 mode(true);stage=-1;
 if(aim&&selected?.p&&W<H){
  const f=viewData().f;let halfWidth=1;
  for(const [x,y] of selected.p){const dx=x-p.x,dy=y-p.y,z=sin(angle)*dx+cos(angle)*dy;
    if(z>0.5)halfWidth=Math.max(halfWidth,f*Math.abs(cos(angle)*dx-sin(angle)*dy)/z);
  }
  zoom=clamp(.46*W/halfWidth,.59,1);
 }
 goto({x:p.x,y:p.y,a:angle,t:aim?.145:.065,d:0,z:1.78,walk:true},760);
}
function locateAt(x,y){
 let candidate=null,best=Infinity;
 for(const p of data.lots){
  const d=(p.x-x)**2+(p.y-y)**2;
  if(d>525)continue;
  if(p.p){
   let hit=false,pt=p.p;
   for(let i=0,j=pt.length-1;i<pt.length;j=i++){
    const [a,b]=pt[i],[c,d]=pt[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit}
   if(hit)return p;
  }else if(d<best&&d<18){candidate=p;best=d}
 }return candidate;
}
function moveZoom(factor,px,py){
 if(!ready)return;
 interrupt();
 if(walking){zoom=clamp(zoom*factor,.65,1.8);invalidate();return}
 const old=cam.d,nd=clamp(old/factor,21,Math.max(overview().d*1.26,1700)),s=nd/old;
 if(px!==undefined){
  const p=scene.point(px*scene.ratio,py*scene.ratio);
  if(p){cam.x=p[0]+(cam.x-p[0])*s;cam.y=p[1]+(cam.y-p[1])*s}
 }
 cam.d=nd;bound();invalidate();
}
function turn(delta){
 if(!ready)return;interrupt();goto({...cam,a:cam.a+delta},320)
}
function interrupt(){
 if(flight&&flight.from.walk!==flight.to.walk)cam={...flight.to};
 flight=null;stage=-1;
}
function bound(){cam.x=clamp(cam.x,-374,715);cam.y=clamp(cam.y,-380,306);cam.a=wrap(cam.a)}
function position(el,v,show,marker=false){
 let vis=false;
 if(v&&show){
  const x=v[0]/scene.ratio,y=v[1]/scene.ratio;
  vis=x>5&&x<W-5&&y>55&&y<H+20;
  if(vis){el.style.left=clamp(x,marker?65:43,W-(marker?65:43))+'px';el.style.top=y+'px'}
 }
 el.hidden=!vis;
}
function miniMap(){
 const c=mini.getContext('2d'),map=scene.terrain[scene.sun],el=map.img;
 const fx=x=>(x+390)*420/1130,fy=y=>(320-y)*274/737;
 const r=el.width/1536;c.save();c.translate(0,274);c.scale(1,-1);
 c.drawImage(el,198*r,259*r,1130*r,737*r,0,0,420,274);c.restore();
 if(selected){c.fillStyle='#ffcf46';c.beginPath();c.arc(fx(selected.x),fy(selected.y),10,0,tau);c.fill()}
 c.translate(fx(cam.x),fy(cam.y));c.rotate(cam.a);
 c.fillStyle='#b7fffb75';c.beginPath();c.moveTo(0,0);c.arc(0,0,80,-2.14,-1);c.fill();
 c.lineWidth=4;c.strokeStyle='#092020';c.fillStyle='#8effdf';c.beginPath();c.moveTo(0,-19);c.lineTo(12,11);c.lineTo(0,7);c.lineTo(-12,11);c.closePath();c.fill();c.stroke();c.resetTransform()
}
function render(busy){
 const r=Math.min(devicePixelRatio||1,busy?.96:1.75,Math.sqrt((busy?480000:1680000)/(W*H)));
 const size={r,w:Math.round(W*r),h:Math.round(H*r)};
 scene.draw(cam,viewData(),size,selected,over);const detailed=cam.d<495||walking;
 main.classList.toggle('cerca',detailed);
 const show=!detailed&&!selected&&!walking;
 position($('et1'),scene.project(512,-35),show);position($('et2'),scene.project(0,0),show);
 if(selected){
  $('pin').textContent=selected.m+' · Lote '+selected.n;
  position($('pin'),scene.project(selected.x,selected.y,walking?1.4:.3),true,true)
 }else $('pin').hidden=true;
 if(detailed) miniMap();
 if(busy){clearTimeout(hiTimer);hiTimer=setTimeout(invalidate,138)}
}
function animate(now){
 raf=0;if(!ready)return;
 const dt=Math.min(.07,Math.max(0,(now-lastT)/1000));lastT=now;
 if(flight){
  const {start,len,from:a,to:b}=flight,u=clamp((now-start)/len,0,1),s=u*u*(3-2*u);
  for(const k of ['x','y','z','d','t'])cam[k]=a[k]+(b[k]-a[k])*s;
  cam.a=a.a+wrap(b.a-a.a)*s;
  if(a.walk&&!b.walk&&a.t<0){const t=clamp((u-.22)/.78,0,1);cam.d=b.d*t*t*(3-2*t);cam.t=a.t+(b.t-a.t)*Math.min(1,u*1.5)}
  if(u>=1){cam={...b};flight=null}
 }
 if(press.size){
  interrupt();
  const step=dt*(walking?6.9:cam.d*.57);
  const forward=(press.has('forward')?1:0)-(press.has('back')?1:0),right=(press.has('right')?1:0)-(press.has('left')?1:0);
  cam.a+=dt*1.59*((press.has('cw')?1:0)-(press.has('ccw')?1:0));
  cam.x+=step*(sin(cam.a)*forward+cos(cam.a)*right);cam.y+=step*(cos(cam.a)*forward-sin(cam.a)*right);
  bound()
 }
 let busy=!!flight||press.size>0||dragging||performance.now()-detail<115;render(busy);
 if(flight||press.size)invalidate()
}
function invalidate(){if(!raf&&ready)raf=requestAnimationFrame(animate)}
function input(){
 canvas.addEventListener('wheel',e=>{e.preventDefault();const p=local(e);detail=performance.now();moveZoom(Math.exp(clamp(-e.deltaY*.0016,-.42,.42)),p.x,p.y)},{passive:false});
 function local(e){const rect=canvas.getBoundingClientRect();return{x:e.clientX-rect.left,y:e.clientY-rect.top}}
 function gesture(){
  const pts=[...points.values()],p=pts[0],q=pts[1];if(!p)return null;
  return q?{x:(q.x+p.x)/2,y:(q.y+p.y)/2,d:Math.hypot(q.x-p.x,q.y-p.y),a:Math.atan2(q.y-p.y,q.x-p.x)}:{x:p.x,y:p.y}
 }
 canvas.onpointerdown=e=>{
  if(e.button>0&&e.button!==2)return;
  interrupt();over=null;canvas.setPointerCapture(e.pointerId);
  points.set(e.pointerId,local(e));lastGesture=gesture();downInfo=points.size===1?{...lastGesture,b:e.button}:null;
  if(small()&&open())panel(false)
 };
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.onpointermove=e=>{
  if(!ready)return;
  if(!points.has(e.pointerId)){
   if(e.pointerType==='mouse'&&!walking&&!flight&&cam.d<265){
    let p=local(e),g=scene.point(p.x*scene.ratio,p.y*scene.ratio),l=g&&locateAt(...g);
    if(over!==l){over=l;canvas.style.cursor=over?'pointer':'';invalidate()}
   }return
  }
  points.set(e.pointerId,local(e));const cur=gesture(),old=lastGesture;
  if(downInfo&&!dragging&&Math.hypot(cur.x-downInfo.x,cur.y-downInfo.y)<3)return;
  dragging=true;lastGesture=cur;const dx=cur.x-old.x,dy=cur.y-old.y;
  if(cur.d&&old.d){moveZoom(cur.d/old.d,cur.x,cur.y);cam.a+=wrap(cur.a-old.a)}
  else if(walking||downInfo?.b===2){
   cam.a-=dx*2.1/Math.max(W,510);cam.t=clamp(cam.t-dy*1.9/H,walking?-.56:.61,walking?.85:1.555);
  }else{
   const u=scene.point(cur.x*scene.ratio,cur.y*scene.ratio),v=scene.point(old.x*scene.ratio,old.y*scene.ratio);
   if(u&&v){cam.x+=v[0]-u[0];cam.y+=v[1]-u[1]}
  }
  bound();invalidate()
 };
 function release(e){
  if(!points.has(e.pointerId))return;
  if(e.type==='pointerup'&&!dragging&&downInfo&&downInfo.b===0&&!walking){
   const pos=scene.point(downInfo.x*scene.ratio,downInfo.y*scene.ratio);
   if(pos){
    const l=locateAt(...pos);
    if(l&&cam.d<435&&viewData().f/cam.d>3.2)select(l);
    else if(cam.d>=135)goto({...cam,x:clamp(pos[0],-374,715),y:clamp(pos[1],-380,306),d:Math.min(viewData().f*.29,cam.d*.37),t:1.33},580);
   }
  }
  points.delete(e.pointerId);lastGesture=gesture();downInfo=null;
  if(!points.size){dragging=false;invalidate()}
 }
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=release;
 canvas.onpointerleave=()=>{if(over){over=null;canvas.style.cursor='';invalidate()}};
 const keys={arrowup:'forward',arrowdown:'back',arrowleft:'ccw',arrowright:'cw',w:'forward',a:'left',s:'back',d:'right'};
 const reset=()=>{press.clear();document.querySelectorAll('.pressed').forEach(b=>b.classList.remove('pressed'));points.clear();dragging=false;downInfo=null;invalidate()};
 window.addEventListener('blur',reset);
 window.addEventListener('keydown',e=>{
  if(guide.open||e.target.tagName==='SELECT'||e.ctrlKey||e.metaKey||e.altKey)return;
  let d=keys[e.key.toLowerCase()];if(d){e.preventDefault();press.add(d);invalidate()}
  else if(e.key==='Escape'&&walking)toAir();
  else if(e.key==='+'||e.key==='=')moveZoom(1.23);else if(e.key==='-')moveZoom(.82);
 });
 window.addEventListener('keyup',e=>{press.delete(keys[e.key.toLowerCase()])});
 for(const b of document.querySelectorAll('[data-dir]')){
  b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);b.classList.add('pressed');press.add(b.dataset.dir);invalidate()};
  b.onlostpointercapture=b.onpointerup=b.onpointercancel=()=>{b.classList.remove('pressed');press.delete(b.dataset.dir);invalidate()};
  b.onclick=e=>{if(e.detail===0){press.add(b.dataset.dir);invalidate();setTimeout(()=>press.delete(b.dataset.dir),190)}}
 }
}
function controls(){
 $('aerea').onclick=()=>{if(walking)toAir();else region(0)};
 $('andar').onclick=()=>{if(!walking)street(undefined,undefined,!!selected);else if(selected)street(undefined,undefined,true);else showNotice('Usa los controles de movimiento y arrastra para mirar.')};
 $('home').onclick=()=>region(0);
 for(const n of [1,2])$('et'+n).onclick=()=>region(n);
 $('ccw').onclick=()=>turn(-Math.PI/6);$('cw').onclick=()=>turn(Math.PI/6);
 $('minus').onclick=()=>moveZoom(1/1.47);$('plus').onclick=()=>moveZoom(1.47);
 $('go').onclick=()=>street(undefined,undefined,true);
 $('focus').onclick=()=>select(selected);$('otro').onclick=()=>{results(false);choosePhase(which(selected))};
 $('buscar').onclick=()=>{if(selected&&walking){results(true)}panel(true)};$('cerrar').onclick=()=>panel(false);
 $('ejemplo').onclick=()=>select(data.lots.find(l=>phase===1?l.m==='A11'&&l.n===7:l.m==='D5'&&l.n===5));
 for(const b of document.querySelectorAll('[data-phase]'))b.onclick=()=>{choosePhase(+b.dataset.phase);if(!walking&&!small()){selected=null;results(false);stage=phase;goto(overview(phase))}};
 mz.onchange=options;
 $('form').onsubmit=e=>{e.preventDefault();select((blocks.get(mz.value)||[]).find(p=>p.n===+lt.value))};
 $('mini').onclick=e=>{
  const r=mini.getBoundingClientRect(),x=clamp((e.clientX-r.left)*1130/r.width-390,-354,688),y=clamp(320-(e.clientY-r.top)*737/r.height,-358,280);
  if(!e.detail)return region(0);
  if(walking)street(x,y);else{stage=-1;goto({...cam,x,y},430)}
 };
 $('ayuda').onclick=()=>guide.showModal();$('listo').onclick=$('salir').onclick=()=>guide.close();
 guide.onclick=e=>{if(e.target===guide){let b=guide.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)guide.close()}};
 if(!document.fullscreenEnabled)$('full').hidden=true;
 $('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{showNotice('Usa el modo de pantalla completa del navegador.')}};
 $('luz').onclick=async()=>{
  if(!ready)return;
  const n=1-scene.sun,b=$('luz');
  if(!scene.terrain[n]){
   b.disabled=true;
   try{b.querySelector('span').textContent='Cargando';scene.terrain[n]=await groundImage("suelo"+n+".webp")}
   catch{showNotice('No se pudo cargar la vista. Intenta de nuevo.');b.querySelector('span').textContent=n?'Día':'Noche';return}
   finally{b.disabled=false}
  }
  if(small())scene.terrain[scene.sun]=null;scene.sun=n;b.querySelector('span').textContent=n?'Noche':'Día';b.querySelector('i').innerHTML=svg(n?'moon':'sun');
  b.title=n?'Cambiar a vista nocturna':'Cambiar a vista de día';b.setAttribute('aria-label',b.title);invalidate()
 };
 window.addEventListener('resize',()=>{measure();updateHint();if(stage>=0&&!walking)goto(overview(stage),0);else invalidate()});
}
async function start(){
 try{
  const [obj,img]=await Promise.all([fetch('plano.json').then(r=>r.json()),groundImage('suelo0.webp')]);
  data=obj;scene=new Scene(canvas,data);scene.terrain[0]=img;
  for(let l of data.lots){if(!blocks.has(l.m))blocks.set(l.m,[]);blocks.get(l.m).push(l)}
  for(const [w,side,n,...coords] of data.roads)for(let i=2;i<coords.length;i+=2){
   const u=coords[i-2],v=coords[i-1],dx=coords[i]-u,dy=coords[i+1]-v,len=dx*dx+dy*dy;
   if(len>.001)roads.push({u,v,dx,dy,len,w,side});
  }
  measure();ready=true;mode(false);panel(!small());choosePhase(1);cam=overview();controls();input();
  $('loader').hidden=true;invalidate();
  const params=new URLSearchParams(location.search);
  const initialStage=params.get('etapa');
  if(initialStage==='1'||initialStage==='2')region(Number(initialStage));
  if(params.get('buscar')==='1')panel(true);
  if(params.has('manzana')&&params.has('lote')){
   const block=params.get('manzana').trim().toUpperCase(),number=Number(params.get('lote')),l=blocks.get(block)?.find(p=>p.n===number);
   if(l){select(l);if(params.get('vista')==='pie')street(undefined,undefined,true)}
   else showNotice('Referencia sin ubicación confirmada en el plano.')
  }
 }catch(e){
  console.error(e);$('loader').querySelector('p').textContent='No se pudo cargar el plano.';
  const re=document.createElement('button');re.className='primary';re.textContent='Volver a intentar';re.onclick=()=>location.reload();$('loader').appendChild(re)
 }
}
start();
