'use strict';
let diag='',tries=0,idle=0,source='',manualPause=false,points=[],fps=null,flushes=0,last='';
const adjust=Number(new URLSearchParams(location.search).get('sync'));
const sync=[0,160,320,-160,480].includes(adjust)?adjust:0;
const variant=new URLSearchParams(location.search).get('variant')==='p'?'P':'S';
const alwaysStats=new URLSearchParams(location.search).get('stats')==='1';
function tag(u,s){
 for(let i=4;i<=u.length-4&&i<8192;i++)if(u[i]===s.charCodeAt(0)&&u[i+1]===s.charCodeAt(1)&&u[i+2]===s.charCodeAt(2)&&u[i+3]===s.charCodeAt(3))return i+4;
 return -1
}
function sliceI(u,off,end){
 let pos=off*8;
 function bit(){if(pos>=end*8)throw Error();return (u[pos>>3]>>(7-(pos++&7)))&1}
 function ue(){let z=0,x=1;while(!bit())if(++z>25)throw Error();while(z--)x=2*x+bit();return x-1}
 ue();return ue()%5===2
}
const blacks={"1920": "AAAAGmdkACgQs2UB4BE/eAiAAAADAIAAABkPixbLAAAABmgQI5KPywAAAdBliBAILAr/wOBSf7CoRMFm//wyC0vL7z8uR5jOIXmkFeyjxj37X25EtRSl4/ALH+UlDCeKx79MmmyDJ53ydrn2raipimL83Oc5znOc5znOc5znOXFYAAADAAADAAADAAXVAAADAAADAAADAUHAAAADAAADAAB9gAAAAwAAAwAASaAAAAMAAAMAADfAAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAAFpQ==", "640": "AAAAG2dkACgQs2UCgL/lwEQAAAMABAAAAwDIPGDGWAAAAAZoECKTj8sAAABdZYgQEACvyOBSf7CoRMFm/72lGpaxv2UcvgBP/Awf5fYAAAMAAAMAAAMABbzVoTinX4w6EAAAAwAPYAZcOkKwIkIGJYLgP0aw0RWAAAADAAADAAADAAADAAADAAS9"};
const progressive={"1920": "AAAAGGdkECgQsuA8ARPy4CIAAAMAAgAAAwBkCAAAAAdoECLg8siwAAABqmWIEBAS//73rd+BTcMrNWu6Vzi0y6uUND1R9pSmeLZIAAADAAADAAADAAADAAAy6a0ObURw4f6DwAAAAwAAAwAfgAAABlwAAAMCKgAAAwELAAADANQAAAMAyQAAAwDiAAADAP4AAAMBMgAAAwIaAAAEBAAABigAAA7AAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAABAQQ==", "640": "AAAAFmdkECgQsuBQF/y4CIAAAAMAgAAAGQIAAAAHaBAi4PLIsAAAAFtliBAQEv/+963fgU3DKzVrulc4tMurlDQ9UfaUpni2SAAAAwAAAwAAD/DNvp9RFdeXpgAAAwB+ABHAWYLWHUFwGoHeKCOoUwgBAAADAAADAAADAAADAAADAAFv"};

