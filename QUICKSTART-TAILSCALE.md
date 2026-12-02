# NaruProf Kong — Minimal Start Guide (PowerShell)

## 1. Connect Tailscale first (any directory)
```powershell
& "$env:ProgramFiles\Tailscale\tailscale.exe" up
& "$env:ProgramFiles\Tailscale\tailscale.exe" status
```

## 2. Go to the Kong folder
```powershell
cd C:\Users\taher\Downloads\kong_naru\neuroprof-kong\naruprof-kong
```

## 3. Load the shared environment file
```powershell
foreach ($line in Get-Content '..\SEND-KONG\kong.env') {
  $t = $line.Trim()
  if ($t -and -not $t.StartsWith('#')) {
    $p = $t -split '=', 2
    [Environment]::SetEnvironmentVariable($p[0], $p[1].Trim(), 'Process')
  }
}
```

## 4. Check peers and start Kong (Docker Desktop must be running)
```powershell
npm run remote-peers:check
npm run remote-peers
```

## 5. Watch live traffic (optional, in a second terminal)
```powershell
cd C:\Users\taher\Downloads\kong_naru\neuroprof-kong\naruprof-kong
docker compose -f docker-compose.remote.yml logs -f kong
```

## 6. Stop Kong and Tailscale when done
```powershell
cd C:\Users\taher\Downloads\kong_naru\neuroprof-kong\naruprof-kong
npm run remote-peers:down
& "$env:ProgramFiles\Tailscale\tailscale.exe" down
```
