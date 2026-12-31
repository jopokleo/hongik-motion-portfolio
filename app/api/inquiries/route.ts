import {z} from 'zod';
import {checkLimit,inquiryDb,listInquiries,matches,requestData,verifyValue} from '@/lib/inquiries';
import {errorResponse,HttpError,json} from '@/lib/server';
import {validWriteOrigin} from '@/lib/auth-policy';

export const dynamic='force-dynamic';
const proof=z.string().regex(/^[0-9a-f]{64}$/);
// A versioned salt distinguishes new four-character posts from existing UUID-only posts.
const uuid=z.string().uuid();
const salt=z.string().refine(s=>s.startsWith('p4:')&&uuid.safeParse(s.slice(3)).success);
const text=(max:number)=>z.string().trim().min(1).max(max);
const input=z.discriminatedUnion('action',[
  z.object({action:z.literal('create'),salt,proof,
    topic:z.enum(['영상 제작','모션그래픽','3D 시각화','협업','기타']),
    author:text(40),title:text(100),message:text(3000),
    contact:z.union([z.literal(''),z.string().email().max(254)]),
    website:z.literal(''),
  }).strict(),
  z.object({action:z.literal('open'),id:z.number().int().positive().safe(),proof}).strict(),
]);

export async function GET(req:Request){
  try{return json(await listInquiries(req));}catch(e){return errorResponse(e);}
}
export async function POST(req:Request){
  try{
    if(!validWriteOrigin(req.url,req.headers.get('origin'),req.headers.get('x-portfolio-inquiry')))
      throw new HttpError(403,'사이트의 문의 게시판에서 작성해 주세요.');
    const raw=await requestData(req);
    const parsed=input.safeParse(raw);
    if(!parsed.success&&raw&&typeof raw==='object'&&'salt' in raw&&uuid.safeParse(raw.salt).success)
      throw new HttpError(400,'문의 양식이 변경됐습니다. 내용을 복사한 뒤 새로고침하고 4자 비밀번호로 작성해 주세요.');
    if(!parsed.success)throw new HttpError(400,'제목, 작성자, 이메일과 문의 내용을 확인해 주세요.');
    const data=parsed.data;
    const db=await inquiryDb();
    if(data.action==='create'){
      await checkLimit(db,req,'write');
      const template=await db.prepare('SELECT template FROM inquiry_form WHERE id=1').first<string>('template');
      if(template&&template.trim()===data.message.replace(/\r\n?/g,'\n'))
        throw new HttpError(400,'기본 양식에 문의 내용을 작성해 주세요.');
      const verifier=await verifyValue(data.salt,data.proof);
      const item=await db.prepare(`INSERT INTO portfolio_inquiries(salt,verifier,topic,title,author,contact,message,created_at)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(salt) DO NOTHING RETURNING id`)
        .bind(data.salt,verifier,data.topic,data.title,data.author,data.contact,data.message,new Date().toISOString()).first<{id:number}>();
      if(!item)throw new HttpError(409,'이미 접수된 문의입니다. 목록을 확인해 주세요.');
      return json({id:item.id},201);
    }
    await checkLimit(db,req,'open',data.id);
    const row=await db.prepare('SELECT salt,verifier,id,topic,title,author,contact,message,created_at,reply,replied_at FROM portfolio_inquiries WHERE id=?')
      .bind(data.id).first<{salt:string;verifier:string;id:number;title:string}>();
    if(!row||!await matches(row.salt,data.proof,row.verifier))throw new HttpError(403,'비밀번호가 맞지 않거나 삭제된 문의입니다.');
    const {salt,verifier,...item}=row;
    return json(item);
  }catch(e){return errorResponse(e);}
}
