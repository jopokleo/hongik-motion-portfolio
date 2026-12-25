import {env} from 'cloudflare:workers';
import {Buffer} from 'node:buffer';
import {HttpError} from './server';

const config=env as unknown as {DB:D1Database;OWNER_GITHUB_ID:string;GITHUB_CLIENT_SECRET?:string;MYBOX_ENCRYPTION_KEY?:string;MYBOX_PAT?:string};
type Row={sealed:string|null;verified:string|null;expires:string|null;invalid:number};
const bytes=new TextEncoder();
const context=bytes.encode('hongik/portfolio/mybox/v1/'+config.OWNER_GITHUB_ID);
const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
async function key(){
  const secret=config.MYBOX_ENCRYPTION_KEY||config.GITHUB_CLIENT_SECRET;
  if(!secret||secret.length<24)throw new HttpError(503,'서버 암호화 키 설정을 확인하세요.');
  const root=await crypto.subtle.importKey('raw',bytes.encode(secret),'HKDF',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:bytes.encode('hk-mybox-v1'),info:context},root,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(token:string){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:context},await key(),bytes.encode(token));
  return Buffer.concat([iv,new Uint8Array(cipher)]).toString('base64url');
}
async function unseal(value:string){
  try{
    const packed=Uint8Array.from(Buffer.from(value,'base64url'));
    const result=await crypto.subtle.decrypt({name:'AES-GCM',iv:packed.slice(0,12),additionalData:context},await key(),packed.slice(12));
    return new TextDecoder().decode(result);
  }catch{throw new HttpError(409,'저장된 토큰을 열 수 없습니다. 새 토큰으로 다시 연결하세요.');}
}
async function row(){
  await config.DB.prepare('CREATE TABLE IF NOT EXISTS mybox_connection (id INTEGER PRIMARY KEY CHECK(id=1),sealed TEXT,verified TEXT,expires TEXT,invalid INTEGER NOT NULL DEFAULT 0)').run();
  return config.DB.prepare('SELECT sealed,verified,expires,invalid FROM mybox_connection WHERE id=1').first<Row>();
}
export async function status(){
  const active=await row();
  const source=active?(active.sealed?'saved':'none'):(config.MYBOX_PAT?'env':'none');
  return {source,configured:source!=='none'&&!active?.invalid,invalid:!!active?.invalid,verified:active?.verified||null,expires:active?.expires||null,today:today()};
}
export async function storedToken(current?:Row|null){
  const r=current===undefined?await row():current;
  return r?(r.sealed?unseal(r.sealed):''):config.MYBOX_PAT||'';
}
async function verify(token:string){
  if(!token||token.length>4096||!/^[!-~]+$/.test(token))throw new HttpError(400,'토큰을 공백 없이 입력하세요.');
  const res=await fetch('https://open-api.mybox.naver.com/v1/drive/storage',{
    headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(12000)
  });
  if([401,403].includes(res.status))throw new HttpError(422,'네이버 인증 실패 · 토큰 만료, 해제 또는 접근 권한을 확인하세요.');
  if(res.status===429)throw new HttpError(429,'MYBOX 요청 한도에 도달했습니다. 잠시 후 다시 시도하세요.');
  if(!res.ok)throw new HttpError(502,'MYBOX에 연결하지 못했습니다. 잠시 후 다시 시도하세요.');
  const stats=await res.json() as {quotaBytes?:number;usedBytes?:number};
  if(!Number.isFinite(stats.quotaBytes)||!Number.isFinite(stats.usedBytes))throw new HttpError(502,'네이버 저장 공간 응답을 확인하지 못했습니다.');
}
export async function connect(token:string,expires:string){
  if(expires&&(!/^\d{4}-\d{2}-\d{2}$/.test(expires)||!Number.isFinite(Date.parse(expires))||new Date(expires).toISOString().slice(0,10)!==expires||expires<today()))
    throw new HttpError(400,'만료일을 확인하세요.');
  await verify(token);
  const sealed=await seal(token);
  if(await unseal(sealed)!==token)throw new HttpError(503,'암호화 확인 실패');
  await row();
  await config.DB.prepare('INSERT OR REPLACE INTO mybox_connection(id,sealed,verified,expires,invalid) VALUES(1,?,?,?,0)').bind(sealed,new Date().toISOString(),expires||null).run();
  return status();
}
export async function checkConnection(){
  const current=await row();
  const token=await storedToken(current);
  if(!token)throw new HttpError(400,'먼저 MYBOX를 연결하세요.');
  try{await verify(token);}catch(e){
    if(e instanceof HttpError&&e.status===422&&current?.sealed)
      await config.DB.prepare('UPDATE mybox_connection SET invalid=1 WHERE id=1 AND sealed=?').bind(current.sealed).run();
    throw e;
  }
  if(current?.sealed)await config.DB.prepare('UPDATE mybox_connection SET verified=?,invalid=0 WHERE id=1 AND sealed=?').bind(new Date().toISOString(),current.sealed).run();
  return status();
}
export async function disconnect(){
  await row();
  await config.DB.prepare('INSERT OR REPLACE INTO mybox_connection(id,sealed,verified,expires,invalid) VALUES(1,NULL,NULL,NULL,0)').run();
  return status();
}
