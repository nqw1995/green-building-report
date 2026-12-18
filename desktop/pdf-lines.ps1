param(
  [Parameter(Mandatory=$true)][string]$Path,
  [Parameter(Mandatory=$true)][string]$Out,
  [int]$From = 1,
  [int]$To = 0,
  [int]$Width = 2000
)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
})[0]
function Await($t, $rt) { $m = $asTaskGeneric.MakeGenericMethod($rt); $task = $m.Invoke($null, @($t)); $task.Wait(-1) | Out-Null; $task.Result }
function AwaitAction($t) { $task = $asTaskAction.Invoke($null, @($t)); $task.Wait(-1) | Out-Null }

[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $engine) { Write-Output '__NOENGINE__'; exit 2 }

$Path = [System.IO.Path]::GetFullPath($Path)
$Out = [System.IO.Path]::GetFullPath($Out)
$outParent = [System.IO.Path]::GetDirectoryName($Out)
if ($outParent -and -not (Test-Path -LiteralPath $outParent)) { [System.IO.Directory]::CreateDirectory($outParent) | Out-Null }

$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Path)) ([Windows.Storage.StorageFile])
$doc = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
$total = [int]$doc.PageCount
if ($From -lt 1) { $From = 1 }
if ($To -le 0 -or $To -gt $total) { $To = $total }
Write-Output ("pages " + $total + " -> " + $From + ".." + $To)

$enc = New-Object System.Text.UTF8Encoding($false)
$all = New-Object System.Text.StringBuilder
for ($i = $From; $i -le $To; $i++) {
    $page = $null; $stream = $null; $ms = $null; $netStream = $null
    $imgStream = $null; $bitmap = $null
    $tmp = [System.IO.Path]::Combine($outParent, ("_lnpage_" + $i + ".png"))
    try {
        $page = $doc.GetPage([uint32]($i - 1))
        $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
        $opt = New-Object Windows.Data.Pdf.PdfPageRenderOptions
        $opt.DestinationWidth = [uint32]$Width
        AwaitAction ($page.RenderToStreamAsync($stream, $opt))
        $ms = New-Object System.IO.MemoryStream
        $netStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
        $netStream.CopyTo($ms)
        $bytes = $ms.ToArray()

        [System.IO.File]::WriteAllBytes($tmp, $bytes)
        $imgFile = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($tmp)) ([Windows.Storage.StorageFile])
        $imgStream = Await ($imgFile.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
        $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($imgStream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
        $pw = [int]$bitmap.PixelWidth; $ph = [int]$bitmap.PixelHeight
        $res = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])

        $arr = New-Object System.Collections.ArrayList
        foreach ($line in $res.Lines) {
            $x1 = 1e9; $y1 = 1e9; $x2 = -1.0; $y2 = -1.0
            foreach ($wd in $line.Words) {
                $r = $wd.BoundingRect
                if ($r.X -lt $x1) { $x1 = $r.X }
                if ($r.Y -lt $y1) { $y1 = $r.Y }
                if (($r.X + $r.Width) -gt $x2) { $x2 = $r.X + $r.Width }
                if (($r.Y + $r.Height) -gt $y2) { $y2 = $r.Y + $r.Height }
            }
            if ($x2 -lt 0) { continue }
            $o = [ordered]@{
                x = [math]::Round($x1, 1); y = [math]::Round($y1, 1)
                w = [math]::Round($x2 - $x1, 1); h = [math]::Round($y2 - $y1, 1)
                t = $line.Text
            }
            [void]$arr.Add($o)
        }
        $obj = [ordered]@{ p = $i; w = $pw; h = $ph; lines = $arr }
        [void]$all.Append(($obj | ConvertTo-Json -Depth 4 -Compress))
        [void]$all.Append("`n")
        Write-Output ("page " + $i + " lines " + $arr.Count)
    } finally {
        if ($bitmap) { $bitmap.Dispose() }
        if ($imgStream) { $imgStream.Dispose() }
        if ($netStream) { $netStream.Dispose() }
        if ($ms) { $ms.Dispose() }
        if ($stream) { $stream.Dispose() }
        if ($page) { $page.Dispose() }
        if ($tmp -and (Test-Path -LiteralPath $tmp)) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
    }
}
[System.IO.File]::WriteAllText($Out, $all.ToString(), $enc)
Write-Output 'DONE'
