# Atualização de Débitos

Programa do escritório para atualizar débitos judiciais e extrajudiciais, com o mesmo critério e a mesma apresentação da planilha-modelo do escritório.

## Como abrir

**Equipe:** abra https://jmcneto-commits.github.io/atualizacao-debitos/ no Chrome ou no Edge e salve nos favoritos. O passo a passo da equipe está em `guia.html` (botão "Como usar" no topo do programa). Não há instalação e não depende de nenhum computador do escritório ligado.

**Cópia local:** dois cliques em `atualizacao-debitos.html` também abrem o programa, sem instalação.

- **Sem internet, o cálculo funciona.** Precisam de internet: gerar PDF ou Excel, ler PDF ou Excel, ler com o Claude e buscar índices novos.
- **Os dados ficam no computador.** O rascunho fica guardado no navegador de quem usa. O cálculo definitivo é o Excel gerado.
- **Exceção:** a leitura com o Claude envia o PDF do demonstrativo à API da Anthropic, e só quando o usuário clica nesse botão.
- **O endereço publicado não guarda cálculo.** O site só entrega o programa; cada cálculo fica no navegador de quem usa e nos arquivos que essa pessoa salva. Quem tiver o endereço abre o programa, mas não vê cálculo de ninguém.

**Cores dos campos:** obrigatório em branco fica vermelho-claro; o campo que está sendo preenchido fica amarelo-claro. As tabelas alternam linhas brancas e cinza-claro.

**Ajuda:** cada item e subitem tem um ícone ⓘ. Ao clicar, aparece o que preencher e, nos critérios, o efeito da escolha no cálculo. Os textos ficam em `ajuda.js`.

## Passo a passo

1. **Dados da atualização**
   - Informe autor e réu, cada um com CPF ou CNPJ opcional. O programa confere os dígitos e avisa se não baterem.
   - Informe qual parte é o cliente e o número do processo ou protocolo.
   - **Débito em aberto:** o programa preenche a data de hoje e pergunta "Confirma a atualização até dd/mm/aaaa?", com as opções Confirmar ou Alterar a data. O relatório só sai depois da confirmação.
   - **Data do pagamento:** informe a data.
2. **Débitos**
   - Uma linha por débito: referência, valor originário e vencimento.
   - **Gerar parcelas mensais:** cria de uma vez as parcelas de um período.
   - **Ler demonstrativo (PDF ou texto):** mostra os lançamentos para conferência antes de entrar no cálculo. Há duas formas:
     - "Ler no computador" acha, linha a linha, o vencimento e o valor da coluna "principal", "original" ou "nominal". Linhas de total, saldo ou acordo vêm desmarcadas.
     - "Ler com o Claude (IA)" envia o PDF à API da Anthropic, que separa o valor nominal do atualizado e serve também para PDF escaneado. Precisa da chave da API, informada uma vez por computador em "Chave do Claude".
   - **Meses (ajuste):** fica em branco para o programa contar. Preencha só para fixar a quantidade de meses de juros de uma linha.
   - **Editar em bloco:** marque os débitos na primeira coluna (Shift + clique marca um intervalo), clique em "Editar em bloco", escolha o campo (referência, valor, vencimento ou meses) e o novo conteúdo. Só esse campo muda nos marcados; os demais ficam como estão. O mesmo diálogo exclui os marcados.
3. **Critérios:** escolha primeiro entre "Selic" e "Correção monetária e juros". Só o INPC vem pré-selecionado. Os demais critérios aplicáveis começam em branco, em vermelho-claro, e precisam ser escolhidos um a um: forma de aplicar o índice, início da correção, taxa de juros, início e contagem dos juros, aplicar ou não a Selic a partir de setembro de 2024, critério das custas (só quando há custas), natureza, percentual e base da multa, base e percentual dos honorários.
   - **Selic:** cada parcela recebe só a Selic, desde o próprio vencimento, inclusive antes de setembro de 2024 (art. 406 do Código Civil).
   - **Correção monetária e juros:** escolha o índice, a forma de aplicá-lo (planilha do escritório ou Calculadora do Cidadão, ver METODOLOGIA.md) e a taxa de juros. A caixa "Aplicar Selic a partir de setembro de 2024" faz o índice e os juros valerem até 31/08/2024 e, a partir de 01/09/2024, só a Selic. Parcela vencida depois disso recebe a Selic desde o vencimento.
   - **Verbas avulsas:** multa (moratória ou compensatória), honorários de sucumbência e multa e honorários do art. 523 se ligam um a um.
   - **Base da multa:** (a) somente o valor corrigido; (b) valor corrigido com os juros anteriores à Selic, que é o padrão da planilha; (c) valor atualizado pela Selic. As opções que não se aplicam ao critério ficam desabilitadas: no modo Selic só existe a (c); sem Selic, a (c) não se aplica.
   - **Honorários sobre o valor atualizado da causa:** informe o valor da causa no ajuizamento, o percentual e as datas do ajuizamento, da decisão que fixou os honorários, do vencimento e do trânsito em julgado. A memória mostra cada etapa.
