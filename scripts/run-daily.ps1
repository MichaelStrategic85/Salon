# Started by the "KRG Salon daily update" scheduled task. Results go to local-data\daily-update.log.
Set-Location (Split-Path $PSScriptRoot -Parent)

# Photos that exist only in the cloud cannot be opened unless OneDrive is running.
$oneDrive = "$env:LOCALAPPDATA\Microsoft\OneDrive\OneDrive.exe"
if ((Test-Path $oneDrive) -and -not (Get-Process OneDrive -ErrorAction SilentlyContinue)) {
  Start-Process $oneDrive -ArgumentList '/background'
  Start-Sleep -Seconds 60
}

& npm.cmd run daily-update
exit $LASTEXITCODE
