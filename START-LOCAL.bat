@echo off
echo ==========================================
echo   ATELIER VIOLETA - DEMO WHITE LABEL
echo ==========================================
echo.
echo Modo demostracion: no usa Firebase ni Google Calendar.
echo Los datos se guardan solo en este navegador.
echo.
echo Abrir luego: http://localhost:8080
echo Panel admin: boton de ajustes del pie -^> contrasena demo2026
echo Ctrl+C para detener
echo.
call npx --yes serve -l 8080 .
