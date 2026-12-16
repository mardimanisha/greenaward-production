# Runs one of the API's scripts inside AWS, next to the database, and shows what it printed. Example:
#   .\run-task.ps1 scripts/staff.ts --user-id <uuid> --email a@b.org --name "A B" --roles admin --schemes sea,inland
param(
    [Parameter(Mandatory, Position = 0)][string]$Script,
    [Parameter(ValueFromRemainingArguments)][object[]]$Arguments
)
. (Join-Path $PSScriptRoot 'common.ps1')
Show-Account
$out = Get-StackOutputs "gaf-production"
$cluster = "gaf-production"

$command = @('../../node_modules/.bin/tsx', $Script) + @($Arguments | Where-Object { $null -ne $_ } | ForEach-Object { "$($_ -join ',')" })
$request = @{
    cluster              = $cluster
    taskDefinition       = "gaf-production-api"
    launchType           = 'FARGATE'
    count                = 1
    networkConfiguration = @{ awsvpcConfiguration = @{ subnets = @($out.TaskSubnets -split ','); securityGroups = @($out.TaskSecurityGroup); assignPublicIp = 'ENABLED' } }
    overrides            = @{ containerOverrides = @(@{ name = 'api'; command = $command }) }
}
$file = [IO.Path]::GetTempFileName()
try {
    [IO.File]::WriteAllText($file, ($request | ConvertTo-Json -Depth 8))
    $started = ((Invoke-Aws ecs run-task --cli-input-json "file://$file" --output json) -join "`n") | ConvertFrom-Json
} finally { Remove-Item $file -Force }
if (-not $started.tasks) { throw "The job did not start: $($started.failures[0].reason)" }

$arn = $started.tasks[0].taskArn
Write-Host 'Job started; waiting for it to finish ...'
Invoke-Aws ecs wait tasks-stopped --cluster $cluster --tasks $arn
$task = (((Invoke-Aws ecs describe-tasks --cluster $cluster --tasks $arn --output json) -join "`n") | ConvertFrom-Json).tasks[0]
$code = $task.containers[0].exitCode
if ($null -eq $code) { throw "The job could not run: $($task.stoppedReason)" }

Start-Sleep -Seconds 3
$id = ($arn -split '/')[-1]
$log = ((Invoke-Aws logs get-log-events --log-group-name "/gaf/production/api" --log-stream-name "api/api/$id" --start-from-head --output json) -join "`n") | ConvertFrom-Json
$log.events | ForEach-Object { Write-Host $_.message }
if ($code -ne 0) { throw "The job failed (exit code $code)." }
Write-Host 'Job finished.'
