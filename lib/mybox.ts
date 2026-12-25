export type MyboxCatalog={owner:string;group:string;share:string;list:Record<string,string>};

export function isPersonal(value:string){
  try {
    const u=new URL(value);
    return u.origin==='https://mybox.naver.com' && !u.username && !u.password && /^\/main\/web\/my\/viewer\/?$/.test(u.pathname);
  } catch {return false;}
}

export function sharedVideo(value:string,catalog:MyboxCatalog|null){
  if(!catalog||!isPersonal(value))return '';
  try{
    const params=new URL(value).searchParams;
    const decode=(name:string)=>atob(params.get(name)||'').split('|');
    const [owner,file,type]=decode('fileResourceKey');
    const [parent,folder,kind]=decode('resourceKey');
    const id=params.get('fileId')?.split(':')[0];
    if(owner!==catalog.owner||parent!==owner||type!=='F'||kind!=='D'||!/^\d+$/.test(file)||
      !/^\d+$/.test(folder)||catalog.list[file]!==folder||(id!==undefined&&id!==file))return '';
    const key=(n:string,t:string)=>btoa([owner,n,t,catalog.group].join('|'));
    const url=new URL('https://mybox.naver.com/share/list/viewer/'+key(file,'F'));
    url.search=new URLSearchParams({shareKey:catalog.share,resourceKey:key(folder,'D'),sortKey:'create',orderKey:'desc'}).toString();
    return url.href;
  } catch {return '';}
}
