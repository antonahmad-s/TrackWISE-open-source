# Kill the process that is using port 5000
Write-Host "Looking for a process using port 5000..." -ForegroundColor Yellow

$connections = Get-NetTCPConnection -LocalPort 5000 -ErrorAction SilentlyContinue

if ($connections) {
    foreach ($conn in $connections) {
        $processId = $conn.OwningProcess
        $process = Get-Process -Id $processId -ErrorAction SilentlyContinue
        
        if ($process) {
            Write-Host "Menemukan proses: $($process.ProcessName) (PID: $processId)" -ForegroundColor Cyan
            Write-Host "Menghentikan proses..." -ForegroundColor Yellow
            Stop-Process -Id $processId -Force
            Write-Host "✅ Process stopped." -ForegroundColor Green
        }
    }
} else {
    Write-Host "✅ Port 5000 is free, nothing to stop" -ForegroundColor Green
}
