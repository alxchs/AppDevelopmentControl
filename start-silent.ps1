param([switch]$Restart, [int]$Port = 3333)
# Sobe o servidor da dashboard em segundo plano, SEM janela e SEM abrir navegador.
# Uso por qualquer IA: nunca rodar `node src/server.js` em terminal da IDE nem usar start.cmd.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$logDir = Join-Path $env:TEMP "claude\appdevcontrol-server"
if ($Port -ne 3333) { $logDir = "$logDir-$Port" }
New-Item -ItemType Directory -Force $logDir | Out-Null

$conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($conn) {
  if ($Restart) {
    # SPEC-0025 (AC-10): encerra a arvore, para nenhum processo da varredura continuar rodando.
    & taskkill.exe /T /F /PID $conn.OwningProcess | Out-Null
    $deadline = (Get-Date).AddSeconds(10)
    while ((Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) {
      Start-Sleep -Milliseconds 200
    }
  } else {
    Write-Output "Servidor ja esta no ar em http://localhost:$Port (PID $($conn.OwningProcess))."
    exit 0
  }
}

$env:PORT = "$Port"
$env:ADC_SHARED_CONSOLE = '1'  # o git da varredura reaproveita o console oculto deste processo
$serverScript = Join-Path $root 'src\server.js'
$p = Start-Process -FilePath 'node.exe' -ArgumentList $serverScript -WorkingDirectory $root `
  -WindowStyle Hidden -PassThru `
  -RedirectStandardOutput (Join-Path $logDir 'out.log') -RedirectStandardError (Join-Path $logDir 'err.log')
Write-Output "Servidor iniciado em segundo plano (PID $($p.Id)): http://localhost:$Port | logs em $logDir"
