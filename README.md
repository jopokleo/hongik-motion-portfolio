# HONGIK KIM · GitHub 관리자 로그인 + 무료 D1

기존 D1 무료 업데이트를 적용한 github-project용입니다. GitHub 연결과 기존 D1 ID를 이어 씁니다. 포트폴리오 방문자는 공개 페이지를 바로 볼 수 있습니다. 관리자 권한은 jopokleo 계정의 고유 번호 39256780으로 확인합니다. OAuth 앱은 저장소 접근 권한을 요청하지 않습니다.

## 1. 내 PC에 업데이트 적용하기

ZIP을 풀고 apply-github-login.cjs 한 파일을 package.json이 있는 기존 github-project 안에 복사하세요. 그 폴더에서 PowerShell을 열어 아래 한 줄을 실행합니다.

```powershell
node .\apply-github-login.cjs
```

설치 후 wrangler.json에 본인 운영 주소와 관리자 계정 번호가 들어갑니다. 설치 전 기존 소스 수정과 충돌하면 파일 이름을 표시합니다. GitHub에 있는 코드는 PC에서 커밋하고 푸시할 때 반영됩니다.

## 2. GitHub OAuth 앱 등록 (개인 계정, 한 번만)

jopokleo로 GitHub에 로그인하고 https://github.com/settings/applications/new 에서 New OAuth App을 엽니다. 입력값은 아래와 같습니다.

| 입력란 | 값 |
|---|---|
| Application name | HONGIK Portfolio Admin |
| Homepage URL | https://hongik-motion-portfolio.jopokleo.workers.dev |
| Authorization callback URL | https://hongik-motion-portfolio.jopokleo.workers.dev/auth/github/callback |

Register application을 누릅니다. Client ID를 기록합니다. Generate a new client secret을 눌러 Client Secret을 개인 비밀번호 관리자에 보관하세요. Device Flow는 사용하지 않습니다. Client Secret은 채팅, 코드, wrangler.json, GitHub 커밋에 입력하지 않습니다.

## 3. 이미 만든 D1을 연결하고 첫 배포하기

기존 매뉴얼의 Zero Trust 및 이메일 인증 설정(7~8쪽)은 생략합니다. 9쪽의 설정은 D1 ID만 확인하면 됩니다. PowerShell에서 아래 명령으로 설정 파일을 엽니다.

```powershell
notepad .\wrangler.json
```

DB 항목의 database_id가 00000000으로 시작하는 예시라면 본인 Cloudflare 대시보드 → D1 → hongik-portfolio의 실제 UUID로 바꾸고 저장합니다. PORTFOLIO_ORIGIN과 OWNER_GITHUB_ID는 이번 업데이트가 설정합니다. 기존에 Access 앱을 운영 주소에 적용했다면 해당 앱의 보호가 GitHub 로그인 앞에서 동작하므로 확인하세요.

아래 명령을 하나씩 실행합니다. 마이그레이션은 아직 적용되지 않은 파일을 적용합니다. 0002_admin_sessions가 관리자 세션 저장용입니다. 처음 이전하는 경우에만 원본 private-backup을 가져옵니다. 새 사이트에서 이미 작품을 수정했다면 restore 두 줄은 생략합니다.

```powershell
npx.cmd wrangler d1 migrations apply DB --remote --config wrangler.json
npm.cmd run restore -- ../private-backup --verify
npm.cmd run restore -- ../private-backup --remote
npm.cmd test
npm.cmd run build
npm.cmd run test:api -- ../private-backup
npm.cmd run deploy
```

## 4. Cloudflare에 GitHub 로그인 값 등록하기

위에서 Worker 첫 배포를 끝낸 뒤 다음 한 줄을 실행합니다.

```powershell
npx.cmd wrangler secret put GITHUB_CLIENT_ID --config wrangler.json
```

값을 묻는 입력란에 2단계의 Client ID만 붙여 넣고 Enter를 누르세요. 완료되면 아래 명령을 실행합니다.

```powershell
npx.cmd wrangler secret put GITHUB_CLIENT_SECRET --config wrangler.json
```

이번에는 Client Secret만 입력합니다. 이 값들은 Worker에 저장됩니다. 별도의 관리자 비밀번호는 없습니다. 이 두 명령으로 값이 반영된 뒤 공개 주소에서 관리자 링크를 엽니다.

## 5. 로그인 확인

https://hongik-motion-portfolio.jopokleo.workers.dev/admin → GitHub로 로그인 → GitHub 승인 → 편집기가 열리는지 확인합니다. 로그아웃하면 다시 로그인 화면이 표시됩니다. 세션은 최대 8시간 유효합니다. 다른 GitHub 계정은 인증을 마쳐도 편집 권한이 부여되지 않습니다. 로그인 설정 미완료 문구가 보이면 Worker 이름과 두 GitHub 값이 같은 앱의 것인지, 콜백 오류면 등록한 HTTPS 주소가 정확한지 확인하세요.

## GitHub 소스 보관

변경 내용을 확인한 뒤 반영하세요. private-backup은 github-project 바깥에 둡니다.

```powershell
git status --short
git add .
git commit -m "Use GitHub login for portfolio admin"
git push
```

GitHub Actions를 이미 사용 중이라면 WRANGLER_CONFIG_JSON 시크릿을 변경된 wrangler.json 내용으로 갱신합니다. 로그인용 Client Secret은 Cloudflare에만 둡니다. 일반 작품 편집에는 재배포가 필요 없습니다.

공식 안내: https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app · https://developers.cloudflare.com/workers/configuration/secrets/
