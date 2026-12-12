@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Montando a pasta "para-o-github" com os arquivos que vao para o repositorio...
node scripts\preparar-github.mjs
if errorlevel 1 (
  echo.
  echo Deu problema. Veja a mensagem acima.
) else (
  start "" explorer "%~dp0para-o-github"
)
echo.
pause