// B7.8: read the actual source AVC configuration from the init segment.
// Do not change the AVC syntax, timestamps, or audio track of source samples.
function sourceParameters(u){
 const d=new DataView(u.buffer,u.byteOffset,u.byteLength),a=tag(u,'avcC');
 if(a<8||a+7>u.length||u[a]!==1||(u[a+4]&3)!==3)throw Error('Brak konfiguracji AVC');
 const end=a-8+d.getUint32(a-8);
 if(end>u.length||end<a+7)throw Error('Rozmiar avcC');
 let pos=a+6,parts=[],ns=u[a+5]&31,np=0;
 function read(n,type){
  if(!n)throw Error('Brak SPS/PPS');
  for(let i=0;i<n;i++){
   if(pos+2>end)throw Error('Granica avcC');
   const len=d.getUint16(pos);pos+=2;
   if(!len||pos+len>end||(u[pos]&31)!==type)throw Error('NAL avcC');
   const part=new Uint8Array(4+len);new DataView(part.buffer).setUint32(0,len);
   part.set(u.subarray(pos,pos+len),4);parts.push(part);pos+=len
  }
 }
 read(ns,7);
 if(pos>=end)throw Error('Brak liczby PPS');
 np=u[pos++];read(np,8);
 const bytes=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));
 let off=0;for(const p of parts){bytes.set(p,off);off+=p.length}
 return {bytes,ns,np}
}
// Insert source SPS/PPS into the selected original sample, after a leading AUD.
// If the source already includes both, leave it exactly unchanged.
function restoreAt(u,index,params){
 const r=tag(u,'trun'),mdat=tag(u,'mdat'),moof=tag(u,'moof');
 const d=new DataView(u.buffer,u.byteOffset,u.byteLength);
 if(r<0||mdat<0||moof<0||(d.getUint32(r)&0xffffff)!==0xf01||
    index>=d.getUint32(r+4)||mdat!==d.getInt32(r+8)+moof-8)throw Error('Układ próbki');
 let start=mdat;
 for(let j=0;j<index;j++)start+=d.getUint32(r+16+16*j);
 const row=r+12+16*index,size=d.getUint32(row+4),end=start+size;
 if(end>u.length||end>mdat-8+d.getUint32(mdat-8))throw Error('Granica próbki');
 let pos=start,insert=start,sps=false,pps=false;
 while(pos+4<=end){
  const n=d.getUint32(pos),head=pos+4;
  if(!n||head+n>end)throw Error('Długość NAL');
  const typ=u[head]&31;
  if(typ===7)sps=true;if(typ===8)pps=true;
  if(pos===start&&typ===9)insert=head+n;
  if(typ>=1&&typ<=5)break;
  pos=head+n
 }
 if(sps&&pps)return {data:u,inserted:false};
 const out=new Uint8Array(u.length+params.length);
 out.set(u.subarray(0,insert));out.set(params,insert);out.set(u.subarray(insert),insert+params.length);
 const w=new DataView(out.buffer);
 w.setUint32(row+4,size+params.length);
 w.setUint32(mdat-8,d.getUint32(mdat-8)+params.length);
 return {data:out,inserted:true}
}

