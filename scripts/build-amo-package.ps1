#requires -Version 7.0
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.IO.Compression

$ExtRoot = Split-Path -Parent $PSScriptRoot
$ManifestPath = Join-Path $ExtRoot "manifest.json"
$Manifest = Get-Content -Raw $ManifestPath | ConvertFrom-Json
$Version = [string]$Manifest.version

$DistDir = Join-Path $ExtRoot "dist"
New-Item -ItemType Directory -Force -Path $DistDir | Out-Null

$ZipPath = Join-Path $DistDir "solar-horizon-live-theme-${Version}.zip"
if (Test-Path $ZipPath) {
  Remove-Item -Path $ZipPath -Force
}

# Strict whitelist of runtime extension files (never include inspo_img/, docs, or sibling repos)
$Files = @(
  "manifest.json",
  "LICENSE",
  "solar-engine.js",
  "background.js",
  "popup/popup.html",
  "popup/popup.css",
  "popup/popup.js",
  "assets/icon-48.png",
  "assets/icon-96.png",
  "assets/icon-128.png",
  "assets/ocean-day.png",
  "assets/ocean-night.png",
  "assets/clouds-day.png",
  "assets/clouds-night.png"
)

$FileStream = [System.IO.File]::Open($ZipPath, [System.IO.FileMode]::CreateNew)
$Archive = New-Object System.IO.Compression.ZipArchive($FileStream, [System.IO.Compression.ZipArchiveMode]::Create, $false)

try {
  foreach ($RelPath in $Files) {
    $PosixPath = $RelPath.Replace("\", "/")
    if ($PosixPath.Contains("\")) {
      throw "Invalid backslash path detected: $PosixPath"
    }
    $FullPath = Join-Path $ExtRoot ($RelPath.Replace("/", "\"))
    if (-not (Test-Path $FullPath)) {
      throw "Required runtime file missing: $FullPath"
    }

    $Entry = $Archive.CreateEntry($PosixPath, [System.IO.Compression.CompressionLevel]::Optimal)
    $EntryStream = $Entry.Open()
    $InputBytes = [System.IO.File]::ReadAllBytes($FullPath)
    $EntryStream.Write($InputBytes, 0, $InputBytes.Length)
    $EntryStream.Dispose()

    Write-Output "  + $PosixPath ($($InputBytes.Length) bytes)"
  }
} finally {
  $Archive.Dispose()
  $FileStream.Dispose()
}

# Re-open and verify every entry uses POSIX forward slashes only
$VerifyStream = [System.IO.File]::OpenRead($ZipPath)
$VerifyZip = New-Object System.IO.Compression.ZipArchive($VerifyStream, [System.IO.Compression.ZipArchiveMode]::Read, $false)
try {
  $Count = 0
  foreach ($Entry in $VerifyZip.Entries) {
    if ($Entry.FullName.Contains("\")) {
      throw "AMO packaging check failed: backslash in entry $($Entry.FullName)"
    }
    $Count++
  }
  Write-Output "OK: Created $ZipPath ($((Get-Item $ZipPath).Length) bytes, $Count POSIX-path entries)"
} finally {
  $VerifyZip.Dispose()
  $VerifyStream.Dispose()
}
