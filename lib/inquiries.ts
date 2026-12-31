import {Buffer} from 'node:buffer';
import {timingSafeEqual} from 'node:crypto';
import {boundedBody,HttpError,mediaDb} from './server';
import {defaultInquiryForm,type InquiryFormSettings} from './inquiry-form';

export async function inquiryDb(){
  const db=mediaDb();
  // Existing deployments use the portfolio DB. Keep messages in separate
  // tables, outside the public portfolio document, media cleanup and exports.
  const tables=await db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('portfolio_inquiries','inquiry_limits','inquiry_form')").first<number>('n');
  if(tables!==3){
    await db.batch([
      db.prepare('CREATE TABLE IF NOT EXISTS inquiry_limits (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL)'),
      db.prepare('CREATE INDEX IF NOT EXISTS inquiry_expiry ON inquiry_limits(expires)'),
      db.prepare(`CREATE TABLE IF NOT EXISTS inquiry_form(
        id INTEGER PRIMARY KEY CHECK(id=1), template TEXT NOT NULL, placeholder TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS portfolio_inquiries(
        id INTEGER PRIMARY KEY AUTOINCREMENT, salt TEXT NOT NULL UNIQUE, verifier TEXT NOT NULL,
        topic TEXT NOT NULL, title TEXT NOT NULL, author TEXT NOT NULL, contact TEXT NOT NULL,
        message TEXT NOT NULL, created_at TEXT NOT NULL, reply TEXT NOT NULL DEFAULT '',
        replied_at TEXT, version INTEGER NOT NULL DEFAULT 1
      )`),
    ]);
  }
  return db;
}

export async function saveInquiryForm(db:D1Database,form:InquiryFormSettings){
  const {template,placeholder,version}=form;
  const result=version===0
    ?await db.prepare('INSERT INTO inquiry_form(id,template,placeholder) VALUES(1,?,?) ON CONFLICT(id) DO NOTHING')
        .bind(template,placeholder).run()
    :await db.prepare('UPDATE inquiry_form SET template=?,placeholder=?,version=version+1 WHERE id=1 AND version=?')
        .bind(template,placeholder,version).run();
  if(result.meta.changes!==1)throw new HttpError(409,'다른 창에서 양식을 변경했습니다. 게시판을 새로고침한 뒤 다시 확인해 주세요.');
  return {template,placeholder,version:version+1};
}

export async function requestData(req:Request){
  if(!req.headers.get('content-type')?.includes('application/json'))throw new HttpError(415,'JSON 형식이 필요합니다.');
  const bytes=await boundedBody(req,32*1024);
  try{return JSON.parse(new TextDecoder().decode(bytes)) as unknown;}
  catch{throw new HttpError(400,'입력 내용을 확인해 주세요.');}
}

const digest=async(text:string)=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)));
// The client derives a per-inquiry proof. Store only its verifier, never the
// password or the reusable proof. Neither is returned to the administrator.
export async function verifyValue(salt:string,proof:string){
  return (await digest('hk-inquiry-v1:'+salt+':'+proof)).toString('hex');
}
export async function matches(salt:string,proof:string,expected:string){
  return timingSafeEqual(Buffer.from(await verifyValue(salt,proof),'hex'),Buffer.from(expected,'hex'));
}

export async function checkLimit(db:D1Database,req:Request,kind:'write'|'open',id?:number){
  const now=Math.floor(Date.now()/1000),period=kind==='write'?3600:900;
  const window=Math.floor(now/period);
  const address=req.headers.get('cf-connecting-ip')||'local';
  const key=await digest('inquiries:'+window+':'+kind+':'+address);
  // Limit both the sender and repeated reads of one post. No raw IPs in D1.
  const increment=db.prepare(`INSERT INTO inquiry_limits(bucket,hits,expires) VALUES(?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits`);
  const [,sender]=await db.batch([
    db.prepare('DELETE FROM inquiry_limits WHERE expires<=?').bind(now),
    increment.bind(key.toString('hex'),(window+1)*period,kind==='write'?6:15),
  ]);
  // Rejected senders must not consume someone else's allowance.
  if(!sender.results.length||(id&&!await increment.bind('post:'+id+':'+window,(window+1)*period,8).first()))
    throw new HttpError(429,'요청이 많습니다. 잠시 후 다시 시도해 주세요.');
}

export async function listInquiries(req:Request,admin=false){
  const db=await inquiryDb(),limit=12;
  const page=Number(new URL(req.url).searchParams.get('page')||1);
  if(!Number.isSafeInteger(page)||page<1||page>1000000)throw new HttpError(400,'페이지 번호를 확인해 주세요.');
  const fields=admin?'id,topic,title,author,contact,message,created_at,reply,replied_at,version':
    "id,salt,topic,date(created_at,'+9 hours') AS day, CASE WHEN reply='' THEN 0 ELSE 1 END AS answered";
  const [total,list,settings]=await db.batch<Record<string,unknown>>([
    db.prepare('SELECT COUNT(*) AS total FROM portfolio_inquiries'),
    db.prepare('SELECT '+fields+' FROM portfolio_inquiries ORDER BY id DESC LIMIT ? OFFSET ?').bind(limit,(page-1)*limit),
    db.prepare('SELECT template,placeholder,version FROM inquiry_form WHERE id=1'),
  ]);
  const {template,placeholder,version}=settings.results[0]??defaultInquiryForm;
  return {page,limit,total:total.results[0].total,items:list.results,
    form:admin?{template,placeholder,version}:{template,placeholder}};
}
