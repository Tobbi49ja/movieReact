Set-Location $PSScriptRoot
# 1. guard: .env.local must not contain VITE_FORCE_LATEST
$envFile = ".env.local"
if (Test-Path $envFile) {
    $content = Get-Content $envFile -Raw
    if ($content -match "VITE_FORCE_LATEST") {
        Write-Host "STOP: .env.local contains VITE_FORCE_LATEST" -ForegroundColor Red
        exit 1
    }
}
# 2. guard: undefined variables only
$out = (npx eslint src -f json --rule "no-undef: error") -join "`n"
$r = $out | ConvertFrom-Json
$bad = foreach ($f in $r) { foreach ($m in $f.messages) { if ($m.ruleId -eq 'no-undef') { "$($f.filePath):$($m.line) $($m.message)" } } }
if ($bad) { $bad; Write-Host "STOP: undefined variables" -ForegroundColor Red; exit 1 }
# 3. build + cap sync
npm run build
if ($LASTEXITCODE -ne 0) { Write-Host "BUILD FAILED" -ForegroundColor Red; exit 1 }
npx cap sync android
if ($LASTEXITCODE -ne 0) { Write-Host "CAP SYNC FAILED" -ForegroundColor Red; exit 1 }
# 4. delete assets\public\app if exists
$publicApp = "android\app\src\main\assets\public\app"
if (Test-Path $publicApp) { Remove-Item -Recurse -Force $publicApp }
# 5. guard: capacitor.config.json must not contain localhost
$cfg = "android\app\src\main\assets\capacitor.config.json"
if (Test-Path $cfg) {
    $cfgContent = Get-Content $cfg -Raw
    if ($cfgContent -match "localhost") {
        Write-Host "STOP: capacitor.config.json contains localhost" -ForegroundColor Red
        exit 1
    }
}
# 6. Gradle assembleRelease via java + GradleWrapperMain
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
Push-Location android
& "$env:JAVA_HOME\bin\java.exe" -classpath gradle\wrapper\gradle-wrapper.jar org.gradle.wrapper.GradleWrapperMain assembleRelease
$ok = $LASTEXITCODE
Pop-Location
if ($ok -ne 0) { Write-Host "BUILD FAILED" -ForegroundColor Red; exit 1 }
# 7. apksigner verify
$buildTools = Get-ChildItem "$env:LOCALAPPDATA\Android\Sdk\build-tools" -Directory | Sort-Object Name -Descending | Select-Object -First 1
$apksigner = Join-Path $buildTools.FullName "apksigner.bat"
$apk = Get-ChildItem "android\app\build\outputs\apk\release\*.apk" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
& $apksigner verify --print-certs $apk.FullName
$sizeMB = [math]::Round($apk.Length / 1MB, 2)
Write-Host "APK: $($apk.FullName)"
Write-Host "Size: $sizeMB MB"
# 8. done
Write-Host "Next: smoke test on the phone" -ForegroundColor Green