import type {MyboxCatalog} from './mybox.ts';

export function sourceId(viewer:string,catalog:MyboxCatalog){
  try{
    const url=new URL(viewer);
    if(url.origin!=='https://mybox.naver.com'||url.searchParams.get('shareKey')!==catalog.share)return null;
    const match=url.pathname.match(/^\/share\/list\/viewer\/([\w=-]+)\/?$/);
    if(!match)return null;
    const [owner,id,kind,group]=atob(match[1]).split('|');
    if(owner!==catalog.owner||group!==catalog.group||kind!=='F'||!/^\d+$/.test(id)||!catalog.list[id])return null;
    const parent=url.searchParams.get('resourceKey');
    if(parent&&atob(parent)!==[owner,catalog.list[id],'D',group].join('|'))return null;
    return btoa([owner,id,'F','0'].join('|'));
  }catch{return null;}
}

export function validResource(value:unknown):value is string{
  return typeof value==='string'&&/^[A-Za-z0-9_+=/-]{1,512}$/.test(value);
}

export async function downloadSource(id:string,token:string,request:typeof fetch=fetch,range?:string,playback=false){
  const meta=await request('https://open-api.mybox.naver.com/v1/drive/files/'+encodeURIComponent(id)+'/download',{
    headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(20000)
  });
  if(!meta.ok)throw Error(String(meta.status));
  const data=await meta.json() as {downloadUrl?:string};
  const target=new URL(data.downloadUrl||'');
  if(target.protocol!=='https:'||target.port||target.username||target.password||
     !/\.(naver\.com|naver\.net|navercloud\.com|pstatic\.net)$/.test(target.hostname))throw Error('storage');
  // One-use storage links must never receive the personal access token.
  const file=await request(target.href,{redirect:'manual',headers:range?{Range:range}:undefined});
  if(!file.ok||!file.body||!/^((video\/[^;]+)|(application\/octet-stream))($|;)/i.test(file.headers.get('content-type')||'application/octet-stream')){
    await file.body?.cancel();throw Error('storage');
  }
  const headers=new Headers({'Content-Type':'application/octet-stream','Cache-Control':'private, no-store',
    'Content-Disposition':'attachment; filename="source.mp4"','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
  const size=file.headers.get('content-length');
  if(size&&!file.headers.has('content-encoding'))headers.set('Content-Length',size);
  if(playback){
    const partial=file.status===206;
    const bounds=file.headers.get('content-range')||'';
    if((partial&&(!range||!/^bytes \d+-\d+\/(\d+|\*)$/.test(bounds)))||(!partial&&file.status!==200)){
      await file.body.cancel();throw Error('range');
    }
    const mime=file.headers.get('content-type')?.split(';')[0].toLowerCase()||'';
    headers.set('Content-Type',/^video\/(mp4|webm|ogg|quicktime|x-m4v)$/.test(mime)?mime:'video/mp4');
    headers.delete('Content-Disposition');
    headers.set('Accept-Ranges',partial||file.headers.get('accept-ranges')==='bytes'?'bytes':'none');
    if(partial)headers.set('Content-Range',bounds);
    return new Response(file.body,{headers,status:file.status});
  }
  if(range){
    if(file.status!==206||!file.headers.has('content-range')){await file.body.cancel();throw Error('range');}
    headers.set('Content-Range',file.headers.get('content-range')!);
    headers.set('Accept-Ranges','bytes');
    headers.set('Content-Type',file.headers.get('content-type')?.startsWith('video/')?file.headers.get('content-type')!:'video/mp4');
    headers.delete('Content-Disposition');
  }
  return new Response(file.body,{headers,status:range?206:200});
}
