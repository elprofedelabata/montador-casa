@echo off
rem Renderiza en Blender la ultima escena exportada desde el simulador ("Exportar a Blender").
rem Uso: doble clic. Opcional: foto.bat [muestras] [ancho]   (por defecto 256 y 1920)
setlocal
chcp 65001 >nul
set "AQUI=%~dp0"
set "MUESTRAS=%~1"
if "%MUESTRAS%"=="" set "MUESTRAS=256"
set "ANCHO=%~2"
if "%ANCHO%"=="" set "ANCHO=1920"

rem Blender: el de la carpeta por defecto (la version mas nueva)
set "BLENDER="
for /f "delims=" %%B in ('dir /b /s /o:n "%ProgramFiles%\Blender Foundation\blender.exe" 2^>nul') do set "BLENDER=%%B"
if not defined BLENDER (
  echo No encuentro Blender en "%ProgramFiles%\Blender Foundation".
  pause
  exit /b 1
)

rem La escena: el .glb mas reciente del simulador en Descargas
set "ESCENA="
for /f "delims=" %%F in ('powershell -NoProfile -Command "$d=(New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path; Get-ChildItem -Path $d -Filter 'simulador-habitacion-2*.glb' | Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName"') do set "ESCENA=%%F"
if not defined ESCENA (
  echo No hay ninguna escena en Descargas. Pulsa "Exportar a Blender" en el simulador.
  pause
  exit /b 1
)

for /f "delims=" %%T in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HH-mm-ss"') do set "FECHA=%%T"
set "SALIDA=%AQUI%fotos\habitacion-2_%FECHA%.png"

echo Escena:  %ESCENA%
echo Blender: %BLENDER%
echo Calidad: %MUESTRAS% muestras, %ANCHO% px de ancho
echo.
"%BLENDER%" -b --factory-startup -P "%AQUI%render.py" -- "%ESCENA%" "%SALIDA%" %MUESTRAS% %ANCHO% | findstr /r /c:"Renderizando" /c:"Imagen guardada" /c:"Error" /c:"Traceback"
if exist "%SALIDA%" (
  start "" "%SALIDA%"
) else (
  echo.
  echo No se ha generado la imagen.
  pause
)
