; Extra steps for the Windows installer (Tauri runs these NSIS hooks).

; Upgrade a legacy enabled command for this installation before the app can
; start at sign-in. Keep the value name and any Startup Apps preference.
!macro NSIS_HOOK_POSTINSTALL
  Push $0
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "NothingXMac"
  StrCmp $0 '"$INSTDIR\${MAINBINARYNAME}.exe"' 0 +2
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "NothingXMac" '"$INSTDIR\${MAINBINARYNAME}.exe" --startup'
  Pop $0
!macroend

; Uninstalling also removes the "Start with Windows" entry, which would
; otherwise keep pointing at the deleted app. The value name matches RUN_VALUE
; in src/platform/windows.rs.
!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "NothingXMac"
!macroend
