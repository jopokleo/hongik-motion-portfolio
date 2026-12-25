import {catalogBox} from './mybox-catalog';
import type {MyboxCatalog} from './mybox';

export async function unlockCatalog(share:string):Promise<MyboxCatalog>{
  const bytes=Uint8Array.from(atob(catalogBox),ch=>ch.charCodeAt(0));
  const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('hk-mybox-v1:'+share));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(clear));
}

export async function loadCatalog(db:D1Database){
  try {
    const share=await db.prepare("SELECT share FROM mybox_catalog WHERE id=1").first<string>('share');
    return share?await unlockCatalog(share):null;
  } catch {return null;}
}
