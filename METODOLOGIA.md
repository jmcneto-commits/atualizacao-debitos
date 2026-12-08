# Metodologia dos índices: conferência com o Banco Central

Pesquisa feita em 01/12/2026, a pedido de José Mendonça C. Neto. Ela confere as séries que o programa usa e a forma de acumular e aplicar cada índice.

Nível de cada fonte:

- **[oficial]**: página ou dado publicado pelo próprio BCB, IBGE ou FGV.
- **[verificado]**: conferido com os dados nesta pesquisa.
- **[inferido]**: deduzido dos dados, sem confirmação documental.

## 1. Como a Calculadora do Cidadão corrige valores

Fonte: página de metodologia da Calculadora do Cidadão, "Correção de valores por índice de preços" (www3.bcb.gov.br/CALCIDADAO/publico/metodologiaCorrigirIndice.do). **[oficial]**

- **Fórmula:** o fator é o produto, mês a mês, de (1 + variação/100). O valor corrigido é o valor original multiplicado pelo fator.
- **Meses incluídos:** a variação do mês inicial e a do mês final entram no cálculo. Para corrigir por um único mês, informam-se o mesmo mês inicial e final. O exemplo oficial é o IPCA de 01/2003 a 12/2003, com fator 1,0929994: é o IPCA do ano inteiro de 2003.
- **IGP-M:** desde 12/04/2021, a Calculadora usa a série SGS 28655, que é a variação calculada sobre os números-índices da FGV, com mais casas decimais. Antes usava a série 189, de 2 casas, e por isso os resultados antigos podem diferir em centavos.

## 2. A diferença para a planilha do escritório

A planilha-modelo faz **valor ÷ índice do mês do vencimento × índice do mês final**. Esse quociente acumula as variações do **mês seguinte ao vencimento** até o mês final. A variação do próprio mês do vencimento não entra.

A Calculadora do Cidadão inclui a variação do mês do vencimento. Em número-índice, ela faz **valor ÷ índice do mês anterior ao vencimento × índice do mês final**.

| Mensalidade de mai/2004, INPC até ago/2024 | Fator |
|---|---|
| Planilha do escritório (I ago/24 ÷ I mai/04) | 3,0053890 |
| Calculadora do Cidadão (I ago/24 ÷ I abr/04) | 3,0174135 |
| Diferença | +0,40% (é a variação do INPC de mai/2004) |

**[verificado]** com os números-índices do IBGE.

O programa oferece as duas formas no campo "Forma de aplicar o índice". **Decisão de José Mendonça C. Neto (01/12/2026): o padrão é a forma da planilha do escritório**, validada com um caso real do escritório. A forma da Calculadora do Cidadão continua disponível para o caso que a exigir. A escolha aparece nos critérios do relatório.

## 3. Conferência das séries

| Índice | Série que o programa usa | Conferência |
|---|---|---|
| INPC | número-índice do IBGE (SIDRA 1736, dez/1993 = 100) | Nas 381 competências de fev/1995 a out/2026, a variação mensal calculada pelo número-índice, arredondada a 2 casas, é idêntica à da série 188 do BCB. Encadear os percentuais do BCB em vez de usar o número-índice muda o fator de jan/1995 a out/2026 em 0,003%. **[verificado]** |
| IPCA | número-índice do IBGE (SIDRA 1737, dez/1993 = 100) | Mesma conferência com a série 433 do BCB: 381 meses idênticos; desvio acumulado de 0,002%. **[verificado]** |
| IGP-M | variação da série 28655 do BCB, encadeada pelo programa | É a série que a Calculadora do Cidadão usa (item 1). Antes o programa usava a série 189; foi trocado nesta revisão. **[oficial]** |
| INCC-DI | série 192 do BCB, encadeada | A série começa em fev/1944, como o INCC histórico da FGV. **[inferido]** |
| INCC-M | série 7456 do BCB, encadeada | A série começa em set/1994. **[inferido]** |
| Selic | série 11 do BCB (taxa diária) | Fator igual ao produto das taxas diárias, contando o dia inicial e não o dia final. Os cinco fatores da planilha-modelo do escritório bateram até a 8ª casa (pesquisa de 30/11/2026). **[verificado]** |

Não localizei, no portal de dados abertos do BCB, a ficha das séries 192 e 7456 que confirme o nome exato. A identificação como INCC-DI e INCC-M vem da data de início de cada série.

## 4. Onde o programa aplica cada regra

O código está em `motor.js`:

- `aplicarIndice`: as duas formas de aplicar o índice.
- `fatorSelic`: a Selic diária.
- `calcularLinha`: as regras de Selic desde o vencimento e de Selic a partir de 01/09/2024.

## Fontes

- [Metodologia da Calculadora do Cidadão (BCB)](https://www3.bcb.gov.br/CALCIDADAO/publico/metodologiaCorrigirIndice.do?method=metodologiaCorrigirIndice)
- [Calculadora do Cidadão, correção de valores (BCB)](https://www3.bcb.gov.br/CALCIDADAO/publico/exibirFormCorrecaoValores.do?method=exibirFormCorrecaoValores)
- API do SGS (BCB), séries 11, 188, 192, 433, 7456 e 28655: `https://api.bcb.gov.br/dados/serie/bcdata.sgs.<série>/dados?formato=json`
- API do SIDRA (IBGE), tabelas 1736 e 1737: `https://apisidra.ibge.gov.br/values/t/<tabela>/n1/all/v/<variável>/p/all`
