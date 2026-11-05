# Đăng ký tác vụ Windows Task Scheduler: tự chạy bộ thu NEO API lúc 8:45, thứ 2–6.
# Chạy 1 lần trong PowerShell:  powershell -ExecutionPolicy Bypass -File D:\.UIT\chau\scripts\register_collector_task.ps1
# Gỡ:  Unregister-ScheduledTask -TaskName "NEO VN30 Collector" -Confirm:$false
$root = Split-Path -Parent $PSScriptRoot
$py = (Get-Command python).Source
$action = New-ScheduledTaskAction -Execute $py -Argument "-m src.data.collector" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday, Tuesday, Wednesday, Thursday, Friday -At 8:45
# WakeToRun: đánh thức máy khỏi Sleep; ExecutionTimeLimit: tự dừng ~15:15; StartWhenAvailable: bật máy trễ vẫn chạy bù
$set = New-ScheduledTaskSettingsSet -WakeToRun -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 6 -Minutes 30) `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "NEO VN30 Collector" -Description "Thu du lieu so lenh VN30 qua NEO API (do an GPMUD1)" `
    -Action $action -Trigger $trigger -Settings $set -Force | Out-Null
$t = Get-ScheduledTask -TaskName "NEO VN30 Collector"
"Da dang ky. Lan chay tiep theo: $(($t | Get-ScheduledTaskInfo).NextRunTime)  (python: $py, thu muc: $root)"
