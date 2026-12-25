import {boundedBody,HttpError,mediaDb} from '@/lib/server';
import {unlockCatalog,loadCatalog} from '@/lib/mybox-server';
import {cleanVideoAddress,myboxVideo,videoAddressLimit} from '@/lib/domain';
export const dynamic='force-dynamic';

// A no-referrer document can submit a native POST with Origin: null.
const headers={'cache-control':'no-store','referrer-policy':'same-origin',
  'content-type':'text/html; charset=utf-8',
  'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
function page(message='',status=200,count=0){
  const title=count?'공유 영상 연결 완료 · '+count:'MYBOX 공유 목록 연결';
  return new Response(`<!doctype html><html lang="ko"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
    <style>body{background:#f4f5f7;color:#18191d;font:16px/1.65 system-ui;word-break:keep-all}main{max-width:470px;margin:10vh auto;background:white;border-radius:18px;padding:28px}small{letter-spacing:2px}h1{font-size:24px}textarea,button{font:inherit;padding:10px;border-radius:9px}textarea{display:block;field-sizing:content;min-height:13rem;max-height:60vh;resize:vertical;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-all;width:100%;box-sizing:border-box;margin:8px 0 14px;border:1px solid #a3a9b1}button{background:#18191d;color:white;cursor:pointer;border:none}a{color:#194dba;display:inline-block;margin-top:18px}[role=alert]{color:#ac361c}</style>
    <main><small>HONGIK KIM · PORTFOLIO</small><h1>${title}</h1>
    ${message?'<p role="alert">'+message+'</p>':''}
    ${count?'<p>이제 모든 기기에서 관리자에 로그인한 뒤 내 MYBOX 영상 주소를 붙여 넣으세요.</p>':
    '<p>공유 폴더에서 영상을 열고 재생 화면의 주소를 붙여 넣으세요. 최대 8,192자까지 입력할 수 있습니다. 한 번 연결하면 모든 기기에 적용됩니다.</p><form method="post" action="/api/mybox-setup"><label>공유 영상 주소<textarea rows="12" wrap="soft" inputmode="url" spellcheck="false" required name="url" placeholder="https://mybox.naver.com/share/list/viewer/…" autocomplete="off"></textarea></label><button>확인한 목록 연결</button></form>'}
    <a href="/admin">관리자 페이지로 이동 →</a></main></html>`,{status,headers});
}
export async function GET(){
  const saved=await loadCatalog(mediaDb());
  return page('',200,saved?Object.keys(saved.list).length:0);
}
export async function POST(req:Request){
  if(req.headers.get('origin')!==new URL(req.url).origin)
    return page('요청 출처를 확인하지 못했습니다. 이 페이지를 새 창에서 다시 열어 주세요.',403);
  if(req.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')
    return page('아래 입력란에 공유 영상 주소를 붙여 넣어 주세요.',415);
  let share:string;
  try{
    const body=await boundedBody(req,videoAddressLimit*12+16);
    const url=cleanVideoAddress(new URLSearchParams(new TextDecoder().decode(body)).get('url')||'');
    if(url.length>videoAddressLimit)return page('주소가 8,192자를 초과했습니다. 영상 주소 하나만 넣어 주세요.',413);
    if(!myboxVideo(url))return page('개인용 주소나 폴더 주소 대신 공유 영상 재생 주소를 입력하세요.',400);
    share=new URL(url).searchParams.get('shareKey')||'';
    if(!share||(await unlockCatalog(share)).share!==share)throw Error();
  }catch(e){
    if(e instanceof HttpError&&e.status===413)return page('입력이 너무 깁니다. 영상 주소 하나만 넣어 주세요.',413);
    return page('연결할 포트폴리오 공유 폴더의 영상인지 확인해 주세요.',400);
  }
  try {
    const db=mediaDb();
    await db.prepare('CREATE TABLE IF NOT EXISTS mybox_catalog (id INTEGER PRIMARY KEY CHECK(id=1),share TEXT NOT NULL)').run();
    await db.prepare('INSERT OR IGNORE INTO mybox_catalog(id,share) VALUES(1,?)').bind(share).run();
    const saved=await loadCatalog(db);
    if(saved)return page('',200,Object.keys(saved.list).length);
  }catch { /* Never log the shared address. */ }
  return page('서버에서 목록 저장을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',503);
}
