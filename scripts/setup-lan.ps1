param([string]$Address, [switch]$FirewallOnly)
$ErrorActionPreference = 'Stop'
$ruleName = 'MMali-Poultry-LAN-HTTPS'
if ($FirewallOnly) {
    try {
        $existing = Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue
        if ($existing) { Remove-NetFirewallRule -Name $ruleName }
        New-NetFirewallRule -Name $ruleName -DisplayName 'MMali Poultry LAN HTTPS (Private subnet)' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3000 -Profile Private -RemoteAddress LocalSubnet | Out-Null
        exit 0
    } catch { Write-Host $_.Exception.Message; Start-Sleep -Seconds 5; exit 1 }
}
try {
    $parsed = $null
    if (-not [System.Net.IPAddress]::TryParse($Address, [ref]$parsed) -or $parsed.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) { throw 'A valid local IPv4 address is required.' }
    $root = Split-Path -Parent $PSScriptRoot
    $folder = Join-Path $root '.client-runtime\lan'
    [void][IO.Directory]::CreateDirectory($folder)
    # Restrict exported private key/password files to this Windows user and SYSTEM.
    $acl = New-Object System.Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    $owner = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    foreach ($identity in @($owner, 'NT AUTHORITY\SYSTEM')) {
        $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    }
    Set-Acl -LiteralPath $folder -AclObject $acl
    $settingsFile = Join-Path $folder 'settings.json'
    $settings = $null
    if (Test-Path -LiteralPath $settingsFile) { try { $settings = Get-Content -LiteralPath $settingsFile -Raw | ConvertFrom-Json } catch {} }
    if (-not $settings -or $settings.address -ne $Address -or [datetime]$settings.expires -lt (Get-Date).AddDays(7) -or -not (Test-Path -LiteralPath (Join-Path $folder 'server.pfx')) -or -not (Test-Path -LiteralPath (Join-Path $folder 'pfx-password.txt')) -or -not (Test-Path -LiteralPath (Join-Path $root 'MMali-LAN.cer'))) {
        Write-Host "Creating HTTPS certificate for $Address..."
        $certificate = New-SelfSignedCertificate -Subject 'CN=MMali Poultry LAN' -FriendlyName 'MMali Poultry LAN HTTPS' -CertStoreLocation 'Cert:\CurrentUser\My' -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddDays(180) -TextExtension @("2.5.29.17={text}DNS=localhost&DNS=$env:COMPUTERNAME&IPAddress=127.0.0.1&IPAddress=$Address", '2.5.29.37={text}1.3.6.1.5.5.7.3.1')
        $password = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
        Export-PfxCertificate -Cert $certificate -FilePath (Join-Path $folder 'server.pfx') -CryptoAlgorithmOption AES256_SHA256 -Password (ConvertTo-SecureString $password -AsPlainText -Force) | Out-Null
        [IO.File]::WriteAllText((Join-Path $folder 'pfx-password.txt'), $password)
        Export-Certificate -Cert $certificate -FilePath (Join-Path $root 'MMali-LAN.cer') | Out-Null
        @{ address=$Address; expires=$certificate.NotAfter.ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath $settingsFile
    }
    $profiles = @(Get-NetConnectionProfile -ErrorAction SilentlyContinue)
    if (-not ($profiles | Where-Object { $_.NetworkCategory -eq 'Private' })) { Write-Host 'Set your trusted office network to Private in Windows Network Settings. The firewall rule permits Private networks only.' -ForegroundColor Yellow }
    $rule = Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue
    if (-not $rule -or $rule.Enabled -ne 'True') {
        Write-Host 'Windows will request administrator approval to allow port 3000 on the Private local subnet.'
        try {
            $arguments = '-NoLogo -NoProfile -ExecutionPolicy Bypass -File "' + $PSCommandPath + '" -FirewallOnly'
            $process = Start-Process powershell.exe -ArgumentList $arguments -Verb RunAs -Wait -PassThru
            if ($process.ExitCode -ne 0) { throw 'Firewall setup did not finish.' }
        } catch { throw 'Approve the Windows administrator prompt on the next launch to enable LAN access.' }
    }
    Write-Host 'HTTPS ready. Import MMali-LAN.cer on each client before signing in.'
    Write-Host "LAN address: https://${Address}:3000"
} catch { Write-Host ('LAN SETUP FAILED: ' + $_.Exception.Message) -ForegroundColor Red; exit 1 }
