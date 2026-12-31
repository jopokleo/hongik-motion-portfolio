'use client';
import {useEffect,useState} from 'react';
import {FilePenLine,RotateCcw} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogDescription,DialogTitle,DialogTrigger} from '@/components/ui/dialog';
import {Textarea} from '@/components/ui/textarea';
import {defaultInquiryForm,templateLimit,placeholderLimit,type InquiryFormSettings} from '@/lib/inquiry-form';
import {responseData} from './upload-client';

const example=['제작 목적','영상 길이','희망 납기일','예산 범위','참고 영상 링크','기타 요청 사항'].map(s=>'['+s+'] ').join('\n');

type Props={
  value:InquiryFormSettings;
  disabled:boolean;
  onBusy:(busy:boolean)=>void;
  onSaved:(form:InquiryFormSettings)=>void;
};

export default function InquiryFormDialog({value,disabled,onBusy,onSaved}:Props){
  const [open,setOpen]=useState(false),[saving,setSaving]=useState(false);
  const [form,setForm]=useState(value),[error,setError]=useState('');
  const dirty=open&&(form.template!==value.template||form.placeholder!==value.placeholder);
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
  function toggle(next:boolean){
    if(saving)return;
    if(next){setForm(value);setError('');}
    else if(dirty&&!window.confirm('저장하지 않은 양식 변경 사항을 버릴까요?'))return;
    setOpen(next);
  }
  async function save(){
    if(!dirty||disabled||saving)return;
    setSaving(true);onBusy(true);setError('');
    try{
      const res=await fetch('/api/admin/inquiries',{method:'POST',headers:{'Content-Type':'application/json','X-Portfolio-Editor':'1'},
        body:JSON.stringify({action:'form',...form}),signal:AbortSignal.timeout(25000)});
      const data=await responseData<{form:InquiryFormSettings}>(res);
      onSaved(data.form);setOpen(false);
    }catch(e){setError((e as Error).message);}
    finally{setSaving(false);onBusy(false);}
  }
  return <Dialog open={open} onOpenChange={toggle}>
    <DialogTrigger asChild>
      <Button type="button" size="sm" disabled={disabled}><FilePenLine size={15}/>작성 양식 관리</Button>
    </DialogTrigger>
    <DialogContent className="inquiry-form-dialog" showCloseButton={!saving}>
      <DialogTitle>문의 작성 양식 관리</DialogTitle>
      <DialogDescription>저장하면 새 문의 작성창에 바로 적용됩니다. 모든 방문자가 볼 수 있으니 개인정보는 넣지 마세요.</DialogDescription>
      <div className="inquiry-form-columns">
        <div className="inquiry-form-fields">
          <div className="inquiry-form-line">
            <label htmlFor="inquiry-template">미리 입력할 내용</label>
            <Button type="button" variant="outline" size="sm" disabled={saving||form.template===example}
              onClick={()=>{if(!form.template.trim()||window.confirm('현재 내용을 영상 제작 예시로 바꿀까요?'))setForm({...form,template:example});}}>영상 제작 예시</Button>
          </div>
          <Textarea id="inquiry-template" rows={7} disabled={saving} maxLength={templateLimit} value={form.template}
            placeholder="줄마다 작성할 항목을 넣어 주세요." onChange={e=>setForm({...form,template:e.target.value})}/>
          <div className="inquiry-form-line"><small>방문자가 수정하거나 지울 수 있습니다.</small><small>{form.template.length} / {templateLimit}</small></div>
          <label htmlFor="inquiry-placeholder">빈칸 안내 문구</label>
          <Textarea id="inquiry-placeholder" rows={3} disabled={saving} maxLength={placeholderLimit} value={form.placeholder}
            placeholder="내용이 비었을 때만 보이는 문구" onChange={e=>setForm({...form,placeholder:e.target.value})}/>
          <div className="inquiry-form-line"><small>입력을 시작하면 사라집니다.</small><small>{form.placeholder.length} / {placeholderLimit}</small></div>
        </div>
        <section className="inquiry-form-preview" aria-label="방문자 화면 미리보기">
          <h3>방문자 화면 미리보기</h3>
          <label htmlFor="inquiry-preview">문의 내용</label>
          <Textarea id="inquiry-preview" readOnly rows={Math.min(10,Math.max(5,form.template.split('\n').length))}
            value={form.template.trim()?form.template:''} placeholder={form.placeholder}/>
          <small>미리 입력할 내용을 비워두면 안내 문구만 보입니다.</small>
        </section>
      </div>
      {error&&<p role="alert" className="storage-warning">{error}</p>}
      <div className="inquiry-form-buttons">
        <Button type="button" variant="ghost" size="sm" disabled={saving}
          onClick={()=>{if(window.confirm('처음 제공한 빈 양식과 안내 문구로 되돌릴까요? 저장해야 반영됩니다.'))setForm({...defaultInquiryForm,version:form.version});}}>
          <RotateCcw size={14}/>기본값 복원
        </Button>
        <Button type="button" variant="outline" disabled={saving} onClick={()=>toggle(false)}>취소</Button>
        <Button type="button" disabled={!dirty||disabled||saving} onClick={save}>{saving?'저장 중…':'양식 저장'}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
