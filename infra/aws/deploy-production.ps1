# Step 2: creates or updates production on AWS from settings/production.json. Safe to run again.
# The first run takes about 20 to 30 minutes. Publish the API image first (GitHub > Actions > Deploy API).
. (Join-Path $PSScriptRoot 'common.ps1')

$settings = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'settings/production.json') | ConvertFrom-Json
$overrides = @()
foreach ($p in $settings.PSObject.Properties) {
    if ("$($p.Value)" -match 'CHANGE-ME') { throw "Fill in $($p.Name) in infra/aws/settings/production.json first." }
    $overrides += "$($p.Name)=$($p.Value)"
}
Show-Account

& aws ecr describe-images --repository-name "gaf-api-production" --image-ids imageTag=live --region $Region --output text | Out-Null
if ($LASTEXITCODE -ne 0) { throw "No API image yet. Run the GitHub workflow 'Deploy API' first." }

$list = Invoke-Aws ec2 describe-managed-prefix-lists --filters 'Name=prefix-list-name,Values=com.amazonaws.global.cloudfront.origin-facing' --query 'PrefixLists[0].PrefixListId' --output text
$overrides += "CloudFrontPrefixListId=$list"

Write-Host "Creating or updating gaf-production ..."
Invoke-Aws cloudformation deploy --stack-name "gaf-production" --template-file (Join-Path $PSScriptRoot 'environment.yaml') --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset --parameter-overrides @overrides
$out = Get-StackOutputs "gaf-production"
Write-Host ''
Write-Host "API address (NEXT_PUBLIC_API_URL): $($out.ApiUrl)"
Write-Host "Check it: $($out.ApiUrl)/v1/health"
