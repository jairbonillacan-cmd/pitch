# Revisa y aplica las migraciones pendientes de packages/db/migrations en PRODUCCIÓN (rama `main` de Neon).
# La cadena de conexión nunca se imprime y se borra al terminar.
#   powershell -ExecutionPolicy Bypass -File scripts/migrate-prod.ps1
# En GitHub Actions el mismo proceso corre en .github/workflows/db-migrate.yml.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

node scripts/check-migrations.mjs --base-ref=origin/main
if ($LASTEXITCODE -ne 0) { throw 'El guardian de migraciones encontro problemas (mira arriba).' }

$cadena = (neon connection-string main --project-id lively-cloud-08121218 --database-name neondb | Out-String).Trim()
if (-not $cadena.StartsWith('postgres')) {
  throw 'Neon no devolvio la cadena de la rama main. Revisa que sigas con sesion (neon login).'
}

$env:DATABASE_URL = $cadena
try {
  $salidaJson = (node scripts/db-migration-status.mjs | Out-String).Trim()
  if ($LASTEXITCODE -ne 0) {
    throw 'No se pudieron consultar las migraciones actuales en la rama main.'
  }
  $lineaJson = ($salidaJson -split "`r?`n" | Where-Object { $_.Trim().StartsWith('{') } | Select-Object -Last 1)
  if (-not $lineaJson) {
    throw 'Respuesta inesperada al revisar las migraciones de produccion.'
  }
  $estado = $lineaJson | ConvertFrom-Json
  if ($estado.pending.Count -eq 0) {
    Write-Host 'Produccion (rama main) ya esta al dia: no faltan migraciones.' -ForegroundColor Green
    return
  }

  Write-Host ''
  Write-Host "Migraciones pendientes en produccion (rama main) [$($estado.pending.Count)]:" -ForegroundColor Cyan
  foreach ($m in $estado.pending) {
    Write-Host "  - $m"
  }
  Write-Host ''
  $confirmacion = Read-Host 'Escribe MIGRAR (en mayusculas) para aplicarlas en produccion'
  if ($confirmacion -cne 'MIGRAR') {
    Write-Host 'Cancelado. No se aplico ningun cambio en produccion.' -ForegroundColor Yellow
    return
  }

  pnpm --filter '@pitchlab/db' migrate
  if ($LASTEXITCODE -ne 0) { throw 'La migracion en produccion fallo (mira el mensaje de arriba).' }
  node scripts/db-migration-status.mjs --require-up-to-date
  if ($LASTEXITCODE -ne 0) { throw 'Despues de migrar siguen faltando migraciones.' }
  Write-Host 'Migraciones aplicadas en produccion (rama main).' -ForegroundColor Green
} finally {
  Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
}
