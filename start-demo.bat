@echo off
rem Запуск PANDA Табель в DEMO-режиме
cd /d "%~dp0"
set NODE_ENV=demo
if not exist node_modules (
    echo Установка зависимостей...
    call npm install
)
echo Запуск DEMO-сервера на порту 8081...
node server/index.js