param([Parameter(Mandatory=$true)][string]$NodePath)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$folder = Join-Path $root '.client-runtime'
[void][IO.Directory]::CreateDirectory($folder)
try {
    $arguments = '"' + (Join-Path $PSScriptRoot 'start-client.cjs') + '" --lan --no-browser'
    $process = Start-Process -FilePath $NodePath -ArgumentList $arguments -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput (Join-Path $folder 'background.log') -RedirectStandardError (Join-Path $folder 'background-error.log') -Wait -PassThru
    exit $process.ExitCode
} catch { $_.Exception.Message | Set-Content -LiteralPath (Join-Path $folder 'background-error.log'); exit 1 }
