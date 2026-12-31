import home from '../content/pages/home.html?raw';
import gallery from '../content/pages/gallery.html?raw';
import inquiries from '../content/pages/inquiries.html?raw';
import about from '../content/pages/about.html?raw';
import projectPage from '../content/pages/project.html?raw';
import {readPortfolio} from './repository';
import {db,errorResponse} from './server';
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export async function renderPublic(kind:'home'|'gallery'|'about'|'inquiries'|'project',id?:string){try{
  const {data}=await readPortfolio(db());
  const work=data.projects.find(p=>p.id===id&&p.published);
  if(kind==='project'&&!work)return new Response('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>작품을 찾을 수 없습니다</title><body style="background:#101010;color:#eee;font:16px/1.8 sans-serif;padding:10vw"><h1>작품을 찾을 수 없습니다.</h1><a href="/gallery/" style="color:#d1f266">갤러리로 돌아가기</a></body></html>',{status:404,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
  let html=({home,gallery,about,inquiries,project:projectPage})[kind];
  html=html.replace(/assets\/(?:app\.js|inquiries\.(?:js|css)|style\.css)(?=")/g,asset=>asset+'?v='+__APP_REVISION__);
  html=html.replaceAll('{{TITLE}}',esc(work?.title||'제목 없는 작품')).replaceAll('{{DESCRIPTION}}',esc(work?.summary||'')).replaceAll('{{ID}}',esc(work?.id||''));
  html=html.replaceAll('HONGIK KIM',esc(data.profile.name));
  html=html.replace(/<meta name="robots" content="[^"]*">/,`<meta name="robots" content="${data.profile.draft?'noindex,nofollow':'index,follow'}">`);
  return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}catch(e){return errorResponse(e);}}
