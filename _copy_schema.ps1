$p = 'D:\Web\Personal Work MG\Smart School Supabase\supabase-schema.sql'
$t = [IO.File]::ReadAllText($p)
Set-Clipboard -Value $t
Write-Output ("chars=" + (Get-Clipboard -Raw).Length)
Write-Output ("hasquotedfull=" + ((Get-Clipboard -Raw).Contains('"full" numeric')))
