$dir = 'D:\Web\Personal Work MG\Smart School Supabase'
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add('http://localhost:8791/')
$listener.Start()
Write-Output "serving $dir on 8791"
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $name = $ctx.Request.Url.AbsolutePath.TrimStart('/')
  if ($name -eq '') { $name = 'index.html' }
  $safe = [regex]::Replace($name, '[^A-Za-z0-9./_-]', '')
  $path = Join-Path $dir ($safe -replace '/', '\')
  if (Test-Path $path -PathType Leaf) {
    $ext = [IO.Path]::GetExtension($path).ToLower()
    $type = switch ($ext) { '.html' {'text/html; charset=utf-8'} '.css' {'text/css; charset=utf-8'} '.js' {'text/javascript; charset=utf-8'} '.sql' {'text/plain; charset=utf-8'} '.json' {'application/json'} default {'application/octet-stream'} }
    $ctx.Response.ContentType = $type
    $bytes = [IO.File]::ReadAllBytes($path)
    $ctx.Response.ContentLength64 = $bytes.Length
    $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
  } else {
    $ctx.Response.StatusCode = 404
  }
  $ctx.Response.Close()
}
