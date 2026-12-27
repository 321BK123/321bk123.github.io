const abc='ABCDEFGHJKLMNPQRSTUVWXYZ23456789', keyName='philips-b7-session';
function sha74(b){return forge.md.sha256.create().update(b).digest()}
function read74(bytes,code){
 const c=forge.cipher.createDecipher('AES-GCM',sha74(code).getBytes());
 c.start({iv:bytes.slice(0,12),tag:bytes.slice(-16),tagLength:128});
 c.update(forge.util.createBuffer(bytes.slice(12,-16)));
 if(!c.finish())return null;
 return forge.util.decodeUtf8(c.output.getBytes())
}
async function decode(code){
 if(!window.forge)throw Error('Brak biblioteki Forge z B7.2');
 let r,b;
 try{r=await fetch('/kanal.b7?v='+Date.now(),{cache:'no-store',referrerPolicy:'no-referrer'});if(r.ok)b=await r.arrayBuffer()}catch(_){throw Error('B7.4 • Błąd pobierania pliku')}
 if(!r.ok)throw Error('B7.4 • kanal.b7 HTTP '+r.status);
 if(b.byteLength<37||b.byteLength>65536)throw Error('B7.4 • Rozmiar pliku '+b.byteLength);
 let bytes,u,ids;
 try{
 bytes=forge.util.createBuffer(new Uint8Array(b)).getBytes();
 ids='K '+sha74('B74-check:'+code).toHex().slice(0,8)+'  •  P '+sha74(bytes).toHex().slice(0,8);
 u=read74(bytes,code)
 }catch(_){throw Error('B7.4 • Błąd biblioteki na TV')}
 if(u===null)throw Error('Porównaj  •  '+ids);
 if(!/^https:\/\//i.test(u))throw Error('B7.4 • Brak adresu HTTPS');
 return u
}
