$ErrorActionPreference = 'Stop'
$transcript = 'C:\Users\syf08\.codebuddy\projects\C-Users-syf08-CodeBuddy-20261223154043\92d9dc2fa96a42c0be7ed9d278bd3a68.jsonl'
$line = (Get-Content -LiteralPath $transcript | Select-String -Pattern 'ghp_[A-Za-z0-9]{20,}' | Select-Object -Last 1).Line
$token = [regex]::Matches($line, 'ghp_[A-Za-z0-9]{20,}') | ForEach-Object { $_.Value } | Select-Object -Unique | Select-Object -First 1
$hdr = @{ Authorization = "Bearer $token"; 'User-Agent' = 'codebuddy-publish'; 'Accept' = 'application/vnd.github+json' }
$repo = 'https://api.github.com/repos/hasuichi/-1'

function Invoke-GitHub($method, $url, $bodyObj) {
  if ($null -ne $bodyObj) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes(($bodyObj | ConvertTo-Json -Depth 20 -Compress))
    return Invoke-RestMethod -Method $method -Uri $url -Headers $hdr -Body $bytes -ContentType 'application/json; charset=utf-8' -TimeoutSec 60
  }
  return Invoke-RestMethod -Method $method -Uri $url -Headers $hdr -TimeoutSec 60
}

$parentSha = (Invoke-GitHub 'GET' "$repo/git/ref/heads/main").object.sha
$baseTree = (Invoke-GitHub 'GET' "$repo/git/commits/$parentSha").tree.sha
$root = (Get-Location).Path
$files = @(Get-ChildItem -LiteralPath $root -Recurse -File | Where-Object {
  $rel = $_.FullName.Substring($root.Length + 1).Replace('\', '/')
  $rel -notmatch '^(node_modules/|dist/|\.codebuddy/|\.env$|verify_|__|.*\.local$|\.git/)'
})
$entries = @()
foreach ($f in $files) {
  $rel = $f.FullName.Substring($root.Length + 1).Replace('\', '/')
  $blob = Invoke-GitHub 'POST' "$repo/git/blobs" @{ content = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($f.FullName)); encoding = 'base64' }
  $entries += @{ path = $rel; mode = '100644'; type = 'blob'; sha = $blob.sha }
}
$tree = Invoke-GitHub 'POST' "$repo/git/trees" @{ base_tree = $baseTree; tree = $entries }
$commit = Invoke-GitHub 'POST' "$repo/git/commits" @{
  message = 'Staged six-phase script and storyboard generation with schema validation and self-review'
  tree = $tree.sha
  parents = @($parentSha)
}
$null = Invoke-GitHub 'PATCH' "$repo/git/refs/heads/main" @{ sha = $commit.sha; force = $false }
Write-Output "commit=$($commit.sha) files=$($entries.Count)"
