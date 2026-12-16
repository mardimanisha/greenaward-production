# Step 1, once per AWS account: container registries and the GitHub sign-in. Safe to run again.
. (Join-Path $PSScriptRoot 'common.ps1')
Show-Account

# A new AWS account lacks the role ECS needs. Creating it again gives an error that can be ignored.
$role = & aws iam list-roles --path-prefix /aws-service-role/ecs.amazonaws.com/ --query 'Roles[].RoleName' --output text
if ($LASTEXITCODE -ne 0) { throw 'Could not read the roles in this AWS account.' }
if (-not $role -or $role -eq 'None') { Invoke-Aws iam create-service-linked-role --aws-service-name ecs.amazonaws.com | Out-Null }

Invoke-Aws cloudformation deploy --stack-name gaf-platform --template-file (Join-Path $PSScriptRoot 'platform.yaml') --capabilities CAPABILITY_NAMED_IAM --no-fail-on-empty-changeset --parameter-overrides "GitHubSubject=$($Common.githubSubject)"
$out = Get-StackOutputs 'gaf-platform'
Write-Host ''
Write-Host 'Done. Set these two variables in GitHub (Settings > Secrets and variables > Actions > Variables):'
Write-Host "  AWS_ACCOUNT_ID = $($out.AccountId)"
Write-Host "  AWS_REGION     = $($out.Region)"
