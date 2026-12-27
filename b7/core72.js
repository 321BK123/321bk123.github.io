const abc='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const keyName='philips-b7-session';
async function decode(code){
 if(!window.forge)throw Error('B7.2 • Brak pliku forge-1.5.0.min.js');
 let data;
 try{
  const r=await fetch('/kanal.b7',{cache:'no-store',referrerPolicy:'no-referrer'});
  if(!r.ok)throw Error('kanal.b7 • HTTP '+r.status);
  data=await r.arrayBuffer();
 }catch(e){throw Error(/^kanal/.test(e.message)?e.message:'B7.2 • Nie udało się pobrać kanal.b7')}
 if(data.byteLength<37||data.byteLength>65536)throw Error('Sprawdź rozmiar kanal.b7');
 try{
  const bytes=forge.util.createBuffer(new Uint8Array(data)).getBytes();
  const key=forge.md.sha256.create().update(code,'utf8').digest().getBytes();
  const cipher=forge.cipher.createDecipher('AES-GCM',key);
  cipher.start({iv:bytes.slice(0,12),tag:bytes.slice(-16),tagLength:128});
  cipher.update(forge.util.createBuffer(bytes.slice(12,-16)));
  if(!cipher.finish())throw Error();
  const url=forge.util.decodeUtf8(cipher.output.getBytes());
  if(!/^https:\/\//i.test(url))throw Error();
  return url
 }catch(_){throw Error('Sprawdź klucz i wersję pliku kanal.b7')}
}
