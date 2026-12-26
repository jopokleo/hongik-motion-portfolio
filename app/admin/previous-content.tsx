'use client';
import {useState} from 'react';
import {Copy,Plus,Undo2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import {workDescription} from '@/lib/domain';
import type {Project} from '@/lib/domain';

type ReuseField='overview'|'roles'|'tools';
const labels:Record<ReuseField,string>={overview:'작품 소개',roles:'담당 업무',tools:'사용 도구'};
const textOf=(p:Project,field:ReuseField)=>{if(field==='overview')return workDescription(p);const value=p[field];return Array.isArray(value)?value.filter(v=>v.trim()).join('\n'):value;};
const lines=(s:string)=>s.split('\n').map(v=>v.trim()).filter(Boolean);
export default function PreviousContent({projects,currentId,field,value,onChange,disabled}:{projects:Project[];currentId:string;field:ReuseField;value:string;onChange:(value:string)=>void;disabled:boolean}){
 const [selected,setSelected]=useState(''),[undo,setUndo]=useState<{before:string;after:string}|null>(null),[notice,setNotice]=useState('');
 const seen=new Set<string>();const options=projects.filter(p=>{const text=textOf(p,field).trim();if(p.id===currentId||!text||seen.has(text))return false;seen.add(text);return true;});
 const source=options.find(p=>p.id===selected);const content=source?textOf(source,field):'';const list=field==='roles'||field==='tools';
 const currentLines=lines(value);const suggestions=list?[...new Set(options.flatMap(p=>lines(textOf(p,field))))]:[];
 function apply(next:string){
  const parts=lines(next);const max=22002;
  if(list&&(parts.length>40||parts.some(v=>v.length>(field==='roles'?200:100)))){setNotice('최대 40개까지 추가할 수 있습니다. 항목 길이도 확인해 주세요.');return;}
  if(!list&&next.length>max){setNotice(`이 항목은 최대 ${max.toLocaleString()}자까지 입력할 수 있습니다.`);return;}
  setUndo({before:value,after:next});onChange(next);setNotice('불러왔습니다. 문구를 수정한 뒤 변경 내용을 저장해 주세요.');
 }
 const append=(text:string)=>list?[...new Set([...currentLines,...lines(text)])].join('\n'):[value.trimEnd(),text].filter(Boolean).join('\n\n');
 if(!options.length)return <p className="reuse-empty">다른 작품에 저장한 {labels[field]}가 여기에 표시됩니다.</p>;
 return <div className="reuse-content"><div className="reuse-picker"><Copy size={15} aria-hidden="true"/><Select value={selected} disabled={disabled} onValueChange={id=>{setSelected(id);setNotice('');}}><SelectTrigger aria-label={`이전 ${labels[field]} 선택`}><SelectValue placeholder="이전 작품에서 불러오기"/></SelectTrigger><SelectContent>{options.map(p=><SelectItem key={p.id} value={p.id}>{p.title||'제목 없는 작품'} · {textOf(p,field).replace(/\s+/g,' ').slice(0,48)}{textOf(p,field).length>48?'…':''}</SelectItem>)}</SelectContent></Select></div>
 {source&&<div className="reuse-preview"><p className="reuse-source">{source.title}의 {labels[field]}</p><div className="reuse-text">{content}</div><div className="reuse-actions"><Button size="sm" variant="outline" disabled={disabled||content===value} onClick={()=>apply(content)}><Copy size={14}/>{value.trim()?'현재 내용 바꾸기':'불러오기'}</Button>{value.trim()&&<Button size="sm" variant="outline" disabled={disabled||append(content)===value} onClick={()=>apply(append(content))}><Plus size={14}/>{list?'중복 없이 추가':'아래에 추가'}</Button>}</div></div>}
 {suggestions.length>0&&<div className="reuse-suggestions"><p>이전에 사용한 항목 · 눌러서 추가</p><div>{suggestions.map(item=><button type="button" key={item} disabled={disabled||currentLines.includes(item)} onClick={()=>apply(append(item))}>{currentLines.includes(item)?'✓':'+'} {item}</button>)}</div></div>}
 <div className="reuse-feedback">{notice&&<p role="status">{notice}</p>}{undo&&value===undo.after&&<Button size="sm" variant="ghost" disabled={disabled} onClick={()=>{onChange(undo.before);setUndo(null);setNotice('불러오기 전 내용으로 되돌렸습니다.');}}><Undo2 size={14}/>불러오기 되돌리기</Button>}</div></div>;
}
