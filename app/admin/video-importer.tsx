'use client';
import {sendPhoto,preparePhoto} from './upload-client';
import {uploadThumbnail} from './thumbnail';
import {useEffect,useRef,useState} from 'react';
import {Film,Link2,Upload,ScanLine,Check,ArrowRight,Loader2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {Label} from '@/components/ui/label';
import {Progress} from '@/components/ui/progress';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import {extractFrames,capture,timeLabel,type Frame} from '@/lib/video-frames';
import MyboxPicker from './mybox-picker';
import {readOriginal} from './mybox-frames';
import {sharedVideo,isPersonal,type MyboxCatalog} from '@/lib/mybox';
import {youtubeId,myboxVideo,cleanVideoAddress,videoAddressLimit,type Category,type Project} from '@/lib/domain';
type Props={
  remember:(src:string,file:Blob)=>void;storageKey:string;categories:Category[];
  onImport:(p:Project,original:string)=>void;onBusy:(v:boolean)=>void;
  catalog:MyboxCatalog|null;entry:{title:string;url:string}|null;onConnect:(url:string)=>Promise<void>;
  sourceConfigured:boolean;openSettings:()=>void;
};
export default function VideoImporter({categories,onImport,onBusy,remember,storageKey,catalog,entry,onConnect,sourceConfigured,openSettings}:Props){
 const [url,setUrl]=useState(''),[title,setTitle]=useState(''),[notes,setNotes]=useState(''),[summary,setSummary]=useState(''),[category,setCategory]=useState('');
 const [file,setFile]=useState<File|null>(null),[source,setSource]=useState(''),[frames,setFrames]=useState<Frame[]>([]),[cover,setCover]=useState(0),[target,setTarget]=useState(0),[busy,setBusy]=useState(''),[progress,setProgress]=useState(0),[error,setError]=useState('');
 const shared=sharedVideo(url,catalog)||(myboxVideo(url)?url:'');
 const yt=youtubeId(url);
 const [auto,setAuto]=useState(true);
 const [notice,setNotice]=useState('');
 const [picked,setPicked]=useState<{id:string;name:string}|null>(null);
 const canCapture=!!picked||!!file||!!(shared&&sourceConfigured);
 const issue=url.length>videoAddressLimit?'영상 주소는 8,192자까지 입력할 수 있습니다.':!url||shared||yt?'':isPersonal(url)?(catalog?'공유 목록에 없는 영상입니다. 공유 폴더에서 영상 재생 주소를 복사하세요.':'처음 한 번은 공유 폴더에서 영상 재생 주소를 넣고 링크 확인을 눌러 주세요.'):'유튜브 링크나 MYBOX 개별 영상 주소를 입력하세요. 폴더 주소는 사용할 수 없습니다.';
 const [optimize,setOptimize]=useState(false);
 const [retry,setRetry]=useState(false);
 const [hydrated,setHydrated]=useState(false);
 useEffect(()=>{
   try{
     const raw=sessionStorage.getItem(storageKey);
     if(raw){
       const text=JSON.parse(raw);
       setTitle(text.title);setUrl(text.url);setNotes(text.notes);setSummary(text.summary);
       if(categories.some(c=>c.id===text.category))setCategory(text.category);
     }
   }catch{}finally{setHydrated(true);}
 },[]);
 useEffect(()=>{
   if(!hydrated)return;
   try{
     if(url||title||notes||summary)sessionStorage.setItem(storageKey,JSON.stringify({title,url:isPersonal(url)?shared:url,notes,summary,category}));
     else sessionStorage.removeItem(storageKey);
   }catch{}
 },[hydrated,title,url,category,notes,summary,storageKey]);
 useEffect(()=>{if(entry){setUrl(entry.url);setTitle(entry.title);setError('');setNotice('');}},[entry]);
 const video=useRef<HTMLVideoElement>(null),controller=useRef<AbortController|null>(null),currentFrames=useRef<Frame[]>([]),mounted=useRef(true);
 useEffect(()=>{onBusy(!!busy);return()=>onBusy(false);},[busy,onBusy]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort();currentFrames.current.forEach(f=>URL.revokeObjectURL(f.url));};},[]);
 useEffect(()=>{if(!file){setSource('');return;}const src=URL.createObjectURL(file);setSource(src);return()=>URL.revokeObjectURL(src);},[file]);
 function replaceFrames(next:Frame[]){setRetry(false);currentFrames.current.forEach(f=>{if(!next.includes(f))URL.revokeObjectURL(f.url);});currentFrames.current=next;setFrames(next);setTarget(t=>Math.min(t,Math.max(0,next.length-1)));}
 async function chooseImages(files:FileList|null,replaceOne=false){
  if(!files?.length)return;setError('');setProgress(0);
  const selected=Array.from(files);if((replaceOne&&selected.length!==1)||(!replaceOne&&frames.length+selected.length>6)){setError('스크린샷은 최대 6장까지 가능합니다. 기존 사진을 삭제하거나 교체해 주세요.');return;}
  setBusy('이미지 확인 중');const added:Frame[]=[];
  try{for(const original of selected){const image=await preparePhoto(original,optimize);if(!['image/jpeg','image/png','image/webp'].includes(image.type))throw new Error('JPG, PNG, WebP 이미지를 선택해 주세요.');if(image.size>8*1024*1024)throw new Error(`${image.name}: 한 장당 8MB 이하로 선택해 주세요.`);const bitmap=await createImageBitmap(image);bitmap.close();added.push({blob:image,url:URL.createObjectURL(image),time:null,name:image.name});}
   if(!mounted.current){added.forEach(f=>URL.revokeObjectURL(f.url));return;}
   replaceFrames(replaceOne?frames.map((f,i)=>i===target?added[0]:f):[...frames,...added]);
  }catch(e){added.forEach(f=>URL.revokeObjectURL(f.url));setError('사진 준비 실패 · '+(e instanceof Error?e.message:'이미지를 읽을 수 없습니다.'));}finally{if(mounted.current)setBusy('');}
 }
 function removeImage(){replaceFrames(frames.filter((_,i)=>i!==target));setCover(c=>c===target?0:c>target?c-1:c);setError('');}
 async function info(){
   setError('');setNotice('');
   if(issue){setError(issue);return;}
   setBusy('영상 정보 확인 중');
   try{
     if(shared){
       await onConnect(shared);
       setNotice('MYBOX 공유 영상 주소입니다. 아래 링크로 실제 재생을 확인하세요.');
     }else if(yt){
       const res=await fetch('/api/admin/youtube?url='+encodeURIComponent('https://www.youtube.com/watch?v='+yt));
       const data=await res.json() as {error?:string;title:string};
       if(!res.ok)throw new Error(data.error);
       setTitle(data.title.slice(0,120));setNotice('유튜브 제목을 불러왔습니다.');
     }
   }catch(e){setError((e as Error).message);}finally{setBusy('');}
 }
 function pick(id:string,name:string,link:string){
   if((file||url||title||frames.length||notes||summary||picked)&&!window.confirm('현재 입력한 내용과 사진을 지우고 선택한 영상으로 바꿀까요?'))return false;
   setPicked({id,name});setFile(null);replaceFrames([]);setCover(0);setTarget(0);
   setNotes('');setSummary('');setTitle(name.replace(/\.[^.]+$/,'').slice(0,120));setUrl(link);setAuto(true);
   setNotice(link?'방문자용 공유 주소를 연결했습니다. 재생을 확인해 주세요.':'공유 목록에 없는 원본입니다. 사진과 제목만 등록하거나 방문자용 링크를 추가하세요.');
   void extract(id);
   return true;
 }
 async function extract(selectedId=''){
   if(!selectedId&&!canCapture)return;
   setBusy('대표 장면 찾는 중');setProgress(0);setError('');
   const c=new AbortController();controller.current=c;
   try{
     const original=(!selectedId&&file)||await readOriginal(selectedId?'':shared,c.signal,setBusy,selectedId||picked?.id);
     c.signal.throwIfAborted();
     if((selectedId||picked)&&mounted.current)setFile(original);
     setBusy('대표 장면 찾는 중');
     const result=await extractFrames(original,setProgress,c.signal);
     c.signal.throwIfAborted();
     if(!mounted.current){result.forEach(f=>URL.revokeObjectURL(f.url));return;}
     const best=result.reduce((best,f,i)=>(f.score||0)>(result[best].score||0)?i:best,0);
     replaceFrames(result);setCover(best);setTarget(best);
     return {result,best};
   }catch(e){
     setAuto(false);
     setError((c.signal.aborted?'추출을 취소했습니다.':(e as Error).message)+' 사진 없이 추가하려면 다시 작품 목록에 추가를 누르세요.');
   }finally{controller.current=null;if(mounted.current)setBusy('');}
 }
 async function replace(){if(!video.current)return;setBusy('장면 교체 중');setError('');try{video.current.pause();const f=await capture(video.current);replaceFrames(frames.map((old,i)=>i===target?f:old));}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 async function add(){
   setError('');
   if(issue){setError(issue);return;}
   let pictures=frames,main=cover;
   if(!frames.length&&canCapture&&auto){
     const generated=await extract();
     if(!generated)return;
     pictures=generated.result;main=generated.best;
   }
   setBusy('스크린샷 저장 중');setProgress(0);
   const images=[];
   try{
     for(const [i,f] of pictures.entries()){
       const name=f.name||title.slice(0,70)+'-'+(i+1)+(f.blob.type==='image/webp'?'.webp':'.jpg');
       const src=await sendPhoto(f.blob,name,percent=>{
         setBusy('장면 '+(i+1)+' / '+pictures.length+' · '+percent+' · 전체');
         setProgress(Math.round((i+parseInt(percent)/100)/pictures.length*100));
       });
       remember(src,f.blob);
       images.push({src,alt:title+' — 장면 '+(i+1),caption:f.time===null?'':timeLabel(f.time)});
     }
     setBusy('대표 이미지 준비 중');setProgress(0);
     const selected=pictures[main]?main:0;
     const thumbnail=pictures.length?await uploadThumbnail(pictures[selected].blob):undefined;
     onImport({id:'work-'+crypto.randomUUID(),title:title.trim(),subtitle:'',categories:categories.some(c=>c.id===category)?[category]:[],year:String(new Date().getFullYear()),order:0,featured:false,sample:false,published:false,cover:images[selected]?.src||'',thumbnail,coverAlt:images[selected]?.alt||'',youtubeUrl:shared||(yt?'https://www.youtube.com/watch?v='+yt:''),summary,overview:notes,roles:[],tools:[],process:[],images},url);
     try{sessionStorage.removeItem(storageKey);}catch{}
   }catch(e){
     setRetry(true);
     setError('장면 '+(images.length+1)+' 저장 실패 · '+(e as Error).message+' 완료한 사진은 이 화면에서 다시 보내지 않습니다.');
   }finally{setBusy('');}
 }
 const disabled=!!busy;
 return <section className="video-studio"><div className="studio-heading"><div><p className="admin-eyebrow">VIDEO TO PORTFOLIO</p><h2>영상 한 편, 여섯 개의 순간.</h2><p>링크에 원본 영상 또는 저장된 스크린샷을 더해 작품을 정리하세요.</p></div><span className="studio-count"><strong>{String(frames.length).padStart(2,'0')}</strong> / 06 FRAMES</span></div>
 <div className="studio-layout"><div className="admin-panel studio-input"><div className="studio-step"><span>01</span><h3>영상 가져오기</h3></div>
 {sourceConfigured?<MyboxPicker pick={pick} catalog={catalog} disabled={disabled}/>:<Button type="button" className="mb-4" variant="outline" onClick={openSettings} disabled={disabled}>MYBOX 연결 설정</Button>}
 {picked&&<div className="mb-4 text-sm break-all text-sky-200"><p>{picked.name}</p><p role="status">{busy||error||(frames.length?frames.length+'장 준비 완료 · 대표 이미지를 확인하세요.':'장면을 다시 추출할 수 있습니다.')}</p>{busy&&controller.current&&<Button variant="ghost" onClick={()=>controller.current?.abort()}>추출 취소</Button>}</div>}
 <Label htmlFor="import-url">영상 링크 · YouTube / 네이버 MYBOX</Label>
 <Textarea id="import-url" value={url} disabled={disabled} rows={4} wrap="soft" inputMode="url" spellCheck={false}
   style={{display:'block',minHeight:'7rem',maxHeight:'45vh',width:'100%',resize:'vertical',wordBreak:'break-all',overflowWrap:'anywhere',marginTop:8}}
   placeholder="유튜브 또는 MYBOX 영상 주소를 붙여 넣으세요" onChange={e=>{setUrl(cleanVideoAddress(e.target.value));setNotice('');setError('');}}/>
 <div className="flex flex-wrap items-center justify-between gap-2 my-3">
   <small>{url.length.toLocaleString('ko-KR')} / 8,192자</small>
   <Button variant="outline" disabled={disabled||!url} onClick={info}><Link2 size={16}/>{shared?'링크 확인':'정보 확인'}</Button>
 </div>
 {issue&&<p role="alert" className="studio-note">{issue}</p>}
 {notice&&<p role="status" className="studio-note">{notice}</p>}
 {shared&&<div className="grid gap-2 mb-4 text-sm">
   <a className="underline" href={shared} target="_blank" rel="noopener noreferrer">방문자용 공유 영상 확인 ↗</a>
   {isPersonal(url)&&<a className="underline" href={url} target="_blank" rel="noopener noreferrer">내 MYBOX에서 원본 확인 ↗</a>}
   <p className="studio-note">MYBOX는 새 창에서 재생됩니다. 공유 폴더의 다른 파일도 보일 수 있습니다.</p>
   <div><Button type="button" size="sm" variant="outline" disabled={disabled} onClick={openSettings}>{sourceConfigured?'MYBOX 연결 관리':'MYBOX 연결 설정'}</Button></div>
 </div>}
 <label className={`studio-drop ${disabled?'is-disabled':''}`} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(disabled)return;const f=e.dataTransfer.files[0];if(f&&!disabled){setPicked(null);if(file&&file!==f){replaceFrames(frames.filter(x=>x.time===null));setCover(0);}setFile(f);setError('');}}}><Upload/><strong>{file?(picked?.name||file.name):'MP4 파일을 놓거나 선택하세요'}</strong><span>원본은 기기에서 처리하고, 선택한 사진만 저장합니다.</span><input aria-label="원본 MP4 선택" type="file" accept="video/mp4,video/webm,video/quicktime" disabled={disabled} onChange={e=>{const f=e.target.files?.[0];if(f&&!disabled){setPicked(null);if(file&&file!==f){replaceFrames(frames.filter(x=>x.time===null));setCover(0);}setFile(f);setError('');}}}/></label>
 <p className="studio-note">링크만으로도 등록할 수 있습니다. 장면을 추출하려면 MP4를 선택하거나 MYBOX 원본 불러오기를 설정하세요.</p>
 {source?<video ref={video} src={source} controls playsInline preload="metadata" className="studio-video"/>:<div className="studio-no-video"><Film/><span>원본 영상 미리보기</span></div>}
 <Button className="studio-extract" disabled={disabled||!canCapture} onClick={()=>void extract()}><ScanLine size={18}/>{frames.length?'기존 사진을 6장으로 다시 추출':'대표 장면 6장 추출'}</Button><p className="studio-note">영상은 기기에서 처리합니다. 캡처는 최대 1920×1080 WebP로 저장합니다. 비슷한 장면이 남으면 직접 교체할 수 있습니다.</p>
 </div><div className="studio-results"><div className="admin-panel"><div className="studio-step"><span>02</span><h3>하이라이트 선택</h3></div><p className="studio-note">사진은 선택 사항입니다. 최대 6장까지 등록할 수 있습니다.</p><fieldset disabled={disabled}><label className="photo-choice"><input type="checkbox" checked={optimize} onChange={e=>setOptimize(e.target.checked)}/> 직접 선택할 사진도 WebP 최적화 (긴 변 최대 1920px)</label><label className="upload-button"><Upload size={16}/>기기에서 스크린샷 선택<input aria-label="기기에서 스크린샷 선택" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={disabled||frames.length>=6} onChange={e=>{void chooseImages(e.target.files);e.target.value='';}}/></label><p className="studio-note">JPG · PNG · WebP / 한 장당 8MB 이하. 자동 추출 사진과 함께 사용할 수 있습니다.{frames.length>=6?' 6장이 선택되어 있습니다. 아래에서 사진을 교체하거나 삭제하세요.':''}</p></fieldset><div className="studio-frames">{Array.from({length:6},(_,i)=>frames[i]?<button type="button" disabled={disabled} className={`studio-frame ${cover===i?'is-cover':''}`} key={i} onClick={()=>{setCover(i);setTarget(i);}} aria-label={`장면 ${i+1} 대표 이미지로 선택`} aria-pressed={cover===i}><img src={frames[i].url} alt={`추출 장면 ${i+1}`}/><span>{frames[i].time===null?'직접 선택':timeLabel(frames[i].time!)}</span>{cover===i&&<b><Check size={13}/>대표</b>}</button>:<div className="studio-frame empty" key={i}><span>{String(i+1).padStart(2,'0')}</span><Film size={22}/></div>)}</div>
 {frames.length>0&&<div className="studio-replace"><Select value={String(target)} onValueChange={v=>setTarget(Number(v))} disabled={disabled}><SelectTrigger aria-label="교체할 장면"><SelectValue/></SelectTrigger><SelectContent>{frames.map((_,i)=><SelectItem key={i} value={String(i)}>장면 {i+1}</SelectItem>)}</SelectContent></Select><Button variant="outline" disabled={disabled||!source} onClick={replace}>미리보기의 현재 장면으로 교체</Button><label className="upload-button"><Upload size={15}/>기기 이미지로 교체<input aria-label="선택한 장면을 기기 이미지로 교체" type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} onChange={e=>{void chooseImages(e.target.files,true);e.target.value='';}}/></label><Button variant="ghost" disabled={disabled} onClick={removeImage}>선택한 장면 삭제</Button></div>}</div>
 <div className="admin-panel"><div className="studio-step"><span>03</span><h3>영상 소개 정리</h3></div><div className="admin-field"><Label htmlFor="import-title">영상 제목</Label><Input id="import-title" maxLength={120} disabled={disabled} value={title} onChange={e=>setTitle(e.target.value)} placeholder="영상 제목을 입력하세요"/></div><div className="admin-field"><Label>카테고리</Label><Select value={category||'_none'} onValueChange={v=>setCategory(v==='_none'?'':v||'')} disabled={disabled}><SelectTrigger aria-label="영상 카테고리"><SelectValue placeholder="카테고리 선택"/></SelectTrigger><SelectContent><SelectItem value="_none">선택 안 함</SelectItem>{categories.map(c=><SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}</SelectContent></Select></div><div className="admin-field"><Label htmlFor="import-notes">영상 설명 · 작업 내용</Label><Textarea id="import-notes" value={notes} maxLength={20000} disabled={disabled} onChange={e=>setNotes(e.target.value)} placeholder="어떤 영상인지, 담당한 작업과 특징을 적어 주세요." rows={3}/></div><Button variant="outline" className="studio-summary-button" disabled={disabled||!notes.trim()} onClick={()=>setSummary(notes.trim().split(/\n+/).map(s=>s.trim()).filter(Boolean).join(' ').slice(0,300))}>입력한 설명을 짧은 소개로 정리</Button><p className="studio-note">입력 내용을 최대 300자로 정리합니다. 영상 내용의 AI 분석 기능은 아직 연결되지 않았습니다.</p><div className="admin-field"><Label htmlFor="import-summary">짧은 소개</Label><Textarea id="import-summary" rows={3} maxLength={2000} disabled={disabled} value={summary} onChange={e=>setSummary(e.target.value)} placeholder="갤러리에 표시할 소개를 작성하세요."/></div></div>
 </div></div>
 <div className="studio-bottom">{error&&<p className="admin-error" role="alert">{error}</p>}{busy&&<div aria-live="polite"><p><Loader2 size={16} className="animate-spin"/>{busy} {progress>0?`${progress}%`:''}</p><Progress value={progress}/>{controller.current&&<Button variant="ghost" onClick={()=>controller.current?.abort()}>취소</Button>}</div>}{canCapture&&!frames.length&&<label className="photo-choice"><input type="checkbox" checked={auto} disabled={disabled} onChange={e=>setAuto(e.target.checked)}/>등록할 때 장면 6장과 대표 이미지 자동 선택</label>}<div className="studio-submit"><p>링크, 사진, 제목, 분류 없이도 추가할 수 있습니다. 공개 설정을 켜고 저장하면 홈페이지에 반영됩니다.</p><Button disabled={disabled} onClick={add}>{retry?'중단된 장면부터 다시 시도':'작품 목록에 추가'}<ArrowRight size={16}/></Button></div></div>
 </section>;
}
