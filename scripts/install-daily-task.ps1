# Registers the daily update for the current Windows user. Run again to change the time.
# Remove it with: Unregister-ScheduledTask -TaskName 'KRG Salon daily update'
param([string]$At = '23:00')

$script = Join-Path $PSScriptRoot 'run-daily.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`"" -WorkingDirectory (Split-Path $PSScriptRoot -Parent)
$trigger = New-ScheduledTaskTrigger -Daily -At $At
# If the computer was off at that time, the update runs when it is next available.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 6)
Register-ScheduledTask -TaskName 'KRG Salon daily update' -Description 'Reads new KRG Salon ledger photos and updates the dashboard.' -Action $action -Trigger $trigger -Settings $settings -Force -ErrorAction Stop
