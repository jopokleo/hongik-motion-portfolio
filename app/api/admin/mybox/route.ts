import {adminIdentity,boundedBody,checkWriteRequest,errorResponse,HttpError,json,mediaDb} from '@/lib/server';
import {myboxVideo,videoAddressLimit,cleanVideoAddress} from '@/lib/domain';
import {loadCatalog,unlockCatalog} from '@/lib/mybox-server';
export const dynamic='force-dynamic';

export async function POST(request:Request){
  try {
    checkWriteRequest(request);
    await adminIdentity();
    const db=mediaDb();
    const existing=await loadCatalog(db);
    if(existing)return json({catalog:existing});
    const url=cleanVideoAddress(new TextDecoder().decode(await boundedBody(request,videoAddressLimit*4)));
    if(!myboxVideo(url))return json({error:'공유 목록 미연결 · 처음 한 번만 공유 영상 주소로 연결하세요.'},400);
    const share=new URL(url).searchParams.get('shareKey')!;
    try{
      if((await unlockCatalog(share)).share!==share)throw Error();
    }catch{
      throw new HttpError(400,'기존 포트폴리오 공유 폴더의 영상 주소를 사용해 주세요.');
    }
    await db.prepare('CREATE TABLE IF NOT EXISTS mybox_catalog (id INTEGER PRIMARY KEY CHECK(id=1),share TEXT NOT NULL)').run();
    await db.prepare('INSERT OR IGNORE INTO mybox_catalog(id,share) VALUES(1,?)').bind(share).run();
    const catalog=await loadCatalog(db);
    if(!catalog)throw new HttpError(503,'목록을 저장하지 못했습니다. 공유 영상으로 초안은 만들 수 있습니다.');
    return json({catalog});
  }catch(error){return errorResponse(error);}
}
