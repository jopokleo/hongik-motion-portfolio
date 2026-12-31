(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const modal=$('#inquiry-modal'),write=$('#create-inquiry'),unlock=$('#unlock-inquiry');
  const detail=$('#inquiry-detail'),feedback=$('#inquiry-feedback'),close=$('#close-inquiry');
  const list=$('#board-list'),prev=$('#prev-page'),next=$('#next-page');
  const create=$('#new-inquiry'),body=write.elements.message;
  const validPin=value=>Array.from(value).length===4&&!/\s/.test(value);
  let formDefaults=null,initialText='';
  let page=1,active=null,busy=false,loadId=0;
  function element(tag,text,cls=''){
    const el=document.createElement(tag);
    el.textContent=text;el.className=cls;return el;
  }
  function note(text){feedback.textContent=text;feedback.hidden=!text;}
  async function request(data,number){
    const res=await fetch('/api/inquiries'+(data?'':'?page='+number),data?{
      method:'POST',headers:{'Content-Type':'application/json','X-Portfolio-Inquiry':'1'},
      cache:'no-store',body:JSON.stringify(data),signal:AbortSignal.timeout(25000)
    }:{cache:'no-store',signal:AbortSignal.timeout(15000)});
    const result=await res.json().catch(()=>null);
    if(!res.ok||!result)throw Error(result?.error||'처리할 수 없습니다. 잠시 후 다시 시도해 주세요.');
    return result;
  }
  async function proof(password,salt){
    const encode=text=>new TextEncoder().encode(text);
    const key=await crypto.subtle.importKey('raw',encode(password),'PBKDF2',false,['deriveBits']);
    const value=await crypto.subtle.deriveBits({
      name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:encode('inquiry-v1:'+salt)
    },key,256);
    return Array.from(new Uint8Array(value),n=>n.toString(16).padStart(2,'0')).join('');
  }
  function show(title,target){
    $('#board-heading').textContent=title;
    for(const section of [write,unlock,detail])section.hidden=section!==target;
    note('');
    if(!modal.open)modal.showModal();
    modal.scrollTop=0;
    if(target===unlock)unlock.elements.password.focus();
    if(target===write)write.elements.topic.focus();
    if(target===detail)close.focus();
  }
  function clearPrivate(){
    active=null;write.reset();unlock.reset();body.setCustomValidity('');detail.replaceChildren();note('');
  }
  modal.addEventListener('close',clearPrivate);
  window.addEventListener('pagehide',()=>{modal.close();clearPrivate();});
  close.addEventListener('click',()=>modal.close());
  modal.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  body.addEventListener('input',()=>body.setCustomValidity(''));
  create.addEventListener('click',()=>{
    if(!formDefaults)return;
    initialText=formDefaults.template;
    body.placeholder=formDefaults.placeholder;
    body.value=initialText;
    body.rows=Math.min(10,Math.max(5,initialText.split('\n').length));
    body.setSelectionRange(0,0);
    show('문의 작성',write);
    body.scrollTop=0;
  });
  async function load(number){
    const id=++loadId;
    prev.disabled=next.disabled=true;
    try{
      const result=await request(null,number);
      if(id!==loadId)return;
      if(!result.items.length&&number>1)return load(1);
      formDefaults=result.form;
      create.disabled=!formDefaults;
      page=number;
      const pages=Math.max(1,Math.ceil(result.total/result.limit));
      $('#board-total').textContent='전체 문의 '+result.total.toLocaleString('ko-KR')+'건';
      $('.board-paging').hidden=pages===1;
      $('#board-page').textContent=page+' / '+pages;
      prev.disabled=page<=1;next.disabled=page>=pages;
      list.replaceChildren();
      if(!result.items.length){
        const empty=element('div','','board-empty');
        empty.append(element('strong','아직 등록된 문의가 없습니다.'),element('p','일정과 작업 범위가 궁금하시면 문의를 남겨 주세요.'));
        list.append(empty);
      }
      for(const item of result.items){
        const row=element('button','','board-row');
        row.type='button';
        const label=element('strong',item.topic+' 문의');
        const lock=$('.board-summary svg').cloneNode(true);
        label.prepend(lock);
        row.append(element('span','#'+item.id),label,element('span',item.day.replaceAll('-','.')),
          element('span',item.answered?'답변 완료':'접수','board-state'+(item.answered?' answered':'')));
        row.addEventListener('click',()=>{
          active=item;
          const legacy=!item.salt.startsWith('p4:');
          const field=unlock.elements.password;
          field.value='';
          field.removeAttribute('maxlength');
          field.minLength=legacy?8:4;
          field.maxLength=legacy?128:4;
          $('#unlock-label').textContent=legacy?'기존 글 비밀번호 (8자 이상)':'글 비밀번호 (4자)';
          show('문의 #'+item.id,unlock);
        });
        list.append(row);
      }
    }catch{
      if(id!==loadId)return;
      const retry=element('button','다시 불러오기','board-link');
      retry.type='button';retry.onclick=()=>load(number);
      const p=element('p','문의 목록을 불러오지 못했습니다. ','board-empty');
      p.append(retry);list.replaceChildren(p);
    }
  }
  prev.onclick=()=>load(page-1);next.onclick=()=>load(page+1);
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&!modal.open&&formDefaults)void load(page);
  });
  function submit(form,run){
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(busy)return;
      if(form===write&&body.value.trim()===initialText.trim()){
        body.setCustomValidity('문의 내용을 작성해 주세요.');
        body.reportValidity();return;
      }
      busy=true;close.disabled=true;
      const button=form.querySelector('button'),original=button.textContent;
      const data=Object.fromEntries(new FormData(form));
      button.disabled=true;button.textContent='처리 중…';note('');
      try{await run(data);}
      catch(err){
        note(err.name==='TimeoutError'||err instanceof TypeError?'연결을 확인해 주세요. 등록 중이었다면 문의 목록을 먼저 확인해 주세요.':err.message);
        feedback.scrollIntoView({block:'nearest'});
      }finally{
        form.elements.password.value='';
        busy=false;close.disabled=false;button.disabled=false;button.textContent=original;
        if(!detail.hidden)close.focus();
      }
    });
  }
  submit(write,async({password,...fields})=>{
    if(!fields.author.trim()||!fields.title.trim()||!fields.message.trim())throw Error('작성자와 제목, 문의 내용을 입력해 주세요.');
    if(!validPin(password))throw Error('글 비밀번호는 공백 없이 4자로 입력해 주세요.');
    const salt='p4:'+crypto.randomUUID();
    const saved=await request({...fields,action:'create',salt,proof:await proof(password,salt)});
    write.reset();
    detail.replaceChildren(element('strong','문의 번호 #'+saved.id,'board-success'),
      element('p','목록에서 이 번호를 선택하고 비밀번호를 입력하면 답변을 확인할 수 있습니다.'));
    show('문의가 접수되었습니다.',detail);void load(1);
  });
  submit(unlock,async({password})=>{
    if(!active)return;
    const {id,salt}=active;
    if(salt.startsWith('p4:')&&!validPin(password))throw Error('글 비밀번호를 4자로 입력해 주세요.');
    const item=await request({action:'open',id,proof:await proof(password,salt)});
    if(!modal.open||active?.id!==id)return;
    detail.replaceChildren(element('small',item.topic+' · '+item.author+(item.contact?' · '+item.contact:'')),
      element('h3',item.title),element('p',item.message,'board-copy'),
      element('h3','관리자 답변'),element('p',item.reply||'아직 답변이 등록되지 않았습니다.','board-copy board-reply'));
    show('문의 #'+id,detail);
  });
  void load(1);
})();
