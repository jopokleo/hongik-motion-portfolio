import {status} from '@/lib/mybox-connection';
import MyboxEntry from './mybox-entry';
import {loadCatalog} from '@/lib/mybox-server';
import {mediaDb} from '@/lib/server';
import {adminIdentity,db,HttpError} from '@/lib/server';
import {readPortfolio} from '@/lib/repository';
import AdminEditor from './portfolio-editor';
export const dynamic='force-dynamic';
export default async function AdminPage(){
  try{const user=await adminIdentity();const content=await readPortfolio(db());return <AdminEditor sourceConfigured={await status().then(s=>s.configured).catch(()=>false)} catalog={await loadCatalog(mediaDb())} initial={content} email={user.email} signOutUrl={'/auth/github/logout'}/>;}
  catch(e){
    const anonymous=e instanceof HttpError && e.status===401;
    return <main className="admin-access"><MyboxEntry/><p className="admin-eyebrow">PORTFOLIO ADMIN</p>
      <h1>{anonymous?'포트폴리오 관리자 로그인':'관리 화면을 불러올 수 없습니다.'}</h1>
      <p>{anonymous?'등록한 GitHub 계정으로 로그인하세요.':'데이터베이스 연결과 마이그레이션 상태를 확인해 주세요.'}</p>
      {anonymous?<a href="/auth/github/start" target="_top">GitHub로 로그인</a>:<a href="/admin">다시 불러오기</a>}
      <a href="/">포트폴리오로 돌아가기</a></main>;
  }
}
