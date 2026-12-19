param(
  [string]$Exe = '',
  [switch]$Unregister
)

$ErrorActionPreference = 'Stop'
$regRoot = 'HKCU:\Software\Classes'
$extKey = "$regRoot\.gbr"
$progId = 'GreenBuildingReport.gbr'
$progKey = "$regRoot\$progId"

function Send-ShellChange {
  try {
    if (-not ('GbrTools.ShellNotify' -as [type])) {
      Add-Type -Namespace 'GbrTools' -Name 'ShellNotify' -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("shell32.dll")]
public static extern void SHChangeNotify(int wEventId, uint uFlags, System.IntPtr dwItem1, System.IntPtr dwItem2);
'@
    }
    [GbrTools.ShellNotify]::SHChangeNotify(0x08000000, 0, [System.IntPtr]::Zero, [System.IntPtr]::Zero)
  } catch { }
}

if ($Unregister) {
  foreach ($k in @($extKey, $progKey)) {
    if (Test-Path -LiteralPath $k) { Remove-Item -LiteralPath $k -Recurse -Force }
  }
  Send-ShellChange
  Write-Host '已取消当前用户的 .gbr 文件关联。'
  exit 0
}

if (-not $Exe) {
  $candidates = @(
    (Join-Path $PSScriptRoot '绿色建筑自评估报告.exe'),
    (Join-Path $PSScriptRoot '..\绿色建筑自评估报告.exe'),
    (Join-Path $PSScriptRoot '..\..\dist\绿色建筑自评估报告-win32-x64\绿色建筑自评估报告.exe')
  )
  foreach ($c in $candidates) {
    if (Test-Path -LiteralPath $c -PathType Leaf) { $Exe = $c; break }
  }
}
if (-not $Exe -or -not (Test-Path -LiteralPath $Exe -PathType Leaf)) {
  throw '未找到 绿色建筑自评估报告.exe。请把本脚本放在程序目录下运行，或用 -Exe 指定 exe 路径。'
}
$Exe = (Resolve-Path -LiteralPath $Exe).Path

New-Item -Path $extKey -Force | Out-Null
Set-Item -LiteralPath $extKey -Value $progId
Set-ItemProperty -LiteralPath $extKey -Name 'Content Type' -Value 'application/x-green-building-report'

New-Item -Path $progKey -Force | Out-Null
Set-Item -LiteralPath $progKey -Value '绿色建筑自评估报告数据文件'
New-Item -Path "$progKey\DefaultIcon" -Force | Out-Null
Set-Item -LiteralPath "$progKey\DefaultIcon" -Value ('"' + $Exe + '",0')
New-Item -Path "$progKey\shell\open\command" -Force | Out-Null
Set-Item -LiteralPath "$progKey\shell\open\command" -Value ('"' + $Exe + '" "%1"')

Send-ShellChange
Write-Host ('已为当前用户注册 .gbr 文件关联：' + $Exe)
Write-Host '以后在资源管理器双击 .gbr 就能直接用本软件打开；若系统此前已为 .gbr 指定过打开方式，请右键 .gbr 选择「打开方式」并勾选始终使用本程序。'