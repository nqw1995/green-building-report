param(
    [Parameter(Mandatory=$true)][string]$Path,
    [Parameter(Mandatory=$true)][string]$NamesFile,
    [string]$PidFile = ''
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

function Stop-OwnedPid([int]$procId, [datetime]$since) {
    if ($procId -le 0) { return }
    Start-Sleep -Milliseconds 300
    $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($null -eq $p) { return }
    try {
        if ($p.StartTime -lt $since.AddSeconds(-2)) { return }
    } catch { }
    try { Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue } catch { }
}

$script:Result = @{}
$script:Found = 0
$script:Engine = ''

function Try-ReadPages([string]$progId, [string]$engineName) {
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
    $origEvents = $null
    try {
        $app = New-Object -ComObject $progId
        for ($i = 0; $i -lt 15; $i++) {
            $np = @(Find-NewPids $before $names $since)
            if ($np.Count -gt 0) { $ownPid = [int]$np[0].Id; break }
            Start-Sleep -Milliseconds 100
        }
        $attached = ($before.Count -gt 0) -and ($ownPid -le 0)
        if ($ownPid -gt 0 -and $PidFile -ne '') { try { [System.IO.File]::WriteAllText($PidFile, [string]$ownPid) } catch { } }
        try { $origAlerts = $app.DisplayAlerts } catch { }
        try { $origSec = $app.AutomationSecurity } catch { }
        try { $origEvents = $app.EnableEvents } catch { }
        try { $app.DisplayAlerts = 0 } catch { }
        try { $app.AutomationSecurity = 3 } catch { }
        try { $app.EnableEvents = $false } catch { }
        $docs = $app.Documents
        $doc = $docs.Open($Path, $false, $true, $false, '', '', $false, '', '', 0, 0, $false, $true, 0, $true)
        try { $doc.Bookmarks.ShowHidden = $true } catch { }
        try { $doc.Repaginate() } catch { }
        $map = @{}
        $found = 0
        foreach ($name in $script:Names) {
            $exists = $false
            try { $exists = [bool]$doc.Bookmarks.Exists($name) } catch { $exists = $false }
            if (-not $exists) { continue }
            $rg = $null
            try {
                $rg = $doc.Bookmarks.Item($name).Range
                $rg.Collapse(1)
                $pg = [int]$rg.Information(1)
                if ($pg -gt 0) { $map[$name] = $pg; $found++ }
            } catch { }
            Release-Com $rg
        }
        if ($found -gt 0) {
            $script:Result = $map
            $script:Found = $found
            $script:Engine = $engineName
            return $true
        }
        return $false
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
                if ($null -ne $origEvents) { try { $app.EnableEvents = $origEvents } catch { } }
            } else {
                try { $app.Quit() } catch { }
            }
        }
        Release-Com $app
        [GC]::Collect()
        [GC]::WaitForPendingFinalizers()
        Stop-OwnedPid $ownPid $since
        if ($PidFile -ne '') { try { if (Test-Path -LiteralPath $PidFile) { Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue } } catch { } }
    }
}

$Path = [System.IO.Path]::GetFullPath($Path)
$script:Names = @()
try {
    $parsed = Get-Content -LiteralPath $NamesFile -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($n in @($parsed)) { if ($null -ne $n) { $script:Names += [string]$n } }
} catch { $script:Names = @() }

if ($script:Names.Count -eq 0) {
    Write-Output '__NOPAGES__'
    exit 3
}

# 用户平时用 WPS 时优先用 WPS 分页，确保目录页码与其打开时一致；否则回退 Microsoft Word
$ok = Try-ReadPages 'KWPS.Application' 'WPS 文字'
if (-not $ok) { $ok = Try-ReadPages 'Word.Application' 'Word' }

if ($ok -and $script:Found -gt 0) {
    Write-Output ('__ENGINE__' + $script:Engine)
    Write-Output ('__PAGES__' + ($script:Result | ConvertTo-Json -Compress -Depth 4))
    exit 0
}

Write-Output '__NOPAGES__'
exit 3