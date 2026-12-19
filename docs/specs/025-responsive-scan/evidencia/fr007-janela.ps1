param([string]$Repo, [string]$Work, [int]$Port = 3399)
# Confere, so lendo, se o painel iniciado pelo start-silent.ps1 faz aparecer janela durante a varredura.
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class Win {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("kernel32.dll")] public static extern bool FreeConsole();
  [DllImport("kernel32.dll")] public static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
  public static List<string> Visible() {
    var list = new List<string>();
    EnumWindows((h, l) => {
      if (IsWindowVisible(h)) {
        var s = new StringBuilder(256); GetClassName(h, s, 256);
        uint pid; GetWindowThreadProcessId(h, out pid);
        list.Add(h.ToInt64() + "|" + s + "|" + pid);
      }
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
'@

# A consulta solta o console de quem a faz, por isso roda em um processo separado e oculto.
function Get-ConsoleState([int]$Id) {
  $out = Join-Path $Work "state-$Id-$(Get-Random).txt"
  $code = '$d = [Console]::Out; Add-Type -Namespace K -Name C -MemberDefinition ''[DllImport("kernel32.dll")] public static extern bool FreeConsole(); [DllImport("kernel32.dll")] public static extern bool AttachConsole(uint p); [DllImport("kernel32.dll")] public static extern System.IntPtr GetConsoleWindow(); [DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr h);''; [void][K.C]::FreeConsole(); $a = [K.C]::AttachConsole(__ID__); $v = $false; if ($a) { $h = [K.C]::GetConsoleWindow(); $v = ($h -ne [IntPtr]::Zero) -and [K.C]::IsWindowVisible($h); [void][K.C]::FreeConsole() }; [IO.File]::WriteAllText(''__OUT__'', "$a $v")'
  $code = $code.Replace('__ID__', "$Id").Replace('__OUT__', $out)
  $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($code))
  Start-Process -FilePath 'pwsh.exe' -ArgumentList '-NoProfile', '-EncodedCommand', $enc -WindowStyle Hidden -Wait
  $parts = (Get-Content $out -Raw).Trim() -split ' '
  [pscustomobject]@{ Attached = $parts[0] -eq 'True'; Visible = $parts[1] -eq 'True' }
}

New-Item -ItemType Directory -Force $Work | Out-Null
# Passo 1: processo inofensivo iniciado exatamente como o start-silent.ps1 inicia o painel.
$probe = Start-Process -FilePath 'node.exe' -ArgumentList '-e', '"setTimeout(()=>{},4000)"' -WindowStyle Hidden -PassThru `
  -RedirectStandardOutput (Join-Path $Work 'p.out') -RedirectStandardError (Join-Path $Work 'p.err')
Start-Sleep -Milliseconds 800
$state = Get-ConsoleState $probe.Id
"passo 1: console anexado=$($state.Attached) janela visivel=$($state.Visible)"
if (-not $state.Attached -or $state.Visible) { 'PAROU: sem console oculto; painel de teste nao iniciado'; exit 1 }

# Passo 2: painel de teste numa copia, porta propria.
if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { "porta $Port ocupada"; exit 1 }
$copy = Join-Path $Work 'copy'
git clone -q $Repo $copy
$classes = 'ConsoleWindowClass|CASCADIA_HOSTING_WINDOW_CLASS|PseudoConsoleWindow'
$before = [System.Collections.Generic.HashSet[string]]::new([string[]][Win]::Visible())
& (Join-Path $copy 'start-silent.ps1') -Port $Port
$server = (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue).OwningProcess
$deadline = (Get-Date).AddSeconds(5)
while (-not $server -and (Get-Date) -lt $deadline) {
  Start-Sleep -Milliseconds 100
  $server = (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue).OwningProcess
}
"painel de teste PID $server"
try {
  $seen = @{}
  $samples = 0
  $status = $null
  $end = (Get-Date).AddSeconds(150)
  $nextStatus = Get-Date
  while ((Get-Date) -lt $end) {
    foreach ($w in [Win]::Visible()) { if (-not $before.Contains($w) -and ($w.Split('|')[1] -match $classes)) { $seen[$w] = $true } }
    $samples++
    if ((Get-Date) -ge $nextStatus) {
      try { $status = Invoke-RestMethod "http://127.0.0.1:$Port/api/status" -TimeoutSec 5 } catch { $status = $null }
      $nextStatus = (Get-Date).AddSeconds(2)
      if ($status -and $status.lastScanAt -and -not $status.isScanning) { break }
    }
    Start-Sleep -Milliseconds 20
  }
  $console = Get-ConsoleState $server
  "painel: console anexado=$($console.Attached) janela visivel=$($console.Visible)"
  "varredura: projetos=$($status.lastScanCount) em $($status.lastScanDurationMs) ms"
  "amostras de janelas: $samples | janelas de console novas e visiveis: $($seen.Count) $($seen.Keys -join ' ')"
} finally {
  $pid3399 = (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue).OwningProcess
  if ($pid3399 -and $pid3399 -eq $server) { & taskkill.exe /T /F /PID $server | Out-Null }
}
