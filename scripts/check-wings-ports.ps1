param(
    [Parameter(Mandatory = $true)]
    [string]$Ports
)

$requestedPorts = @($Ports.Split(',') | ForEach-Object { [int]$_.Trim() })
$listeners = @(& netstat.exe -ano)
if ($LASTEXITCODE -ne 0) {
    Write-Host '[LOI] Khong kiem tra duoc cac cong TCP.'
    exit 1
}

$occupied = $false
foreach ($line in $listeners) {
    if ($line -match '^\s*TCP\s+(\S+)\s+\S+\s+LISTENING\s+(\d+)\s*$') {
        $endpoint = $Matches[1]
        $processId = [int]$Matches[2]
        $port = [int]$endpoint.Substring($endpoint.LastIndexOf(':') + 1)
        if ($requestedPorts -contains $port) {
            $process = Get-Process -Id $processId -ErrorAction SilentlyContinue
            $processName = if ($process) { $process.ProcessName } else { 'unknown' }
            Write-Host "[LOI] Cong $port dang duoc su dung boi $processName (PID $processId)."
            $occupied = $true
        }
    }
}

if ($occupied) {
    Write-Host 'Hay dung ung dung dang su dung cong do truoc khi khoi dong WINGS.'
    exit 1
}
exit 0
