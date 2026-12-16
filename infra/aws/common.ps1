# Shared by the other scripts in this folder; not run by itself.
$ErrorActionPreference = 'Stop'
$env:AWS_PAGER = ''
$Common = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'settings/common.json') | ConvertFrom-Json
$Region = $Common.region

# Runs the AWS command line and stops the script if it fails.
function Invoke-Aws {
    $out = & aws @args --region $Region
    if ($LASTEXITCODE -ne 0) { throw "The AWS command failed: aws $($args[0]) $($args[1]). The message above says why." }
    return $out
}

function Get-StackOutputs([string]$Stack) {
    $json = (Invoke-Aws cloudformation describe-stacks --stack-name $Stack --output json) -join "`n"
    $map = @{}
    foreach ($o in (ConvertFrom-Json $json).Stacks[0].Outputs) { $map[$o.OutputKey] = $o.OutputValue }
    return $map
}

# Shows which AWS account is about to be changed.
function Show-Account {
    $id = Invoke-Aws sts get-caller-identity --query Account --output text
    Write-Host "AWS account $id, region $Region"
}
