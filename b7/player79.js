'use strict';
let diag='',tries=0,idle=0,source='',manualPause=false,points=[],fps=null,flushes=0,last='';
const adjust=Number(new URLSearchParams(location.search).get('sync'));
const sync=[0,160,320,-160,480].includes(adjust)?adjust:0;
const testMode=new URLSearchParams(location.search).get('variant')||'a';
let sourceDiag='';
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
// Read only source AVC access units, before injecting synthetic samples.
function rbspReader(u,start,end,max){
 const raw=[];
 for(let i=start,z=0;i<end&&raw.length<max;i++){
  const b=u[i];if(z>=2&&b===3){z=0;continue}raw.push(b);z=b===0?z+1:0;
 }
 let at=0;
 function bit(){if(at>=raw.length*8)throw Error('Koniec RBSP');return(raw[at>>3]>>(7-(at++&7)))&1}
 function bits(n){let v=0;while(n--)v=v*2+bit();return v}
 function ue(){let z=0;while(!bit())if(++z>24)throw Error('UE');return bits(z)+Math.pow(2,z)-1}
 function se(){const v=ue();return v&1?(v+1)/2:-v/2}
 return {bit,bits,ue,se}
}
function readSPS(u,start,end){
 const b=rbspReader(u,start+1,end,1024),profile=b.bits(8);
 b.bits(8);const level=b.bits(8),id=b.ue();
 let chroma=1,separate=0;
 if([44,83,86,100,110,118,122,128,134,135,138,139,144,244].includes(profile)){
  chroma=b.ue();
  if(chroma===3)separate=b.bit();
  b.ue();b.ue();b.bit();
  if(b.bit())for(let j=0;j<(chroma===3?12:8);j++)if(b.bit()){
   let last=8,next=8;for(let k=0;k<(j<6?16:64);k++){
    if(next!==0)next=(last+b.se()+256)%256;
    if(next!==0)last=next;
   }
  }
 }
 const frameBits=b.ue()+4,poc=b.ue();
 if(poc===0)b.ue();
 else if(poc===1){b.bit();b.se();b.se();let n=b.ue();if(n>255)throw Error('POC');while(n--)b.se()}
 else if(poc!==2)throw Error('POC');
 const refs=b.ue();b.bit();b.ue();b.ue();
 const frameOnly=b.bit(),mbaff=frameOnly?0:b.bit();
 if(id>31||frameBits>16)throw Error('SPS');
 return {id,profile,level,frameBits,poc,refs,frameOnly,mbaff,separate}
}
function readPPS(u,start,end){
 const b=rbspReader(u,start+1,end,64),id=b.ue(),sps=b.ue();
 if(id>255||sps>31)throw Error('PPS');
 return {id,sps}
}
function readSlice(u,start,end,state){
 const b=rbspReader(u,start+1,end,48),first=b.ue(),type=b.ue()%5,pps=b.ue();
 let field=-1;
 const p=state.pps[pps],s=p&&state.sps[p.sps];
 if(s){if(s.separate)b.bits(2);b.bits(s.frameBits);field=s.frameOnly?0:b.bit();if(field)b.bit()}
 return {first,type,pps,field}
}
function createAnalysis(){
 return {sps:{},pps:{},units:0,idr:0,allI:0,mixed:0,other:0,sync:0,syncOther:0,fields:0,fieldUnknown:0,nonzeroStart:0,maxI:0,errors:0,skipped:0}
}
function inspectNALs(u,start,end,state){
 const d=new DataView(u.buffer,u.byteOffset,u.byteLength);
 let p=start,vcl=0,intra=0,idr=0,first=-1,allFields=0,unknown=0;
 while(p+4<=end){
  const n=d.getUint32(p);p+=4;
  if(!n||p+n>end)throw Error('NAL');
  const typ=u[p]&31;
  try{
   if(typ===7){const s=readSPS(u,p,p+n);state.sps[s.id]=s}
   else if(typ===8){const s=readPPS(u,p,p+n);state.pps[s.id]=s}
   else if(typ===1||typ===5){
    const s=readSlice(u,p,p+n,state);
    if(vcl===0)first=s.first;
    vcl++;if(s.type===2)intra++;if(typ===5)idr++;
    if(s.field===1)allFields++;if(s.field<0)unknown++;
   }else if(typ===2||typ===3||typ===4||typ===19||typ===20||typ===21){vcl++;unknown++}
  }catch(_){state.errors++;if(typ>=1&&typ<=5){vcl++;unknown++}}
  p+=n
 }
 if(p!==end)throw Error('Granica NAL');
 return {vcl,allI:vcl>0&&intra===vcl&&first===0,eligible:vcl>0&&intra===vcl&&first===0&&unknown===0&&allFields===0,idr:vcl>0&&idr===vcl,mixed:intra>0&&intra<vcl,intra,first,fields:allFields,unknown}
}
function inspectFragment(u,state){
 const r=tag(u,'trun'),mdat=tag(u,'mdat'),moof=tag(u,'moof'),d=new DataView(u.buffer,u.byteOffset,u.byteLength);
 if(r<0||mdat<0||moof<0||(d.getUint32(r)&0xffffff)!==0xf01||mdat!==d.getInt32(r+8)+moof-8)throw Error('MP4');
 const count=d.getUint32(r+4),list=[];let pos=mdat;
 for(let j=0;j<count;j++){
  const row=r+12+16*j,size=d.getUint32(row+4),end=pos+size;
  if(end>u.length)throw Error('Próbka');
  let s;
  try{s=inspectNALs(u,pos,end,state)}catch(_){state.errors++;s={vcl:0,allI:false,idr:false,mixed:false,first:-1,unknown:1,fields:0,intra:0}}
  state.units++;
  if(s.idr)state.idr++;else if(s.allI)state.allI++;else if(s.mixed)state.mixed++;else state.other++;
  if(s.fields)state.fields++;if(s.unknown)state.fieldUnknown++;
  if(s.first>0)state.nonzeroStart++;
  if(s.intra)state.maxI=Math.max(state.maxI,s.vcl);
  if(!(d.getUint32(row+8)&65536)){state.sync++;if(!s.allI&&!s.idr)state.syncOther++}
  list.push(s);pos=end
 }
 return list
}
function analysisText(a){
 const sp=Object.keys(a.sps).map(k=>a.sps[k]).map(s=>s.id+':'+(s.frameOnly?'P':s.mbaff?'MBAFF':'pola')+'/R'+s.refs+'/POC'+s.poc).join(',');
 const pp=Object.keys(a.pps).map(k=>k+'→'+a.pps[k].sps).join(',');
 return 'Źródło: IDR '+a.idr+' • pełne I '+a.allI+' • mieszane '+a.mixed+' • inne '+a.other+
 '\nSync '+a.sync+' • inne sync '+a.syncOther+' • pola '+a.fields+' • brak info '+a.fieldUnknown+
 '\nSPS '+(sp||'—')+' • PPS '+(pp||'—')+' • maks. slice I '+a.maxI+
 '\nPierwszy MB >0: '+a.nonzeroStart+' • błędy analizy '+a.errors+' • pominięte IDR '+a.skipped
}

