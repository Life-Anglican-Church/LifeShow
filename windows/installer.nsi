Unicode true
Name "LifeSHOW"
OutFile "${OUTPUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\LifeSHOW"
InstallDirRegKey HKCU "Software\Life Anglican Church\LifeSHOW" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
Icon "lifeshow.ico"
UninstallIcon "lifeshow.ico"

!include "MUI2.nsh"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

VIProductVersion "${APP_VERSION}.0"
VIAddVersionKey "ProductName" "LifeSHOW"
VIAddVersionKey "CompanyName" "Life Anglican Church"
VIAddVersionKey "FileDescription" "LifeSHOW Windows installer"
VIAddVersionKey "FileVersion" "${APP_VERSION}"

Section "LifeSHOW"
  SetOutPath "$INSTDIR"
  File /r "${APP_DIR}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\LifeSHOW.lnk" "$INSTDIR\LifeSHOW.exe" "" "$INSTDIR\LifeSHOW.exe" 0
  WriteRegStr HKCU "Software\Life Anglican Church\LifeSHOW" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LifeSHOW" "DisplayName" "LifeSHOW"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LifeSHOW" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LifeSHOW" "DisplayIcon" "$INSTDIR\LifeSHOW.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LifeSHOW" "Publisher" "Life Anglican Church"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LifeSHOW" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LifeSHOW" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LifeSHOW" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LifeSHOW" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\LifeSHOW.lnk"
  Delete "$INSTDIR\Uninstall.exe"
  !include "${REMOVE_FILE}"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LifeSHOW"
  DeleteRegKey HKCU "Software\Life Anglican Church\LifeSHOW"
SectionEnd
