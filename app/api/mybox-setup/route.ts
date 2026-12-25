import {mediaDb} from '@/lib/server';
import {unlockCatalog,loadCatalog} from '@/lib/mybox-server';
export const dynamic='force-dynamic';
const headers={'cache-control':'no-store','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'"};
export function GET(){
  return new Response('<!doctype html><html lang="ko"><meta charset="utf-8"><title>MYBOX 연결</title><h1>MYBOX 공유 목록 연결</h1><form method="post"><label>공유 영상 주소 <input type="url" required name="url" size="60" autocomplete="off"></label><button>확인한 목록 연결</button></form></html>',{headers:{...headers,'content-type':'text/html;charset=utf-8'}});
}
// One-time provisioning. Only the exact key for the preapproved snapshot can initialize the row.
export async function POST(req:Request){
  if(req.headers.get('origin')!==new URL(req.url).origin||Number(req.headers.get('content-length')||Infinity)>2000)return new Response(null,{status:403});
  let share='';
  try{
    share=new URL(new URLSearchParams(await req.text()).get('url')||'').searchParams.get('shareKey')||'';
    if(!share||(await unlockCatalog(share)).share!==share)throw Error();
  }catch{return new Response('주소 확인 필요',{status:400,headers});}
  const db=mediaDb();
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS mybox_catalog (id INTEGER PRIMARY KEY CHECK(id=1),share TEXT NOT NULL)'),db.prepare('INSERT OR IGNORE INTO mybox_catalog(id,share) VALUES(1,?)').bind(share)]);
  const saved=await loadCatalog(db);
  return new Response(saved?'공유 영상 연결 완료 · '+Object.keys(saved.list).length:'연결 실패',{headers:{...headers,'content-type':'text/plain;charset=utf-8'}});
}
