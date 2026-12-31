'use client';
import {replacePhoto} from '@/lib/project-photos';
import MyboxSettings from './mybox-settings';
import WorkPhotos from './work-photos';
import {takeEntry} from './mybox-entry';
import {isPersonal,sharedVideo,type MyboxCatalog} from '@/lib/mybox';
import {uploadThumbnail} from './thumbnail';
import {preparePhoto,sendPhoto,responseData} from './upload-client';
import {useRef,useEffect,useState,type ReactNode} from 'react';
import {Plus,ArrowUp,ArrowDown,ArrowUpRight,Trash2,Save,ImagePlus,Loader2,ChevronLeft} from 'lucide-react';
import {Tabs,TabsContent,TabsList,TabsTrigger} from '@/components/ui/tabs';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {Label} from '@/components/ui/label';
import {Checkbox} from '@/components/ui/checkbox';
import {Switch} from '@/components/ui/switch';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import {AlertDialog,AlertDialogContent,AlertDialogTitle,AlertDialogDescription,AlertDialogFooter,AlertDialogCancel,AlertDialogAction} from '@/components/ui/alert-dialog';
import {Toaster} from '@/components/ui/sonner';
import {toast} from 'sonner';
import {cleanVideoAddress,videoAddressLimit,myboxVideo,portfolioSchema,type Portfolio,type Project,type Profile} from '@/lib/domain';

import MigrationBackup from './migration-backup';
import StorageManager from './storage-manager';
import InquiryInbox from './inquiry-inbox';
import ThemeEditor from './theme-editor';
import {planMediaChange,fileSize,type MediaUsage} from '@/lib/media-references';
import {makeDrafts,type BatchProps,type Candidate} from '@/lib/mybox-batch';
import {generateDrafts,SaveError} from './generate-drafts';
import AnalysisReview from './analysis-review';
import WorkList from './work-list';
import {allWorks,matchesQuery,workView,removeWorks,restoreWorks,type RemovedWorks} from '@/lib/work-groups';
import {sampleVideo} from './mybox-sample';
import {addHighlights} from './highlights';
import VideoImporter from './video-importer';
import {workDescription,newWorkVisibility} from '@/lib/domain';
import PreviousContent from './previous-content';

function VideoAddress({id,value,placeholder,onValue}:{id:string;value:string;placeholder:string;onValue:(value:string)=>void}){
  const tooLong=value.length>videoAddressLimit;
  return <>
    <Textarea id={id} value={value} rows={5} wrap="soft" spellCheck={false} autoCapitalize="none"
      autoComplete="off" inputMode="url" placeholder={placeholder} aria-describedby={id+'-length'}
      aria-invalid={tooLong} onChange={e=>onValue(cleanVideoAddress(e.currentTarget.value))}
      style={{display:'block',width:'100%',boxSizing:'border-box',minHeight:'9rem',maxHeight:'55vh',
        resize:'vertical',whiteSpace:'pre-wrap',wordBreak:'break-all',overflowWrap:'anywhere',overflowX:'hidden'}}/>
    <p className="field-hint" id={id+'-length'} style={{textAlign:'right',color:tooLong?'#ffb3aa':undefined}}>
      {tooLong?'길이 초과 · 주소를 줄여 주세요. ':''}{value.length.toLocaleString('ko-KR')} / 8,192자
    </p>
  </>;
}

// Render the same Korean time during SSR and hydration, regardless of system locale.
function savedTime(value:string){
  const time=Date.parse(value);
  if(!Number.isFinite(time))return '시간 정보 없음';
  return new Date(time+9*60*60*1000).toISOString().slice(0,19).replace('T',' ')+' (한국 시간)';
}
type Snapshot={data:Portfolio;revision:number;updatedAt:string|null;removedMedia?:MediaUsage};
type Confirm={title:string;body:string;label?:string;action:()=>void};
const remoteUrl=(path:string)=>path.startsWith('/media/')?'/api/admin'+path:path.startsWith('/')?path:`/${path}`;
function Field({label,id,children,hint}:{label:string;id?:string;children:ReactNode;hint?:string}){return <div className="admin-field"><Label htmlFor={id}>{label}</Label>{children}{hint&&<p className="field-hint">{hint}</p>}</div>;}
function Toggle({label,description,checked,onChange}:{label:string;description:string;checked:boolean;onChange:(v:boolean)=>void}){return <label className="toggle-row"><span><strong>{label}</strong><small>{description}</small></span><Switch checked={checked} onCheckedChange={onChange} aria-label={label}/></label>;}

