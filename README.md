# HONGIK KIM · 포트폴리오 이전 매뉴얼

2026년 12월 9일 · Windows PowerShell 기준 · GitHub + Cloudflare Workers

## 1. 압축을 풀고 소스만 GitHub에 올리기

이전 ZIP을 PC에 풀면 `github-project`와 `private-backup`이 나란히 있습니다. **GitHub에 올릴 폴더는 github-project 하나입니다.** 백업에는 프로필 연락처, 작품 설명, 관리자에게만 보이는 초안까지 포함될 수 있습니다. 원본 ZIP과 private-backup은 개인 보관용입니다.

| 구성 | 들어 있는 내용 |
|---|---|
| github-project | 기존 메인·갤러리·작품 상세·소개 디자인, 관리자 편집기, 영상 프레임 추출·업로드 소스 |
| private-backup/portfolio-backup.json | 운영 리비전 13의 프로필, 8개 카테고리, 작품 1개, 이미지 목록 |
| private-backup/media/ 및 media.json | R2에 등록된 JPEG 6개 원본 및 파일별 SHA-256 |
| wrangler.example.json · scripts/restore.mjs | 새 서버 설정 양식과 데이터·이미지 복원 도구 |
| .github/workflows/deploy.yml | 최초 이전 후 GitHub 화면에서 다시 배포하는 작업 |

Git과 Node.js 24 LTS를 설치합니다. GitHub에서 **New repository**를 눌러 개인 계정에 비공개(Private) 빈 저장소를 만듭니다. README 자동 생성은 끕니다. 압축을 푼 폴더에서 PowerShell을 열고 다음을 실행합니다. remote add 줄의 주소는 GitHub에 표시된 실제 HTTPS 주소로 바꿉니다.

```powershell
cd github-project
git init -b main
git add .
git status --short
git commit -m "Import motion and 3D portfolio"
git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
git push -u origin main
```

첫 커밋에서 작성자를 요구하면 Git이 안내하는 user.name과 user.email을 설정합니다. GitHub 로그인 창에서 계정을 인증합니다. GitHub Desktop을 사용한다면 이 폴더에 저장소를 만든 뒤 Publish repository에서 비공개 옵션을 선택해도 됩니다.

## 2. PC에서 백업과 화면 확인하기

이후 모든 명령은 `github-project` 안에서 실행합니다. PowerShell 실행 정책이 npm 실행을 막으면 명령의 npm과 npx를 각각 npm.cmd, npx.cmd로 입력합니다. macOS/Linux에서는 Copy-Item 대신 cp를 사용합니다.

```powershell
Copy-Item wrangler.example.json wrangler.json
npm ci
npm run restore -- ../private-backup --verify
npx wrangler d1 migrations apply DB --local --config wrangler.json
npm run restore -- ../private-backup --local
npm run dev
```

터미널의 Local 주소를 열어 메인, 갤러리, 3D 스캔 타깃 키트 상세, 소개를 확인합니다. Ctrl+C로 종료합니다. 로컬에서는 공개 페이지를 확인할 수 있습니다. 관리자 화면은 3단계의 Cloudflare Access 인증을 사용합니다.

복원 도구는 원본 파일의 크기·형식·해시와 작품의 이미지 참조를 확인한 뒤, 이미지를 올리고 다시 내려받아 대조합니다. 마지막에 문서와 이미지 메타데이터를 저장합니다. 같은 백업을 다시 실행할 수 있으며 기존 데이터와 다르면 중단합니다. D1의 옛 ChatGPT 계정 식별자는 이관 대상에서 제외되며, 가져온 이미지의 소유자 표시는 migration으로 기록됩니다.

## 3. Cloudflare에 실행 환경 만들기

Cloudflare 대시보드에서 본인 계정을 선택하고 Workers의 계정 서브도메인을 설정합니다. R2 사용을 활성화합니다. 가입 화면에서 표시하는 결제 수단·무료 사용량·초과 요금을 확인합니다. 로그인 후 계정이 맞는지 보고 **새 D1과 전용 R2 버킷**을 만듭니다.

```powershell
npx wrangler login
npx wrangler whoami
npx wrangler d1 create hongik-portfolio
npx wrangler r2 bucket create hongik-portfolio-media
```

`wrangler.json`에서 DB의 database_id를 방금 출력된 UUID로 교체합니다. 생성 명령이 자동 설정 추가를 제안하면 기존 항목의 ID만 교체해 DB 바인딩이 한 개가 되게 합니다. 이름을 바꾸면 database_name·bucket_name도 일치시킵니다. **DB, BUCKET, ASSETS**는 코드에서 참조하는 이름입니다. R2 버킷은 비공개 상태로 두며 이미지 요청은 Worker가 처리합니다.

Cloudflare Zero Trust에서 로그인 수단(예: 이메일 일회용 코드)을 활성화합니다. Access → Applications에서 Self-hosted 앱을 만들고, 사용할 호스트의 **admin 및 api/admin 경로와 각각의 하위 경로**를 같은 앱으로 보호합니다. 경로를 직접 등록하는 화면에서는 `/admin`, `/admin/*`, `/api/admin`, `/api/admin/*`를 지정합니다. 홈과 공개 갤러리는 방문자가 로그인 없이 볼 수 있게 둡니다. 작업자 전체를 보호하는 옵션을 켜면 첫 화면부터 방문자 로그인이 필요합니다.

