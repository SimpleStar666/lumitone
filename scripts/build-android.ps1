#Requires -Version 7.0
<#
.SYNOPSIS
  使用 Android SDK 命令行工具直接构建 LumiTone Android APK（无需 Gradle / AndroidX）。

.DESCRIPTION
  构建流程：同步 Web 产物 -> aapt2 编译/链接资源 -> javac 编译 Java -> d8 生成 classes.dex ->
  写入 APK -> zipalign 对齐 -> apksigner 签名（首次构建会生成自签名 keystore）。

  环境变量或默认路径：
    ANDROID_SDK_ROOT / ANDROID_HOME 或 D:\AndroidBuild\sdk（需含 platforms;android-35、build-tools;35.0.0）
    JAVA_HOME 或 D:\AndroidBuild\jdk\jdk-*（JDK 17+）

.PARAMETER SkipWebBuild
  跳过 Web 同步检查（默认若 apps/web/dist/index.html 不存在会报错并提示先运行 npm run build）。
#>
param(
  [switch]$SkipWebBuild
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$androidDir = Join-Path $root 'android'
$appMain = Join-Path $androidDir 'app\src\main'
$buildDir = Join-Path $androidDir 'build'
$outDir = Join-Path $root 'release\android'

function Find-Jdk {
  $candidates = @()
  if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
  $candidates += @(
    'D:\AndroidBuild\jdk\jdk-21.0.13.1+2',
    'D:\AndroidBuild\jdk'
  )
  foreach ($base in @('D:\AndroidBuild\jdk', 'C:\Program Files\Eclipse Adoptium', 'C:\Program Files\Java')) {
    if (Test-Path $base) {
      Get-ChildItem $base -Directory -ErrorAction SilentlyContinue | ForEach-Object { $candidates += $_.FullName }
    }
  }
  foreach ($c in $candidates) {
    if ($c -and (Test-Path (Join-Path $c 'bin\javac.exe'))) { return $c }
  }
  throw '未找到 JDK（需要 JDK 17 及以上）。请设置 JAVA_HOME 或把 JDK 解压到 D:\AndroidBuild\jdk\jdk-21。'
}

function Find-Sdk {
  $candidates = @($env:ANDROID_SDK_ROOT, $env:ANDROID_HOME, 'D:\AndroidBuild\sdk', "$env:LOCALAPPDATA\Android\Sdk") | Where-Object { $_ }
  foreach ($c in $candidates) {
    if ((Test-Path (Join-Path $c 'platforms')) -and (Test-Path (Join-Path $c 'build-tools'))) { return $c }
  }
  throw '未找到 Android SDK（需要 platforms;android-35 与 build-tools;35.0.0）。请设置 ANDROID_SDK_ROOT。'
}

$jdk = Find-Jdk
$sdk = Find-Sdk
$btRoot = Join-Path $sdk 'build-tools'
$bt = Join-Path $btRoot '35.0.0'
if (-not (Test-Path $bt)) {
  $latest = Get-ChildItem $btRoot -Directory | Sort-Object Name -Descending | Select-Object -First 1
  if (-not $latest) { throw "未找到 build-tools：$btRoot" }
  $bt = $latest.FullName
}
$androidJar = Join-Path $sdk 'platforms\android-35\android.jar'
if (-not (Test-Path $androidJar)) {
  $plat = Get-ChildItem (Join-Path $sdk 'platforms') -Directory | Sort-Object Name -Descending | Select-Object -First 1
  if (-not $plat) { throw "未找到 Android platform：$sdk\platforms" }
  $androidJar = Join-Path $plat.FullName 'android.jar'
}

$aapt2 = Join-Path $bt 'aapt2.exe'
$d8 = Join-Path $bt 'd8.bat'
$zipalign = Join-Path $bt 'zipalign.exe'
$apksigner = Join-Path $bt 'apksigner.bat'
$javac = Join-Path $jdk 'bin\javac.exe'
$keytool = Join-Path $jdk 'bin\keytool.exe'
foreach ($tool in @($aapt2, $d8, $zipalign, $apksigner, $javac, $keytool, $androidJar)) {
  if (-not (Test-Path $tool)) { throw "缺少构建工具：$tool" }
}

$env:JAVA_HOME = $jdk
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:Path = "$(Join-Path $jdk 'bin');$env:Path"

$pkg = Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
$version = $pkg.version
$versionCode = 1

Write-Host "[LumiTone] JDK: $jdk"
Write-Host "[LumiTone] SDK: $sdk"
Write-Host "[LumiTone] Build-Tools: $bt"

# 1) 同步 Web 构建产物到 assets/www
$webDist = Join-Path $root 'apps\web\dist'
if (-not (Test-Path (Join-Path $webDist 'index.html'))) {
  if ($SkipWebBuild) { throw '未找到 apps/web/dist/index.html，请先运行 npm run build' }
  Write-Host '[LumiTone] 未找到 Web 产物，先执行 npm run build ...'
  Push-Location $root
  try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Web 构建失败' }
  } finally { Pop-Location }
}
if (-not (Test-Path (Join-Path $webDist 'index.html'))) { throw 'apps/web/dist/index.html 不存在' }

