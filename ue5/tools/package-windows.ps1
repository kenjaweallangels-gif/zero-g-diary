param(
    [string]$Version = "0.3.0-alpha.1",
    [string]$EngineRoot = $env:UE_ENGINE_ROOT,
    [ValidateSet("Development", "Shipping")]
    [string]$Config = "Shipping",
    [string]$OutputDir = ""
)

$ErrorActionPreference = "Stop"

$ToolsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$UeRoot = Split-Path -Parent $ToolsDir
$RepoRoot = Split-Path -Parent $UeRoot
$ProjectFile = Join-Path $UeRoot "Aurora\Aurora.uproject"

if ([string]::IsNullOrWhiteSpace($EngineRoot)) {
    $DefaultEngine = "C:\Program Files\Epic Games\UE_5.8"
    if (Test-Path $DefaultEngine) {
        $EngineRoot = $DefaultEngine
    } else {
        throw "Set -EngineRoot or UE_ENGINE_ROOT to your licensed UE 5.8.3 Windows installation."
    }
}

$RunUAT = Join-Path $EngineRoot "Engine\Build\BatchFiles\RunUAT.bat"
if (-not (Test-Path $RunUAT)) {
    throw "RunUAT.bat not found at: $RunUAT"
}

if ([string]::IsNullOrWhiteSpace($OutputDir)) {
    $OutputDir = Join-Path (Split-Path -Parent $RepoRoot) "releases\$Version-win64"
}
$StageArchive = Join-Path $OutputDir "stage"
New-Item -ItemType Directory -Force -Path $StageArchive | Out-Null

# Verify pilot voice provenance before packaging.
$PilotSource = Join-Path $RepoRoot "public\audio\pilot-ru-v1"
$ContentData = Join-Path $UeRoot "Aurora\Content\AuroraData"
if (-not (Test-Path (Join-Path $ContentData "PILOT-VOICE-PROVENANCE.json"))) {
    throw "Missing PILOT-VOICE-PROVENANCE.json in AuroraData. Run audio import before packaging."
}

& $RunUAT BuildCookRun `
    "-project=$ProjectFile" `
    -noP4 -utf8output -unattended `
    -platform=Win64 `
    "-clientconfig=$Config" `
    -build -cook -stage -pak -iostore -archive -nodebuginfo -nocompileeditor `
    "-map=/Game/Maps/AuroraOrbit" `
    "-archivedirectory=$StageArchive"

if ($LASTEXITCODE -ne 0) {
    throw "UE5 BuildCookRun failed with exit code $LASTEXITCODE"
}

$WinDir = Join-Path $StageArchive "Windows"
if (-not (Test-Path (Join-Path $WinDir "Aurora.exe"))) {
    throw "Packaged Aurora.exe not found in $WinDir"
}

$CreditsDir = Join-Path $WinDir "Credits"
New-Item -ItemType Directory -Force -Path $CreditsDir | Out-Null
$Notices = @(
    "STAR-CATALOG-LICENSE.txt",
    "LICENSE-HYG.txt",
    "TELESCOPIC-STARS.json",
    "TEXTURE-CREDITS.md",
    "AUDIO-PROVENANCE.json",
    "dso-fields.json",
    "PILOT-VOICE-CREDITS.md",
    "PILOT-VOICE-PROVENANCE.json"
)
foreach ($N in $Notices) {
    Copy-Item -Force (Join-Path $ContentData $N) (Join-Path $CreditsDir $N)
}
Copy-Item -Force (Join-Path $RepoRoot "public\textures\OBSERVATORY-CREDITS.md") (Join-Path $CreditsDir "OBSERVATORY-CREDITS.md")

@"
Zero G Diary («Аврора») — публичная альфа $Version (Windows x64)
================================================================

Запуск:
  Запустите Aurora.exe (по умолчанию используется DirectX 12 SM6, либо DX11 SM5 с параметром -dx11).
  Для сохранения в профиль пользователя: Aurora.exe -SaveToUserDir -ResX=1920 -ResY=1080 -windowed

Системные требования:
  - ОС: Windows 10 / Windows 11 (64-бит)
  - GPU: DirectX 12 (SM6) / DirectX 11 (SM5), 6 ГБ VRAM+
  - Требуется Microsoft Visual C++ 2015-2022 Redistributable (x64)
"@ | Set-Content -Encoding UTF8 (Join-Path $WinDir "README-RU.txt")

@"
Zero G Diary (Aurora) — Public Alpha $Version (Windows x64)
===========================================================

Launch:
  Run Aurora.exe (defaults to DirectX 12 SM6; pass -dx11 for DirectX 11 fallback).
  Recommended: Aurora.exe -SaveToUserDir -ResX=1920 -ResY=1080 -windowed

System requirements:
  - OS: Windows 10 / Windows 11 (64-bit)
  - GPU: DirectX 12 (SM6) / DirectX 11 (SM5), 6 GB+ VRAM
  - Requires Microsoft Visual C++ 2015-2022 Redistributable (x64)
"@ | Set-Content -Encoding UTF8 (Join-Path $WinDir "README-EN.txt")

$LicOut = Join-Path $WinDir "THIRD-PARTY-LICENSES.txt"
"Zero G Diary Public Alpha $Version — Third-Party & Data Licenses`r`n" | Set-Content -Encoding UTF8 $LicOut
foreach ($LicFile in @("NOTICES.txt", "Credits\STAR-CATALOG-LICENSE.txt", "Credits\LICENSE-HYG.txt", "Credits\TEXTURE-CREDITS.md", "Credits\OBSERVATORY-CREDITS.md", "Credits\PILOT-VOICE-CREDITS.md")) {
    $FullLic = Join-Path $WinDir $LicFile
    if (Test-Path $FullLic) {
        Add-Content -Encoding UTF8 $LicOut "`r`n--- $LicFile ---`r`n"
        Get-Content -Encoding UTF8 $FullLic | Add-Content -Encoding UTF8 $LicOut
    }
}

$PortableZip = Join-Path $OutputDir "ZeroGDiary-$Version-win64-portable.zip"
if (Test-Path $PortableZip) { Remove-Item -Force $PortableZip }
Compress-Archive -Path "$WinDir\*" -DestinationPath $PortableZip -CompressionLevel Optimal

$Makensis = Get-Command makensis.exe -ErrorAction SilentlyContinue
if (-not $Makensis -and (Test-Path "${env:ProgramFiles(x86)}\NSIS\makensis.exe")) {
    $Makensis = Get-Item "${env:ProgramFiles(x86)}\NSIS\makensis.exe"
}
if (-not $Makensis) {
    throw "NSIS makensis.exe not found. Install NSIS 3 and ensure makensis.exe is in PATH."
}

$InstallerExe = Join-Path $OutputDir "ZeroGDiary-$Version-win64-setup.exe"
$NsiScript = Join-Path $ToolsDir "installer-windows.nsi"
& $Makensis.FullName "-DAPP_VERSION=$Version" "-DSRC_DIR=$WinDir" "-DOUT_FILE=$InstallerExe" $NsiScript
if ($LASTEXITCODE -ne 0) {
    throw "makensis failed with exit code $LASTEXITCODE"
}

$HashLines = @()
foreach ($Artifact in @($PortableZip, $InstallerExe)) {
    $Hash = (Get-FileHash -Algorithm SHA256 $Artifact).Hash.ToLowerInvariant()
    $HashLines += "$Hash *$(Split-Path -Leaf $Artifact)"
}
$HashLines | Set-Content -Encoding ASCII (Join-Path $OutputDir "SHA256SUMS.txt")
Get-Content (Join-Path $OutputDir "SHA256SUMS.txt")
