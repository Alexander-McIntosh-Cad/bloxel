$Root = "C:\Users\alexa\.gemini\antigravity\scratch\Block Tank Wars"
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Any, 8080)
$listener.Start()
Write-Host "SERVER_ONLINE"
[Console]::Out.Flush()

while ($true) {
  try {
    $client = $listener.AcceptTcpClient()
    [System.Threading.ThreadPool]::QueueUserWorkItem({
      param($state)
      $c = $state.client
      $dir = $state.dir
      try {
        $stream = $c.GetStream()
        $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
        $req = $reader.ReadLine()
        while ($line = $reader.ReadLine()) {
          if ([string]::IsNullOrEmpty($line)) { break }
        }
        if ($req) {
          $parts = $req.Split(' ')
          $url = if ($parts.Length -ge 2) { $parts[1].Split('?')[0] } else { "/" }
          $url = [System.Uri]::UnescapeDataString($url)
          if ($url -eq "/" -or [string]::IsNullOrEmpty($url)) { $url = "/index.html" }

          $rel = $url.TrimStart('/').Replace('/', '\')
          $full = [System.IO.Path]::GetFullPath((Join-Path $dir $rel))
          if ($full.StartsWith($dir, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path $full -PathType Leaf)) {
            $bytes = [System.IO.File]::ReadAllBytes($full)
            $ext = [System.IO.Path]::GetExtension($full).ToLower()
            $mime = switch ($ext) {
              ".html" { "text/html; charset=utf-8" }
              ".css"  { "text/css; charset=utf-8" }
              ".js"   { "application/javascript; charset=utf-8" }
              ".json" { "application/json; charset=utf-8" }
              ".png"  { "image/png" }
              default { "application/octet-stream" }
            }
            $header = "HTTP/1.1 200 OK`r`nContent-Type: $mime`r`nContent-Length: $($bytes.Length)`r`nAccess-Control-Allow-Origin: *`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
            $hb = [System.Text.Encoding]::ASCII.GetBytes($header)
            $stream.Write($hb, 0, $hb.Length)
            $stream.Write($bytes, 0, $bytes.Length)
          } else {
            $nf = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 404 Not Found`r`nContent-Length: 0`r`nConnection: close`r`n`r`n")
            $stream.Write($nf, 0, $nf.Length)
          }
          $stream.Flush()
        }
      } catch {}
      finally {
        try { $c.Close() } catch {}
      }
    }, @{ client = $client; dir = $Root }) | Out-Null
  } catch {}
}