4. **Depósitos e penhoras**
   - Informe valor, data (início da correção) e critério de correção.
   - **Editar em bloco:** como nos débitos, para descrição, valor, data ou critério. Ao mudar a data de lançamentos com juros, "Juros desde" acompanha a nova data e precisa ser confirmado de novo.
   - Ao marcar "Juros", a data da correção é copiada para "Juros desde". Altere se for o caso e clique em Confirmar.
   - Com a Selic, não há juros à parte, porque ela já os engloba.
5. **Gerar PDF / Gerar Excel**
   - **PDF:** o resumo vem primeiro, com o valor final em destaque. Depois, os critérios (índice, taxa e período de cada um). Por último, a memória de cálculo parcela por parcela.
   - **Excel:** uma única aba, na mesma ordem (resumo, critérios, memória), com fórmulas. Uma folha oculta guarda os dados para retomar o cálculo.

## Prestação de contas ao cliente

O botão "Prestação de Contas" abre uma segunda aba, ligada ao mesmo cálculo. O que muda no cálculo muda nela.

1. **Composição do débito:** vem pronta. A indenização soma a multa do art. 523; os honorários sucumbenciais somam as duas fases.
2. **Honorários contratuais:** se existem, o percentual, se incidem sobre a multa do art. 523 e, com mais de uma modalidade de indenização, o percentual de cada uma. As modalidades saem da coluna "Referência" ("Mensalidade 01/2024" e "Mensalidade 02/2024" são a mesma).
3. **Valor levantado:** o que entrou na conta, a data e, se quiser, o valor do alvará.
4. **Proporção e distribuição:** indenização líquida do cliente, custas e honorários (contratuais e sucumbenciais também separados).
5. **Validação:** o relatório só é liberado depois de marcar "Conferi os cálculos e valido a divisão acima". Qualquer mudança posterior desfaz a validação.
6. **Arquivos:** "Gerar Prestação de Contas" (PDF), "Em Word, para editar" e "Planilha (Excel)", com o cálculo e uma segunda folha com a divisão em fórmulas.

**O demonstrativo não leva os honorários contratuais.** Os dados desta aba ficam só na planilha da prestação de contas, que é também o arquivo para retomá-la. Não a junte aos autos.

## Retomar um cálculo

Use "Abrir cálculo (Excel ou PDF)".

- **Excel ou PDF gerado pelo programa:** volta tudo. O PDF guarda os dados do cálculo nos metadados do arquivo, sem aparecer na impressão. Se for débito em aberto, o programa propõe atualizar até hoje e pede confirmação. Depois, acrescente parcelas ou valores e gere de novo.
- **PDF gerado antes de 07/12/2026 (sem os dados gravados):** o programa lê o texto do relatório e recupera partes, data final, débitos, custas, créditos e parte dos critérios (modo, índice, juros, Selic, multa, honorários e art. 523). Os critérios que o relatório não mostra (forma de aplicar o índice, início da correção e dos juros, contagem, custas e base da multa) voltam em branco para escolher. Confira a tabela de débitos antes de gerar.
- **Planilha no formato antigo da planilha-modelo:** o programa reconhece débitos, custas, penhora, juros, Selic, multa, honorários e art. 523. Autor, réu e cliente precisam ser preenchidos na tela.
- **Para reproduzir uma planilha antiga exatamente:** marque "manter a contagem de meses" e ponha "Selic a partir de" em 30/08/2024, que era a data usada nas planilhas antigas.

## Regras de cálculo

