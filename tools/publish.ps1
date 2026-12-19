param([int]$Port = 3333)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

Write-Output '1/3 Validando trava de versao e commit limpo...'
node tools/check-version-bump.mjs --require-clean
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Output '2/3 Reiniciando servidor local em segundo plano...'
& "$root\start-silent.ps1" -Restart -Port $Port

Write-Output '3/3 Verificando /api/status...'
$expected = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$deadline = (Get-Date).AddSeconds(30)
do {
  Start-Sleep -Milliseconds 500
  try { $status = Invoke-RestMethod -Uri "http://localhost:$Port/api/status" -TimeoutSec 5 } catch { $status = $null }
} while ($status.backendVersion -ne $expected -and (Get-Date) -lt $deadline)

if ($status.backendVersion -ne $expected) {
  $found = if ($status) { "esta no ar a versao $($status.backendVersion)" } else { 'o painel nao respondeu' }
  Write-Output "FALHA na publicacao: esperada BE v$expected e, depois de 30 s, $found."
  exit 1
}
Write-Output ("Publicado com sucesso: BE v{0} | lastScanAt={1}" -f $status.backendVersion, $status.lastScanAt)
