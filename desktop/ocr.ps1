param([Parameter(Mandatory=$true)][string]$Path)
$ErrorActionPreference = 'Stop'

# 让中文以 UTF-8 输出，否则 Node 端按 UTF-8 解码会变成乱码
$OutputEncoding = [System.Text.Encoding]::UTF8
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    $netTask.Result
}

[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapFrame, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null

# 系统首选语言是英文时，TryCreateFromUserProfileLanguages 会返回英文引擎，中文会认成乱码。
# 先按系统语言取一次，再从已安装语言里优先换成中文引擎（zh-Hans/zh-Hant 都认）。
$engine = $null
try { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() } catch { }
try {
    $zh = $null
    foreach ($l in [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages) {
        if ([string]$l.LanguageTag -like 'zh*') { $zh = $l; break }
    }
    if ($null -ne $zh) {
        $e2 = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($zh)
        if ($null -ne $e2) { $engine = $e2 }
    }
} catch { }
if (-not $engine) { Write-Output '__NOENGINE__'; exit 2 }

$Path = [System.IO.Path]::GetFullPath($Path)
$stream = $null
try {
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Path)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])

    # 多页 TIFF / 多帧 GIF 必须逐帧取图，默认 GetSoftwareBitmapAsync 只拿第一帧
    $frameCount = [int]$decoder.FrameCount
    if ($frameCount -lt 1) { $frameCount = 1 }

    # 先量像素尺寸再取 SoftwareBitmap，避免超大图把 OCR 进程内存撑爆：单边不超过 10000 且不超过系统 OCR 上限，总面积不超过 4000 万像素
    $maxDim = 10000
    try {
        $apiMax = [int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension
        if ($apiMax -gt 0 -and $apiMax -lt $maxDim) { $maxDim = $apiMax }
    } catch { }
    $maxPixels = [int64]40000000
    for ($fi = 0; $fi -lt $frameCount; $fi++) {
        $frame = Await ($decoder.GetFrameAsync([uint32]$fi)) ([Windows.Graphics.Imaging.BitmapFrame])
        $pw = [int]$frame.PixelWidth
        $ph = [int]$frame.PixelHeight
        $frameLabel = if ($frameCount -gt 1) { "第 $($fi + 1) 帧" } else { '' }
        if ($pw -le 0 -or $ph -le 0) { throw "${frameLabel}图片尺寸无效（${pw}×${ph}），无法 OCR" }
        if ($pw -gt $maxDim -or $ph -gt $maxDim -or ([int64]$pw * [int64]$ph) -gt $maxPixels) {
            throw "${frameLabel}图片尺寸过大（${pw}×${ph}）：OCR 限制单边 ${maxDim} 像素、总面积 4000 万像素，请压缩或裁剪后再识别"
        }
        $bitmap = $null
        try {
            $bitmap = Await ($frame.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
            $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
            if ($fi -gt 0) { Write-Output '' }
            foreach ($line in $result.Lines) { Write-Output $line.Text }
        } finally {
            if ($bitmap) { $bitmap.Dispose() }
        }
    }
} finally {
    if ($stream) { $stream.Dispose() }
}
