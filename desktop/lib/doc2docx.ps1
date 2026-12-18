param([string]$Path, [string]$Out, [switch]$NoUnblock)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

if ([string]::IsNullOrWhiteSpace($Path) -or [string]::IsNullOrWhiteSpace($Out)) {
  Write-Output '__ERR__missing parameters'
  exit 2
}
try {
  $Path = [System.IO.Path]::GetFullPath($Path)
  $Out = [System.IO.Path]::GetFullPath($Out)
} catch {
  Write-Output ('__ERR__' + $_.Exception.Message)
  exit 2
}
if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
  Write-Output '__ERR__file not found'
  exit 2
}
# 只在 Node 传进来的临时副本上解“来自 Internet”标记，绝不改用户的原文件
if (-not $NoUnblock) { try { Unblock-File -LiteralPath $Path -ErrorAction SilentlyContinue } catch { } }

$w = $null
$docs = $null
$d = $null
$wordPid = 0
$since = Get-Date
$beforeWord = @(Get-Process -Name WINWORD -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
$hadWord = $beforeWord.Count -gt 0
$pidFile = $Out + '.pid'
try { if (Test-Path -LiteralPath $pidFile) { Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue } } catch { }
try {
  $w = New-Object -ComObject Word.Application
} catch {
  Write-Output '__NOWORD__'
  exit 3
}

$origAlerts = $null
$origSec = $null
$ownWord = (-not $hadWord)
try {
  # Remember the WINWORD process started by this run. Some Office builds keep
  # the /Automation process alive after Quit; kill only that new process.
  # 只接受本次启动时间之后出现、且启动时间最早的进程，避免误认用户同时打开的 Word。
  for ($i = 0; $i -lt 12; $i++) {
    $cands = @()
    foreach ($p in @(Get-Process -Name WINWORD -ErrorAction SilentlyContinue)) {
      if ($beforeWord -contains $p.Id) { continue }
      $st = $null
      try { $st = $p.StartTime } catch { }
      if ($null -ne $st -and $st -lt $since.AddSeconds(-2)) { continue }
      $cands += @{ Id = [int]$p.Id; Start = $st }
    }
    if ($cands.Count -gt 0) {
      $chosen = @($cands | Sort-Object { if ($null -ne $_.Start) { $_.Start } else { [datetime]::MaxValue } }, { $_.Id })[0]
      $wordPid = [int]$chosen.Id
      break
    }
    Start-Sleep -Milliseconds 100
  }
  $ownWord = (-not $hadWord) -or ($wordPid -gt 0)
  if ($wordPid -gt 0) {
    Write-Output ('__PID__' + $wordPid)
    try { [System.IO.File]::WriteAllText($pidFile, [string]$wordPid) } catch { }
  }
  if ($ownWord) {
    try { $w.Visible = $false } catch { }
  }
  try { $origAlerts = $w.DisplayAlerts; $w.DisplayAlerts = 0 } catch { }
  try { $origSec = $w.AutomationSecurity; $w.AutomationSecurity = 3 } catch { }
  # Pass an empty password explicitly so an encrypted document fails fast
  # instead of waiting on a hidden password dialog.
  # Visible=$false (12th arg) keeps the document hidden even when reusing an existing Word instance.
  $docs = $w.Documents
  $d = $docs.Open($Path, $false, $true, $false, '', '', $false, '', '', 0, 0, $false, $true, 0, $true)
  $d.SaveAs2($Out, 12)
  Write-Output '__OK__'
} catch {
  $msg = [string]$_.Exception.Message
  if ($msg -match 'password|密码|encrypted|加密') {
    Write-Output '__LOCKED__'
    exit 5
  }
  Write-Output ('__ERR__' + ($msg -replace '[\r\n]+', ' '))
  exit 4
} finally {
  if ($d -ne $null) {
    try { $d.Close(0) } catch { }
    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($d) | Out-Null } catch { }
  }
  if ($docs -ne $null) {
    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($docs) | Out-Null } catch { }
  }
  if ($w -ne $null) {
    # If Word was already open before this run and we reused it, restore settings and do not Quit.
    if ($ownWord) {
      try { $w.Quit(0) } catch { }
    } else {
      if ($origAlerts -ne $null) { try { $w.DisplayAlerts = $origAlerts } catch { } }
      if ($origSec -ne $null) { try { $w.AutomationSecurity = $origSec } catch { } }
    }
    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($w) | Out-Null } catch { }
  }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
  if ($wordPid -gt 0) {
    Start-Sleep -Milliseconds 800
    $proc = Get-Process -Id $wordPid -ErrorAction SilentlyContinue
    if ($proc) {
      $okToKill = $true
      try { if ($proc.StartTime -lt $since.AddSeconds(-2)) { $okToKill = $false } } catch { }
      if ($okToKill) {
        try { Stop-Process -Id $wordPid -Force -ErrorAction SilentlyContinue } catch { }
      }
    }
  }
  try { if (Test-Path -LiteralPath $pidFile) { Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue } } catch { }
}