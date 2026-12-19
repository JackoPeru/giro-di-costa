param(
  [Parameter(Mandatory = $true)][string]$OutputDirectory,
  [string]$NodeExe = (Get-Command node.exe).Source,
  [switch]$RequireClean
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$NodeExe = (Resolve-Path -LiteralPath $NodeExe).Path
$nodeDir = Split-Path -Parent $NodeExe
$nodeLicense = Join-Path $nodeDir 'LICENSE'
if (-not (Test-Path -LiteralPath $nodeLicense)) { $nodeLicense = Join-Path $nodeDir 'NODE-LICENSE.txt' }
if (-not (Test-Path -LiteralPath $nodeLicense)) { throw 'Licenza del runtime Node mancante.' }
$runtime = & $NodeExe -p 'process.platform + "-" + process.arch + " " + process.versions.node'
if ($LASTEXITCODE -ne 0 -or $runtime -notmatch '^win32-x64 24\.') { throw 'Serve Node.js 24 a 64 bit per Windows.' }

$source = & git -C $root rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Impossibile identificare il commit sorgente.' }
$changes = & git -C $root status --porcelain --untracked-files=normal
if ($LASTEXITCODE -ne 0) { throw 'Impossibile verificare lo stato del checkout.' }
if ($RequireClean -and $changes) { throw 'Committa le modifiche previste prima di creare il pacchetto della release.' }
$version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Versione non valida.' }

$output = (New-Item -ItemType Directory -Force -Path $OutputDirectory).FullName
$suffix = if ($changes) { '-locale' } else { '' }
$name = "Giro-di-Costa-Windows-$version$suffix.zip"
$target = Join-Path $output $name
$checksum = "$target.sha256"
if ((Test-Path -LiteralPath $target) -or (Test-Path -LiteralPath $checksum)) {
  throw 'Il pacchetto o il checksum esistono già nella cartella di destinazione.'
}

$temp = (Resolve-Path -LiteralPath ([IO.Path]::GetTempPath())).Path
$stageRoot = Join-Path $temp ('giro-package-' + [guid]::NewGuid().ToString('N'))
$stage = Join-Path $stageRoot 'Giro di Costa'
$candidate = Join-Path $stageRoot $name
New-Item -ItemType Directory -Path $stage -Force | Out-Null
try {
  $files = @(
    'Avvia_Giro_di_Costa.cmd','README.md','LEGGIMI.md','package.json','package-lock.json','server.mjs','lan-tls.mjs',
    'docs/ambienti.png',
    'public/index.html','public/style.css','public/shell.mjs','public/game.mjs','public/track.mjs','public/courses.mjs',
    'public/render.mjs','public/grand-prix.mjs','public/garage.mjs','public/garage-data.js','public/join.html',
    'public/controller.html','public/controller.css','public/controller.mjs',
    'public/vendor/three.core.js','public/vendor/three.module.js','public/vendor/THREE-LICENSE.txt'
  )
  $manifest = [ordered]@{}
  foreach ($file in $files) {
    $src = Join-Path $root $file
    $copy = Join-Path $stage $file
    New-Item -ItemType Directory -Path (Split-Path -Parent $copy) -Force | Out-Null
    Copy-Item -LiteralPath $src -Destination $copy
    $manifest[$file] = (Get-FileHash -LiteralPath $copy -Algorithm SHA256).Hash.ToLowerInvariant()
  }
  $runtimeFolder = (New-Item -ItemType Directory -Path (Join-Path $stage 'runtime')).FullName
  Copy-Item -LiteralPath $NodeExe -Destination (Join-Path $runtimeFolder 'node.exe')
  Copy-Item -LiteralPath $nodeLicense -Destination (Join-Path $runtimeFolder 'NODE-LICENSE.txt')

  & npm.cmd --prefix $stage ci --omit=dev --ignore-scripts
  if ($LASTEXITCODE -ne 0) { throw 'Installazione delle dipendenze del pacchetto non riuscita.' }
  foreach ($file in $manifest.Keys) {
    if ((Get-FileHash -LiteralPath (Join-Path $root $file) -Algorithm SHA256).Hash -ne $manifest[$file]) {
      throw "Il sorgente è cambiato durante la preparazione del pacchetto: $file"
    }
  }
  $forbidden = Get-ChildItem -LiteralPath $stage -Force -File -Recurse | Where-Object {
    $_.Extension -in @('.key','.pem','.pfx','.p12','.cer','.mobileconfig') -or
    $_.Name -match '^\.env($|\.)' -or
    $_.FullName.Substring($stage.Length) -match '(^|[\\/])(\.lan|tls|authority\.json)($|[\\/])'
  }
  if ($forbidden) { throw 'Materiale TLS o configurazione privata nel pacchetto.' }
  $release = [ordered]@{
    Version = $version
    SourceCommit = $source
    LocalChanges = [bool]$changes
    Node = $runtime
    NodeSha256 = (Get-FileHash -LiteralPath (Join-Path $runtimeFolder 'node.exe')).Hash.ToLowerInvariant()
    FilesSha256 = $manifest
  }
  $release | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $stage 'RELEASE.json') -Encoding UTF8
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::CreateFromDirectory($stage, $candidate, [IO.Compression.CompressionLevel]::Optimal, $true)
  $hash = (Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash.ToLowerInvariant()
  [IO.File]::Copy($candidate, $target, $false)
  "$hash  $name" | Set-Content -LiteralPath $checksum -Encoding ASCII
  Write-Output $target
} finally {
  $resolvedStage = (Resolve-Path -LiteralPath $stageRoot).Path
  $expectedPrefix = [IO.Path]::Combine($temp, 'giro-package-')
  if ($resolvedStage -eq $stageRoot -and $resolvedStage.StartsWith($expectedPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    Remove-Item -LiteralPath $resolvedStage -Recurse -Force
  }
}
