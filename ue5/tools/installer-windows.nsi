; NSIS 3 Installer Script for Zero G Diary (Aurora) — Win64 Public Alpha
; Compile on Windows (or syntax-check on Linux with makensis):
;   makensis -DAPP_VERSION=0.3.0-alpha.1 -DSRC_DIR=... -DOUT_FILE=... installer-windows.nsi

Unicode True
SetCompressor /SOLID lzma
RequestExecutionLevel admin

!ifndef APP_VERSION
  !define APP_VERSION "0.3.0-alpha.1"
!endif
!ifndef SRC_DIR
  !define SRC_DIR "dist-win\Windows"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "ZeroGDiary-${APP_VERSION}-win64-setup.exe"
!endif
!ifndef ICON_FILE
  !define ICON_FILE "..\Aurora\Build\Windows\Application.ico"
!endif

!define APP_NAME "Zero G Diary"
!define APP_EXE "Aurora.exe"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZeroGDiary"

Name "${APP_NAME} ${APP_VERSION}"
OutFile "${OUT_FILE}"
InstallDir "$PROGRAMFILES64\${APP_NAME}"
InstallDirRegKey HKLM "${UNINSTALL_KEY}" "InstallLocation"
ShowInstDetails show
ShowUnInstDetails show

!include "MUI2.nsh"
!include "x64.nsh"

!define MUI_ABORTWARNING
!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"

!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_PARAMETERS "-SaveToUserDir -ResX=1920 -ResY=1080 -windowed"
!define MUI_FINISHPAGE_SHOWREADME "$INSTDIR\README-RU.txt"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${SRC_DIR}\THIRD-PARTY-LICENSES.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "English"

Section "Zero G Diary (Core)" SecCore
  SectionIn RO
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP|MB_OK "Zero G Diary requires 64-bit Windows 10 or Windows 11."
    Abort
  ${EndIf}

  SetShellVarContext all
  SetOutPath "$INSTDIR"
  File /r "${SRC_DIR}\*.*"

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "-SaveToUserDir -ResX=1920 -ResY=1080 -windowed" "$INSTDIR\${APP_EXE}" 0
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\Uninstall ${APP_NAME}.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "-SaveToUserDir -ResX=1920 -ResY=1080 -windowed" "$INSTDIR\${APP_EXE}" 0

  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayName" "${APP_NAME} ${APP_VERSION}"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "Publisher" "Zero G Diary"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoRepair" 1

  ; Check MSVC x64 Runtime presence (VC++ 2015-2022 Redistributable).
  ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\X64" "Installed"
  ${If} $0 != 1
    MessageBox MB_ICONINFORMATION|MB_OK "Note: Microsoft Visual C++ 2015-2022 Redistributable (x64) was not detected in the registry. If Aurora.exe asks for vcruntime140.dll, install VC_redist.x64.exe from Microsoft."
  ${EndIf}
SectionEnd

Section "Uninstall"
  SetShellVarContext all
  Delete "$DESKTOP\${APP_NAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APP_NAME}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKLM "${UNINSTALL_KEY}"
SectionEnd
