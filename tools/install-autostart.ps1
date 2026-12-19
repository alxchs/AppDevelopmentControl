param([switch]$Remove)
# Inicia o painel junto com o Windows, sem janela e sem roubar o foco.
# Rode a partir da pasta principal do projeto: o atalho aponta para o start-silent.ps1 dela.
# Desfazer: pwsh -NoProfile -File tools/install-autostart.ps1 -Remove
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'AppDevelopmentControl.lnk'

if ($Remove) {
  if (Test-Path $link) { Remove-Item -LiteralPath $link }
  Write-Output "Inicio automatico removido."
  return
}

$startScript = Join-Path $root 'start-silent.ps1'
if (-not (Test-Path $startScript)) { throw "Nao encontrei $startScript" }
$pwsh = (Get-Command pwsh.exe).Source

# conhost --headless: o console existe sem janela nenhuma (-WindowStyle Hidden sozinho ainda pisca uma).
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\conhost.exe'
$shortcut.Arguments = "--headless `"$pwsh`" -NoProfile -File `"$startScript`""
$shortcut.WorkingDirectory = $root
$shortcut.Description = 'Painel AppDevelopmentControl em segundo plano'
$shortcut.Save()
Write-Output "Inicio automatico criado: $link"