Allow 정책에서 본인 이메일 한 개를 허용합니다. 아래 세 값을 wrangler.json의 vars에 기입합니다. 운영 도메인을 아직 준비 중이면 4단계 배포 후 출력된 workers.dev 주소로 호스트를 확정하고 설정을 마친 뒤 다시 빌드·배포합니다. 경로별 등록을 지원하는 사용자 도메인을 사용할 수도 있습니다.

| 설정 | 어디에서 가져오는지 |
|---|---|
| ACCESS_TEAM | 팀 도메인에서 .cloudflareaccess.com 앞부분만 입력 |
| ACCESS_AUD | 방금 만든 Access 애플리케이션의 Application Audience(AUD) Tag |
| ADMIN_EMAIL | Allow 정책에서 허용한 관리자 이메일 |

## 4. 원격 복원 후 첫 배포

기존 사이트에서 편집한 내용이 있다면 **하단 관리자 아이콘 → 로그인 → 변경 내용 저장 → 이전용 백업 ZIP**을 누릅니다. 새 ZIP 안의 portfolio-backup.json, media.json, media 폴더를 한 묶음으로 별도의 빈 폴더에 풀고 다음 명령의 백업 경로를 그 폴더로 바꿉니다. 운영 전환까지 한쪽에서만 편집해야 저장본이 갈라지지 않습니다.

```powershell
npm run restore -- ../private-backup --verify
npx wrangler d1 migrations apply DB --remote --config wrangler.json
npm run restore -- ../private-backup --remote
npm test
npm run build
npm run test:api -- ../private-backup
npm run deploy
```

배포 명령이 출력한 HTTPS 주소를 엽니다. GitHub Pages는 정적 웹 호스팅이고 이 프로젝트의 편집·업로드·데이터 저장은 Worker에서 실행됩니다. 영상은 기존 YouTube 링크로 재생합니다. 로컬 MP4에서 화면을 추출했다면 그 MP4는 기존 사이트에도 저장되지 않으므로 영상 원본은 별도로 보관합니다.

**나중에 GitHub에서 재배포하는 방법.** 저장소 Settings → Secrets and variables → Actions → New repository secret에서 다음 값을 등록합니다. Actions → Deploy portfolio → Run workflow에서 main을 선택하면 테스트와 빌드 후 코드를 배포합니다. 이 작업은 작품 데이터를 다시 가져오지 않습니다.

| GitHub Secret | 값 |
|---|---|
| CLOUDFLARE_ACCOUNT_ID | 대상 Cloudflare 계정의 Account ID |
| CLOUDFLARE_API_TOKEN | 해당 계정에 제한한 Workers 배포용 토큰. Cloudflare의 Edit Cloudflare Workers 템플릿을 기준으로 발급 |
| WRANGLER_CONFIG_JSON | 운영용 wrangler.json 파일의 전체 텍스트 |

## 5. 새 주소 확인 및 복구

| 확인할 화면 | 합격 기준 |
|---|---|
| 메인·갤러리·소개 | 대표 영상, 필터 8개 카테고리와 전체, 프로필·연락처가 기존 운영본과 일치 |
| 3D 스캔 타깃 키트 상세 | 제목·담당 업무·사용 도구·영상·스틸컷 6장이 표시되고 새로고침해도 유지 |
| 관리자 | 시크릿 창의 관리자 경로는 로그인 필요. 본인 이메일 로그인 후 편집기가 열림 |
| 편집·업로드 | 비공개 테스트 작품에 사진 1장을 올려 저장하고 다시 열어 확인. 공개 갤러리에는 표시되지 않아야 함 |
| 재백업 | 새 사이트 관리자에서 받은 백업을 --verify로 검사. 테스트 작품을 정리한 뒤 최종 백업 보관 |

검사 후 이력서, PDF, 노션, SNS에 적힌 링크를 새 주소로 갱신합니다. 별도 소유 도메인은 Worker → Domains 또는 Settings → Domains & Routes에서 연결합니다. ChatGPT가 발급한 chatgpt.site 주소는 기존 사이트를 가리킵니다. 새 주소가 안정될 때까지 기존 사이트와 전환 직전 백업을 보관하세요.

**문제가 생기면** 방문자 링크를 기존 주소로 되돌립니다. 개인 도메인을 전환했다면 기록해 둔 이전 도메인 연결로 복구합니다. 새 사이트에서 이미 편집했다면 먼저 그쪽의 백업 ZIP을 받습니다. 코드 문제는 이전 Git 커밋을 재배포하고, 데이터 복구는 새 D1·R2에 검증한 백업을 복원해 바인딩을 전환합니다.

| 증상 | 확인할 곳 |
|---|---|
| 샘플 작품 3개만 표시 | 로컬·원격 대상과 D1 ID를 점검. 해당 DB에서 복원 완료 메시지 확인 |
| 이미지 404 | 같은 버킷에 원본이 있는지, BUCKET 이름과 DB가 짝이 맞는지 확인 |
| 관리자 로그인 반복 또는 401/403 | 두 관리자 경로가 같은 Access 앱인지, 팀 이름·AUD·허용 이메일이 맞는지 점검한 뒤 재배포 |
| 데이터 불일치로 복원 중단 | 대상 계정과 바인딩 확인. 기존 데이터를 보관하고 빈 DB·전용 버킷으로 복원 |

**공식 문서** · [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) · [Workers Vite](https://developers.cloudflare.com/workers/vite-plugin/get-started/) · [Access 경로](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/) · [JWT 검증](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) · [R2 명령](https://developers.cloudflare.com/workers/wrangler/commands/r2/)

기존 운영 주소 · [HONGIK KIM — Motion & 3D](https://hongik-motion-portfolio.jopokleo.chatgpt.site/)
