# Kiểm tra và chuẩn bị Agent Hub trên Windows. Script không lưu token hay mật khẩu.
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Check($name, $cmd, $hint) {
  if (Get-Command $cmd -ErrorAction SilentlyContinue) {
    $version = (& $cmd --version 2>$null | Select-Object -First 1)
    Write-Host "[OK]    $name $version"
  } else {
    Write-Host "[THIẾU] $name - $hint" -ForegroundColor Yellow
  }
}

Check 'Node.js 20+'  'node'   'winget install OpenJS.NodeJS.LTS'
Check 'Git'          'git'    'winget install Git.Git   (cần cho repo và git pull)'
Check 'Claude Code'  'claude' 'PowerShell: irm https://claude.ai/install.ps1 | iex   (rồi chạy: claude login)'
Check 'Codex CLI'    'codex'  'npm install -g @openai/codex   (rồi chạy: codex login)'
Check 'Lark CLI'     'lark-cli' 'npx @larksuite/cli@latest install   (rồi tạo profile và đăng nhập user)'
Check 'GitHub CLI'   'gh'     'winget install GitHub.cli   (tùy chọn, chỉ để đọc GitHub issue)'

if (-not (Test-Path 'config.local.json')) {
  Copy-Item 'windows\config.local.example.json' 'config.local.json'
  Write-Host "[TẠO]   config.local.json từ mẫu. Hãy sửa đường dẫn repo và tên profile Lark." -ForegroundColor Cyan
} else {
  Write-Host "[OK]    config.local.json đã có, giữ nguyên."
}
New-Item -ItemType Directory -Force -Path 'data\local' | Out-Null
Write-Host ""
Write-Host "Xong. Chạy windows\start.bat rồi mở http://127.0.0.1:8788" -ForegroundColor Green
