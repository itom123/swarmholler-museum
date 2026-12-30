param([switch]$Remove)

$ErrorActionPreference = 'Stop'
$live = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$pythonw = Join-Path $live '.venv\Scripts\pythonw.exe'
$loginName = 'MUSEUM_GH_TOKEN'
$sync, $agent, $notices = 'Swarmholler Museum - sync', 'Swarmholler Museum - fixing agent', 'Swarmholler Museum - notices'
$checkTask = "$sync (login check)"
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$elevated = ([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$present = @(Get-ScheduledTask -TaskPath '\' | Where-Object TaskName -In $sync, $agent, $notices)

if (-not $elevated -and @($present | Where-Object { $_.Principal.LogonType -eq 'S4U' }).Count) {
    throw 'The tasks start with Windows. Run this in PowerShell as administrator to change them.'
}
if ($Remove) {
    $present | Unregister-ScheduledTask -Confirm:$false
    [Environment]::SetEnvironmentVariable($loginName, $null, 'User')
    Write-Output 'Removed the tasks and the copy of the GitHub login. The files stay.'
    return
}
if (-not (Test-Path -LiteralPath $pythonw)) { throw "Missing $pythonw. CLAUDE.md has the command that makes it." }
$branch = & git -C $live branch --show-current
if ($branch -ne 'live') { throw "This is not the live folder: it is on the branch '$branch'." }

function Get-Action([string]$Script, [string]$Arguments) {
    New-ScheduledTaskAction -Execute $pythonw -Argument "-I -B `"$(Join-Path $live "tools\$Script")`" $Arguments".Trim() -WorkingDirectory $live
}

function Get-Options([int]$Minutes) {
    New-ScheduledTaskSettingsSet -Hidden -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes $Minutes)
}

function Get-Triggers([int]$Minutes, [bool]$AtStart) {
    if ($AtStart) { New-ScheduledTaskTrigger -AtStartup } else { New-ScheduledTaskTrigger -AtLogOn -User $identity.Name }
    New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes $Minutes)
}

$signedIn = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType Interactive -RunLevel Limited
$worker = $signedIn
if ($elevated) {
    $worker = New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType S4U -RunLevel Limited
    $before = [Environment]::GetEnvironmentVariable($loginName, 'User')
    $token = & gh auth token --hostname github.com
    if ($LASTEXITCODE -or -not $token) { throw 'gh is not signed in. Run: gh auth login. Nothing was changed.' }
    [Environment]::SetEnvironmentVariable($loginName, "$token".Trim(), 'User')
    Remove-Variable token
    try {
        Register-ScheduledTask -TaskName $checkTask -Action (Get-Action 'auto_sync.py' '--check-login') -Settings (Get-Options 5) -Principal $worker -Force | Out-Null
        Start-ScheduledTask -TaskName $checkTask
        $end = (Get-Date).AddSeconds(90)
        do {
            Start-Sleep -Seconds 2
            $result = (Get-ScheduledTaskInfo -TaskName $checkTask).LastTaskResult
        } while ($result -in 267009, 267011, 267045 -and (Get-Date) -lt $end)
        if ($result) { throw "The GitHub login does not work without a signed-in user (result $result). data\automation\automation.log has the reason. The tasks were not changed." }
    }
    catch {
        [Environment]::SetEnvironmentVariable($loginName, $before, 'User')
        throw
    }
    finally {
        Unregister-ScheduledTask -TaskName $checkTask -Confirm:$false -ErrorAction SilentlyContinue
    }
}

& git -C $live config core.hooksPath tools/hooks
Register-ScheduledTask -TaskName $sync -Action (Get-Action 'auto_sync.py' '') -Trigger (Get-Triggers 2 $elevated) -Settings (Get-Options 10) -Principal $worker -Description 'Publishes the edits in the live folder of the museum, and takes in what passed the tests on GitHub.' -Force | Out-Null
Register-ScheduledTask -TaskName $agent -Action (Get-Action 'issues.py' 'work') -Trigger (Get-Triggers 5 $elevated) -Settings (Get-Options 70) -Principal $worker -Description 'Repairs issues and pull requests of the museum, one step in each run.' -Force | Out-Null
Register-ScheduledTask -TaskName $notices -Action (Get-Action 'notices.py' '') -Trigger (Get-Triggers 2 $false) -Settings (Get-Options 5) -Principal $signedIn -Description 'Shows the notices of the museum automation while you are signed in.' -Force | Out-Null

if ($elevated) {
    $scheduler = New-Object -ComObject Schedule.Service
    $scheduler.Connect()
    foreach ($name in $sync, $agent) {
        $task = $scheduler.GetFolder('\').GetTask($name)
        $rights, $grant = $task.GetSecurityDescriptor(4), "(A;;FA;;;$($identity.User.Value))"
        if (-not $rights.Contains($grant)) { $task.SetSecurityDescriptor($rights + $grant, 0) }
    }
}
Write-Output "Installed. The sync and the fixing agent start $(if ($elevated) { 'with Windows' } else { 'when you sign in. To start them with Windows, run this once in PowerShell as administrator' })."
