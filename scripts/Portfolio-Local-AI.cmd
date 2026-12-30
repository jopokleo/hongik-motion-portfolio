@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title Portfolio - Local AI
cd /d "%SystemRoot%\System32"
set "AI_EXE=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
if not exist "%AI_EXE%" for %%O in (ollama.exe) do set "AI_EXE=%%~$PATH:O"
if not defined AI_EXE goto install
if not exist "%AI_EXE%" goto install

rem Scope these settings to this launcher and its dedicated local server only.
set "OLLAMA_HOST=127.0.0.1:11439"
set "OLLAMA_ORIGINS=https://hongik-motion-portfolio.jopokleo.workers.dev"
set "OLLAMA_NO_CLOUD=1"
set "OLLAMA_DEBUG=0"
set "OLLAMA_NUM_PARALLEL=1"
set "NO_PROXY=localhost,127.0.0.1"
set "MODEL=qwen3.5:9b"
echo [1/3] 이 PC에서 클라우드를 끈 Ollama 서버를 준비합니다.
echo 작업이 끝날 때까지 Portfolio Local AI Server 창을 열어 두세요.
curl.exe --noproxy "*" -fs --max-time 2 http://127.0.0.1:11439/api/version >nul
if not errorlevel 1 goto check
start "Portfolio Local AI Server - Close after drafting" "%AI_EXE%" serve
for /l %%I in (1,1,25) do (
  timeout /t 1 /nobreak >nul
  curl.exe --noproxy "*" -fs --max-time 2 http://127.0.0.1:11439/api/version >nul
  if not errorlevel 1 goto check
)
echo 서버가 시작되지 않았습니다. Ollama를 업데이트한 후 다시 실행해 주세요.
goto fail

:check
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $w=New-Object Net.WebClient; $w.Proxy=$null; $state=$w.DownloadString('http://127.0.0.1:11439/api/status') | ConvertFrom-Json; if ($state.cloud.disabled -ne $true) {exit 1}"
if errorlevel 1 (
  echo 로컬 전용 모드를 확인할 수 없습니다. 열어 둔 전용 서버 창을 닫고 최신 Ollama로 다시 시도하세요.
  goto fail
)
echo [2/3] %MODEL% 모델을 확인합니다.
"%AI_EXE%" show %MODEL% >nul 2>&1
if not errorlevel 1 goto launch
echo 처음 한 번 모델 약 6.6GB를 내려받습니다. 이 단계에서 영상에 접근하지 않습니다.
"%AI_EXE%" pull %MODEL%
if errorlevel 1 (
  echo 다운로드에 실패했습니다. 인터넷 연결과 디스크 여유 공간을 확인한 후 다시 실행하세요.
  goto fail
)
:launch
echo [3/3] 관리자 화면을 엽니다. 이 사이트의 로컬 네트워크 접근 요청을 허용하세요.
start "" "https://hongik-motion-portfolio.jopokleo.workers.dev/admin"
timeout /t 4 /nobreak >nul
exit /b 0

:install
echo Ollama가 필요합니다. 공식 윈도우 설치 페이지를 엽니다.
echo 설치가 끝나면 이 파일을 다시 실행해 주세요.
start "" "https://ollama.com/download/windows"
:fail
pause
exit /b 1
