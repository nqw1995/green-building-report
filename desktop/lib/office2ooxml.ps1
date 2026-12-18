param(
    [Parameter(Mandatory=$true)][string]$Path,
    [Parameter(Mandatory=$true)][string]$OutPath,
    [ValidateSet('Sheet','Writer','Auto')][string]$Kind = 'Auto'
)

$ErrorActionPreference = 'Stop'
$OutputEncoding = [System.Text.Encoding]::UTF8
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

function Release-Com($o) {
    if ($null -ne $o) {
        try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($o) } catch { }
    }
}

function Get-Pids([string[]]$names) {
    $ids = @()
    foreach ($n in $names) {
        $ids += @(Get-Process -Name $n -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
    }
    return @($ids | Sort-Object -Unique)
}

# 只认本次调用之后新启动的进程；带启动时间校验，避免把用户在转换期间自己打开的 Excel/WPS 当成我们的
function Find-NewPids([int[]]$before, [string[]]$names, [datetime]$since) {
    $res = @()
    foreach ($n in $names) {
        foreach ($p in @(Get-Process -Name $n -ErrorAction SilentlyContinue)) {
            if ($before -contains $p.Id) { continue }
            $st = $null
            try { $st = $p.StartTime } catch { }
            if ($null -ne $st -and $st -lt $since.AddSeconds(-2)) { continue }
            $res += @{ Id = [int]$p.Id; Start = $st }
        }
    }
    # 取启动时间最早的那个新进程（同一次启动只关心我们拉起的 COM 服务器）
    $pick = $null
    foreach ($r in $res) {
        if ($null -eq $pick) { $pick = $r; continue }
        $a = if ($null -ne $r.Start) { $r.Start } else { [datetime]::MaxValue }
        $b = if ($null -ne $pick.Start) { $pick.Start } else { [datetime]::MaxValue }
        if ($a -lt $b -or ($a -eq $b -and $r.Id -lt $pick.Id)) { $pick = $r }
    }
    if ($null -eq $pick) { return @() }
    return @($pick)
}

# 只结束本脚本拉起的那个进程，不按进程名差集批量强杀
function Stop-OwnedPid([int]$procId, [datetime]$since) {
    if ($procId -le 0) { return }
    Start-Sleep -Milliseconds 500
    $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($null -eq $p) { return }
    try {
        if ($p.StartTime -lt $since.AddSeconds(-2)) { return }
    } catch { }
    try { Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue } catch { }
}

function Try-Excel([string]$progId) {
    $app = $null
    $wbs = $null
    $wb = $null
    $names = @('EXCEL', 'et', 'wps', 'wpsoffice')
    $since = Get-Date
    $before = Get-Pids $names
    $ownPid = 0
    $attached = $false
    $origAlerts = $null
    $origLink = $null
    $origSec = $null
    $origEvents = $null
    try {
        $app = New-Object -ComObject $progId
        # 等一下让 COM 服务器进程出现：出现新进程 = 我们自己拉起的独立实例；
        # 仅当转换前原本已有同类进程且未检测到新进程时，才判定为复用已有实例（绝不能 Quit）
        for ($i = 0; $i -lt 15; $i++) {
            $np = @(Find-NewPids $before $names $since)
            if ($np.Count -gt 0) { $ownPid = [int]$np[0].Id; break }
            Start-Sleep -Milliseconds 100
        }
        $attached = ($before.Count -gt 0) -and ($ownPid -le 0)
        if ($ownPid -gt 0) { try { [System.IO.File]::WriteAllText($PidFile, [string]$ownPid) } catch { } }
        if (-not $attached) { try { $app.Visible = $false } catch { } }
        try { $origAlerts = $app.DisplayAlerts } catch { }
        try { $origLink = $app.AskToUpdateLinks } catch { }
        try { $origSec = $app.AutomationSecurity } catch { }
        try { $origEvents = $app.EnableEvents } catch { }
        try { $app.DisplayAlerts = $false } catch { }
        try { $app.AskToUpdateLinks = $false } catch { }
        try { $app.AutomationSecurity = 3 } catch { }   # 3 = 禁止宏
        try { $app.EnableEvents = $false } catch { }
        $wbs = $app.Workbooks
        $wb = $wbs.Open($Path, 0, $true, [Type]::Missing, '', '', $true)
        try {
            $wb.SaveAs($OutPath, 51)                      # 51 = xlOpenXMLWorkbook
        } catch {
            $wb.SaveAs($OutPath)                          # WPS 某些版本不认 FileFormat
        }
        return $true
    } catch {
        return $false
    } finally {
        if ($null -ne $wb) { try { $wb.Close($false) } catch { } }
        Release-Com $wb
        Release-Com $wbs
        if ($null -ne $app) {
            if ($attached) {
                # 复用了已有实例：只还原自己改过的设置，不 Quit
                if ($null -ne $origAlerts) { try { $app.DisplayAlerts = $origAlerts } catch { } }
                if ($null -ne $origLink) { try { $app.AskToUpdateLinks = $origLink } catch { } }
                if ($null -ne $origSec) { try { $app.AutomationSecurity = $origSec } catch { } }
                if ($null -ne $origEvents) { try { $app.EnableEvents = $origEvents } catch { } }
            } else {
                try { $app.Quit() } catch { }
            }
        }
        Release-Com $app
        [GC]::Collect()
        [GC]::WaitForPendingFinalizers()
        Stop-OwnedPid $ownPid $since
        try { if (Test-Path -LiteralPath $PidFile) { Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue } } catch { }
    }
}

function Try-Word([string]$progId) {
    $app = $null
    $docs = $null
    $doc = $null
    $names = @('WINWORD', 'wps', 'wpsoffice')
    $since = Get-Date
    $before = Get-Pids $names
    $ownPid = 0
    $attached = $false
    $origAlerts = $null
    $origSec = $null
    try {
        $app = New-Object -ComObject $progId
        for ($i = 0; $i -lt 15; $i++) {
            $np = @(Find-NewPids $before $names $since)
            if ($np.Count -gt 0) { $ownPid = [int]$np[0].Id; break }
            Start-Sleep -Milliseconds 100
        }
        $attached = ($before.Count -gt 0) -and ($ownPid -le 0)
        if ($ownPid -gt 0) { try { [System.IO.File]::WriteAllText($PidFile, [string]$ownPid) } catch { } }
        if (-not $attached) { try { $app.Visible = $false } catch { } }
        try { $origAlerts = $app.DisplayAlerts } catch { }
        try { $origSec = $app.AutomationSecurity } catch { }
        try { $app.DisplayAlerts = 0 } catch { }
        try { $app.AutomationSecurity = 3 } catch { }
        $docs = $app.Documents
        $doc = $docs.Open($Path, $false, $true, $false, '', '', $false, '', '', 0, 0, $false, $true, 0, $true)
        try {
            $doc.SaveAs2($OutPath, 16)                    # 16 = wdFormatDocumentDefault (.docx)
        } catch {
            $doc.SaveAs($OutPath, 16)
        }
        return $true
    } catch {
        return $false
    } finally {
        if ($null -ne $doc) { try { $doc.Close($false) } catch { } }
        Release-Com $doc
        Release-Com $docs
        if ($null -ne $app) {
            if ($attached) {
                if ($null -ne $origAlerts) { try { $app.DisplayAlerts = $origAlerts } catch { } }
                if ($null -ne $origSec) { try { $app.AutomationSecurity = $origSec } catch { } }
            } else {
                try { $app.Quit() } catch { }
            }
        }
        Release-Com $app
        [GC]::Collect()
        [GC]::WaitForPendingFinalizers()
        Stop-OwnedPid $ownPid $since
        try { if (Test-Path -LiteralPath $PidFile) { Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue } } catch { }
    }
}

$Path = [System.IO.Path]::GetFullPath($Path)
$OutPath = [System.IO.Path]::GetFullPath($OutPath)
$dir = [System.IO.Path]::GetDirectoryName($OutPath)
if (-not (Test-Path -LiteralPath $dir)) { [System.IO.Directory]::CreateDirectory($dir) | Out-Null }
if (Test-Path -LiteralPath $OutPath) { Remove-Item -LiteralPath $OutPath -Force }
# 拉起 Office 进程后立刻把 PID 写进这个文件，主进程超时强杀 PowerShell 时还能据此回收 Office 进程
$PidFile = $OutPath + '.pid'
if (Test-Path -LiteralPath $PidFile) { Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue }

$ext = [System.IO.Path]::GetExtension($Path).ToLowerInvariant()
$ok = $false
$used = ''

if ($Kind -eq 'Sheet') {
    if ($ext -eq '.et') {
        $ok = Try-Excel 'KET.Application'
        $used = 'WPS 表格'
        if (-not $ok) { $ok = Try-Excel 'Excel.Application'; $used = 'Excel' }
    } else {
        $ok = Try-Excel 'Excel.Application'
        $used = 'Excel'
        if (-not $ok) { $ok = Try-Excel 'KET.Application'; $used = 'WPS 表格' }
    }
} elseif ($Kind -eq 'Writer') {
    $ok = Try-Word 'KWPS.Application'
    $used = 'WPS 文字'
    if (-not $ok) { $ok = Try-Word 'Word.Application'; $used = 'Word' }
} else {
    if ($ext -eq '.et' -or $ext -eq '.xls') {
        $ok = Try-Excel 'Excel.Application'
        $used = 'Excel'
        if (-not $ok) { $ok = Try-Excel 'KET.Application'; $used = 'WPS 表格' }
    } else {
        $ok = Try-Word 'KWPS.Application'
        $used = 'WPS 文字'
        if (-not $ok) { $ok = Try-Word 'Word.Application'; $used = 'Word' }
    }
}

if ($ok -and (Test-Path -LiteralPath $OutPath)) {
    Write-Output ('__OK__' + $used)
    exit 0
}

Write-Output '__ERR__no usable Excel/WPS, or the file is encrypted or damaged'
exit 2