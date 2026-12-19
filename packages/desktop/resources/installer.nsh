; The uninstaller is cut from an intermediate installer build; off Windows electron-builder copies that
; exe header as is instead of patching in the uninstall icon, so that build carries it as its own icon.
!ifdef BUILD_UNINSTALLER
  !undef MUI_ICON
  !define MUI_ICON "${MUI_UNICON}"
!endif

; A new install is always for the current user, without the page that offers one for all users: such
; an install never needs administrator rights, so the game can update itself on any account. A copy
; already installed for all users keeps that mode, so installing over it replaces it in place.
!macro customInstallMode
  ${if} $hasPerMachineInstallation != "1"
    StrCpy $isForceCurrentInstall "1"
  ${endif}
!macroend

; The finish page, as the stock installer builds it, except after an update the game started itself:
; that run shows only the progress page, then starts the game again and leaves without a click.
!macro customFinishPage
  Function StartApp
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${else}
      StrCpy $1 ""
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  Function skipFinishPageIfUpdated
    ${if} ${isUpdated}
      Call StartApp
      Quit
    ${endif}
  FunctionEnd

  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !define MUI_PAGE_CUSTOMFUNCTION_PRE skipFinishPageIfUpdated
  !insertmacro MUI_PAGE_FINISH
!macroend
