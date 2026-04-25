# Tiny static file server for local preview.
# Usage:  powershell -ExecutionPolicy Bypass -File .\serve.ps1
$port = 8765
$root = $PSScriptRoot

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.mjs'  = 'text/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.ico'  = 'image/x-icon'
  '.map'  = 'application/json'
  '.md'   = 'text/markdown; charset=utf-8'
}

$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add("http://localhost:$port/")
$listener.Start()
Write-Host "Stillpoint dev server: http://localhost:$port/  (Ctrl+C to stop)"

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $req = $ctx.Request
    $res = $ctx.Response

    $relPath = [Uri]::UnescapeDataString($req.Url.AbsolutePath).TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($relPath)) { $relPath = 'index.html' }
    $fullPath = Join-Path $root $relPath
    if ((Test-Path $fullPath -PathType Container)) {
      $fullPath = Join-Path $fullPath 'index.html'
    }

    if (Test-Path $fullPath -PathType Leaf) {
      $ext = [IO.Path]::GetExtension($fullPath).ToLower()
      $type = $mime[$ext]
      if (-not $type) { $type = 'application/octet-stream' }
      $bytes = [IO.File]::ReadAllBytes($fullPath)
      $res.ContentType = $type
      $res.ContentLength64 = $bytes.Length
      $res.AddHeader('Cache-Control', 'no-store')
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
      Write-Host "200 $relPath"
    } else {
      $res.StatusCode = 404
      $msg = [Text.Encoding]::UTF8.GetBytes("404 Not Found: $relPath")
      $res.OutputStream.Write($msg, 0, $msg.Length)
      Write-Host "404 $relPath"
    }
    $res.Close()
  }
} finally {
  $listener.Stop()
}
