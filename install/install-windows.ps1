param([string]$TaskName = 'tg-agent-router')
$State = "$env:USERPROFILE\.tg-agent-router"
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
New-Item -ItemType Directory -Force -Path $State | Out-Null
icacls $State /inheritance:r /grant:r "${env:USERNAME}:(OI)(CI)F" | Out-Null
$node = (Get-Command node).Source
if (!(Test-Path "$State\admin.key")) { $env:TGR_HOME = $State; & $node "$Root\src\routerd.mjs" init }
if (!(Test-Path "$State\server.pfx")) {
  $certificate = New-SelfSignedCertificate -DnsName 'tg-agent-router' -CertStoreLocation 'Cert:\CurrentUser\My' -KeyExportPolicy Exportable
  $bytes = New-Object byte[] 32; $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($bytes); $rng.Dispose()
  $password = [Convert]::ToBase64String($bytes)
  [IO.File]::WriteAllText("$State\pfx-password.txt", $password)
  $secure = ConvertTo-SecureString -String $password -Force -AsPlainText
  Export-PfxCertificate -Cert $certificate -FilePath "$State\server.pfx" -Password $secure | Out-Null
  Export-Certificate -Cert $certificate -FilePath "$State\server.cer" | Out-Null
}
$action = New-ScheduledTaskAction -Execute $node -Argument "`"$Root\src\routerd.mjs`" start"
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Description 'Telegram agent router' -Force | Out-Null
Write-Host "Task registered but not started. Put token.txt in $State before approved cutover."
