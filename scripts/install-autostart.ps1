# One-time setup. Run from a normal PowerShell window as the Windows app user.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$taskName = 'MMali Poultry LAN'
try {
    $node = (Get-Command node.exe -ErrorAction Stop).Source
    if (-not (Test-Path -LiteralPath (Join-Path $root '.env.local'))) { throw 'Configure .env.local first.' }
    $listener = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
    if ($listener) { throw 'Close the existing Start-Software / Start-LAN server window, then run this setup again.' }
    Write-Host 'Preparing LAN certificate and firewall...'
    & $node (Join-Path $PSScriptRoot 'prepare-autostart.cjs')
    if ($LASTEXITCODE -ne 0) { throw 'LAN preparation failed. Read the messages above.' }
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $runner = Join-Path $PSScriptRoot 'run-background.ps1'
    $arguments = '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $runner + '" -NodePath "' + $node + '"'
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments -WorkingDirectory $root
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $identity
    $principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Starts MMali Poultry HTTPS on the private office LAN after this Windows user signs in.' -Force | Out-Null
    Start-ScheduledTask -TaskName $taskName
    Write-Host 'Installed. Software starts in the background now and after each Windows sign-in.' -ForegroundColor Green
    Write-Host 'Startup/build can take a few minutes. Logs are in .client-runtime\background.log and background-error.log.'
    Write-Host 'Keep this PC awake and signed in. Import MMali-LAN.cer on the Mac once as described in README.md.'
} catch { Write-Host ('SETUP FAILED: ' + $_.Exception.Message) -ForegroundColor Red; exit 1 }
