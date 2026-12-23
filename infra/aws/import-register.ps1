# Puts the register files (companies, ships, contacts, certificates, ship waste) into the production database.
# The files hold personal data: they are not in Git, and are removed from AWS again after the import. Safe to repeat.
param(
    [string]$Folder = (Join-Path $PSScriptRoot '../../apps/api/data/register'),
    # Try it and show the result, without changing the database.
    [switch]$DryRun
)
. (Join-Path $PSScriptRoot 'common.ps1')
$files = @('sea.json', 'inland.json', 'ship-waste.json', 'history.json') | Where-Object { Test-Path (Join-Path $Folder $_) }
if (-not $files) { throw "No register files in $Folder." }
$bucket = (Get-StackOutputs "gaf-production").FilesBucketName
try {
    foreach ($f in $files) { Invoke-Aws s3 cp (Join-Path $Folder $f) "s3://$bucket/import/$f" --only-show-errors; Write-Host "Sent $f" }
    & (Join-Path $PSScriptRoot 'run-task.ps1') 'scripts/import-register.ts' '--s3' 'import/' $(if ($DryRun) { '--dry-run' })
} finally {
    foreach ($f in $files) { & aws s3 rm "s3://$bucket/import/$f" --region $Region --only-show-errors }
}
