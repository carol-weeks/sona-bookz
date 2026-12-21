; SPDX-License-Identifier: AGPL-3.0-or-later
Unicode true
!include "MUI2.nsh"
Name "Sona Bookz"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Sona Bookz"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define UKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SonaBookz"
!define MUI_ICON "${SRC}/resources/app/icon.ico"
!insertmacro MUI_PAGE_LICENSE "${SRC}/LICENSE-SONA-BOOKZ.txt"
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\SonaBookz.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Section
  SetOutPath "$INSTDIR"
  File /r "${SRC}/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  Delete "$SMPROGRAMS\Sona Bookz.lnk"
  Delete "$DESKTOP\Sona Bookz.lnk"
  CreateShortcut "$SMPROGRAMS\Sona Bookz.lnk" "$INSTDIR\SonaBookz.exe" "" "$INSTDIR\resources\app\icon.ico"
  CreateShortcut "$DESKTOP\Sona Bookz.lnk" "$INSTDIR\SonaBookz.exe" "" "$INSTDIR\resources\app\icon.ico"
  WriteRegStr HKCU "${UKEY}" "DisplayName" "Sona Bookz"
  WriteRegStr HKCU "${UKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  Delete "$SMPROGRAMS\Sona Bookz.lnk"
  Delete "$DESKTOP\Sona Bookz.lnk"
  RMDir /r "$LOCALAPPDATA\Programs\Sona Bookz"
  DeleteRegKey HKCU "${UKEY}"
SectionEnd
