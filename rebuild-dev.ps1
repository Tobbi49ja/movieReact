Set-Location $PSScriptRoot
# 1. guard: undefined variables only
$out = (npx eslint src -f json --rule "no-undef: error") -join "`n"
$r = $out | ConvertFrom-Json
$bad = foreach ($f in $r) { foreach ($m in $f.messages) { if ($m.ruleId -eq 'no-undef') { "$($f.filePath):$($m.line) $($m.message)" } } }
if ($bad) { $bad; Write-Host "STOP: undefined variables" -ForegroundColor Red; exit 1 }
# 2. dev config: point the debug build at the USB tunnel
$p = "android\app\src\main\assets\capacitor.config.json"
$c = Get-Content $p -Raw | ConvertFrom-Json
if (-not $c.server) { $c.server = @{} }
Add-Member -InputObject $c.server -NotePropertyName url -NotePropertyValue "http://localhost:5173" -Force
Add-Member -InputObject $c.server -NotePropertyName cleartext -NotePropertyValue $true -Force
Add-Member -InputObject $c.server -NotePropertyName allowNavigation -NotePropertyValue @("localhost","moviereact-zzye.onrender.com") -Force
[IO.File]::WriteAllText((Resolve-Path $p), ($c | ConvertTo-Json -Depth 10), (New-Object Text.UTF8Encoding $false))
# 3. build
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
Push-Location android
& "$env:JAVA_HOME\bin\java.exe" -classpath gradle\wrapper\gradle-wrapper.jar org.gradle.wrapper.GradleWrapperMain assembleDebug
$ok = $LASTEXITCODE
Pop-Location
if ($ok -ne 0) { Write-Host "BUILD FAILED" -ForegroundColor Red; exit 1 }
# 4. install + tunnel
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb install -r android\app\build\outputs\apk\debug\app-debug.apk
& $adb reverse tcp:5173 tcp:5173
Write-Host "DONE. Open Tobbihub Dev." -ForegroundColor Green
