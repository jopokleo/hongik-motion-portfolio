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
  return new Response(text,{status,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','set-cookie':formatCookie(FLOW,'',0)}});
}
function configured(request:Request) {
  return new URL(request.url).origin===config.PORTFOLIO_ORIGIN &&
    config.PORTFOLIO_ORIGIN.startsWith('https://') && config.GITHUB_CLIENT_ID && config.GITHUB_CLIENT_SECRET && /^[1-9]\d*$/.test(config.OWNER_GITHUB_ID);
}
const flowKey=()=>new TextEncoder().encode(config.GITHUB_CLIENT_SECRET);
export async function start(request:Request) {
  if (!configured(request)) return problem('관리자 로그인 설정을 확인해 주세요. 운영 주소와 GitHub Client ID 및 Secret이 필요합니다.',503);
  const verifier=random(), state=random();
  const token=await new SignJWT({state,verifier}).setProtectedHeader({alg:'HS256'}).setAudience('hk-oauth-flow').setIssuedAt().setExpirationTime('10m').sign(flowKey());
  const url=new URL('https://github.com/login/oauth/authorize');
  url.search=new URLSearchParams({client_id:config.GITHUB_CLIENT_ID!,redirect_uri:config.PORTFOLIO_ORIGIN+callbackPath,state,
    code_challenge:await digest(verifier),code_challenge_method:'S256',allow_signup:'false',scope:''}).toString();
  return redirect(url.href,[formatCookie(FLOW,token,600)]);
}
export async function finish(request:Request) {
  if (!configured(request)) return problem('로그인 설정이 완료되지 않았습니다.',503);
  const params=new URL(request.url).searchParams, code=params.get('code');
  const transaction=cookie(request.headers,FLOW);
  if (!transaction || !code) return problem('로그인이 취소되었거나 만료되었습니다. /admin 에서 다시 시작해 주세요.',400);
  let verifier:string;
  try {
    const {payload}=await jwtVerify(transaction,flowKey(),{algorithms:['HS256'],audience:'hk-oauth-flow'});
    if (payload.state!==params.get('state') || typeof payload.verifier!=='string') throw Error();
    verifier=payload.verifier;
  } catch {return problem('로그인 요청을 확인할 수 없습니다. /admin 에서 다시 시작해 주세요.',400);}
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
    return redirect(config.PORTFOLIO_ORIGIN+'/admin',[formatCookie(FLOW,'',0),formatCookie(SESSION,session,lifetime)]);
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
  return redirect(config.PORTFOLIO_ORIGIN+'/admin',[formatCookie(SESSION,'',0),formatCookie(FLOW,'',0)]);
}
