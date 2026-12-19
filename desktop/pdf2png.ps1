param(
    [Parameter(Mandatory=$true)][string]$Path,
    [Parameter(Mandatory=$true)][string]$OutDir,
    [double]$Scale = 2.0,
    [int]$MaxPages = 40,
    [string]$Pages = '',
    [int]$PageTimeoutSec = 20
)
$ErrorActionPreference = 'Stop'
$OutputEncoding = [System.Text.Encoding]::UTF8
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
})[0]

function Await($WinRtTask, $ResultType, $TimeoutMs = -1) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    if ($TimeoutMs -gt 0) {
        if (-not $netTask.Wait([int]$TimeoutMs)) {
            throw ('WinRT operation timed out after ' + [Math]::Round($TimeoutMs / 1000.0, 1) + 's')
        }
    } else {
        $netTask.Wait(-1) | Out-Null
    }
    $netTask.Result
}

function AwaitAction($WinRtAction, $TimeoutMs = -1) {
    $netTask = $asTaskAction.Invoke($null, @($WinRtAction))
    if ($TimeoutMs -gt 0) {
        if (-not $netTask.Wait([int]$TimeoutMs)) {
            throw ('PDF page render timed out after ' + [Math]::Round($TimeoutMs / 1000.0, 1) + 's')
        }
    } else {
        $netTask.Wait(-1) | Out-Null
    }
}

[Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null

$Path = [System.IO.Path]::GetFullPath($Path)
if (-not (Test-Path -LiteralPath $OutDir)) { [System.IO.Directory]::CreateDirectory($OutDir) | Out-Null }
$OutDir = [System.IO.Path]::GetFullPath($OutDir)

$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Path)) ([Windows.Storage.StorageFile])
$doc = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
$total = [int]$doc.PageCount
$cap = [Math]::Min($total, [Math]::Max(1, $MaxPages))

# -Pages "3,7-9" renders only those pages (1-based). Empty means 1..cap.
$list = New-Object System.Collections.ArrayList
if ($Pages) {
    foreach ($part in ($Pages -split ',')) {
        $p = $part.Trim()
        if ($p -match '^(\d+)\s*-\s*(\d+)$') {
            $a = [int]$Matches[1]; $b = [int]$Matches[2]
            if ($a -gt $b) { $t = $a; $a = $b; $b = $t }
            for ($n = $a; $n -le $b; $n++) { if ($n -ge 1 -and $n -le $total) { [void]$list.Add($n) } }
        } elseif ($p -match '^\d+$') {
            $n = [int]$p
            if ($n -ge 1 -and $n -le $total) { [void]$list.Add($n) }
        }
    }
} else {
    for ($n = 1; $n -le $cap; $n++) { [void]$list.Add($n) }
}
$list = @($list | Sort-Object -Unique)
if (-not $list -and -not $Pages -and $total -gt 0) { $list = @(1) }
$rendered = 0
$pageFail = 0
$maxDim = 4096
$maxPixels = 16000000
$pageTimeoutMs = [int]([Math]::Max(1, $PageTimeoutSec) * 1000)

foreach ($pageNo in $list) {
    $i = [int]$pageNo - 1
    $page = $null
    $stream = $null
    $out = Join-Path $OutDir ('page-{0:d3}.png' -f [int]$pageNo)
    try {
        $page = $doc.GetPage([uint32]$i)
        $opt = New-Object Windows.Data.Pdf.PdfPageRenderOptions
        $pw = [Math]::Max(1.0, [double]$page.Size.Width)
        $ph = [Math]::Max(1.0, [double]$page.Size.Height)
        $effScale = [double]$Scale
        if ($pw * $effScale -gt $maxDim) { $effScale = [Math]::Min($effScale, $maxDim / $pw) }
        if ($ph * $effScale -gt $maxDim) { $effScale = [Math]::Min($effScale, $maxDim / $ph) }
        if (($pw * $effScale) * ($ph * $effScale) -gt $maxPixels) {
            $effScale = [Math]::Min($effScale, [Math]::Sqrt($maxPixels / ($pw * $ph)))
        }
        $opt.DestinationWidth = [uint32][Math]::Max(1, [Math]::Round($pw * $effScale))
        $opt.DestinationHeight = [uint32][Math]::Max(1, [Math]::Round($ph * $effScale))
        [System.IO.File]::WriteAllBytes($out, [byte[]]@())
        $sf = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($out)) ([Windows.Storage.StorageFile]) $pageTimeoutMs
        $stream = Await ($sf.OpenAsync([Windows.Storage.FileAccessMode]::ReadWrite)) ([Windows.Storage.Streams.IRandomAccessStream]) $pageTimeoutMs
        # 等 RenderToStreamAsync 真正完成，再 Flush 落盘；单页限时，某页卡死只记失败并继续后面的页
        AwaitAction ($page.RenderToStreamAsync($stream, $opt)) $pageTimeoutMs
        try { [void](Await ($stream.FlushAsync()) ([bool]) $pageTimeoutMs) } catch { }
        $sz = [int64]$stream.Size
        if ($sz -le 0) { throw ('PDF page render produced no data: page ' + $pageNo) }
        $rendered++
        Write-Output $out
    } catch {
        # 单页坏页/超时不能拖垮整批：记下页号和原因，清理空占位文件，继续渲染后面的页
        $pageFail++
        try {
            if (Test-Path -LiteralPath $out) {
                $fi = Get-Item -LiteralPath $out -ErrorAction SilentlyContinue
                if ($fi -and $fi.Length -le 0) { Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue }
            }
        } catch { }
        Write-Output ('__PFAIL__' + $pageNo + ' ' + (($_.Exception.Message -replace '[\r\n]+', ' ')))
    } finally {
        if ($null -ne $stream) { try { $stream.Dispose() } catch { } }
        if ($null -ne $page) { try { $page.Dispose() } catch { } }
    }
}
Write-Output ('__PAGES__' + $total)
Write-Output ('__READ__' + $rendered)
if ($pageFail -gt 0) { Write-Output ('__FAILED__' + $pageFail) }