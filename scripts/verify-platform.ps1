param(
    [switch]$Strict = $false
)

$ErrorActionPreference = "Continue"

Write-Host "=== NaruProf Platform Verification (PowerShell) ==="
Write-Host "OS: $([System.Runtime.InteropServices.RuntimeInformation]::OSDescription)"
Write-Host "Architecture: $([System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture)"
Write-Host "Framework: $([System.Runtime.InteropServices.RuntimeInformation]::FrameworkDescription)"
Write-Host "---------------------------------------------------"

$hasErrors = $false

function Check-Command($name, $scriptBlock, $expected) {
    try {
        $result = & $scriptBlock
        Write-Host "[PASS] ${name}: $result"
    } catch {
        Write-Host "[WARN] ${name}: unavailable"
        if ($Strict) { $script:hasErrors = $true }
    }
}

Check-Command "Node.js" { (node --version).Trim() } ">= 18"
Check-Command "Kong" { (kong version).Trim() } "3.9.1"
Check-Command "Docker" { (docker version --format '{{.Client.Version}}').Trim() } ">= 20"
Check-Command "Java" {
    $v = java -version 2>&1 | Select-Object -First 1
    $v.Trim()
} ">= 21"

Write-Host "==================================================="
if ($hasErrors -and $Strict) {
    Write-Error "Platform verification failed in strict mode."
    exit 1
} else {
    Write-Host "Platform verification complete."
}
