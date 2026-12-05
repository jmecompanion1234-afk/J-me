@echo off
rem J-me, the desktop app: its own window (stays on top), a tray icon, and the sound of this
rem computer with no share dialog. Needs the developer install once: npm install, npm run setup.
cd /d "%~dp0"
start "" /b node_modules\.bin\electron.cmd desktop\main.mjs