$assetsDir = Join-Path $appMain 'assets'
$wwwDir = Join-Path $assetsDir 'www'
if (Test-Path $wwwDir) { Remove-Item -Recurse -Force $wwwDir }
New-Item -ItemType Directory -Force $wwwDir | Out-Null
Copy-Item -Path (Join-Path $webDist '*') -Destination $wwwDir -Recurse -Force
Write-Host "[LumiTone] 已同步 Web 产物到 assets/www"

# 2) 清理 build 目录
if (Test-Path $buildDir) { Remove-Item -Recurse -Force $buildDir }
$genDir = Join-Path $buildDir 'gen'
$classesDir = Join-Path $buildDir 'classes'
$dexDir = Join-Path $buildDir 'dex'
New-Item -ItemType Directory -Force $genDir, $classesDir, $dexDir | Out-Null

$resDir = Join-Path $appMain 'res'
$manifest = Join-Path $appMain 'AndroidManifest.xml'
$resZip = Join-Path $buildDir 'res.zip'

# 3) aapt2 编译资源
Write-Host '[1/6] aapt2 compile ...'
& $aapt2 compile --dir $resDir -o $resZip
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile 失败' }

# 4) aapt2 链接资源与 assets
Write-Host '[2/6] aapt2 link ...'
$unsignedApk = Join-Path $buildDir 'app-unsigned.apk'
$linkArgs = @(
  'link',
  '-o', $unsignedApk,
  '-I', $androidJar,
  '--manifest', $manifest,
  '-R', $resZip,
  '--java', $genDir,
  '-A', $assetsDir,
  '--min-sdk-version', '26',
  '--target-sdk-version', '34',
  '--version-code', "$versionCode",
  '--version-name', "$version",
  '--auto-add-overlay'
)
& $aapt2 @linkArgs
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link 失败' }

# 5) javac 编译 Java 源码
Write-Host '[3/6] javac ...'
$rJava = Join-Path $genDir 'com\lumitone\app\R.java'
$mainJava = Join-Path $appMain 'java\com\lumitone\app\MainActivity.java'
$sources = @($mainJava)
if (Test-Path $rJava) { $sources += $rJava }
& $javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -bootclasspath $androidJar -d $classesDir @sources
if ($LASTEXITCODE -ne 0) { throw 'javac 编译失败' }

# 6) d8 生成 dex
Write-Host '[4/6] d8 ...'
$classFiles = Get-ChildItem $classesDir -Recurse -Filter *.class | ForEach-Object { $_.FullName }
if (-not $classFiles) { throw '未生成任何 .class 文件' }
& $d8 --lib $androidJar --min-api 26 --release --output $dexDir @classFiles
if ($LASTEXITCODE -ne 0) { throw 'd8 转换失败' }
$dexFile = Join-Path $dexDir 'classes.dex'
if (-not (Test-Path $dexFile)) { throw 'd8 未生成 classes.dex' }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($unsignedApk, 'Update')
try {
  $existing = $zip.GetEntry('classes.dex')
  if ($existing) { $existing.Delete() }
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
    $zip, $dexFile, 'classes.dex', [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
} finally {
  $zip.Dispose()
}

# 7) zipalign
Write-Host '[5/6] zipalign ...'
$alignedApk = Join-Path $buildDir 'app-aligned.apk'
& $zipalign -f -p 4 $unsignedApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw 'zipalign 对齐失败' }

# 8) 签名
Write-Host '[6/6] apksigner ...'
$ksDir = Join-Path $androidDir 'keystore'
$ksFile = Join-Path $ksDir 'lumitone-release.jks'
$ksAlias = 'lumitone'
$ksPass = 'lumitone2026'
if (-not (Test-Path $ksFile)) {
  New-Item -ItemType Directory -Force $ksDir | Out-Null
  Write-Host '[LumiTone] 首次构建：生成自签名发布密钥（android/keystore/lumitone-release.jks，已加入 .gitignore）'
  & $keytool -genkeypair -v `
    -keystore $ksFile -storetype PKCS12 `
    -alias $ksAlias -keyalg RSA -keysize 2048 -validity 10000 `
    -storepass $ksPass -keypass $ksPass `
    -dname 'CN=LumiTone, OU=LumiTone, O=LumiTone, L=Shenzhen, ST=Guangdong, C=CN'
  if ($LASTEXITCODE -ne 0) { throw 'keytool 生成密钥失败' }
}

New-Item -ItemType Directory -Force $outDir | Out-Null
$outApk = Join-Path $outDir "LumiTone-$version.apk"
if (Test-Path $outApk) { Remove-Item -Force $outApk }

& $apksigner sign `
  --ks $ksFile --ks-type PKCS12 --ks-key-alias $ksAlias `
  --ks-pass "pass:$ksPass" --key-pass "pass:$ksPass" `
  --min-sdk-version 26 --max-sdk-version 34 `
  --out $outApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw 'apksigner 签名失败' }

Write-Host '[LumiTone] 校验签名 ...'
& $apksigner verify --verbose --print-certs $outApk
if ($LASTEXITCODE -ne 0) { throw 'APK 签名校验失败' }

$apkItem = Get-Item $outApk
Write-Host ("[LumiTone] 构建完成: {0} ({1:N1} MB)" -f $apkItem.FullName, ($apkItem.Length / 1MB))