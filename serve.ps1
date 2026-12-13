param(
  [int]$Port = 8080
)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

$mimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".png"  = "image/png"
  ".ico"  = "image/x-icon"
}

$listener = $null
for ($p = $Port; $p -lt ($Port + 10); $p++) {
  try {
    $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $p)
    $l.Start()
    $listener = $l
    $Port = $p
    break
  } catch {
    continue
  }
}

if (-not $listener) {
  Write-Host "Failed to bind local port."
  exit 1
}

Write-Host "=========================================================="
Write-Host "  BLOCK TANK WARS - LAN SERVER IS LIVE!"
Write-Host "=========================================================="
Write-Host ""
Write-Host "  Play on this PC:             http://localhost:$Port/"
Write-Host "  Play from phones/LAN:        http://192.168.87.37:$Port/"
Write-Host ""
Write-Host "Keep this window open while playing!"
Write-Host "=========================================================="
Write-Host ""

while ($true) {
  try {
    $client = $listener.AcceptTcpClient()
    [System.Threading.ThreadPool]::QueueUserWorkItem({
      param($state)
      $c = $state.client
      $rootPath = $state.root
      $mimes = $state.mimes
      try {
        $stream = $c.GetStream()
        $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
        $reqLine = $reader.ReadLine()
        while ($true) {
          $line = $reader.ReadLine()
          if ([string]::IsNullOrEmpty($line)) { break }
        }
        if ($reqLine) {
          $parts = $reqLine.Split(' ')
          $url = if ($parts.Length -ge 2) { $parts[1].Split('?')[0] } else { "/" }
          $url = [System.Uri]::UnescapeDataString($url)
          if ($url -eq "/" -or [string]::IsNullOrEmpty($url)) { $url = "/index.html" }

          $rel = $url.TrimStart('/').Replace('/', '\')
          $full = [System.IO.Path]::GetFullPath((Join-Path $rootPath $rel))
          if ($full.StartsWith($rootPath, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path $full -PathType Leaf)) {
            $bytes = [System.IO.File]::ReadAllBytes($full)
            $ext = [System.IO.Path]::GetExtension($full).ToLower()
            $mime = if ($mimes.ContainsKey($ext)) { $mimes[$ext] } else { "application/octet-stream" }
            $header = "HTTP/1.1 200 OK`r`nContent-Type: $mime`r`nContent-Length: $($bytes.Length)`r`nAccess-Control-Allow-Origin: *`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
            $hb = [System.Text.Encoding]::ASCII.GetBytes($header)
            $stream.Write($hb, 0, $hb.Length)
            $stream.Write($bytes, 0, $bytes.Length)
          } else {
            $nf = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
            $header = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain`r`nContent-Length: $($nf.Length)`r`nConnection: close`r`n`r`n"
            $hb = [System.Text.Encoding]::ASCII.GetBytes($header)
            $stream.Write($hb, 0, $hb.Length)
            $stream.Write($nf, 0, $nf.Length)
          }
          $stream.Flush()
        }
      } catch {}
      finally {
        try { $c.Close() } catch {}
      }
    }, @{ client = $client; root = $Root; mimes = $mimeTypes }) | Out-Null
  } catch {
  }
}
