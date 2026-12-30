@echo off
title Bingo Familiar - NO CERRAR
cd /d "%~dp0"
if not exist node_modules call npm install
if not exist dist call npm run build
node servidor\iniciar.mjs
pause
