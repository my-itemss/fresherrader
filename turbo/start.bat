@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
if not exist data\browser call npm run setup
npm start