export default function AdminEditor({initial,email,signOutUrl,sourceConfigured,catalog:initialCatalog}:{sourceConfigured:boolean;catalog:MyboxCatalog|null;initial:Snapshot;email:string;signOutUrl:string}){
  const [saved,setSaved]=useState(initial);const [draft,setDraft]=useState<Portfolio>(initial.data);
  const [tab,setTab]=useState('import');const [selected,setSelected]=useState<string|null>(initial.data.projects[0]?.id||null);
  const [saving,setSaving]=useState(false);const [uploading,setUploading]=useState(false);const [error,setError]=useState('');
  const [conflict,setConflict]=useState(false);const [confirm,setConfirm]=useState<Confirm|null>(null);
  const [newCategory,setNewCategory]=useState('');const [newParent,setNewParent]=useState('root');
  const [replying,setReplying]=useState(false),[replyDirty,setReplyDirty]=useState(false);
  const dirty=JSON.stringify(draft)!==JSON.stringify(saved.data);const busy=saving||uploading||replying;
  const [optimize,setOptimize]=useState(false);
  const [progress,setProgress]=useState('');
  type Batch={files:File[];kind:'cover'|'gallery';id:string;index:number;optimize:boolean;prepared?:File};
  const [pending,setPending]=useState<Batch|null>(null);
  const [deletions,setDeletions]=useState<RemovedWorks[]>([]);
  const [filter,setFilter]=useState(allWorks);
  const local=useRef(new Map<string,string>());
  function remember(src:string,file:Blob){
    if(local.current.has(src))return;
    local.current.set(src,URL.createObjectURL(file));
  }
  function listPreview(item:Project){
    const file=item.thumbnail||item.cover;
    const persisted=saved.data.projects.find(p=>p.id===item.id);
    if(local.current.has(item.cover))return imageUrl(item.cover);
    if(!item.thumbnail&&item.cover.startsWith('/media/')&&persisted?.published&&persisted.cover===item.cover)return item.cover+'?thumb=640';
    return imageUrl(file);
  }
  function imageUrl(path:string){return local.current.get(path)||remoteUrl(path);}
  useEffect(()=>{const urls=local.current;return()=>{urls.forEach(url=>URL.revokeObjectURL(url));urls.clear();};},[]);
  useEffect(()=>{
    const used=new Set([...draft.projects,...deletions.flat().map(row=>row.work)].flatMap(p=>[p.cover,...p.images.map(i=>i.src)]));
    local.current.forEach((url,key)=>{if(!used.has(key)){URL.revokeObjectURL(url);local.current.delete(key);}});
  },[draft,deletions]);
  const draftKey='hk-editor-v2:'+email;
  const [ready,setReady]=useState(false);
  const [restored,setRestored]=useState(false);
  useEffect(()=>{
    try{
      const raw=sessionStorage.getItem(draftKey);
      if(raw){
        const previous=JSON.parse(raw);
        if(previous.revision===initial.revision&&Array.isArray(previous.data?.projects)){
          if(Array.isArray(previous.deletions))setDeletions(previous.deletions);
          setDraft(previous.data);setSelected(previous.selected);setTab(previous.tab||'works');setRestored(true);
        }else sessionStorage.removeItem(draftKey);
      }
    }catch{}finally{setReady(true);}
  },[]);
  useEffect(()=>{
    if(!ready)return;
    try{
      if(dirty)sessionStorage.setItem(draftKey,JSON.stringify({data:draft,revision:saved.revision,selected,tab,deletions}));
      else sessionStorage.removeItem(draftKey);
    }catch{}
  },[ready,draft,dirty,selected,tab,draftKey,saved.revision,deletions]);
  const view=workView(draft,filter);
  const project=view.visible.find(p=>p.id===selected)||view.visible[0];
  function reviewDraft(id:string){setFilter({...allWorks,origin:'auto'});setSelected(id);setTab('works');}
  function askDelete(works:Project[],clear?:()=>void){
    if(busy||pending||!works.length)return;
    const ids=new Set(works.map(p=>p.id));
    const published=saved.data.projects.filter(p=>ids.has(p.id)&&p.published).length;
    const images=planMediaChange(saved.data.projects.filter(p=>ids.has(p.id)),draft.projects.filter(p=>!ids.has(p.id))).remove.length;
    const impact=images?'다른 작품에서 쓰지 않는 서버 이미지 최대 '+images+'개도 함께 삭제됩니다.':'함께 삭제될 서버 이미지는 없습니다.';
    const titles=works.slice(0,3).map(p=>p.title||'새 작품').join(', ')+(works.length>3?' 외 '+(works.length-3)+'개':'');
    setConfirm({title:'작품 '+works.length+'개를 삭제할까요?',label:'목록에서 삭제',
      body:titles+' · 현재 공개 중인 작품 '+published+'개가 포함됩니다. 저장하면 선택한 작품이 영구 삭제됩니다. '+impact+' 공유 사진과 MYBOX 원본은 유지됩니다. 저장 전까지만 되돌릴 수 있습니다.',
      action:()=>{
        const {next,removed}=removeWorks(draft,ids);
        setDeletions(history=>[...history,removed]);setDraft(next);clear?.();
        if(project&&ids.has(project.id))setSelected(view.visible.find(p=>!ids.has(p.id))?.id??null);
        toast.success(works.length+'개 삭제 예정 · 저장 전까지 되돌릴 수 있습니다.');
      }});
  }
  function undoDeletion(){
    const batch=deletions.at(-1);
    if(!batch||busy)return;
    if(draft.projects.length+batch.length>500){toast.error('복구하면 작품 수가 500개를 넘습니다. 새 작품 수를 줄여 주세요.');return;}
    setDraft(restoreWorks(draft,batch));setDeletions(deletions.slice(0,-1));
    setFilter(allWorks);setSelected(batch[0].work.id);setTab('works');toast.success(batch.length+'개 작품을 복구했습니다.');
  }
  async function saveFolder(data:Portfolio,revision:number){
    try{
      const res=await fetch('/api/admin/content',{method:'PUT',headers:{'Content-Type':'application/json','X-Portfolio-Editor':'1'},
        body:JSON.stringify({revision,data}),signal:AbortSignal.timeout(45000)});
      if(res.status===409){
        setConflict(true);
        throw Error('다른 창에서 수정했습니다. 최신 내용을 불러온 뒤 다시 시도하세요.');
      }
      const next=await responseData<Snapshot>(res);
      setSaved(next);setDraft(next.data);setDeletions([]);setRestored(false);
      return next;
    }catch(e){
      const message=e instanceof Error?e.message:'저장에 실패했습니다.';
      setError(message);throw new SaveError(message);
    }
  }
  async function addFolder(items:Candidate[]){
    if(dirty||busy||pending||conflict)throw Error('먼저 현재 변경 사항을 저장해 주세요.');
    const added=makeDrafts(draft.projects,items);
    if(!added.length)throw Error('모두 등록된 영상입니다.');
    setSaving(true);
    try{
      await saveFolder({...draft,projects:[...draft.projects,...added]},saved.revision);
      reviewDraft(added[0].id);
      toast.success(added.length+'개를 비공개 초안으로 저장했습니다.');
    }finally{setSaving(false);}
  }
  const writeDrafts:BatchProps['writeDrafts']=async(items,signal,report,photos)=>{
    if(dirty||busy||pending||conflict)throw Error('먼저 현재 변경 사항을 저장해 주세요.');
    setError('');setUploading(true);setProgress('MYBOX 비공개 초안 작성 중…');
    try{await generateDrafts(saved,items,signal,report,saveFolder,photos);}
    finally{setUploading(false);setProgress('');}
  };
  const captureTask=useRef<AbortController|null>(null);
  useEffect(()=>()=>captureTask.current?.abort(),[]);
  async function fillImages(works:Project[]){
    if(busy||pending)return;
    const c=new AbortController();captureTask.current=c;
    setUploading(true);setError('');
    const failures:string[]=[];
    let completed=0;
    try{
      for(const [i,work] of works.entries()){
        if(!work.myboxResource||work.images.length>=6)continue;
        const report=(stage:string)=>setProgress('작품 '+(i+1)+' / '+works.length+' · '+stage);
        try{
          const sample=await sampleVideo(work.myboxResource,c.signal,n=>report('장면 분석 '+n+' / 6'),true);
          if(sample.photoError)throw Error(sample.photoError);
          const result=await addHighlights(work,sample.stills,c.signal,report);
          if(result.images.length>work.images.length)updateProject(work.id,result);
          if(result.images.length<6)failures.push((work.title||'새 작품')+' · 구분되는 장면이 부족해 '+result.images.length+'장만 채웠습니다.');
          else completed++;
        }catch(e){
          if(c.signal.aborted)break;
          failures.push((work.title||'새 작품')+' · '+(e as Error).message);
        }
      }
      if(failures.length)setError(failures.slice(0,3).join(' / ')+(failures.length>3?' 외 '+(failures.length-3)+'개':''));
      toast.info((c.signal.aborted?'추출 중단 · ':'')+completed+'개 작품 완료'+(failures.length?' · 확인 필요 '+failures.length+'개':'')+' · 변경 내용을 저장해 주세요.');
    }finally{captureTask.current=null;setUploading(false);setProgress('');}
  }
  function askPhotos(works:Project[],clear:()=>void){
    const n=works.reduce((sum,p)=>sum+6-p.images.length,0);
    setConfirm({title:'비공개 초안 '+works.length+'개의 사진을 채울까요?',label:'사진 추출',
      body:'내 PC에서 장면을 골라 최대 '+n+'장을 사이트에 업로드합니다. 기존 사진과 글은 유지하고 대표 이미지가 없으면 한 장을 지정합니다. 결과를 확인한 뒤 변경 내용을 저장해 주세요.',
      action:()=>{clear();void fillImages(works);}});
  }
  useEffect(()=>{const fn=(event:BeforeUnloadEvent)=>{if(dirty||uploading||replyDirty||replying){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',fn);return()=>window.removeEventListener('beforeunload',fn);},[dirty,uploading,replyDirty,replying]);
  function updateProject(id:string,update:Partial<Project>|((p:Project)=>Project)){setDraft(prev=>({...prev,projects:prev.projects.map(p=>p.id===id?(typeof update==='function'?update(p):{...p,...update}):p)}));}
  function updateProfile(update:Partial<Profile>){setDraft(prev=>({...prev,profile:{...prev.profile,...update}}));}
  async function save(){
    setError('');const result=portfolioSchema.safeParse(draft);
    if(!result.success){const issue=result.error.issues[0];const title=issue.path[0]==='projects'?draft.projects[Number(issue.path[1])]?.title||'새 작품':'입력 내용';setError(`${title}: ${issue.message}`);toast.error('입력 내용을 확인해 주세요.');return;}
    setSaving(true);
    try{const response=await fetch('/api/admin/content',{method:'PUT',headers:{'Content-Type':'application/json','X-Portfolio-Editor':'1'},body:JSON.stringify({data:result.data,revision:saved.revision})});
      setConflict(response.status===409);const next=await responseData<Snapshot>(response);
      setRestored(false);setSaved(next);setDraft(next.data);setDeletions([]);setConflict(false);
      const removed=next.removedMedia;
      toast.success(removed?.count?'저장 완료 · 이미지 '+removed.count+'개 삭제 · '+fileSize(removed.bytes)+' 정리':'저장했습니다. 포트폴리오에 반영됩니다.');
    }catch(e){setError('변경 내용 저장 실패 · '+(e instanceof Error?e.message:'입력 내용은 유지됩니다.'));}finally{setSaving(false);}
  }
  async function reload(){setSaving(true);try{const res=await fetch('/api/admin/content',{cache:'no-store'});const data=await res.json() as Snapshot&{error?:string};if(!res.ok)throw new Error(data.error);setSaved(data);setFilter(allWorks);setDeletions([]);setPending(null);setRestored(false);setDraft(data.data);setSelected(data.data.projects[0]?.id||null);setError('');setConflict(false);toast.success('최신 내용을 불러왔습니다.');}catch(e){setError(e instanceof Error?e.message:'불러오지 못했습니다.');}finally{setSaving(false);}}
  const [catalog,setCatalog]=useState(initialCatalog);
  const [entry,setEntry]=useState<{url:string;title:string}|null>(null);
  // Keep personal links in this editor only. Public projects use the shared URL.
  const [originals,setOriginals]=useState<Record<string,string>>({});
  function rememberOriginal(shared:string,personal:string){
    if(shared&&isPersonal(personal))setOriginals(old=>({...old,[shared]:personal}));
  }
  const missing=!catalog?'공유 목록이 연결되지 않았습니다. 영상 가져오기에서 공유 영상 주소로 먼저 연결해 주세요.':'공유 목록에서 일치하는 영상을 찾지 못했습니다. 공유 폴더에서 영상을 열고 재생 화면의 주소를 붙여 넣으세요.';

  useEffect(()=>{
    const receive=()=>{
      const entry=takeEntry();
      if(!entry)return;
      setTab('import');setEntry(entry);
    };
    receive();
    window.addEventListener('hashchange',receive);
    return ()=>window.removeEventListener('hashchange',receive);
  },[]);
  async function connectList(url:string){
    if(catalog||!myboxVideo(url))return;
    try{
      const res=await fetch('/api/admin/mybox',{method:'POST',headers:{'X-Portfolio-Editor':'1','Content-Type':'text/plain;charset=UTF-8'},body:url});
      const result=await res.json() as {catalog?:MyboxCatalog;error?:string};
      if(!res.ok||!result.catalog)throw Error(result.error||'목록을 불러오지 못했습니다.');
      setCatalog(result.catalog);
      toast.success('공유 영상 '+Object.keys(result.catalog.list).length+'개 연결 완료');
    }catch(e){
      const message=e instanceof Error?e.message:'공유 목록 연결에 실패했습니다.';
      toast.error(message);
    }

  }
  function addProject(link='',name=''){
    const group=draft.adminGroups?.find(g=>g.id===filter.group);
    setFilter({...allWorks,group:group?.id||''});const id=`work-${crypto.randomUUID()}`;const value:Project={id,...(group?{adminGroupId:group.id}:{}),title:name,subtitle:'',categories:[],year:'',order:Math.min(10000,Math.max(0,...draft.projects.map(p=>p.order))+1),...newWorkVisibility,cover:'',coverAlt:'',youtubeUrl:link,summary:'',overview:'',roles:[],tools:[],process:[],images:[]};setDraft(prev=>({...prev,projects:[...prev.projects,value]}));setSelected(id);setTab('works');return value;}
  const [showConnection,setShowConnection]=useState(false);
  const [connected,setConnected]=useState(sourceConfigured);
  async function replaceImage(index:number,file:File){
    if(!project||pending)return false;
    setUploading(true);setProgress('사진 교체 중');setError('');
    try{
      const photo=await preparePhoto(file,optimize);
      const src=await sendPhoto(photo,photo.name,v=>setProgress('사진 교체 중 · '+v));
      remember(src,photo);
      updateProject(project.id,p=>replacePhoto(p,index,src));
      return true;
    }catch(e){setError(e instanceof Error?e.message:'사진 교체 실패');return false;}
    finally{setUploading(false);setProgress('');}
  }
  function imported(p:Project,original:string){
    setFilter(allWorks);
    if(isPersonal(original))rememberOriginal(p.youtubeUrl,original);
    if(myboxVideo(p.youtubeUrl))void connectList(p.youtubeUrl);
    setEntry(null);
    const same=myboxVideo(p.youtubeUrl)?draft.projects.find(w=>myboxVideo(w.youtubeUrl)&&new URL(w.youtubeUrl).pathname===new URL(p.youtubeUrl).pathname):undefined;
    if(same){
      setSelected(same.id);setTab('works');
      if(p.images.length){
        setConfirm({title:'기존 작품의 사진을 새 장면으로 바꿀까요?',body:'기존 작업 사진 '+same.images.length+'장과 대표 이미지를 선택한 '+p.images.length+'장으로 교체합니다. 제목과 설명은 유지됩니다. 저장해야 반영됩니다.',action:()=>updateProject(same.id,{images:p.images,cover:p.cover,coverAlt:p.coverAlt,thumbnail:p.thumbnail})});
      }else toast.info('이미 등록된 영상입니다. 기존 작품을 열었습니다.');
      return;
    }
    setDraft(prev=>({...prev,projects:[...prev.projects,{...p,order:Math.min(10000,Math.max(0,...prev.projects.map(v=>v.order))+1)}]}));
    setSelected(p.id);setTab('works');toast.success('작품을 추가했습니다. 내용을 확인하고 저장해 주세요.');
  }
  async function upload(files:FileList|null,kind:'cover'|'gallery',id:string){
    if(!files?.length)return;
    if(pending){setError('먼저 중단된 전송을 재시도하거나 남은 전송을 취소해 주세요.');return;}
    await runBatch({files:kind==='cover'?[files[0]]:Array.from(files),kind,id,index:0,optimize});
  }
  async function runBatch(job:Batch){
    const {id,kind,files}=job;
    const target=draft.projects.find(p=>p.id===id);
    if(!target){setPending(null);setError('작품이 삭제되어 전송을 취소했습니다.');return;}
    if(kind==='gallery'&&target.images.length+files.length-job.index>40){setError('작업 사진은 최대 40장까지 등록할 수 있습니다.');return;}
    setPending(null);setError('');setUploading(true);
    try{
      while(job.index<files.length){
        const file=files[job.index];
        const label='사진 '+(job.index+1)+' / '+files.length+' · ';
        setProgress(label+'준비 중');
        job.prepared??=await preparePhoto(file,job.optimize);
        const image=job.prepared;
        const src=await sendPhoto(image,image.name,percent=>setProgress(label+percent));
        if(kind==='cover')setProgress('대표 이미지 준비 중');
        const thumbnail=kind==='cover'?await uploadThumbnail(image):undefined;
        remember(src,image);
        const alt=file.name.replace(/\.[^.]+$/,'');
        updateProject(id,p=>kind==='cover'?{...p,cover:src,thumbnail,coverAlt:alt}:{...p,images:[...p.images,{src,alt,caption:''}]});
        job.index++;job.prepared=undefined;
      }
      toast.success('사진을 추가했습니다. 저장하면 사이트에 반영됩니다.');
    }catch(e){
      setPending(job);
      setError('사진 '+(job.index+1)+' / '+files.length+' · '+files[job.index].name+' 전송 실패 · '+(e instanceof Error?e.message:'다시 시도해 주세요.'));
    }finally{setProgress('');setUploading(false);}
  }
  function addCategory(){const label=newCategory.trim();if(!label)return;setDraft(prev=>({...prev,categories:[...prev.categories,{id:`category-${crypto.randomUUID()}`,label,parentId:newParent==='root'?null:newParent,order:Math.min(10000,Math.max(0,...prev.categories.map(c=>c.order))+1)}]}));setNewCategory('');}
  const categories=[...draft.categories].sort((a,b)=>a.order-b.order);

  return <main className="admin-shell"><Toaster theme="dark" richColors position="bottom-right"/>
    <header className="admin-header"><a className="admin-brand" href="/" target="_blank" rel="noreferrer">hk<span>.</span></a><div><p className="admin-eyebrow">PORTFOLIO STUDIO</p><h1>포트폴리오 관리</h1></div><div className="admin-account"><span>{email}</span><MigrationBackup disabled={dirty||busy}/><form method="post" action={signOutUrl} onSubmit={()=>{try{sessionStorage.removeItem(draftKey);sessionStorage.removeItem(draftKey+':video');}catch{}}}><button type="submit">로그아웃</button></form></div></header>
    {showConnection&&<MyboxSettings close={()=>setShowConnection(false)} changed={setConnected}/>}
    <div className="admin-topbar"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>setShowConnection(true)}><span aria-hidden="true" style={{color:connected?'#68e3b6':'#94a3b8'}}>●</span> MYBOX 연결 설정</Button>
      <StorageManager revision={saved.revision} busy={busy} blocked={dirty||!!pending||conflict||!ready}/>
      <a href="/" target="_blank" rel="noreferrer">사이트 보기 <ArrowUpRight size={16}/></a></div>
    <div className="admin-savebar"><div><strong aria-live="polite">{uploading?(progress||'영상·사진 처리 중…'):deletions.length?'작품 '+deletions.flat().length+'개 삭제 예정':replying?'문의 처리 중…':replyDirty?'문의 게시판에서 답변을 저장해 주세요':dirty?'저장하지 않은 변경 사항이 있어요':'모든 변경 사항이 저장되어 있어요'}</strong><small>{saved.updatedAt?`마지막 저장 ${savedTime(saved.updatedAt)}`:'기존 포트폴리오를 불러왔습니다.'}</small></div>
      {!!deletions.length&&<Button type="button" variant="outline" size="sm" disabled={busy} onClick={undoDeletion}>작품 {deletions.at(-1)?.length}개 삭제 되돌리기</Button>}
      {captureTask.current&&<Button type="button" variant="outline" onClick={()=>captureTask.current?.abort()}>추출 중단</Button>}<Button onClick={save} disabled={busy||!dirty} className="save-button">{saving?<Loader2 className="animate-spin"/>:<Save/>}{saving?'저장 중':'변경 내용 저장'}</Button></div>
    {restored&&dirty&&<div className="admin-error" role="status">이 탭에서 저장하지 않은 내용을 복구했습니다. <Button disabled={busy} variant="outline" onClick={()=>setConfirm({title:'복구한 내용을 버릴까요?',body:'마지막으로 저장한 상태로 돌아갑니다.',action:()=>{setDraft(saved.data);setFilter(allWorks);setDeletions([]);setSelected(saved.data.projects[0]?.id||null);setRestored(false);setPending(null);}})}>저장본으로 돌아가기</Button></div>}
    {pending&&<div className="admin-error"><p>{draft.projects.find(p=>p.id===pending.id)?.title||'새 작품'} · 완료한 사진 {pending.index}장 / 전체 {pending.files.length}장</p><Button disabled={busy} onClick={()=>void runBatch(pending)}>중단된 사진부터 재시도</Button> <Button disabled={busy} variant="ghost" onClick={()=>{setPending(null);setError('');}}>남은 전송 취소</Button></div>}
    {error&&<div className="admin-error" role="alert"><p>{error}</p>{conflict&&<Button variant="outline" disabled={busy} onClick={()=>setConfirm({title:'최신 내용으로 다시 불러올까요?',body:'현재 저장하지 않은 입력은 사라집니다. 필요한 내용을 먼저 복사해 두세요.',action:()=>void reload()})}>최신 내용 불러오기</Button>}</div>}
    <Tabs value={tab} onValueChange={v=>{if(!busy&&(!replyDirty||window.confirm('작성 중인 답변을 버리고 이동할까요?')))setTab(v);}} className="admin-tabs"><TabsList variant="line"><TabsTrigger value="import">영상 가져오기</TabsTrigger><TabsTrigger value="home">메인 관리</TabsTrigger><TabsTrigger value="colors">색상 설정</TabsTrigger><TabsTrigger value="works">작품 관리 <span>{draft.projects.length}</span></TabsTrigger><TabsTrigger value="categories">카테고리</TabsTrigger><TabsTrigger value="profile">소개</TabsTrigger><TabsTrigger value="inquiries">문의 게시판</TabsTrigger></TabsList>
      <TabsContent value="colors">
        <ThemeEditor theme={draft.profile.theme} saved={saved.data.profile.theme} disabled={busy}
          projectId={saved.data.projects.find(p=>p.published)?.id} onChange={theme=>updateProfile({theme})}/>
      </TabsContent>
      <TabsContent value="inquiries"><InquiryInbox disabled={busy} onBusy={setReplying} onEditing={setReplyDirty}/></TabsContent>
      <TabsContent value="import">
        <VideoImporter batch={{projects:draft.projects,blocked:busy||dirty||!!pending||conflict||!ready,submit:addFolder,writeDrafts,review:reviewDraft}} storageKey={draftKey+':video'} remember={remember} categories={categories}
          catalog={catalog} entry={entry} onConnect={connectList} sourceConfigured={connected} openSettings={()=>setShowConnection(true)}
          onBusy={setUploading} onImport={imported}/>
      </TabsContent>
      <TabsContent value="works"><div className="works-layout">
        <WorkList data={draft} view={view} filter={filter} selected={project?.id} busy={busy} pending={!!pending}
          change={setDraft} onFilter={setFilter} onOpen={setSelected} add={()=>addProject()} onDelete={askDelete}
          photos={askPhotos} preview={listPreview} url={imageUrl}/>
      <section className="project-editor">{project?<><div className="editor-title"><div><p className="admin-eyebrow">PROJECT EDITOR</p><h2>{project.title||'새 작품'}</h2></div>{project.published&&saved.data.projects.some(p=>p.id===project.id&&p.published)&&<a href={`/work/${project.id}/`} target="_blank" rel="noreferrer">저장된 작품 보기 <ArrowUpRight size={16}/></a>}</div>
        {project.autoImport&&<div className="batch-info"><b className="origin-tag auto">자동</b> {project.autoImport.folder} / {project.autoImport.filename}
          {!project.published&&<p>비공개 초안입니다. 아래 ‘갤러리에 공개’를 켜고 저장하면 방문자가 볼 수 있습니다.</p>}
          {project.myboxResource&&<AnalysisReview key={project.id} source={project.myboxResource} analysis={project.autoImport.analysis}/>}
          {project.myboxResource&&project.images.length<6&&<Button className="mt-2" type="button" size="sm" disabled={busy||!!pending} onClick={()=>fillImages([project])}>MYBOX 사진 6장 채우기</Button>}
        </div>}
        <fieldset disabled={busy} className="editor-fieldset">
        <div className="editor-section"><h3>기본 정보</h3><p className="field-hint">모두 선택 사항입니다. 빈 항목이 있어도 저장하거나 공개할 수 있습니다.</p><Field label="작품명 (선택)" id="work-title"><Input id="work-title" value={project.title} maxLength={120} placeholder="예: 마그네틱 타겟 키트 홍보영상" onChange={e=>{
          const title=e.target.value;
          if(filter.query&&!matchesQuery({...project,title},filter.query)){setSelected(project.id);setFilter({...filter,query:''});}
          updateProject(project.id,{title});
        }}/></Field>
        <div className="field-columns"><Field label="영문 제목 / 부제" id="work-subtitle"><Input id="work-subtitle" value={project.subtitle} maxLength={150} onChange={e=>updateProject(project.id,{subtitle:e.target.value})}/></Field><Field label="제작 연도" id="work-year"><Input id="work-year" value={project.year} maxLength={20} placeholder="2026" onChange={e=>updateProject(project.id,{year:e.target.value})}/></Field></div>
        <Field label="카테고리 (선택)" hint="선택하지 않으면 전체 목록에만 표시됩니다."><div className="category-checks">{categories.map(c=><label key={c.id}><Checkbox checked={project.categories.includes(c.id)} onCheckedChange={checked=>updateProject(project.id,p=>({...p,categories:checked?[...p.categories,c.id]:p.categories.filter(id=>id!==c.id)}))}/>{c.parentId?`${categories.find(p=>p.id===c.parentId)?.label} / `:''}{c.label}</label>)}</div>{!categories.length&&<p className="field-hint">카테고리는 나중에 추가할 수 있습니다.</p>}</Field>
        <Field label="영상 주소 · YouTube / MYBOX" id="work-youtube" hint={project.myboxResource||myboxVideo(project.youtubeUrl)?'공개하면 방문자가 이 사이트에서 원본 영상을 재생하고 저장할 수 있습니다. 유튜브 주소를 입력하면 재생 영상이 교체됩니다.':'유튜브 링크 또는 MYBOX 공유 영상 재생 화면의 주소를 붙여 넣으세요.'}><VideoAddress id="work-youtube" value={project.youtubeUrl} placeholder="YouTube 또는 MYBOX 영상 주소" onValue={input=>{
            const link=sharedVideo(input,catalog);
            if(isPersonal(input)&&!link){toast.error(missing);return;}
            updateProject(project.id,{youtubeUrl:link||input,...((link||input)!==project.youtubeUrl?{myboxResource:undefined}:{})});
            if(link){
              rememberOriginal(link,input);
              toast.success('방문자용 공유 영상으로 연결했습니다.');
            }
          }}/>
          {project.myboxResource&&<div className="flex flex-wrap gap-2 items-center text-sm"><span>MYBOX 원본 연결됨</span><Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>updateProject(project.id,{myboxResource:undefined,youtubeUrl:''})}>영상 연결 해제</Button></div>}
          {myboxVideo(project.youtubeUrl)&&<>
            {originals[project.youtubeUrl]&&<a className="underline" href={originals[project.youtubeUrl]} target="_blank" rel="noopener noreferrer">내 MYBOX에서 원본 확인 ↗</a>}
            <a className="underline" href={project.youtubeUrl} target="_blank" rel="noopener noreferrer">MYBOX 공유 주소 확인 ↗</a>
            <p className="field-hint">저장 후 공개된 작품 상세 페이지에서 재생을 확인하세요.</p>
          </>}</Field></div>
        <div className="editor-section"><h3>대표 이미지</h3><label className="photo-choice"><input type="checkbox" checked={optimize} onChange={e=>setOptimize(e.target.checked)}/> 새 사진 WebP 최적화 · 긴 변 최대 1920px</label><p className="field-hint">해제하면 원본을 유지합니다. 대표 이미지와 작업 사진 모두에 적용됩니다.</p><div className="cover-editor">{project.cover?<img src={imageUrl(project.cover)} alt={project.coverAlt||'대표 이미지 미리보기'}/>:<div className="cover-empty"><ImagePlus/><p>비워 두면 첫 작업 사진이나 기본 표지가 표시됩니다.</p></div>}</div><div className="upload-actions"><label className="upload-button"><ImagePlus size={16}/>{project.cover?'이미지 교체':'이미지 업로드'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{void upload(e.target.files,'cover',project.id);e.target.value='';}}/></label>{project.cover&&<Button variant="ghost" size="sm" onClick={()=>updateProject(project.id,{cover:'',thumbnail:undefined,coverAlt:''})}>대표 이미지 제거</Button>}</div><p className="field-hint">JPG, PNG, WebP · 한 장당 최대 8MB</p><Field label="대표 이미지 설명" id="cover-alt"><Input id="cover-alt" value={project.coverAlt} onChange={e=>updateProject(project.id,{coverAlt:e.target.value})} placeholder="이미지 내용을 짧게 설명해 주세요."/></Field></div>
        <WorkPhotos key={project.id+'-'+saved.revision} work={project} url={imageUrl}
          change={patch=>updateProject(project.id,patch)} append={files=>void upload(files,'gallery',project.id)}
          replace={replaceImage} confirm={setConfirm}/>
        <div className="editor-section"><h3>프로젝트 설명</h3><Field label="작품 소개" id="work-overview"><Textarea id="work-overview" rows={7} maxLength={22002} value={workDescription(project)} onChange={e=>updateProject(project.id,{summary:'',overview:e.target.value})}/><PreviousContent key={`${project.id}-overview`} projects={saved.data.projects} currentId={project.id} field="overview" value={workDescription(project)} disabled={busy} onChange={v=>updateProject(project.id,{summary:'',overview:v})}/></Field><div className="field-columns"><Field label="담당 업무" id="work-roles" hint="한 줄에 하나씩 입력하세요."><Textarea id="work-roles" rows={4} value={project.roles.join('\n')} onChange={e=>updateProject(project.id,{roles:e.target.value.split('\n')})}/><PreviousContent key={`${project.id}-roles`} projects={saved.data.projects} currentId={project.id} field="roles" value={project.roles.join('\n')} disabled={busy} onChange={v=>updateProject(project.id,{roles:v.split('\n')})}/></Field><Field label="사용 도구" id="work-tools" hint="한 줄에 하나씩 입력하세요."><Textarea id="work-tools" rows={4} value={project.tools.join('\n')} onChange={e=>updateProject(project.id,{tools:e.target.value.split('\n')})}/><PreviousContent key={`${project.id}-tools`} projects={saved.data.projects} currentId={project.id} field="tools" value={project.tools.join('\n')} disabled={busy} onChange={v=>updateProject(project.id,{tools:v.split('\n')})}/></Field></div></div>
        <div className="editor-section"><div className="section-title"><h3>작업 포인트</h3><Button variant="outline" size="sm" onClick={()=>updateProject(project.id,p=>({...p,process:[...p.process,{title:'',text:''}]}))}><Plus size={15}/>항목 추가</Button></div>{project.process.map((item,index)=><div className="process-edit" key={index}><Input aria-label={`작업 포인트 ${index+1} 제목`} placeholder="예: 모델링과 소재 표현" value={item.title} onChange={e=>updateProject(project.id,p=>({...p,process:p.process.map((row,i)=>i===index?{...row,title:e.target.value}:row)}))}/><Textarea aria-label={`작업 포인트 ${index+1} 설명`} rows={3} value={item.text} onChange={e=>updateProject(project.id,p=>({...p,process:p.process.map((row,i)=>i===index?{...row,text:e.target.value}:row)}))}/><Button variant="ghost" size="sm" onClick={()=>updateProject(project.id,p=>({...p,process:p.process.filter((_,i)=>i!==index)}))}>항목 제거</Button></div>)}</div>
        <div className="editor-section"><h3>노출 설정</h3><div className="work-visibility"><Toggle label="갤러리에 공개" description="끄면 비공개로 저장됩니다." checked={project.published} onChange={v=>updateProject(project.id,{published:v})}/><Toggle label="메인 대표 작품" description="공개한 대표 작품 중 앞 3개를 표시합니다." checked={project.featured} onChange={v=>updateProject(project.id,{featured:v})}/><Toggle label="샘플 작품 표시" description="샘플 표시를 붙입니다." checked={project.sample} onChange={v=>updateProject(project.id,{sample:v})}/></div><Field label="노출 순서" id="work-order" hint="숫자가 작을수록 먼저 표시됩니다."><Input id="work-order" type="number" min={0} max={10000} value={project.order} onChange={e=>updateProject(project.id,{order:Number(e.target.value)})}/></Field></div>
        </fieldset><div className="editor-bottom"><Button variant="ghost" className="danger-button" disabled={busy||!!pending} onClick={()=>askDelete([project])}><Trash2 size={16}/>작품 삭제</Button><Button onClick={save} disabled={busy||!dirty}><Save size={16}/>변경 내용 저장</Button></div></>:<div className="admin-empty"><ImagePlus/><h2>작품을 선택하거나 추가하세요.</h2><Button onClick={()=>addProject()} disabled={busy}><Plus/>첫 작품 추가</Button></div>}</section></div></TabsContent>
      <TabsContent value="categories"><section className="admin-panel"><div className="editor-title"><div><p className="admin-eyebrow">GALLERY STRUCTURE</p><h2>카테고리 관리</h2></div></div><p className="panel-description">카테고리와 한 단계의 하위 분류를 만들 수 있습니다. 사용 중인 분류는 작품을 옮긴 뒤 삭제하세요.</p><fieldset disabled={busy}><div className="category-create"><Field label="새 카테고리 이름" id="new-category"><Input id="new-category" maxLength={40} placeholder="예: 제품 렌더링" value={newCategory} onChange={e=>setNewCategory(e.target.value)}/></Field><Field label="상위 카테고리"><Select value={newParent} onValueChange={setNewParent}><SelectTrigger aria-label="새 카테고리의 상위 카테고리"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="root">최상위 분류</SelectItem>{categories.filter(c=>!c.parentId).map(c=><SelectItem value={c.id} key={c.id}>{c.label}</SelectItem>)}</SelectContent></Select></Field><Button onClick={addCategory} disabled={!newCategory.trim()}><Plus size={16}/>추가</Button></div><div className="category-rows">{categories.map(c=>{const used=draft.projects.filter(p=>p.categories.includes(c.id)).length;const children=categories.filter(v=>v.parentId===c.id).length;return <div className={`category-row ${c.parentId?'is-child':''}`} key={c.id}><div><Input aria-label={`${c.label} 이름`} maxLength={40} value={c.label} onChange={e=>setDraft(prev=>({...prev,categories:prev.categories.map(v=>v.id===c.id?{...v,label:e.target.value}:v)}))}/><small>작품 {used}개{children?` · 하위 분류 ${children}개`:''}</small></div><Select value={c.parentId||'root'} disabled={children>0} onValueChange={value=>setDraft(prev=>({...prev,categories:prev.categories.map(v=>v.id===c.id?{...v,parentId:value==='root'?null:value}:v)}))}><SelectTrigger aria-label={`${c.label} 상위 분류`}><SelectValue/></SelectTrigger><SelectContent><SelectItem value="root">최상위 분류</SelectItem>{categories.filter(v=>!v.parentId&&v.id!==c.id).map(v=><SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>)}</SelectContent></Select><Input className="order-input" type="number" min={0} max={10000} aria-label={`${c.label} 순서`} value={c.order} onChange={e=>setDraft(prev=>({...prev,categories:prev.categories.map(v=>v.id===c.id?{...v,order:Number(e.target.value)}:v)}))}/><Button size="icon" variant="ghost" disabled={used>0||children>0} aria-label={`${c.label} 삭제`} title={used||children?'작품과 하위 분류를 먼저 이동하세요.':'카테고리 삭제'} onClick={()=>setConfirm({title:`‘${c.label}’ 분류를 삭제할까요?`,body:'변경 내용을 저장하면 갤러리 메뉴에서도 제거됩니다.',action:()=>{setDraft(prev=>({...prev,categories:prev.categories.filter(v=>v.id!==c.id)}));if(newParent===c.id)setNewParent('root');}})}><Trash2 size={17}/></Button></div>;})}</div></fieldset></section></TabsContent>
      <TabsContent value="home">
        <section className="admin-panel profile-panel">
          <div className="editor-title"><div><p className="admin-eyebrow">HOME</p><h2>메인 상단 편집</h2></div><a href="/" target="_blank" rel="noopener noreferrer">홈페이지 보기 ↗</a></div>
          <p className="panel-description">홈페이지 첫 화면의 문구와 대표 영상을 수정합니다. 편집 후 상단의 ‘변경 내용 저장’을 눌러 주세요.</p>
          <fieldset disabled={busy}>
            <Field label="상단 작은 제목" id="hero-eyebrow" hint="예: MOTION DESIGN & 3D VISUALS · 비우면 숨겨집니다."><Input id="hero-eyebrow" maxLength={120} value={draft.profile.heroEyebrow} onChange={e=>updateProfile({heroEyebrow:e.target.value})}/></Field>
            <div className="field-columns">
              <Field label="큰 제목 첫째 줄" id="hero-first"><Input id="hero-first" maxLength={40} value={draft.profile.heroTitle1} onChange={e=>updateProfile({heroTitle1:e.target.value})}/></Field>
              <Field label="큰 제목 둘째 줄" id="hero-second" hint="색상 설정에서 선택한 강조색으로 표시됩니다."><Input id="hero-second" maxLength={40} value={draft.profile.heroTitle2} onChange={e=>updateProfile({heroTitle2:e.target.value})}/></Field>
            </div>
            <Field label="메인 소개 문구" id="hero-description" hint="줄바꿈도 홈페이지에 그대로 반영됩니다."><Textarea id="hero-description" rows={4} maxLength={500} value={draft.profile.heroDescription} onChange={e=>updateProfile({heroDescription:e.target.value})}/></Field>
            <div className="editor-section"><h3>대표 영상 버튼</h3>
              <Field label="버튼 문구" id="hero-button" hint="재생 아이콘은 자동으로 붙습니다. 비우면 버튼을 숨깁니다."><Input id="hero-button" maxLength={40} value={draft.profile.heroButtonLabel} onChange={e=>updateProfile({heroButtonLabel:e.target.value})}/></Field>
              <Field label="대표 유튜브 영상 링크" id="hero-youtube" hint="자동재생 영상과 버튼에 함께 적용됩니다. 비우면 영상은 숨겨지고 버튼은 갤러리로 연결됩니다."><Input id="hero-youtube" type="url" placeholder="https://www.youtube.com/watch?v=…" value={draft.profile.heroYoutubeUrl} onChange={e=>updateProfile({heroYoutubeUrl:e.target.value})}/></Field>
            </div>
            <Field label="하단 분야 목록" id="hero-disciplines" hint="한 줄에 하나씩, 최대 12개까지 입력하세요. 갤러리 카테고리와 별개의 소개 문구입니다."><Textarea id="hero-disciplines" rows={4} value={draft.profile.heroDisciplines.join('\n')} onChange={e=>updateProfile({heroDisciplines:e.target.value.split('\n')})}/></Field>
          </fieldset>
        </section>
      </TabsContent>
      <TabsContent value="profile"><section className="admin-panel profile-panel"><div className="editor-title"><div><p className="admin-eyebrow">ABOUT YOU</p><h2>소개 · 프로필</h2></div></div><fieldset disabled={busy}><div className="field-columns"><Field label="표시 이름" id="profile-name"><Input id="profile-name" value={draft.profile.name} onChange={e=>updateProfile({name:e.target.value})}/></Field><Field label="직무 소개" id="profile-role"><Input id="profile-role" value={draft.profile.role} onChange={e=>updateProfile({role:e.target.value})}/></Field></div><Field label="자기소개" id="profile-bio"><Textarea id="profile-bio" rows={6} value={draft.profile.bio} onChange={e=>updateProfile({bio:e.target.value})}/></Field><Field label="경력 및 이력기술사항" id="profile-career" hint="회사·기간·직무·프로젝트·담당 업무 등을 자유롭게 입력하세요. 소개·연락처 페이지에 약 5줄을 먼저 표시하고, 전체 보기로 펼칩니다."><Textarea id="profile-career" rows={12} maxLength={30000} placeholder={"회사명 / 근무 기간 / 직무\n담당 업무와 주요 프로젝트\n직접 수행한 작업과 성과"} value={draft.profile.careerDetails} onChange={e=>updateProfile({careerDetails:e.target.value})}/></Field><Field label="사용 프로그램" id="profile-tools" hint="한 줄에 하나씩 입력하세요."><Textarea id="profile-tools" rows={4} value={draft.profile.tools.join('\n')} onChange={e=>updateProfile({tools:e.target.value.split('\n')})}/></Field><div className="field-columns"><Field label="공개 연락 이메일" id="profile-email" hint="관리자 로그인 계정과는 별개입니다."><Input id="profile-email" type="email" value={draft.profile.email} onChange={e=>updateProfile({email:e.target.value})}/></Field><Field label="공개 연락 전화번호" id="profile-phone" hint="메인 Contact와 연락처 페이지에 표시됩니다. 비우면 숨겨집니다."><Input id="profile-phone" type="tel" maxLength={40} placeholder="전화번호 입력" value={draft.profile.phone} onChange={e=>updateProfile({phone:e.target.value})}/></Field><Field label="이력서 링크" id="profile-resume" hint="비워 두면 이력서 버튼이 표시되지 않습니다."><Input id="profile-resume" type="url" placeholder="https://…" value={draft.profile.resumeUrl} onChange={e=>updateProfile({resumeUrl:e.target.value})}/></Field></div><div className="editor-section"><Toggle label="초안 안내 표시" description="샘플 등록 전 안내와 검색 제외 설정입니다. 사이트 접근 권한은 바뀌지 않습니다." checked={draft.profile.draft} onChange={v=>updateProfile({draft:v})}/></div></fieldset></section></TabsContent>
    </Tabs>
    <footer className="admin-footer"><span>HONGIK KIM · PORTFOLIO STUDIO</span><a href="/" target="_blank" rel="noreferrer"><ChevronLeft size={14}/>포트폴리오 보기</a></footer>
    <AlertDialog open={!!confirm} onOpenChange={open=>{if(!open)setConfirm(null);}}><AlertDialogContent><AlertDialogTitle>{confirm?.title}</AlertDialogTitle><AlertDialogDescription className="break-words" style={{overflowWrap:"anywhere"}}>{confirm?.body}</AlertDialogDescription><AlertDialogFooter><AlertDialogCancel>취소</AlertDialogCancel><AlertDialogAction onClick={()=>{confirm?.action();setConfirm(null);}}>{confirm?.label||'계속'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </main>;
}
