@echo off
rem Trigger the running Chronote plugin. Override CHRONOTE_PORT if necessary.
if not defined CHRONOTE_PORT set "CHRONOTE_PORT=51235"
curl.exe -fsS --max-time 2 "http://127.0.0.1:%CHRONOTE_PORT%/toggle" >nul
