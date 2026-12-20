Unicode true
!include MUI2.nsh
; Wtyczka WinShell jest dodatkiem: aplikacja i tak uzupełnia skrót przy pierwszym uruchomieniu.
!ifdef WTYCZKI
  !addplugindir /x86-unicode "${WTYCZKI}"
!endif
Name "Czujka"
OutFile "${WYNIK}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Czujka"
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "Czujka ${WERSJA}"
VIProductVersion "${WERSJA}.0"
VIAddVersionKey /LANG=1045 "ProductName" "Czujka"
VIAddVersionKey /LANG=1045 "FileDescription" "Instalator aplikacji Czujka"
VIAddVersionKey /LANG=1045 "FileVersion" "${WERSJA}"
VIAddVersionKey /LANG=1045 "LegalCopyright" "Czujka"
!define MUI_ICON "${IKONA}"
!define MUI_UNICON "${IKONA}"
!define MUI_FINISHPAGE_TITLE "Czujka jest zainstalowana"
!define MUI_FINISHPAGE_TEXT "Aplikacja działa w tle także po zamknięciu okna. Znajdziesz ją przy zegarze, czasem pod strzałką."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Czujka.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Uruchom Czujkę"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Polish"
!define ODINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\Czujka"

!macro Zamknij
  IfFileExists "$INSTDIR\Czujka.exe" 0 +5
    ExecWait '"$INSTDIR\Czujka.exe" --zamknij'
    Sleep 1500
    nsExec::Exec 'taskkill /F /IM Czujka.exe'
    Pop $0
!macroend

Section
  !insertmacro Zamknij
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  SetOutPath "$INSTDIR"
  File /r "${PLIKI}\*.*"
  WriteUninstaller "$INSTDIR\Odinstaluj.exe"
  CreateShortCut "$SMPROGRAMS\Czujka.lnk" "$INSTDIR\Czujka.exe"
  ; Bez tego identyfikatora Windows nie pokazuje powiadomień aplikacji.
  !ifdef WTYCZKI
    WinShell::SetLnkAUMI "$SMPROGRAMS\Czujka.lnk" "pl.czujka.app"
  !endif
  CreateShortCut "$DESKTOP\Czujka.lnk" "$INSTDIR\Czujka.exe"
  WriteRegStr HKCU "${ODINST}" "DisplayName" "Czujka"
  WriteRegStr HKCU "${ODINST}" "DisplayVersion" "${WERSJA}"
  WriteRegStr HKCU "${ODINST}" "Publisher" "Czujka"
  WriteRegStr HKCU "${ODINST}" "DisplayIcon" "$INSTDIR\Czujka.exe"
  WriteRegStr HKCU "${ODINST}" "UninstallString" '"$INSTDIR\Odinstaluj.exe"'
  WriteRegDWORD HKCU "${ODINST}" "NoModify" 1
  WriteRegDWORD HKCU "${ODINST}" "NoRepair" 1
  ; Przy aktualizacji z aplikacji instalator działa po cichu i sam uruchamia nową wersję.
  IfSilent 0 +2
    Exec '"$INSTDIR\Czujka.exe" --ukryty'
SectionEnd

Section "Uninstall"
  !insertmacro Zamknij
  Delete "$SMPROGRAMS\Czujka.lnk"
  Delete "$DESKTOP\Czujka.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${ODINST}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "pl.czujka.app"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.Czujka"
  MessageBox MB_YESNO|MB_DEFBUTTON2 "Usunąć też zapisane oferty i ustawienia?" /SD IDNO IDNO koniec
    RMDir /r "$APPDATA\Czujka"
  koniec:
SectionEnd
