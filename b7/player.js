'use strict';
let diag='',audioType='—';
function tag(u,s){
 for(let i=4;i<=u.length-4&&i<8192;i++)if(u[i]===s.charCodeAt(0)&&u[i+1]===s.charCodeAt(1)&&u[i+2]===s.charCodeAt(2)&&u[i+3]===s.charCodeAt(3))return i+4;
 return -1
}
const blacks={"1920": "AAAAGmdkACgQs2UB4BE/eAiAAAADAIAAABkPixbLAAAABmgQI5KPywAAAdBliBAILAr/wOBSf7CoRMFm//wyC0vL7z8uR5jOIXmkFeyjxj37X25EtRSl4/ALH+UlDCeKx79MmmyDJ53ydrn2raipimL83Oc5znOc5znOc5znOXFYAAADAAADAAADAAXVAAADAAADAAADAUHAAAADAAADAAB9gAAAAwAAAwAASaAAAAMAAAMAADfAAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAADAAAFpQ==", "640": "AAAAG2dkACgQs2UCgL/lwEQAAAMABAAAAwDIPGDGWAAAAAZoECKTj8sAAABdZYgQEACvyOBSf7CoRMFm/72lGpaxv2UcvgBP/Awf5fYAAAMAAAMAAAMABbzVoTinX4w6EAAAAwAPYAZcOkKwIkIGJYLgP0aw0RWAAAADAAADAAADAAADAAADAAS9"};
function prime(h,id){
 const old=h.trigger;
 let used=false,scale=90000,delta=0,frame=null,n=0;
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
     delta=Math.round(scale*0.24);
    }else if(frame){
     let r=tag(u,'trun'),t=tag(u,'tfdt'),mdat=tag(u,'mdat'),sd=tag(u,'sdtp');
     if(r<0||t<0||mdat<0||(d.getUint32(r)&0xffffff)!==0xf01)throw Error('Inny układ MP4');
     let q=t+(u[t]?8:4);
     let tick=d.getUint32(q),copy=u.slice(),dv=new DataView(copy.buffer);
     if(!used){
      let boot=new Uint8Array(mdat+frame.length);boot.set(u.subarray(0,mdat));boot.set(frame,mdat);
      const w=new DataView(boot.buffer);
      w.setUint32(r+4,1);w.setUint32(q,tick+Math.round(scale*0.2));w.setUint32(r+12,Math.round(scale/25));w.setUint32(r+16,frame.length);
      w.setUint32(r+20,0x02000000);w.setUint32(r+24,0);
      if(sd>0)w.setUint32(sd-4,0x66726565);
      w.setUint32(mdat-8,8+frame.length);
      let mf=tag(boot,'mfhd');if(mf>0)w.setUint32(mf+4,0);
      const rest=r+28,tail=r-8+w.getUint32(r-8)-rest;
      if(tail>=8){w.setUint32(r-8,36);w.setUint32(rest,tail);w.setUint32(rest+4,0x66726565)}
      used=true;
      old.call(h,ev,Object.assign({},e,{data:boot}));
     }
     dv.setUint32(q,tick+delta);
     if(u[t]&&tick+delta>=4294967296)dv.setUint32(q-4,dv.getUint32(q-4)+1);
     e.data=copy;
     diag='Start IDR • wideo '+(++n)
    }
   }catch(err){frame=null;diag='IDR • '+err.message.slice(0,35)}
  }
  return old.apply(this,arguments)
 }
}
const $=s=>document.getElementById(s),v=$('v'),box=$('box'),mode=new URLSearchParams(location.search).get('mode');
let h=null,frag=0,manifest=false,msg='',timer,elapsed=0,code='',previous=0,version=0;
function status(s){$('stat').hidden=false;$('stat').textContent=s}
function stop(){version++;clearInterval(timer);v.onerror=null;v.pause();if(h)h.destroy();h=null;v.removeAttribute('src');v.load()}
function update(){
 const t=v.currentTime;
 let b=0;
 for(let j=0;j<v.buffered.length;j++)if(v.buffered.start(j)<=t&&v.buffered.end(j)>=t)b=v.buffered.end(j)-t;
 const q=v.getVideoPlaybackQuality?v.getVideoPlaybackQuality():null;
 if(t>previous+.03)elapsed++;else elapsed=0;
 previous=t;
 status('B7.3   /   '+(v.ended?'Koniec':msg||(!manifest?'Czekam na listę':elapsed?'Odtwarzanie':'Czekam na obraz'))+'\nLista '+(manifest?'OK':'—')+'   •   fragmenty '+frag+'   •   czas '+t.toFixed(1)+' s   •   bufor '+b.toFixed(1)+' s\n'+v.videoWidth+'×'+v.videoHeight+'   •   klatki '+(q?q.totalVideoFrames:'?')+(mode==='live'?'\n'+diag+' • audio '+audioType+' • stan '+v.readyState:''));
 if(elapsed>15&&!msg)$('stat').hidden=true
}
function run(url){
 stop();frag=previous=elapsed=0;manifest=false;msg='';box.hidden=true;$('exit').hidden=!!mode;
 const gen=version;
 if(!window.Hls||!Hls.isSupported()){status('Brak HLS.js lub MSE');return}
 h=new Hls({enableWorker:false,debug:false,backBufferLength:32,maxBufferLength:12,lowLatencyMode:false});
 if(mode==='live'){
  diag='Czekam na dane wideo';audioType='—';prime(h,gen);
  h.on(Hls.Events.BUFFER_CODECS,(_,tracks)=>{if(tracks.audio)audioType=tracks.audio.codec||'tak'});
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
 this.play=async()=>{
 if(h){resume();return}
 let gen=version;
 if(mode==='test'||mode==='idr'){run(mode==='idr'?'/closed.m3u8':'/plain.m3u8');return}
 try{
 const key=sessionStorage.getItem(keyName);
 if(!key||key.length!==26)return status('Brak klucza w sesji. Użyj strony B7.');
 let url=await decode(key);if(gen===version)run(url)
 }catch(e){status(e.name==='Error'?e.message:'Błąd pamięci sesji')}
 };
 this.pause=()=>v.pause();this.stop=stop;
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
 status('B7.3 • Uruchamiam wtyczkę');
 const s=document.createElement('script');s.src='https://msx.benzac.de/js/tvx-plugin.min.js';
 s.onload=()=>{TVXPluginTools.onReady(()=>{TVXVideoPlugin.setupPlayer(new Player());TVXVideoPlugin.init()})};
 s.onerror=()=>status('Nie udało się załadować biblioteki MSX');document.head.appendChild(s)
}
