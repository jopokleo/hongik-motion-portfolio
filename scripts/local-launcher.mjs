import {readFileSync,writeFileSync} from 'node:fs';
import {strToU8,zipSync} from 'fflate';

const command=readFileSync(new URL('Portfolio-Local-AI.cmd',import.meta.url),'utf8');
const help=`MYBOX 비공개 초안 · Windows 10 22H2 / Windows 11

1. https://ollama.com/download/windows 에서 최신 Ollama를 설치하세요.
2. 압축을 푼 뒤 Portfolio-Local-AI.cmd를 실행하세요.
   처음에는 이미지 분석이 가능한 Qwen3.5 9B 모델 약 6.6GB를 받습니다.
   전용 서버 창은 작업이 끝날 때까지 켜 두세요.
3. 자동으로 열린 관리자 화면에서 GitHub로 로그인하세요.
   영상 가져오기 → MYBOX 영상 선택 → 원하는 폴더 → 이 폴더 일괄 등록 · AI 초안을 엽니다.
4. PC 연결 확인을 누릅니다. 브라우저가 물으면 이 사이트의 로컬 네트워크 접근을 허용하세요.
5. ‘하이라이트 사진 6장 자동 등록’을 확인하고 ‘등록할 영상 확인’에서 영상을 고른 뒤 ‘AI 초안 작성·저장’을 누르세요.
   글만 작성하려면 사진 자동 등록을 해제하세요.
   처음에는 한 편으로 시험해 보세요. 작업하는 동안 PC와 관리자 탭을 열어 두세요.
6. 저장한 초안 검토에서 원본 재생과 장면별 시간을 확인하고 내용을 수정하세요.
   담당 업무와 프로그램은 직접 채우세요. 갤러리에 공개를 켜고 저장해야 공개됩니다.
7. 작업이 끝나면 Portfolio Local AI Server 창을 닫으세요. 다음에도 같은 실행 파일을 쓰면 됩니다.

이 실행 파일은 PC의 127.0.0.1:11439에서 전용 Ollama를 실행합니다.
기존 Ollama 환경 변수를 영구적으로 바꾸지 않습니다.
영상은 포트폴리오의 기존 MYBOX 관리자 연결을 통해 읽습니다.
음성은 분석하지 않습니다. 6컷 분석용 이미지는 내 PC의 Ollama에서만 처리합니다.
사진 자동 등록을 켜면 선별한 장면 최대 6장과 대표 이미지 미리보기를 포트폴리오에 비공개로 저장합니다.
이미 만든 비공개 초안은 작품 관리에서 여러 개 선택하고 ‘사진 6장’을 눌러 부족한 사진을 추가한 뒤 변경 내용을 저장하세요.
작품 정보, 파일명, 원본 연결 정보, 장면별 설명과 시간은 사이트의 비공개 초안에 저장됩니다.
원본을 공개하면 방문자가 사이트에서 영상을 재생하고 저장할 수 있습니다.

오류가 생기면 전용 서버 창을 닫고 Ollama를 업데이트한 후 실행 파일을 다시 열어 주세요.
브라우저에서 연결 권한을 거부했다면 사이트 설정에서 로컬 네트워크 권한을 확인하세요.
파일이 재생되지 않으면 브라우저에서 재생 가능한 H.264 MP4 사본을 MYBOX에 추가해 주세요.
`;
const bytes=t=>strToU8(t.replace(/\r?\n/g,'\r\n'));
const bundle=zipSync({
  'Portfolio-Local-AI.cmd':bytes(command),
  'README.txt':bytes('\ufeff'+help),
},{level:6,mtime:new Date(2026,11,30)});
writeFileSync(new URL('../public/Portfolio-Local-AI-Windows.zip',import.meta.url),bundle);
