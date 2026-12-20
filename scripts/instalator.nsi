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
VIAddVersionKey /LANG=1045 "FileDescription" "Czujka Setup"
VIAddVersionKey /LANG=1045 "FileVersion" "${WERSJA}"
VIAddVersionKey /LANG=1045 "LegalCopyright" "Czujka"
!define MUI_ICON "${IKONA}"
!define MUI_UNICON "${IKONA}"
; Teksty w 8 językach składa scripts/package.sh z plików i18n/. Instalator wybiera język systemu.
!define MUI_FINISHPAGE_TITLE "$(TYTUL)"
!define MUI_FINISHPAGE_TEXT "$(OPIS)"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Czujka.exe"
!define MUI_FINISHPAGE_RUN_TEXT "$(URUCHOM)"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!include "${JEZYKI}"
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
  MessageBox MB_YESNO|MB_DEFBUTTON2 "$(USUNAC)" /SD IDNO IDNO koniec
    RMDir /r "$APPDATA\Czujka"
  koniec:
SectionEnd
