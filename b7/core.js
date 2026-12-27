const abc='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const keyName='philips-b7-session';
async function decode(code){
 if(!window.crypto||!crypto.subtle||typeof TextEncoder==='undefined')throw Error('Brak Web Crypto na TV');
 let data;
 try{const r=await fetch('/kanal.b7',{cache:'no-store',referrerPolicy:'no-referrer'});if(!r.ok)throw Error();data=await r.arrayBuffer()}catch(_){throw Error('Brak pliku kanal.b7 w katalogu głównym')}
 try{
 const k=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code)),'AES-GCM',false,['decrypt']);
 const u=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(data,0,12)},k,data.slice(12)));
 if(!/^https:\/\//i.test(u))throw Error();return u
 }catch(_){throw Error('Sprawdź klucz i wersję pliku kanal.b7')}
}
