'use client';
import {useEffect,useRef,useState} from 'react';
import {Check,Monitor,Smartphone,RotateCcw,Undo2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {colorFields,colorKeys,hexColor,lowContrast,adjustContrast,originalTheme,palettes,sameTheme,themeSchema,type SiteTheme} from '@/lib/site-theme';
import {themeStyle} from '@/lib/theme-style';

type Props={theme?:SiteTheme;saved?:SiteTheme;disabled:boolean;projectId?:string;onChange:(theme:SiteTheme|undefined)=>void};

function ColorInput({name,value,change}:{name:string;value:string;change:(color:string)=>void}){
  const [input,setInput]=useState(value);
  const [notice,setNotice]=useState(false);
  useEffect(()=>{setInput(value);setNotice(false);},[value]);
  function edit(s:string){
    setInput(s);setNotice(false);
    const color=s.startsWith('#')?s:'#'+s;
    if(hexColor.test(color))change(color.toLowerCase());
  }
  return <div className="theme-field">
    <span>{name}</span>
    <div>
      <input aria-label={name+' 색상 선택'} type="color" value={value} onChange={e=>edit(e.target.value)}/>
      <input aria-label={name+' HEX'} type="text" value={input} spellCheck={false} maxLength={7} autoComplete="off"
        onFocus={e=>e.target.select()} onChange={e=>edit(e.target.value)}
        onBlur={()=>{setNotice(!/^#?[a-f\d]{6}$/i.test(input));setInput(value);}}
        onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}/>
    </div>
    {notice&&<small role="alert">6자리 색상 코드를 입력해 주세요.</small>}
  </div>;
}

function SitePreview({theme,projectId}:{theme:SiteTheme;projectId?:string}){
  const [path,setPath]=useState('/'),[mobile,setMobile]=useState(false);
  const [width,setWidth]=useState(0),[ready,setReady]=useState(false);
  const frame=useRef<HTMLIFrameElement>(null),stage=useRef<HTMLDivElement>(null);
  const pages=[['/','메인'],['/gallery','갤러리'],...(projectId?[['/work/'+encodeURIComponent(projectId),'상세']]:[]),['/about','소개'],['/inquiries','문의']];
  const viewWidth=mobile?390:1280,viewHeight=mobile?780:920;
  const scale=Math.min(width/viewWidth,mobile?0.68:1);
  const css=themeStyle(theme);
  useEffect(()=>{
    const el=stage.current!;
    const observer=new ResizeObserver(([entry])=>setWidth(entry.contentRect.width));
    observer.observe(el);
    return()=>observer.disconnect();
  },[]);
  function paint(){
    const doc=frame.current?.contentDocument;
    if(!doc?.head||doc.URL==='about:blank')return;
    let sheet=doc.getElementById('portfolio-theme');
    if(!sheet){
      sheet=doc.createElement('style');sheet.id='portfolio-theme';doc.head.appendChild(sheet);
    }
    sheet.textContent=css;
    setReady(true);
  }
  useEffect(paint,[css]);
  return <section className="theme-view" aria-label="홈페이지 미리보기">
    <div className="theme-bar">
      <h3>실시간 미리보기</h3>
      <div className="theme-devices">
        <button type="button" aria-label="PC 미리보기" aria-pressed={!mobile} onClick={()=>setMobile(false)}><Monitor size={17}/></button>
        <button type="button" aria-label="모바일 미리보기" aria-pressed={mobile} onClick={()=>setMobile(true)}><Smartphone size={17}/></button>
      </div>
    </div>
    <div className="theme-pages">{pages.map(([url,label])=>
      <button key={url} type="button" aria-pressed={path===url} onClick={()=>{if(path!==url){setReady(false);setPath(url);}}}>{label}</button>)}</div>
    <div className="theme-stage" ref={stage} style={{height:width?Math.round(viewHeight*scale):300}}>
      {!ready&&<span>화면을 불러오는 중입니다.</span>}
      <div inert style={{position:'relative',width:viewWidth*scale,height:viewHeight*scale}}>
        <iframe key={path} ref={frame} src={path} title="색상 적용 미리보기" tabIndex={-1} data-theme-preview=""
          onLoad={paint} style={{width:viewWidth,height:viewHeight,transform:'scale('+scale+')',visibility:ready?'visible':'hidden'}}/>
      </div>
    </div>
    <p>공개된 페이지에 선택한 색상을 대입합니다. 메인 영상은 재생하지 않고 작품 사진으로 표시합니다.</p>
  </section>;
}

export default function ThemeEditor({theme,saved,disabled,projectId,onChange}:Props){
  const current=themeSchema.safeParse(theme).data??originalTheme;
  const active=palettes.find(p=>sameTheme(p.colors,current));
  const warnings=lowContrast(current);
  const apply=(colors:SiteTheme)=>onChange(sameTheme(colors)?undefined:colors);
  return <section className="admin-panel theme-editor" aria-label="홈페이지 색상">
    <div className="editor-title">
      <div><p className="admin-eyebrow">SITE COLORS</p><h2>홈페이지 색상</h2></div>
      <div className="theme-actions">
        <Button type="button" size="sm" variant="outline" disabled={disabled||sameTheme(current,saved)} onClick={()=>onChange(saved)}><Undo2 size={15}/>저장한 색상</Button>
        <Button type="button" size="sm" variant="outline" disabled={disabled||sameTheme(current)} onClick={()=>apply(originalTheme)}><RotateCcw size={15}/>기본 블루로 복원</Button>
      </div>
    </div>
    <p className="panel-description">상단의 ‘변경 내용 저장’을 누르면 모든 공개 페이지에 적용됩니다. 관리자 화면과 작품 원본은 그대로 유지됩니다.</p>
    <div className="theme-layout">
      <fieldset disabled={disabled}>
        <div className="theme-bar"><h3>색상 조합</h3><span aria-live="polite">{active?.name??'사용자 지정'}{!sameTheme(current,saved)&&' · 저장 전'}</span></div>
        <div className="theme-options">
          {palettes.map(({name,colors})=><button key={name} type="button" aria-pressed={active?.name===name} onClick={()=>apply(colors)}>
            <span className="theme-swatch" style={{background:colors.bg,color:colors.text}} aria-hidden="true">
              <strong>Aa</strong>
              {active?.name===name&&<Check size={16}/>}
              <span>{[colors.surface,colors.muted,colors.accent,colors.end].map((c,i)=><i key={i} style={{background:c}}/>)}</span>
            </span>
            <span>{name}</span>
          </button>)}
        </div>
        <div className="theme-bar"><h3>색상 직접 조정</h3><span>색상표 또는 HEX 코드</span></div>
        <div className="theme-fields">{colorKeys.map(k=><ColorInput key={k} name={colorFields[k]} value={current[k]} change={color=>apply({...current,[k]:color})}/>)}</div>
        <p className="theme-caption">강조색 두 가지는 제목과 버튼의 그라데이션에 사용됩니다. 같은 색으로 맞추면 단색이 됩니다.</p>
        {warnings.length>0&&<div className="theme-warning" role="status">
          <span>{warnings.map(k=>colorFields[k]).join(', ')} 색상이 배경과 잘 구분되지 않을 수 있습니다.</span>
          <Button type="button" variant="outline" size="sm" onClick={()=>apply(adjustContrast(current))}>대비 자동 조정</Button>
        </div>}
      </fieldset>
      <SitePreview theme={current} projectId={projectId}/>
    </div>
  </section>;
}
