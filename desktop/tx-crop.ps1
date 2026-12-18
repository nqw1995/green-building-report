param(
  [string]$Jobs = "$env:TEMP\cropjobs.json",
  [string]$SrcDir = (Join-Path $PSScriptRoot '..\app\tx'),
  [string]$OutDir = (Join-Path $PSScriptRoot '..\app\tx\c'),
  [int]$Quality = 80,
  [int]$ChunkH = 2600,
  [int]$TargetW = 1000
)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
Add-Type -AssemblyName System.Drawing

$SrcDir = [System.IO.Path]::GetFullPath($SrcDir)
$OutDir = [System.IO.Path]::GetFullPath($OutDir)
if (-not (Test-Path -LiteralPath $OutDir)) { [System.IO.Directory]::CreateDirectory($OutDir) | Out-Null }

# System.Drawing 不能直接写 WebP：先用无损 PNG 输出到临时目录，再由 Electron canvas 统一转 WebP
$electron = Join-Path $PSScriptRoot 'node_modules\electron\dist\electron.exe'
$helper = Join-Path $PSScriptRoot 'tx-webp.js'
if (-not (Test-Path -LiteralPath $electron)) { throw ('找不到 Electron，无法编码 WebP：' + $electron) }
if (-not (Test-Path -LiteralPath $helper)) { throw ('找不到切图转码辅助脚本：' + $helper) }
$tmpDir = Join-Path $env:TEMP ('gb-txcrop-' + [guid]::NewGuid().ToString('N'))
[System.IO.Directory]::CreateDirectory($tmpDir) | Out-Null
$pending = New-Object System.Collections.ArrayList

try {
  $raw = Get-Content -LiteralPath $Jobs -Raw -Encoding UTF8 | ConvertFrom-Json
  # 单个任务 JSON 会被 ConvertFrom-Json 拆成 PSCustomObject；统一包成数组再遍历，pages 同样兜底
  $jobList = @($raw)
  Write-Output ('jobs ' + $jobList.Count)
  $out = New-Object System.Collections.ArrayList

  foreach ($j in $jobList) {
      $openedImgs = New-Object System.Collections.ArrayList
      $parts = New-Object System.Collections.ArrayList
      $chunk = New-Object System.Collections.ArrayList
      $ch     = 0
      try {
          foreach ($sg in @($j.pages)) {
              if ([double]$sg.ow -le 0) { continue }
              $src = Join-Path $SrcDir ('p{0:D3}.jpg' -f [int]$sg.p)
              if (-not (Test-Path -LiteralPath $src)) { Write-Output ('MISSING ' + $src); continue }
              $img = [System.Drawing.Image]::FromFile($src)
              [void]$openedImgs.Add($img)
              $ratio = $img.Width / [double]$sg.ow          # 行坐标是 OCR 图（宽 ow）像素，按实际页图宽度换算
              $sy1 = [int][math]::Round($sg.y1 * $ratio)
              $sy2 = [int][math]::Round($sg.y2 * $ratio)
              if ($sy1 -lt 0) { $sy1 = 0 }
              if ($sy2 -gt $img.Height) { $sy2 = $img.Height }
              $sh = $sy2 - $sy1
              if ($sh -le 6) { continue }
              $dh = [int][math]::Round($sh * ($TargetW / [double]$img.Width))
              [void]$chunk.Add(@{ img = $img; y1 = $sy1; y2 = $sy2; h = $sh; dh = $dh })
              $ch += $dh
              if ($ch -ge $ChunkH) { [void]$parts.Add($chunk); $chunk = New-Object System.Collections.ArrayList; $ch = 0 }
          }
          if ($chunk.Count -gt 0) { [void]$parts.Add($chunk) }

          $files = New-Object System.Collections.ArrayList
          $k = 0
          foreach ($pt in $parts) {
              $k++
              $th = 0
              foreach ($seg in $pt) { $th += $seg.dh }
              if ($th -le 0) { continue }
              $bmp = $null; $g = $null
              try {
                  $bmp = New-Object System.Drawing.Bitmap($TargetW, $th)
                  $g = [System.Drawing.Graphics]::FromImage($bmp)
                  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                  $y = 0
                  foreach ($seg in $pt) {
                      $dst = New-Object System.Drawing.Rectangle(0, $y, $TargetW, $seg.dh)
                      $srcR = New-Object System.Drawing.Rectangle(0, $seg.y1, $seg.img.Width, $seg.h)
                      $g.DrawImage($seg.img, $dst, $srcR, [System.Drawing.GraphicsUnit]::Pixel)
                      $y += $seg.dh
                  }
                  $stem = $j.id + '_' + $k
                  $name = $stem + '.webp'
                  $tmpPng = Join-Path $tmpDir ($stem + '.png')
                  $path = Join-Path $OutDir $name
                  $bmp.Save($tmpPng, [System.Drawing.Imaging.ImageFormat]::Png)
                  [void]$pending.Add([ordered]@{ src = $tmpPng; dst = $path })
                  [void]$files.Add('c/' + $name)
              } finally {
                  if ($g) { $g.Dispose() }
                  if ($bmp) { $bmp.Dispose() }
              }
          }
          [void]$out.Add([ordered]@{ id = $j.id; files = $files })
          Write-Output ($j.id + ' -> ' + ($files -join ','))
      } finally {
          foreach ($im in $openedImgs) { if ($im) { $im.Dispose() } }
      }
  }

  if ($pending.Count -gt 0) {
      $manifest = Join-Path $tmpDir 'manifest.json'
      $result = Join-Path $tmpDir 'result.json'
      @{ quality = $Quality; items = @($pending) } | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $manifest -Encoding UTF8
      $argList = @('"' + $helper + '"', '"' + $manifest + '"', '"' + $result + '"')
      $proc = Start-Process -FilePath $electron -ArgumentList $argList -Wait -PassThru -WindowStyle Hidden
      $res = $null
      if (Test-Path -LiteralPath $result) {
          try { $res = Get-Content -LiteralPath $result -Raw -Encoding UTF8 | ConvertFrom-Json } catch { }
      }
      if ($proc.ExitCode -ne 0 -or -not $res -or -not $res.ok) {
          $err = if ($res -and $res.error) { $res.error } else { '编码进程退出码 ' + $proc.ExitCode }
          throw ('WebP 编码失败：' + $err)
      }
      Write-Output ('WEBP ' + $res.converted + ' -> ' + [math]::Round(([double]$res.bytes / 1MB), 2) + 'MB')
  }

  $out | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $env:TEMP 'cropdone.json') -Encoding UTF8
  Write-Output ('DONE ' + $out.Count)
} finally {
  try { if (Test-Path -LiteralPath $tmpDir) { Remove-Item -LiteralPath $tmpDir -Recurse -Force } } catch { }
}