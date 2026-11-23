@echo off
rem Запуск PANDA Табель (Node.js)
cd /d "%~dp0"
if not exist node_modules (
    echo Установка зависимостей...
    call npm install
)
echo Запуск сервера PANDA...
call npm run start
pause
