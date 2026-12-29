// Ajuda da tela: um ícone ⓘ ao lado de cada item e subitem marcado com data-ajuda="chave".
// t = o que preencher; e = efeito da escolha no cálculo (quando se trata de critério).
(function () {
  'use strict';
  const AJUDA = {
    // 1. Dados
    sec1: { t: 'Identifica o cálculo. Os campos sem a palavra “opcional” são obrigatórios: enquanto algum estiver em vermelho-claro, o relatório não é gerado.' },
    'processo.autor': { t: 'Nome completo do autor, como consta do processo.' },
    'processo.doc': { t: 'Opcional. Digite só os números: o programa formata e confere os dígitos verificadores. Sai no cabeçalho do relatório.' },
    'processo.reu': { t: 'Nome completo do réu, como consta do processo.' },
    'processo.numero': { t: 'Número do processo (padrão CNJ) ou do protocolo administrativo. Também dá nome ao arquivo do relatório.' },
    'processo.cliente': { t: 'Qual parte o escritório representa.', e: 'Sai no relatório; não altera a conta.' },
    'processo.tipoData': { t: 'Define até quando o débito é atualizado.' },
    'processo.tipoData.atualizacao': { t: 'Para débito ainda não pago. O programa preenche a data de hoje e pede confirmação expressa antes de liberar o relatório.', e: 'Correção, juros e Selic correm até a data confirmada.' },
    'processo.tipoData.pagamento': { t: 'Para saber quanto era devido numa data certa, como a de um pagamento ou depósito.', e: 'Correção, juros e Selic correm até a data informada.' },
    'processo.dataFinal': { t: 'Data até a qual o débito é atualizado. No débito em aberto, precisa ser confirmada.', e: 'É o termo final de todos os critérios: o índice vai até o mês dessa data; juros e Selic, até o dia.' },

    // 2. Débitos
    sec2: { t: 'Uma linha por débito: referência, valor originário e vencimento. “Gerar parcelas mensais” cria uma série; “Ler demonstrativo” importa de PDF ou texto; “Editar em bloco” altera de uma vez um campo dos débitos marcados na primeira coluna (Shift + clique marca um intervalo).' },
    'deb.ref': { t: 'Descrição do débito (ex.: Mensalidade 03/2020).', e: 'Referência que começa com “Custas” é tratada como custas processuais: só correção, sem juros e sem multa.' },
    'deb.valor': { t: 'Valor nominal do débito na data do vencimento, sem correção, juros ou multa.' },
    'deb.venc': { t: 'Data em que o débito venceu.', e: 'Termo inicial da correção, dos juros (quando começam no vencimento) e, no critério Selic, da Selic.' },
    'deb.meses': { t: 'Deixe em branco para o programa contar os meses de juros pelas datas. Preencha só para fixar a quantidade de meses desta linha, como numa planilha antiga.', e: 'Substitui a contagem automática de meses de juros só nesta linha.' },

    // 3. Critérios
    sec3: { t: 'Como o débito será atualizado. Escolha primeiro entre Selic e correção monetária e juros. Só o INPC vem pré-selecionado; os demais critérios começam em branco, em vermelho-claro, para serem conferidos e escolhidos um a um.' },
    modo: { t: 'Escolha obrigatória entre os dois critérios. O programa não presume nenhum.' },
    'modo.selic': { t: 'Atualiza cada parcela só pela taxa Selic, desde o vencimento até a data final, inclusive para vencimentos anteriores a setembro de 2024 (art. 406 do Código Civil).', e: 'A Selic substitui correção e juros: não se soma índice nem taxa de juros.' },
    'modo.correcao': { t: 'Aplica um índice de correção monetária e uma taxa de juros de mora, com a opção de passar à Selic a partir de setembro de 2024.', e: 'O valor é corrigido pelo índice e recebe juros simples sobre o valor corrigido.' },
    pnSelic: { t: 'Critério de atualização só pela Selic, desde o vencimento de cada parcela.' },
    'selic.custas': { t: 'Como atualizar as despesas lançadas com referência “Custas”. Só é obrigatório quando há custas lançadas.', e: '“Selic”: as custas recebem a Selic como os débitos. “Só correção”: as custas são corrigidas pelo índice, sem Selic e sem juros.' },
    'selic.custasMarco': { t: 'Como atualizar as custas a partir da data de início da Selic. Só é obrigatório quando há custas lançadas.', e: '“Selic”: as custas passam à Selic como os débitos. “Continuar só com o índice”: as custas seguem corrigidas pelo índice até a data final, sem Selic.' },
    'custas.indice': { t: 'Índice usado para corrigir as custas quando elas não recebem a Selic.', e: 'Custas = valor ÷ índice do mês da despesa × índice do mês final.' },
    pnCorr: { t: 'Correção monetária por índice, juros de mora e, se escolhido, Selic a partir de setembro de 2024.' },
    'correcao.indice': { t: 'Índice de preços da correção. O INPC vem pré-selecionado: confira se é o índice da decisão ou do contrato.', e: 'O valor é multiplicado pela variação do índice entre o mês do vencimento e o mês final.' },
    'correcao.convencao': { t: 'Como o índice é aplicado. O padrão do escritório é a planilha do escritório.', e: 'Planilha do escritório: valor ÷ índice do mês do vencimento × índice do mês final, sem a variação do mês do vencimento. Calculadora do Cidadão (BCB): inclui a variação do mês do vencimento e dá resultado um pouco maior.' },
    'correcao.inicio': { t: 'Termo inicial da correção monetária.' },
    'correcao.inicio.vencimento': { t: 'Cada parcela é corrigida desde o próprio vencimento.', e: 'É a regra para dívida líquida com vencimento certo.' },
    'correcao.inicio.data': { t: 'Todas as parcelas são corrigidas a partir de uma data única (ex.: ajuizamento), ou do vencimento, se posterior.', e: 'Parcelas vencidas antes dessa data ficam sem correção até ela.' },
    'juros.taxa': { t: 'Taxa de juros de mora em % ao mês, juros simples. Digite 0 se não houver juros.', e: 'Juros = valor corrigido × meses × taxa. Custas não recebem juros.' },
    'juros.inicio': { t: 'Termo inicial dos juros de mora. Aparece quando a taxa é maior que zero.' },
    'juros.inicio.vencimento': { t: 'Juros contados desde o vencimento de cada parcela.', e: 'Cada parcela tem a sua contagem de meses, do próprio vencimento até o fim dos juros.' },
    'juros.inicio.data': { t: 'Juros contados de uma data única, como a citação, ou do vencimento, se posterior.', e: 'Parcelas vencidas antes dessa data só recebem juros a partir dela.' },
    'juros.contagem': { t: 'Como contar o tempo de juros.', e: 'Meses completos: só os meses inteiros. Pro rata die: meses inteiros mais a fração de dias, em mês de 30 dias.' },
    'selic.ativo': { t: 'Escolha obrigatória: aplicar ou não a Selic a partir de setembro de 2024, conforme a nova redação do art. 406 do Código Civil.' },
    'selic.ativo.sim': { t: 'Índice e juros valem até 31/08/2024; a partir de 01/09/2024, só a Selic. Parcela vencida depois disso recebe a Selic desde o próprio vencimento.', e: 'Sobre o valor corrigido com juros até agosto de 2024 aplica-se o fator Selic até a data final.' },
    'selic.ativo.nao': { t: 'Índice e juros correm até o fim, sem Selic.', e: 'Correção até o mês final (ou a competência escolhida) e juros até a data final.' },
    'selic.inicio': { t: 'Primeiro dia da Selic. Vem com 01/09/2024 ao escolher “Sim”; as planilhas antigas usavam 30/08/2024.', e: 'O índice vai até o mês anterior a essa data e os juros até o dia anterior. A Selic conta o dia inicial e não o final.' },
    'correcao.fim': { t: 'Até quando aplicar o índice quando não há Selic.' },
    'correcao.fim.final': { t: 'O índice vai até o mês da data final.', e: 'Correção e juros terminam juntos.' },
    'correcao.fim.competencia': { t: 'O índice vai até uma competência escolhida, por exemplo o último índice publicado.', e: 'A correção para nessa competência; os juros continuam até a data final.' },
    'multa.ativo': { t: 'Marque se a decisão ou o contrato prevê multa sobre o débito.', e: 'A multa é somada a cada parcela, exceto custas.' },
    'multa.natureza': { t: 'Moratória (pelo atraso) ou compensatória (prefixa perdas e danos).', e: 'Sai no relatório; não muda a conta.' },
    'multa.perc': { t: 'Percentual da multa (ex.: 2 ou 10).', e: 'Multa = base escolhida × percentual.' },
    'multa.base': { t: 'Sobre qual valor a multa incide. A escolha é obrigatória, inclusive para o padrão da planilha. Opções que não se aplicam ao critério ficam desabilitadas.' },
    'multa.base.corrigido': { t: 'A multa incide sobre o principal corrigido monetariamente, sem incluir os juros na base de cálculo.', e: 'Multa = valor corrigido × percentual.' },
    'multa.base.antesSelic': { t: 'A multa incide sobre o valor corrigido somado aos juros de mora contados até a entrada da Selic. É o padrão da planilha do escritório.', e: 'Multa = (valor corrigido + juros) × percentual. A Selic não entra na base.' },
    'multa.base.atualizado': { t: 'A multa incide sobre o valor da parcela já atualizado pela Selic. Só se aplica quando há Selic.', e: 'Multa = valor atualizado com a Selic × percentual.' },
    'honorarios.ativo': { t: 'Marque se há honorários de sucumbência a cobrar.' },
    'honorarios.base': { t: 'Sobre qual valor os honorários incidem. A escolha é obrigatória.' },
    'honorarios.base.condenacao': { t: 'Honorários sobre o valor da condenação atualizado.', e: 'Honorários = (débitos + multa, e custas se marcado) × percentual, na data final.' },
    'honorarios.base.causa': { t: 'Honorários fixados sobre o valor da causa. Pede o valor da causa, o percentual e as datas.', e: '1) Corrige o valor da causa, sem juros, do ajuizamento até a decisão; 2) aplica o percentual; 3) corrige os honorários até o vencimento; 4) depois, atualiza pelos critérios do cálculo, com juros de mora desde o trânsito em julgado.' },
    'honorarios.perc': { t: 'Percentual fixado na decisão.', e: 'Aplicado sobre a base escolhida.' },
    'honorarios.incluirCustas': { t: 'Inclui as custas na base dos honorários sobre a condenação.', e: 'Sem a marca, a base é só débitos e multa.' },
    'causa.valor': { t: 'Valor da causa na data do ajuizamento, como consta da inicial ou da decisão que o fixou.' },
    'causa.ajuizamento': { t: 'Data da distribuição da ação.', e: 'Termo inicial da correção do valor da causa.' },
    'causa.decisao': { t: 'Data da sentença, do acordo ou da decisão que fixou os honorários.', e: 'Termo final da correção do valor da causa. Sobre o valor nessa data aplica-se o percentual.' },
    'causa.vencimento': { t: 'Data em que os honorários se tornaram devidos, conforme a decisão ou o acordo.', e: 'Os honorários são corrigidos da decisão até essa data e, dela em diante, seguem os critérios do cálculo.' },
    'causa.transito': { t: 'Data do trânsito em julgado da decisão.', e: 'Termo inicial dos juros de mora sobre os honorários. Com Selic, ela não começa antes dessa data.' },
    'causa.indice': { t: 'Índice usado para corrigir o valor da causa e os honorários no critério Selic.', e: 'A Selic só entra a partir do vencimento dos honorários (ou do trânsito, se posterior).' },
    art523: { t: 'Acréscimos do cumprimento de sentença quando o executado não paga no prazo de 15 dias.' },
    'art523.multa': { t: 'Multa de 10% do art. 523, § 1º, do CPC.', e: '10% sobre o subtotal (débitos, custas e honorários de sucumbência).' },
    'art523.honorarios': { t: 'Honorários de 10% do art. 523, § 1º, do CPC.', e: '10% sobre o subtotal (débitos, custas e honorários de sucumbência).' },

    // 4. Créditos
    sec4: { t: 'Valores depositados, penhorados ou pagos, a abater do total. Cada um é atualizado até a data final antes do abatimento. “Editar em bloco” altera de uma vez um campo dos lançamentos marcados na primeira coluna.' },
    'cred.descricao': { t: 'Identificação do crédito (ex.: Penhora on-line, ev. 286).' },
    'cred.valor': { t: 'Valor depositado, penhorado ou pago, na data do lançamento.' },
    'cred.data': { t: 'Data do depósito, da penhora ou do pagamento.', e: 'Termo inicial da correção do crédito.' },
    'cred.criterio': { t: 'Como o crédito é atualizado até a data final.', e: '“Mesmo critério dos débitos” usa o mesmo índice, a mesma forma e a mesma Selic dos débitos. As demais opções usam só o índice ou só a Selic escolhidos.' },
    'cred.juros': { t: 'Marque para acrescentar juros ao crédito. A data da correção é copiada para “Juros desde” e precisa ser confirmada.', e: 'Não disponível quando o crédito é atualizado pela Selic, que já inclui juros.' },
    'cred.taxa': { t: 'Taxa de juros do crédito, em % ao mês, juros simples.' },
    'cred.jurosInicio': { t: 'Data inicial dos juros do crédito. Confira e clique em “Confirmar”.', e: 'Os juros correm dessa data até a data final, sobre o crédito corrigido.' },

    // 5. Resultado
    sec5: { t: 'A conta parcela por parcela, com índice, juros, Selic, multa e subtotal, como sai no relatório.' },
    painel: { t: 'Totais do cálculo, o que falta preencher e os botões para gerar PDF e Excel. Os botões só se liberam quando nada estiver em vermelho-claro.' },

    // Prestação de contas
    'p.sec1': { t: 'O programa lê estes valores do cálculo da outra aba. Não há nada a digitar aqui.', e: 'A multa do art. 523 soma-se à indenização; os honorários das duas fases formam os sucumbenciais.' },
    'p.sec2': { t: 'Condições do contrato de honorários com este cliente.' },
    'p.contratuais': { t: 'Marque “Não” quando o escritório recebe só os honorários de sucumbência.', e: 'Os contratuais saem da parte do cliente; os sucumbenciais são do escritório nos dois casos.' },
    'p.mesmoPerc': { t: 'Aparece quando o cálculo tem mais de uma modalidade de indenização, como dano material e dano moral.', e: 'Com “Não”, cada modalidade recebe o seu percentual. Informe 0 na que não paga honorários contratuais.' },
    'p.perc': { t: 'Percentual previsto no contrato.', e: 'Incide sobre a indenização atualizada e, se o contrato previr, sobre a multa do art. 523. Não incide sobre as custas.' },
    'p.sobreMulta': { t: 'Conforme o contrato.', e: 'Com “Não”, a multa fica inteira para o cliente. Com percentuais diferentes por modalidade, a multa é repartida entre elas na proporção do valor de cada uma.' },
    'p.sec3': { t: 'O que entrou na conta e quando.' },
    'p.levantado': { t: 'O valor creditado, como está no extrato bancário, e não o do alvará.', e: 'É este valor que se divide entre o cliente e o escritório.' },
    'p.dataCredito': { t: 'Data do crédito no extrato. Sai no relatório.' },
    'p.alvara': { t: 'Preencha para o relatório dizer quanto o alvará indicava.', e: 'Não altera a conta.' },
    'p.sec4': { t: 'Cada destinação dividida pelo débito total, e a mesma proporção aplicada ao valor levantado.', e: 'As contas usam os valores sem arredondar. A diferença de centavos, quando existe, fica nos honorários, para a soma fechar com o valor levantado.' },
    'p.sec5': { t: 'Dados que não constam do cálculo e que o relatório menciona.' },
    'p.tratamento': { t: 'Muda a redação: “sua empresa” ou “você”. O programa sugere pelo CPF/CNPJ ou pelo nome.' },
    'p.conta': { t: 'Completa a frase “foram creditados R$ … na …”. Ex.: conta do advogado Fulano.' },
    'p.banco': { t: 'Completa a frase “conforme o extrato do …”. Em branco, sai “conforme o extrato bancário”.' },
    'p.anexos': { t: 'O relatório menciona os documentos marcados. O programa não os anexa: junte-os ao enviar.' },
    'p.painel': { t: 'Confira a divisão e marque a validação para liberar o relatório. Se algum dado mudar depois, a validação cai e precisa ser refeita.' },
  };

  // Título da ajuda: o texto do próprio item, sem o ícone
  function titulo(el) {
    const c = el.cloneNode(true);
    c.querySelectorAll('.ajuda, input, select, textarea, .acoes, .num, .doc-aviso').forEach((x) => x.remove());
    return c.textContent.replace(/\s+/g, ' ').trim();
  }
  function instalar() {
    document.querySelectorAll('[data-ajuda]').forEach((el) => {
      if (el.querySelector(':scope > .ajuda, :scope > .rot > .ajuda')) return;
      const ic = document.createElement('span');
      ic.className = 'ajuda'; ic.textContent = 'i'; ic.tabIndex = 0;
      ic.setAttribute('role', 'button'); ic.setAttribute('aria-label', 'Ajuda'); ic.dataset.chave = el.dataset.ajuda;
      const alvo = el.querySelector(':scope > .rot') || el;
      const txt = [...alvo.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
      if (txt && alvo.classList.contains('campo')) {
        // rótulo em coluna (texto em cima, campo embaixo): texto e ícone ficam na mesma linha
        const rot = document.createElement('span'); rot.className = 'rot';
        txt.replaceWith(rot); rot.append(txt, ic);
      } else if (txt) txt.after(ic); else alvo.appendChild(ic);
    });
  }
  const pop = () => document.getElementById('popAjuda');
  let aberto = null;
  function abrir(ic) {
    const a = AJUDA[ic.dataset.chave]; if (!a) return;
    const p = pop();
    const dono = ic.closest('[data-ajuda]');
    p.innerHTML = `<b>${esc(titulo(dono))}</b>${esc(a.t)}${a.e ? `<div class="efeito"><b>Efeito no cálculo</b>${esc(a.e)}</div>` : ''}`;
    p.hidden = false;
    const r = ic.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
    let x = Math.min(Math.max(8, r.left - 12), window.innerWidth - w - 8);
    let y = r.bottom + 6; if (y + h > window.innerHeight - 8) y = Math.max(8, r.top - h - 6);
    p.style.left = `${x}px`; p.style.top = `${y}px`;
    aberto = ic;
  }
  function fechar() { if (pop()) pop().hidden = true; aberto = null; }
  function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  // O ícone fica dentro de rótulos de campo: o clique não pode marcar a opção nem focar o campo
  document.addEventListener('click', (e) => {
    const ic = e.target.closest('.ajuda');
    if (ic) { e.preventDefault(); e.stopPropagation(); if (aberto === ic) fechar(); else abrir(ic); return; }
    if (!e.target.closest('#popAjuda')) fechar();
  }, true);
  document.addEventListener('keydown', (e) => {
    const ic = e.target.closest && e.target.closest('.ajuda');
    if (ic && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (aberto === ic) fechar(); else abrir(ic); return; }
    if (e.key === 'Escape') fechar();
  });
  window.addEventListener('scroll', fechar, true);
  window.addEventListener('resize', fechar);

  instalar();
  window.Ajuda = { AJUDA, instalar };
})();