| Item | Regra |
|---|---|
| Correção (forma do escritório) | valor ÷ número-índice do mês do vencimento × número-índice do mês final |
| Correção (forma do BCB) | produto das variações do mês do vencimento ao mês final, inclusive |
| Juros | simples, sobre o valor corrigido; meses completos (ou pro rata die, mês de 30 dias) |
| Selic | produto das taxas diárias do BCB (série 11), contando o dia inicial e não o dia final |
| Custas | referência iniciada por "Custas": só correção, sem juros e sem multa; com Selic, Selic (ou só o índice, se escolhido) |
| Multa contratual | (a) sobre o valor corrigido; (b) sobre corrigido + juros antes da Selic (padrão da planilha); (c) sobre o valor atualizado pela Selic. No modo Selic, só (c) |
| Honorários sobre a condenação | sobre débitos + multa (custas só se marcado) |
| Honorários sobre o valor da causa | 1) valor da causa corrigido pelo índice, sem juros, do ajuizamento até a decisão; 2) percentual sobre essa base; 3) honorários corrigidos da decisão até o vencimento; 4) do vencimento até a data final, critérios dos débitos (índice; com Selic, Selic a partir do marco), com juros de mora desde o trânsito em julgado. A Selic nunca começa antes do trânsito. No modo Selic, o índice é o escolhido no bloco dos honorários |
| Art. 523 | 10% de multa e 10% de honorários sobre débitos + custas + honorários de sucumbência |
| Créditos | atualizados até a data final e abatidos depois do art. 523 |
| Prestação de contas: proporção | cada parcela ÷ débito total (antes do abatimento de créditos), sem arredondar |
| Prestação de contas: honorários contratuais | percentual × indenização e, se o contrato previr, × multa do art. 523 (com percentuais diferentes, a multa é repartida entre as modalidades na proporção do valor de cada uma). Nunca sobre as custas |
| Prestação de contas: centavos | indenização líquida e custas são arredondadas; os honorários são o restante, para a soma fechar com o valor levantado. Dentro dos honorários, o ajuste fica nos contratuais |

## Base de índices

| Índice | Fonte |
|---|---|
| INPC | IBGE/SIDRA, tabela 1736 (número-índice oficial, dez/1993 = 100) |
| IPCA | IBGE/SIDRA, tabela 1737 (número-índice oficial, dez/1993 = 100) |
| IGP-M | FGV, BCB/SGS 28655 (a série da Calculadora do Cidadão), encadeada |
| INCC-DI | FGV, BCB/SGS 192, encadeada |
| INCC-M | FGV, BCB/SGS 7456, encadeada |
| Selic | BCB/SGS 11, taxa diária |

**Atualização automática:** uma vez por dia, sem hora certa (está agendado para as 8h de Brasília, mas o GitHub costuma atrasar várias horas), o GitHub roda `atualizar-indices.ps1` nos servidores dele, grava a base nova e republica o programa (`.github/workflows/publicar.yml`). Se o IBGE ou o BCB falharem naquele dia, fica a base anterior e o GitHub avisa por e-mail. Para rodar na hora: aba Actions do repositório > "Atualizar índices e publicar" > "Run workflow".

**Cópia local:** clique com o botão direito em `atualizar-indices.ps1` e escolha "Executar com o PowerShell".

"Buscar meses novos no Banco Central", dentro do programa, vale só no computador de quem clicou.

A conferência da metodologia com o Banco Central está em `METODOLOGIA.md`.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `atualizacao-debitos.html` | tela |
| `motor.js` | regras de cálculo |
| `relatorios.js` | PDF, Excel, abertura de cálculo salvo (Excel ou PDF), leitura de demonstrativo (local e com o Claude), busca no BCB |
| `app.js` | ligação da tela com o motor, edição em bloco |
| `prestacao.js` | prestação de contas: divisão do valor levantado, relatório (PDF e Word) e folha da planilha |
| `ajuda.js` | textos de ajuda (ícone ⓘ) de cada item e subitem |
| `indices.js` | base de índices (gerada pelo script) |
| `atualizar-indices.ps1` | atualiza a base |
| `.github/workflows/publicar.yml` | atualização diária dos índices e publicação no GitHub Pages |
| `marca.js`, `marca/` | logomarca do escritório (tela, PDF e Excel) |
| `index.html` | abre o programa a partir do endereço publicado |
| `guia.html` | passo a passo da equipe |
| `METODOLOGIA.md` | conferência da metodologia dos índices |
