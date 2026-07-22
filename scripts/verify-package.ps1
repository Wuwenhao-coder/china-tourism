$ErrorActionPreference = 'Stop'
$release = Join-Path $PSScriptRoot '..\release'
if (-not (Test-Path -LiteralPath $release -PathType Container)) { throw 'Missing NSIS installer artifact' }
$productName = -join (0x65C5, 0x6E38, 0x5546, 0x54C1, 0x6838, 0x4EF7, 0x5DE5, 0x5177 | ForEach-Object { [char]$_ })
$installer = Get-ChildItem -LiteralPath $release -Filter "$productName-Setup-*.exe" | Select-Object -First 1
$portable = Get-ChildItem -LiteralPath $release -Filter "$productName-Portable-*.exe" | Select-Object -First 1
if (-not $installer) { throw 'Missing NSIS installer artifact' }
if (-not $portable) { throw 'Missing portable artifact' }
if ($installer.Length -lt 10MB -or $portable.Length -lt 10MB) { throw 'Packaged artifact is unexpectedly small' }
Write-Output "Verified $($installer.Name) and $($portable.Name)"
