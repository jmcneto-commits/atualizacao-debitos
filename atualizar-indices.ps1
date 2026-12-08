# Atualiza a base de índices do programa de Atualização de Débitos (gera indices.js).
# Fontes oficiais:
#   INPC e IPCA  -> IBGE/SIDRA, número-índice oficial (tabelas 1736 e 1737, base dez/1993 = 100)
#   IGP-M        -> FGV, variação mensal com 10 casas publicada no BCB/SGS (série 28655, a mesma da Calculadora do Cidadão), encadeada em número-índice
#   INCC-DI      -> FGV, variação mensal publicada no BCB/SGS (série 192), encadeada em número-índice
#   INCC-M       -> FGV, variação mensal publicada no BCB/SGS (série 7456), encadeada em número-índice
#   Selic        -> BCB/SGS série 11 (taxa Selic diária, % ao dia)
# Uso: clique com o botão direito > "Executar com o PowerShell", ou no terminal:
#   powershell -ExecutionPolicy Bypass -File .\atualizar-indices.ps1
# Nenhum dado de cliente é enviado: o script só baixa as séries públicas.

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$inv = [Globalization.CultureInfo]::InvariantCulture
$pasta = Split-Path -Parent $MyInvocation.MyCommand.Path
$destino = Join-Path $pasta 'indices.js'

function Get-Json($url) {
  for ($t = 1; $t -le 4; $t++) {
    try { return Invoke-RestMethod -Uri $url -TimeoutSec 120 -Headers @{ 'Accept' = 'application/json' } }
    catch { if ($t -eq 4) { throw "Falha ao baixar $url : $($_.Exception.Message)" }; Start-Sleep -Seconds (3 * $t) }
  }
}
function Fmt($x) { return ([double]$x).ToString('R', $inv) }

$series = [ordered]@{}

# --- IBGE (número-índice oficial) ---
foreach ($cfg in @(
    @{ id = 'INPC'; nome = 'INPC'; tab = 1736; v = 2289; fonte = 'IBGE/SIDRA, tabela 1736, variável 2289 (número-índice, dez/1993 = 100)' },
    @{ id = 'IPCA'; nome = 'IPCA'; tab = 1737; v = 2266; fonte = 'IBGE/SIDRA, tabela 1737, variável 2266 (número-índice, dez/1993 = 100)' })) {
  Write-Host "Baixando $($cfg.nome) (IBGE)..."
  $dados = Get-Json "https://apisidra.ibge.gov.br/values/t/$($cfg.tab)/n1/all/v/$($cfg.v)/p/all"
  $pts = @()
  foreach ($r in ($dados | Select-Object -Skip 1)) {
    $comp = [string]$r.D3C
    if ([int]$comp.Substring(0, 4) -lt 1994) { continue }
    if ($r.V -notmatch '^[0-9.]+$') { continue }
    $pts += , @(($comp.Substring(0, 4) + '-' + $comp.Substring(4, 2)), [double]::Parse($r.V, $inv))
  }
  $series[$cfg.id] = @{ nome = $cfg.nome; fonte = $cfg.fonte; pts = $pts }
}

# --- FGV via BCB/SGS (variação mensal encadeada) ---
foreach ($cfg in @(
    @{ id = 'IGPM'; nome = 'IGP-M'; sgs = 28655; fonte = 'FGV, variação mensal publicada no BCB/SGS série 28655 (a da Calculadora do Cidadão); número-índice encadeado pelo programa (dez/1993 = 100)' },
    @{ id = 'INCCDI'; nome = 'INCC-DI'; sgs = 192; fonte = 'FGV, variação mensal publicada no BCB/SGS série 192; número-índice encadeado pelo programa (dez/1993 = 100)' },
    @{ id = 'INCCM'; nome = 'INCC-M'; sgs = 7456; fonte = 'FGV, variação mensal publicada no BCB/SGS série 7456; número-índice encadeado pelo programa (ago/1994 = 100)' })) {
  Write-Host "Baixando $($cfg.nome) (BCB/SGS $($cfg.sgs))..."
  $dados = Get-Json "https://api.bcb.gov.br/dados/serie/bcdata.sgs.$($cfg.sgs)/dados?formato=json"
  $idx = 100.0; $pts = @()
  foreach ($r in $dados) {
    $d = [string]$r.data  # dd/mm/aaaa
    $ano = [int]$d.Substring(6, 4)
    if ($ano -lt 1994) { continue }
    $idx = $idx * (1 + [double]::Parse($r.valor, $inv) / 100)
    $pts += , @(($d.Substring(6, 4) + '-' + $d.Substring(3, 2)), $idx)
  }
  $series[$cfg.id] = @{ nome = $cfg.nome; fonte = $cfg.fonte; pts = $pts }
}

# --- Selic diária (BCB/SGS 11), janelas de até 10 anos ---
Write-Host 'Baixando Selic diária (BCB/SGS 11)...'
$selic = New-Object System.Collections.Generic.List[string]
$ini = Get-Date -Year 1994 -Month 7 -Day 1
$hoje = Get-Date
while ($ini -le $hoje) {
  $fim = $ini.AddYears(9).AddMonths(11)
  if ($fim -gt $hoje) { $fim = $hoje }
  $url = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.11/dados?formato=json&dataInicial=$($ini.ToString('dd/MM/yyyy'))&dataFinal=$($fim.ToString('dd/MM/yyyy'))"
  foreach ($r in (Get-Json $url)) {
    $d = [string]$r.data
    $selic.Add('[' + $d.Substring(6, 4) + $d.Substring(3, 2) + $d.Substring(0, 2) + ',' + (Fmt ([double]::Parse($r.valor, $inv))) + ']')
  }
  $ini = $fim.AddDays(1)
}

# --- Gravação ---
$sb = New-Object System.Text.StringBuilder
[void]$sb.AppendLine('// Base de índices do programa de Atualização de Débitos. Gerado por atualizar-indices.ps1. Não editar à mão.')
[void]$sb.AppendLine('window.INDICES = {')
[void]$sb.AppendLine("  geradoEm: '$((Get-Date).ToString('yyyy-MM-dd HH:mm'))',")
[void]$sb.AppendLine('  mensais: {')
foreach ($k in $series.Keys) {
  $s = $series[$k]
  $ini = $s.pts[0][0]
  $vals = ($s.pts | ForEach-Object { Fmt $_[1] }) -join ','
  [void]$sb.AppendLine("    ${k}: { nome: '$($s.nome)', fonte: '$($s.fonte)', inicio: '$ini', valores: [$vals], base100: true },")
}
[void]$sb.AppendLine('  },')
[void]$sb.AppendLine("  selic: { nome: 'Selic', fonte: 'BCB/SGS, série 11 (taxa Selic diária, % ao dia)', dias: [")
[void]$sb.AppendLine(($selic -join ','))
[void]$sb.AppendLine('  ] }')
[void]$sb.AppendLine('};')
[IO.File]::WriteAllText($destino, $sb.ToString(), (New-Object Text.UTF8Encoding($false)))

Write-Host ''
foreach ($k in $series.Keys) { $s = $series[$k]; Write-Host ("{0,-8} até {1}  ({2} meses)" -f $s.nome, $s.pts[-1][0], $s.pts.Count) }
Write-Host ("Selic    até {0}" -f ($selic[$selic.Count - 1].Substring(1, 8)))
Write-Host "Base gravada em $destino"
