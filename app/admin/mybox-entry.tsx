'use client';
import {useEffect} from 'react';
import {myboxVideo} from '@/lib/domain';

const storageKey='hk-mybox-entry';
export function takeEntry(beforeLogin=false){
  const fragment=location.hash.slice(1);
  try{
    if(fragment.startsWith('mybox=')){
      const data=new URLSearchParams(fragment);
      const title=(data.get('title')||'').slice(0,120);
      const query=new URLSearchParams({shareKey:data.get('shareKey')||'',resourceKey:data.get('resourceKey')||'',sortKey:'create',orderKey:'desc'});
      const url='https://mybox.naver.com/share/list/viewer/'+encodeURIComponent(data.get('mybox')||'')+'?'+query;
      if(!myboxVideo(url)||url.length>1000)return '';
      if(beforeLogin)sessionStorage.setItem(storageKey,JSON.stringify({url,title,at:Date.now()}));
      history.replaceState(history.state,'',location.pathname+location.search);
      return {url,title};
    }
    if(!beforeLogin){
      const saved=JSON.parse(sessionStorage.getItem(storageKey)||'null');
      sessionStorage.removeItem(storageKey);
      if(saved&&Date.now()-saved.at<900000&&myboxVideo(saved.url))return {url:String(saved.url),title:String(saved.title||'').slice(0,120)};
    }
  }catch{}
  return '';
}
export default function MyboxEntry(){
  useEffect(()=>{takeEntry(true);},[]);
  return null;
}