function prime(h,id){
 const old=h.trigger,interval=tries?14:20;
 let totalKeys=0,nextKey=0;let used=false,scale=90000,delta=0,frame=null,n=0,params=null,restored=0,present=0,failed=0;
 h.trigger=function(ev,e){
  if(id===version&&ev===Hls.Events.BUFFER_APPENDING&&e.type==='video'){
   try{
    let u=e.data,d=new DataView(u.buffer,u.byteOffset,u.byteLength);
    if(tag(u,'moov')>0){
     let a=tag(u.subarray(40),'avc1')+40,m=tag(u,'mdhd');
     if(a<40||m<0)throw Error('Brak avc1');
     let width=d.getUint16(a+24);
     if(!blacks[width]||d.getUint16(a+26)!==(width===1920?1080:360))throw Error('Inna szerokość '+width);
     frame=Uint8Array.from(atob((variant==='P'?progressive:blacks)[width]),x=>x.charCodeAt(0));
     params=sourceParameters(u);
     diag='SPS '+params.ns+' • PPS '+params.np;
     scale=d.getUint32(m+(u[m]?20:12));
     delta=Math.round(scale*(0.24+sync/1000));
    }else if(frame){
     let r=tag(u,'trun'),t=tag(u,'tfdt'),mdat=tag(u,'mdat'),sd=tag(u,'sdtp');
     if(r<0||t<0||mdat<0||(d.getUint32(r)&0xffffff)!==0xf01)throw Error('Inny układ MP4');
     let q=t+(u[t]?8:4);
     let tick=d.getUint32(q),copy=u.slice(),dv=new DataView(copy.buffer),first=!used;
     if(!used){
      let boot=new Uint8Array(mdat+frame.length);boot.set(u.subarray(0,mdat));boot.set(frame,mdat);
      const w=new DataView(boot.buffer);
      w.setUint32(r+4,1);w.setUint32(q,tick+Math.round(scale*(0.2+sync/1000)));w.setUint32(r+12,Math.round(scale/25));w.setUint32(r+16,frame.length);
      w.setUint32(r+20,0x02000000);w.setUint32(r+24,0);
      if(sd>0)w.setUint32(sd-4,0x66726565);
      w.setUint32(mdat-8,8+frame.length);
      let mf=tag(boot,'mfhd');if(mf>0)w.setUint32(mf+4,0);
      const rest=r+28,tail=r-8+w.getUint32(r-8)-rest;
      if(tail>=8){w.setUint32(r-8,36);w.setUint32(rest,tail);w.setUint32(rest+4,0x66726565)}
      used=true;totalKeys=1;nextKey=tick+scale*interval;
      old.call(h,ev,Object.assign({},e,{data:boot}));
     }
     dv.setUint32(q,tick+delta);
     if(u[t]&&tick+delta>=4294967296)dv.setUint32(q-4,dv.getUint32(q-4)+1);
     let pos=mdat,stamp=tick;
     for(let j=0;j<d.getUint32(r+4);j++){
      const row=r+12+16*j,size=d.getUint32(row+4);
      if(stamp>=nextKey&&!(d.getUint32(row+8)&65536)){
       let intra=false;
       for(let a=pos;a+4<pos+size;){
        let len=d.getUint32(a);a+=4;
        if(!len||a+len>pos+size)break;
        let typ=u[a]&31;
        if(typ===5||(typ===1&&sliceI(u,a+1,a+len))){intra=true;break}
        a+=len
       }
       if(intra){
        const updated=insertKey(copy,r,mdat,sd,frame,j,pos);
        if(updated){
         copy=updated;totalKeys++;nextKey=stamp+interval*scale;
         try{const p=restoreAt(copy,j+1,params.bytes);copy=p.data;if(p.inserted)restored++;else present++}
         catch(_){failed++}
        }
        break
       }
      }
      pos+=size;stamp+=d.getUint32(row)
     }
     if(first){
      try{const p=restoreAt(copy,0,params.bytes);copy=p.data;if(p.inserted)restored++;else present++}
      catch(_){failed++}
     }
     e.data=copy;
     diag='IDR '+totalKeys+' • wideo '+(++n)+' • SPS/PPS '+restored+'/'+present+' • błędy '+failed
    }
   }catch(err){frame=null;diag='MP4 • '+err.message.slice(0,28)}
  }
  return old.apply(this,arguments)
 }
}
function insertKey(u,r,mdat,sd,frame,j,offset){
 const old=new DataView(u.buffer,u.byteOffset,u.byteLength);
 const moof=tag(u,'moof'),traf=tag(u,'traf'),cut=r+12+16*j;
 if(moof<0||traf<0||old.getUint32(cut)<2||mdat!==old.getUint32(r+8)+moof-8)return null;
 const out=new Uint8Array(u.length+16+frame.length),w=new DataView(out.buffer);
 out.set(u.subarray(0,cut));out.set(u.subarray(cut,offset),cut+16);
 out.set(frame,offset+16);out.set(u.subarray(offset),offset+16+frame.length);
 for(let x of [moof-8,traf-8,r-8,r+8])w.setUint32(x,old.getUint32(x)+16);
 w.setUint32(r+4,old.getUint32(r+4)+1);
 if(sd>0)w.setUint32(sd-4+(sd>cut?16:0),0x66726565);
 w.setUint32(mdat+8,old.getUint32(mdat-8)+frame.length);
 w.setUint32(cut,1);w.setUint32(cut+4,frame.length);
 w.setUint32(cut+8,0x02000000);w.setInt32(cut+12,old.getInt32(cut+12));
 w.setUint32(cut+16,old.getUint32(cut)-1);
 return out
}
const $=s=>document.getElementById(s),v=$('v'),box=$('box'),mode=new URLSearchParams(location.search).get('mode');
let h=null,frag=0,manifest=false,msg='',timer,elapsed=0,code='',previous=0,version=0;
function status(s){$('stat').hidden=false;$('stat').textContent=s}
function stop(){version++;clearInterval(timer);v.onerror=null;v.pause();if(h)h.destroy();h=null;v.removeAttribute('src');v.load()}
function update(){
 const t=v.currentTime,now=Date.now();
 let b=0;
 for(let j=0;j<v.buffered.length;j++)if(v.buffered.start(j)<=t&&v.buffered.end(j)>=t)b=v.buffered.end(j)-t;
 const q=v.getVideoPlaybackQuality?v.getVideoPlaybackQuality():null;
 if(t>previous+.03)elapsed++;else elapsed=0;
 previous=t;
 if(q){
  if(points.length&&t<points[points.length-1].t)points=[];
  points.push({now,t,n:q.totalVideoFrames,d:q.droppedVideoFrames});
  while(points.length>2&&now-points[1].now>=5000)points.shift();
  const x=points[0],y=points[points.length-1];
  if(y.now-x.now>=4500&&y.t-x.t>=2){
   fps=Math.max(0,(y.n-x.n-(y.d-x.d))/(y.t-x.t));
  }else fps=null;
 }
 if(mode==='live'&&!manualPause&&!v.ended&&h){
  idle=elapsed?0:idle+1;
  if(idle>=8&&tries<3&&msg!=='Naciśnij OK, by wznowić'){
   tries++;run(source);return
  }
 }
 const low=fps!==null&&fps<12;
 const show=alwaysStats||!manifest||msg||idle>=3||elapsed<8||low||v.ended;
 if(show){
  status('B7.8 '+variant+'   /   '+(v.ended?'Koniec':idle>=8&&tries>=3?'Limit wznowień':msg||(!manifest?'Czekam na listę':elapsed?(low?'Niska liczba klatek':'Odtwarzanie'):'Czekam na obraz'))+
  '\nLista '+(manifest?'OK':'—')+'   •   fragmenty '+frag+'   •   czas '+t.toFixed(1)+' s   •   bufor '+b.toFixed(1)+' s'+
  '\n'+v.videoWidth+'×'+v.videoHeight+'   •   klatki '+(q?q.totalVideoFrames:'?')+' • korekta '+sync+' ms'+
  '\n'+diag+' • fps '+(fps===null?'—':fps.toFixed(1))+' • pominięte '+(q?q.droppedVideoFrames:'?')+
  '\nCzyszczenia '+flushes+' • wznowienia '+tries+' • '+last)
 }else if(!$('stat').hidden){$('stat').hidden=true}
}
function run(url){
 stop();source=url;idle=0;diag='Start';fps=null;points=[];flushes=0;frag=previous=elapsed=0;manifest=false;msg='';box.hidden=true;$('exit').hidden=!!mode;
 const gen=version;
 if(!window.Hls||!Hls.isSupported()){status('Brak HLS.js lub MSE');return}
 h=new Hls({enableWorker:false,debug:false,backBufferLength:28,maxBufferLength:12,maxMaxBufferLength:22,lowLatencyMode:false});
 if(mode==='live'){
  prime(h,gen);
  h.on(Hls.Events.BUFFER_FLUSHED,()=>flushes++);
  h.on(Hls.Events.ERROR,(_,e)=>{if(e.details!=='bufferStalledError'||!last)last=e.details+' '+((e.response&&e.response.code)||'')});
 }
 h.on(Hls.Events.MANIFEST_PARSED,()=>{manifest=true;resume()});
 h.on(Hls.Events.FRAG_LOADED,()=>{frag++});
 h.on(Hls.Events.ERROR,(_,e)=>{if(e.fatal||e.type==='networkError')msg=e.details+' '+((e.response&&e.response.code)||'')});
 v.onerror=()=>{if(version===gen)msg='Błąd wideo '+(v.error?v.error.code:'')};
 v.onplaying=()=>{msg=''};
 h.attachMedia(v);h.loadSource(url);update();timer=setInterval(update,1000)
}
function resume(){const p=v.play();if(p)p.catch(()=>{msg='Naciśnij OK, by wznowić'})}
function ui(){
 box.hidden=false;$('exit').hidden=true;status('');$('stat').hidden=true;
 function count(){$('count').textContent='Klucz '+code.length+'/26   •   ostatni znak '+(code.slice(-1)||'–')}
 for(const c of abc){const b=document.createElement('button');b.textContent=c;b.onclick=()=>{if(code.length<26)code+=c;count()};$('keys').appendChild(b)}
 $('del').onclick=()=>{code=code.slice(0,-1);count()};
 $('clear').onclick=()=>{code='';$('direct').value='';count()};
 $('start').onclick=async()=>{try{let u=$('direct').value.trim();if(!u&&code.length===26)u=await decode(code);
 if(!u||new URL(u).protocol!=='https:')throw Error('Podaj adres HTTPS lub klucz');$('direct').value='';run(u)}
 catch(e){status(e instanceof TypeError?'Sprawdź adres':e.message)}};
 $('test').onclick=()=>run('/plain.m3u8');
 $('exit').onclick=()=>{stop();box.hidden=false;$('exit').hidden=true;$('stat').hidden=true;$('start').focus()};
 document.onkeydown=e=>{
 if(box.hidden){if([13,48,27].includes(e.keyCode)){e.preventDefault();if(v.paused&&!v.ended)resume();else $('exit').click()}return}
 if(![37,38,39,40].includes(e.keyCode))return;
 let all=[...box.querySelectorAll('input,button')],i=all.indexOf(document.activeElement);
 if(i===0&&e.keyCode!==40)return;
 e.preventDefault();let next=i+({37:-1,38:-8,39:1,40:8}[e.keyCode]);
 if(i===0)next=1;
 all[Math.max(0,Math.min(all.length-1,next))].focus()
 };
 count();$('keys').firstChild.focus()
}
function Player(){
 this.init=()=>{};
 this.ready=()=>TVXVideoPlugin.startPlayback();
 this.play=async()=>{manualPause=false;
 if(h){resume();return}
 let gen=version;
 if(mode==='test'||mode==='idr'){run(mode==='idr'?'/closed.m3u8':'/plain.m3u8');return}
 try{
 const key=sessionStorage.getItem(keyName);
 if(!key||key.length!==26)return status('Brak klucza w sesji. Użyj strony B7.');
 let url=await decode(key);if(gen===version)run(url)
 }catch(e){status(e.name==='Error'?e.message:'Błąd pamięci sesji')}
 };
 this.pause=()=>{manualPause=true;v.pause()};this.stop=stop;
 this.getDuration=()=>Number.isFinite(v.duration)?v.duration:0;
 this.getPosition=()=>v.currentTime||0;
 this.setPosition=t=>{if(Number.isFinite(v.duration))v.currentTime=t};
 this.setVolume=n=>{v.volume=Math.min(1,Math.max(0,n/100))};this.getVolume=()=>v.volume*100;
 this.setMuted=b=>{v.muted=b};this.isMuted=()=>v.muted;
 this.getSpeed=()=>v.playbackRate;this.setSpeed=n=>{if(n>=.5&&n<=2)v.playbackRate=n};
 this.getUpdateData=()=>({position:this.getPosition(),duration:this.getDuration(),speed:this.getSpeed()})
}
if(!mode)ui();
else{
 status('B7.8 • Uruchamiam wtyczkę');
 const s=document.createElement('script');s.src='https://msx.benzac.de/js/tvx-plugin.min.js';
 s.onload=()=>{TVXPluginTools.onReady(()=>{TVXVideoPlugin.setupPlayer(new Player());TVXVideoPlugin.init()})};
 s.onerror=()=>status('Nie udało się załadować biblioteki MSX');document.head.appendChild(s)
}