function prime(h,id){
 const old=h.trigger,interval=tries?14:20;
 const analysis=createAnalysis();
 let totalKeys=0,nextKey=0;let used=false,scale=90000,delta=0,frame=null,n=0;
 h.trigger=function(ev,e){
  if(id===version&&ev===Hls.Events.BUFFER_APPENDING&&e.type==='video'){
   try{
    let u=e.data,d=new DataView(u.buffer,u.byteOffset,u.byteLength);
    if(tag(u,'moov')>0){
     let a=tag(u.subarray(40),'avc1')+40,m=tag(u,'mdhd');
     if(a<40||m<0)throw Error('Brak avc1');
     let width=d.getUint16(a+24);
     if(!blacks[width]||d.getUint16(a+26)!==(width===1920?1080:360))throw Error('Inna szerokość '+width);
     frame=Uint8Array.from(atob(blacks[width]),x=>x.charCodeAt(0));
     scale=d.getUint32(m+(u[m]?20:12));
     delta=Math.round(scale*(0.24+sync/1000));
     try{const p=sourceParameters(u);inspectNALs(p.bytes,0,p.bytes.length,analysis)}catch(_){analysis.errors++}
     sourceDiag=analysisText(analysis);
    }else if(frame){
     let r=tag(u,'trun'),t=tag(u,'tfdt'),mdat=tag(u,'mdat'),sd=tag(u,'sdtp');
     if(r<0||t<0||mdat<0||(d.getUint32(r)&0xffffff)!==0xf01)throw Error('Inny układ MP4');
     let q=t+(u[t]?8:4);
     let tick=d.getUint32(q),copy=u.slice(),dv=new DataView(copy.buffer);
     let sourceSamples=[];
     try{sourceSamples=inspectFragment(u,analysis)}catch(_){analysis.errors++}
     sourceDiag=analysisText(analysis);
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
      if(testMode!=='o'&&stamp>=nextKey&&!(d.getUint32(row+8)&65536)){
       let intra=false;
       for(let a=pos;a+4<pos+size;){
        let len=d.getUint32(a);a+=4;
        if(!len||a+len>pos+size)break;
        let typ=u[a]&31;
        if(typ===5||(typ===1&&sliceI(u,a+1,a+len))){intra=true;break}
        a+=len
       }
       if(intra&&testMode==='g'){
        const original=sourceSamples[j];
        if(original&&original.idr){nextKey=stamp+interval*scale;break}
        if(!original||!original.eligible){analysis.skipped++;intra=false}
       }
       if(intra&&testMode!=='o'){
        const updated=insertKey(copy,r,mdat,sd,frame,j,pos);
        if(updated){copy=updated;totalKeys++;nextKey=stamp+interval*scale}
        break
       }
      }
      pos+=size;stamp+=d.getUint32(row)
     }
     e.data=copy;
     diag='IDR test '+totalKeys+' • wideo '+(++n);sourceDiag=analysisText(analysis)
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
  status('B7.9 '+testMode.toUpperCase()+'   /   '+(v.ended?'Koniec':idle>=8&&tries>=3?'Limit wznowień':msg||(!manifest?'Czekam na listę':elapsed?(low?'Niska liczba klatek':'Odtwarzanie'):'Czekam na obraz'))+
  '\nLista '+(manifest?'OK':'—')+'   •   fragmenty '+frag+'   •   czas '+t.toFixed(1)+' s   •   bufor '+b.toFixed(1)+' s'+
  '\n'+v.videoWidth+'×'+v.videoHeight+'   •   klatki '+(q?q.totalVideoFrames:'?')+' • korekta '+sync+' ms'+
  '\n'+diag+' • fps '+(fps===null?'—':fps.toFixed(1))+' • pominięte '+(q?q.droppedVideoFrames:'?')+
  '\nCzyszczenia '+flushes+' • wznowienia '+tries+' • '+last+'\n'+sourceDiag)
 }else if(!$('stat').hidden){$('stat').hidden=true}
}
function run(url){
 stop();source=url;idle=0;diag='Start';sourceDiag='';fps=null;points=[];flushes=0;frag=previous=elapsed=0;manifest=false;msg='';box.hidden=true;$('exit').hidden=!!mode;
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
 status('B7.9 • Uruchamiam wtyczkę');
 const s=document.createElement('script');s.src='https://msx.benzac.de/js/tvx-plugin.min.js';
 s.onload=()=>{TVXPluginTools.onReady(()=>{TVXVideoPlugin.setupPlayer(new Player());TVXVideoPlugin.init()})};
 s.onerror=()=>status('Nie udało się załadować biblioteki MSX');document.head.appendChild(s)
}
