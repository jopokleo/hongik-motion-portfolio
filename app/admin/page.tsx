import {adminIdentity,db,HttpError} from '@/lib/server';
import {readPortfolio} from '@/lib/repository';
import AdminEditor from './portfolio-editor';
export const dynamic='force-dynamic';
export default async function AdminPage(){
  try{const user=await adminIdentity();const content=await readPortfolio(db());return <AdminEditor initial={content} email={user.email} signOutUrl={'/cdn-cgi/access/logout'}/>;}
  catch(e){return <main className="admin-access"><p className="admin-eyebrow">PORTFOLIO ADMIN</p><h1>{e instanceof HttpError&&e.status===403?'편집 권한이 없는 계정입니다.':'관리 화면을 준비 중입니다.'}</h1><p>{e instanceof HttpError?e.message:'저장소 연결을 확인한 뒤 다시 시도해 주세요.'}</p><a href="/admin">다시 불러오기</a><a href={'/cdn-cgi/access/logout'} target="_top">다른 계정으로 로그인</a><a href="/">포트폴리오로 돌아가기</a></main>;}
}
