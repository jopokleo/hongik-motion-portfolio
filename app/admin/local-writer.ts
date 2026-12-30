import type {ModelCall} from '../../lib/draft-writer.ts';

// No configurable host, HTTP redirects, inference proxy or cloud fallback.
// The Windows launcher starts a separate Ollama process with cloud disabled.
const host='http://127.0.0.1:11439';
const model='qwen3.5:9b:local';
export class LocalError extends Error {}

type LocalResponse={
  cloud?:{disabled?:boolean};remote_host?:string;remote_model?:string;
  details?:{format?:string};capabilities?:string[];message?:{content?:string};
};

async function request(path:'status'|'show'|'chat',signal:AbortSignal,body?:object){
  signal.throwIfAborted();
  try{
    const response=await fetch(host+'/api/'+path,{
      ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),
      credentials:'omit',mode:'cors',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
      signal:AbortSignal.any([signal,AbortSignal.timeout(path==='chat'?240000:30000)]),
    });
    if(!response.ok){
      if(path==='status')throw new LocalError('최신 Ollama를 설치한 뒤 전용 실행 파일을 다시 열어 주세요.');
      if(path==='show')throw new LocalError('로컬 Qwen3.5 9B 모델을 찾을 수 없습니다. 전용 실행 파일의 다운로드가 끝났는지 확인해 주세요.');
      throw new LocalError('PC 모델 실행에 실패했습니다. Ollama 버전과 사용 가능한 메모리를 확인해 주세요.');
    }
    return await response.json() as LocalResponse;
  }catch(e){
    if(signal.aborted)throw signal.reason;
    if(e instanceof LocalError)throw e;
    if(e instanceof Error&&e.name==='TimeoutError')throw new LocalError('PC 응답이 늦어 분석을 중단했습니다. 다른 GPU 작업을 종료한 후 다시 시도해 주세요.');
    throw new LocalError('PC에 연결할 수 없습니다. 전용 실행 창과 이 사이트의 로컬 네트워크 접근 권한을 확인해 주세요.');
  }
}

async function checkLocalOnly(signal:AbortSignal){
  const status=await request('status',signal);
  if(status?.cloud?.disabled!==true)throw new LocalError('클라우드 차단을 확인하지 못해 분석을 중단했습니다. 전용 실행 파일로 다시 시작해 주세요.');
}

export async function localWriter(signal:AbortSignal,report:(message:string)=>void):Promise<ModelCall>{
  report('Ollama 로컬 전용 모드 확인 중');
  await checkLocalOnly(signal);
  const info=await request('show',signal,{model});
  if(info?.remote_host||info?.remote_model||info?.details?.format!=='gguf'||!info?.capabilities?.includes('vision')){
    throw new LocalError('PC에 저장된 이미지 분석 모델인지 확인할 수 없습니다. 전용 실행 파일로 모델을 준비해 주세요.');
  }
  return async({system,text,image,format})=>{
    await checkLocalOnly(signal);
    const user:{role:string;content:string;images?:string[]}={role:'user',content:text};
    if(image){
      if(!image.startsWith('data:image/jpeg;base64,/9j/'))throw new LocalError('분석용 장면을 확인할 수 없습니다.');
      user.images=[image.slice('data:image/jpeg;base64,'.length)];
    }
    const result=await request('chat',signal,{
      model,stream:false,think:false,format,keep_alive:'5m',
      messages:[{role:'system',content:system},user],
      options:{num_ctx:8192,num_predict:1200,temperature:image?0.1:0.35},
    });
    if(result?.remote_host||result?.remote_model||typeof result?.message?.content!=='string')
      throw new LocalError('PC에서 정상적인 응답을 받지 못했습니다.');
    return result.message.content;
  };
}
