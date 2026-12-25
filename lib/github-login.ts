import {env} from 'cloudflare:workers';
import {Buffer} from 'node:buffer';
import {SignJWT,jwtVerify} from 'jose';

const config = env as unknown as {
  DB:D1Database; GITHUB_CLIENT_ID?:string; GITHUB_CLIENT_SECRET?:string;
  OWNER_GITHUB_ID:string; PORTFOLIO_ORIGIN:string;
};
const SESSION='__Host-hk_session';
const FLOW='__Host-hk_oauth';
const callbackPath='/auth/github/callback';
const lifetime=8*60*60;
const random=()=>Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
const digest=async (value:string)=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))).toString('base64url');
const formatCookie=(name:string,value:string,seconds:number)=>
  name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+seconds;
function cookie(headers:Headers,name:string) {
  const prefix=name+'=';
  return (headers.get('cookie')??'').split(';').map(item=>item.trim()).find(item=>item.startsWith(prefix))?.slice(prefix.length);
}
function redirect(to:string, cookies:string[]=[]) {
  const h=new Headers({location:to,'cache-control':'no-store','referrer-policy':'no-referrer'});
  for (const c of cookies) h.append('set-cookie',c);
  return new Response(null,{status:303,headers:h});
}
function problem(text:string,status:number) {
  const message=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return new Response(`<!doctype html><html lang="ko"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>관리자 로그인</title>
    <style>body{background:#f4f5f7;color:#16191e;font:16px/1.7 system-ui;word-break:keep-all}
    main{max-width:440px;margin:12vh auto;padding:32px;background:white;border-radius:18px}
    h1{font-size:24px}a{color:#234db2;display:inline-block;margin:12px 12px 0 0}
    a:first-of-type{background:#17191d;color:white;padding:10px 18px;border-radius:9px;text-decoration:none}</style>
    <main><small>HONGIK KIM · PORTFOLIO</small><h1>관리자 로그인</h1><p>${message}</p>
    <a href="/auth/github/start" target="_top">GitHub 로그인 다시 시작</a>
    <a href="/admin" target="_top">관리자로 돌아가기</a></main></html>`,{
    status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer',
      'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}
  });
}
const validState=(value:string|null):value is string=>!!value && /^[\w-]{43}$/.test(value);
function flowNames(headers:Headers){
  return (headers.get('cookie')??'').split(';').map(v=>v.trim().split('=')[0])
    .filter(name=>name.startsWith(FLOW+'_') && validState(name.slice(FLOW.length+1)));
}
async function readVerifier(token:string,state:string){
  try {
    const {payload}=await jwtVerify(token,flowKey(),{algorithms:['HS256'],audience:'hk-oauth-flow'});
    if(payload.state===state && typeof payload.verifier==='string')return payload.verifier;
  }catch { /* Expired or invalid request. */ }
  return null;
}
function configured(request:Request) {
  return new URL(request.url).origin===config.PORTFOLIO_ORIGIN &&
    config.PORTFOLIO_ORIGIN.startsWith('https://') && config.GITHUB_CLIENT_ID && config.GITHUB_CLIENT_SECRET && /^[1-9]\d*$/.test(config.OWNER_GITHUB_ID);
}
const flowKey=()=>new TextEncoder().encode(config.GITHUB_CLIENT_SECRET);
export async function start(request:Request) {
  if (!configured(request)) return problem('관리자 로그인 설정을 확인해 주세요. 운영 주소와 GitHub Client ID 및 Secret이 필요합니다.',503);
  const check=new URL(request.url).searchParams.get('check');
  if(check===null){
    const verifier=random(), state=random();
    const token=await new SignJWT({state,verifier}).setProtectedHeader({alg:'HS256'}).setAudience('hk-oauth-flow').setIssuedAt().setExpirationTime('10m').sign(flowKey());
    // Keep simultaneous logins independent and bound the cookie header.
    const stale=flowNames(request.headers).slice(0,-2).map(name=>formatCookie(name,'',0));
    return redirect(config.PORTFOLIO_ORIGIN+'/auth/github/start?check='+state,
      [formatCookie(FLOW+'_'+state,token,600),...stale]);
  }
  if(!validState(check))return problem('로그인 시작 주소가 올바르지 않습니다.',400);
  const state=check, token=cookie(request.headers,FLOW+'_'+state);
  if(!token)return problem('로그인 쿠키를 확인할 수 없습니다. Chrome 또는 Edge의 일반 창에서 이 사이트의 쿠키를 허용하고 다시 시작해 주세요.',400);
  const verifier=await readVerifier(token,state);
  if(!verifier)return problem('로그인 요청이 만료되었거나 유효하지 않습니다. 다시 시작해 주세요.',400);
  const url=new URL('https://github.com/login/oauth/authorize');
  url.search=new URLSearchParams({client_id:config.GITHUB_CLIENT_ID!,redirect_uri:config.PORTFOLIO_ORIGIN+callbackPath,state,
    code_challenge:await digest(verifier),code_challenge_method:'S256',allow_signup:'false',scope:''}).toString();
  return redirect(url.href);
}
export async function finish(request:Request) {
  if (!configured(request)) return problem('로그인 설정이 완료되지 않았습니다.',503);
  const params=new URL(request.url).searchParams, code=params.get('code');
  if(params.get('error')==='access_denied')return problem('GitHub 승인이 취소되었습니다. 다시 시작한 뒤 GitHub에서 승인을 완료해 주세요.',400);
  if(!code)return problem('GitHub 인증 코드가 없습니다. 이 화면을 새로고침하지 말고 로그인을 다시 시작해 주세요.',400);
  const state=params.get('state');
  if(!validState(state))return problem('로그인 요청 정보가 올바르지 않습니다. 다시 시작해 주세요.',400);
  const name=FLOW+'_'+state;
  const transaction=cookie(request.headers,name) || cookie(request.headers,FLOW);
  if(!transaction)return problem('로그인 쿠키가 없거나 만료되었습니다. 같은 브라우저에서 다시 시작해 10분 안에 GitHub 인증을 마쳐 주세요.',400);
  const verifier=await readVerifier(transaction,state);
  if(!verifier)return problem('로그인 요청이 만료되었거나 일치하지 않습니다. 다시 시작해 주세요.',400);
  try {
    const token=await fetch('https://github.com/login/oauth/access_token',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),
      headers:{Accept:'application/json'},body:new URLSearchParams({client_id:config.GITHUB_CLIENT_ID!,client_secret:config.GITHUB_CLIENT_SECRET!,
        code,redirect_uri:config.PORTFOLIO_ORIGIN+callbackPath,code_verifier:verifier})});
    const result=await token.json() as {access_token?:string};
    if (!token.ok || !result.access_token) return problem('GitHub 인증이 만료되었거나 앱 설정이 일치하지 않습니다. /admin 에서 다시 시도해 주세요.',401);
    const profile=await fetch('https://api.github.com/user',{redirect:'manual',signal:AbortSignal.timeout(12000),
      headers:{Authorization:'Bearer '+result.access_token,'User-Agent':'Hongik-Portfolio','Accept':'application/vnd.github+json'}});
    if (!profile.ok) return problem('GitHub 사용자 확인에 실패했습니다.',502);
    const user=await profile.json() as {id?:number;login?:string};
    if (!Number.isSafeInteger(user.id) || String(user.id)!==config.OWNER_GITHUB_ID || !user.login)
      return problem('이 GitHub 계정은 포트폴리오 관리자로 등록되어 있지 않습니다.',403);
    const session=random(), now=Math.floor(Date.now()/1000);
    await config.DB.batch([
      config.DB.prepare('DELETE FROM admin_sessions WHERE expires_at<=?').bind(now),
      config.DB.prepare('INSERT INTO admin_sessions VALUES (?,?,?,?)').bind(await digest(session),String(user.id),user.login,now+lifetime)
    ]);
    return redirect(config.PORTFOLIO_ORIGIN+'/admin',[formatCookie(name,'',0),formatCookie(FLOW,'',0),formatCookie(SESSION,session,lifetime)]);
  } catch {return problem('로그인을 완료하지 못했습니다. GitHub 연결과 D1 마이그레이션을 확인해 주세요.',503);}
}
export async function currentAdmin(headers:Headers) {
  const session=cookie(headers,SESSION);
  if (!session || !/^[\w-]{43}$/.test(session)) return null;
  const row=await config.DB.prepare('SELECT github_id,login FROM admin_sessions WHERE token_hash=? AND github_id=? AND expires_at>?')
    .bind(await digest(session),config.OWNER_GITHUB_ID,Math.floor(Date.now()/1000)).first<{github_id:string;login:string}>();
  return row?{id:'github:'+row.github_id,email:'@'+row.login,name:row.login}:null;
}
export async function logout(request:Request) {
  if (new URL(request.url).origin!==config.PORTFOLIO_ORIGIN || request.headers.get('origin')!==config.PORTFOLIO_ORIGIN) return problem('로그아웃 요청의 주소를 확인해 주세요.',403);
  const session=cookie(request.headers,SESSION);
  if (session) await config.DB.prepare('DELETE FROM admin_sessions WHERE token_hash=?').bind(await digest(session)).run();
  return redirect(config.PORTFOLIO_ORIGIN+'/admin',[formatCookie(SESSION,'',0),formatCookie(FLOW,'',0),...flowNames(request.headers).map(n=>formatCookie(n,'',0))]);
}
