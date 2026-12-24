; Custom NSIS hooks for PSP Wireless Pad v1.0.0 (electron-builder)
; Preserves strict Windows security defaults:
; - Only offers an optional Private-network firewall rule for TCP port 8765
; - Never touches Public firewall profiles or disables Windows Defender Firewall
; - Never installs kernel drivers (ViGEmBus stays manual and optional)
; - Preserves all user settings inside %APPDATA%\PSP Wireless Pad on upgrade/uninstall

!macro customInit
  ; Warn gently if an earlier instance is running so files can be updated cleanly
  System::Call 'kernel32::OpenMutexW(i 0x00100000, i 0, w "com.pspwirelesspad.desktop") i .r0'
  ${If} $0 != 0
    System::Call 'kernel32::CloseHandle(i r0)'
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "PSP Wireless Pad appears to be running.$\r$\n$\r$\nPlease exit it from the system tray (Exit Application) before continuing." /SD IDCANCEL IDOK psp_wp_continue_init
    Abort
    psp_wp_continue_init:
  ${EndIf}
!macroend

!macro customInstall
  ; Ask explicitly before adding a Private-network-only Windows Firewall rule
  ; for phone pairing on TCP port 8765.
  MessageBox MB_YESNO|MB_ICONQUESTION "Allow PSP Wireless Pad to receive connections from your Android phone on your Private Wi-Fi or hotspot network (TCP port 8765)?$\r$\n$\r$\nPublic networks stay blocked and Windows Firewall stays enabled." /SD IDNO IDYES psp_wp_add_fw IDNO psp_wp_skip_fw

  psp_wp_add_fw:
    ; Remove any older rule with the same name first to avoid duplicates
    nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="PSP Wireless Pad Host"'
    nsExec::ExecToLog 'netsh advfirewall firewall add rule name="PSP Wireless Pad Host" dir=in action=allow protocol=TCP localport=8765 profile=private'
  psp_wp_skip_fw:
!macroend

!macro customUnInstall
  ; Clean up only our exact optional Private-network firewall rule.
  ; User profiles, layouts, and mappings in %APPDATA%\PSP Wireless Pad are preserved.
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="PSP Wireless Pad Host"'
!macroend
