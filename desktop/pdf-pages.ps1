param(
  [Parameter(Mandatory=$true)][string]$Path,
  [Parameter(Mandatory=$true)][string]$OutDir,
  [int]$From = 1,
  [int]$To = 0,
  [int]$Width = 1000,
  [int]$Quality = 55
)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
Add-Type -AssemblyName System.Drawing | Out-Null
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
[Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null

$Path = [System.IO.Path]::GetFullPath($Path)
$OutDir = [System.IO.Path]::GetFullPath($OutDir)
if (-not (Test-Path -LiteralPath $OutDir)) { [System.IO.Directory]::CreateDirectory($OutDir) | Out-Null }
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Path)) ([Windows.Storage.StorageFile])
$doc = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
$total = [int]$doc.PageCount
if ($From -lt 1) { $From = 1 }
if ($To -le 0 -or $To -gt $total) { $To = $total }
Write-Output ("pages " + $total + " -> " + $From + ".." + $To)

$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([int64]$Quality)

for ($i = $From; $i -le $To; $i++) {
    $page = $null; $png = $null; $net = $null; $ms = $null
    $img = $null; $raw = $null; $g = $null; $ia = $null
    try {
        $page = $doc.GetPage([uint32]($i - 1))
        $png = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
        $opt = New-Object Windows.Data.Pdf.PdfPageRenderOptions
        $opt.DestinationWidth = [uint32]$Width
        AwaitAction ($page.RenderToStreamAsync($png, $opt))
        $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($png)
        $ms = New-Object System.IO.MemoryStream
        $net.CopyTo($ms)
        $ms.Position = 0
        $img = [System.Drawing.Image]::FromStream($ms)
        $raw = New-Object System.Drawing.Bitmap($img.Width, $img.Height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
        $g = [System.Drawing.Graphics]::FromImage($raw)
        $cm = New-Object System.Drawing.Imaging.ColorMatrix
        $cm.Matrix00 = 0.299; $cm.Matrix01 = 0.299; $cm.Matrix02 = 0.299
        $cm.Matrix10 = 0.587; $cm.Matrix11 = 0.587; $cm.Matrix12 = 0.587
        $cm.Matrix20 = 0.114; $cm.Matrix21 = 0.114; $cm.Matrix22 = 0.114
        $cm.Matrix33 = 1; $cm.Matrix44 = 1
        $ia = New-Object System.Drawing.Imaging.ImageAttributes
        $ia.SetColorMatrix($cm)
        $rect = New-Object System.Drawing.Rectangle(0, 0, $img.Width, $img.Height)
        $g.DrawImage($img, $rect, 0, 0, $img.Width, $img.Height, [System.Drawing.GraphicsUnit]::Pixel, $ia)
        $name = Join-Path $OutDir ('p{0:D3}.jpg' -f $i)
        $raw.Save($name, $codec, $ep)
        Write-Output ('p' + $i + ' ok')
    } finally {
        if ($g) { $g.Dispose() }
        if ($ia) { $ia.Dispose() }
        if ($raw) { $raw.Dispose() }
        if ($img) { $img.Dispose() }
        if ($ms) { $ms.Dispose() }
        if ($net) { $net.Dispose() }
        if ($png) { $png.Dispose() }
        if ($page) { $page.Dispose() }
    }
}
