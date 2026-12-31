import {z} from 'zod';
import {inquiryDb,listInquiries,requestData} from '@/lib/inquiries';
import {adminIdentity,checkWriteRequest,errorResponse,HttpError,json} from '@/lib/server';

export const dynamic='force-dynamic';
const key={id:z.number().int().positive().safe(),version:z.number().int().positive().safe()};
const input=z.discriminatedUnion('action',[
  z.object({...key,action:z.literal('reply'),reply:z.string().trim().min(1).max(3000)}).strict(),
  z.object({...key,action:z.literal('delete')}).strict(),
]);
export async function GET(req:Request){
  try{await adminIdentity();return json(await listInquiries(req,true));}catch(e){return errorResponse(e);}
}
export async function POST(req:Request){
  try{
    checkWriteRequest(req);await adminIdentity();
    const parsed=input.safeParse(await requestData(req));
    if(!parsed.success)throw new HttpError(400,'문의 번호와 답변을 확인해 주세요.');
    const db=await inquiryDb(),data=parsed.data;
    const stmt=data.action==='reply'
      ?db.prepare('UPDATE portfolio_inquiries SET reply=?,replied_at=?,version=version+1 WHERE id=? AND version=?')
          .bind(data.reply,new Date().toISOString(),data.id,data.version)
      :db.prepare('DELETE FROM portfolio_inquiries WHERE id=? AND version=?').bind(data.id,data.version);
    if((await stmt.run()).meta.changes!==1)throw new HttpError(409,'다른 창에서 변경된 문의입니다. 목록을 다시 불러와 주세요.');
    return json({ok:true});
  }catch(e){return errorResponse(e);}
}
