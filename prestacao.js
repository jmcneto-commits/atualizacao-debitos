// Prestação de Contas: divide o valor levantado entre cliente e escritório, na proporção de cada rubrica do débito,
// e monta o relatório (PDF e Word) e a planilha que o acompanha. Tudo parte do cálculo já feito em motor.js.
(function () {
  'use strict';
  const { fmtBRL, fmtNum, fmtData, hojeISO } = Motor.util;
  const cent = (v) => Math.round((v || 0) * 100 + 1e-7);      // reais → centavos inteiros
  const reais = (c) => c / 100;
  const vazio = (v) => v === null || v === undefined || (typeof v === 'string' && !v.trim());

  // ======================= CÁLCULO =======================
  // Modalidade de indenização = a referência do débito sem a parte que só identifica a parcela (mês, número).
  // Ex.: “Mensalidade 03/2020” e “Mensalidade 04/2020” são a mesma modalidade; “Dano material” e “Dano moral”, duas.
  function nomeModalidade(ref) {
    const n = String(ref || '')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b\d{1,3}\s*\/\s*\d{1,4}\b/g, ' ')
      .replace(/(\bde\s+)?\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\.?\s*(\/|de\s)?\s*\d{2,4}\b/gi, ' ')
      .replace(/\b(parcela|parc\.?|n\.?º|nº)\s*\d+\b/gi, ' ')
      .replace(/\d+/g, ' ').replace(/[\s\-–:,.()ªº]+$/g, '').replace(/\s+/g, ' ').trim();
    return n || 'Indenização';
  }
  const chaveDe = (nome) => nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function modalidades(r) {
    const m = new Map();
    for (const l of r.principais) {
      const nome = nomeModalidade(l.ref), k = chaveDe(nome);
      if (!m.has(k)) m.set(k, { chave: k, nome, valor: 0, ids: [] });
      const x = m.get(k); x.valor += l.subtotal || 0; x.ids.push(l.id);
    }
    return [...m.values()];
  }

  function calcular(st, r) {
    const p = st.prestacao, t = r.totais;
    const mods = modalidades(r);
    const porModalidade = p.contratuais === true && mods.length > 1 && p.mesmoPerc === false;
    mods.forEach((m) => { m.perc = p.contratuais !== true ? 0 : porModalidade ? p.percs[m.chave] ?? null : p.perc; m.contratuais = m.valor * (m.perc || 0) / 100; });
    // rubricas do débito
    const deb = { indenizacao: t.principal, multa523: t.multa523, custas: t.custas, honConhecimento: t.honorarios, honCumprimento: t.hon523, total: t.totalDebito };
    const baseInd = deb.indenizacao + deb.multa523;
    // honorários contratuais: sobre a indenização e, se o contrato previr, sobre a multa (repartida entre as modalidades na proporção de cada uma)
    const contrInd = mods.reduce((s, m) => s + m.contratuais, 0);
    const contrMulta = p.contratuais === true && p.sobreMulta === true && deb.indenizacao > 0 ? deb.multa523 * contrInd / deb.indenizacao : 0;
    const bruto = { contratuais: contrInd + contrMulta, sucumbenciais: deb.honConhecimento + deb.honCumprimento, custas: deb.custas };
    bruto.cliente = baseInd - bruto.contratuais;
    bruto.honorarios = bruto.contratuais + bruto.sucumbenciais;
    const coef = {};
    for (const k of Object.keys(bruto)) coef[k] = deb.total > 0 ? bruto[k] / deb.total : 0;

    // Divide um total inteiro (centavos ou décimos de milésimo de ponto percentual) sem sobra: as parcelas do cliente são
    // arredondadas normalmente e a diferença fica nos honorários (ou na indenização, se não houver honorários).
    function repartir(total) {
      const ex = (k) => coef[k] * total, rd = (v) => Math.round(v + 1e-7);
      const o = { total, cliente: rd(ex('cliente')), custas: rd(ex('custas')), honorarios: 0 };
      if (bruto.honorarios > 0) { o.honorarios = total - o.cliente - o.custas; if (o.honorarios < 0) { o.cliente += o.honorarios; o.honorarios = 0; } o.ajuste = o.honorarios - rd(ex('honorarios')); }
      else if (bruto.cliente > 0) { const antes = o.cliente; o.cliente = total - o.custas; o.ajuste = o.cliente - antes; }
      else { o.ajuste = total - o.custas; o.custas = total; }
      if (!(bruto.contratuais > 0)) { o.contratuais = 0; o.sucumbenciais = o.honorarios; }
      else { o.sucumbenciais = Math.min(o.honorarios, rd(ex('sucumbenciais'))); o.contratuais = o.honorarios - o.sucumbenciais; }
      return o;
    }
    const levantadoC = cent(p.levantado);
    const res = { mods, porModalidade, deb, baseInd, contrInd, contrMulta, bruto, coef,
      perc: repartir(1000000), debC: { total: cent(deb.total), ...Object.fromEntries(Object.entries(bruto).map(([k, v]) => [k, cent(v)])) }, rec: repartir(levantadoC), levantadoC };
    res.repasseC = res.rec.cliente + res.rec.custas;

    // o que falta
    const f = [];
    if (!r.pronto) f.push('concluir o cálculo na aba “Atualização do débito”');
    if (r.pronto && !(deb.total > 0)) f.push('um débito com valor maior que zero');
    if (p.contratuais === null) f.push('responder se existem honorários contratuais');
    if (p.contratuais === true) {
      if (mods.length > 1 && p.mesmoPerc === null) f.push('responder se o percentual é o mesmo para todas as modalidades');
      if (porModalidade) mods.forEach((m) => { if (!percOk(m.perc, true)) f.push(`percentual contratual de “${m.nome}”`); });
      else if (!percOk(p.perc)) f.push('percentual dos honorários contratuais');
      if (deb.multa523 > 0 && p.sobreMulta === null) f.push('responder se os honorários contratuais incidem sobre a multa do art. 523');
    }
    if (!(levantadoC > 0)) f.push('valor efetivamente levantado');
    if (vazio(p.dataCredito)) f.push('data em que o valor entrou na conta');
    if (vazio(p.conta)) f.push('conta em que o valor entrou');
    if (!p.tratamento) f.push('dizer se o cliente é empresa ou pessoa física');
    if (vazio(p.dataRelatorio)) f.push('data do relatório');
    if (vazio(p.cidade)) f.push('cidade');
    if (vazio(p.assina)) f.push('quem assina');
    if (!st.processo.cliente) f.push('quem é o nosso cliente (aba “Atualização do débito”)');
    res.pendencias = f; res.pronto = !f.length;
    res.avisos = [];
    if (st.processo.cliente === 'reu') res.avisos.push('Neste cálculo o nosso cliente é o réu. A prestação de contas supõe que o cliente é quem recebe a indenização. Confira o polo antes de validar.');
    if (deb.total > 0 && levantadoC > cent(deb.total)) res.avisos.push('O valor levantado é maior que o débito total atualizado. Confira o valor e a data final do cálculo.');
    if (r.creditos.length) res.avisos.push(`O cálculo tem ${fmtBRL(t.creditos)} em depósitos e valores penhorados. As proporções usam o débito total, antes desse abatimento.`);
    res.assinatura = assinatura(st, res);
    res.validado = res.pronto && p.validado === res.assinatura;
    return res;
  }
  const percOk = (v, zero) => typeof v === 'number' && !isNaN(v) && v <= 100 && (zero ? v >= 0 : v > 0);
  // Marca do que foi conferido: qualquer mudança nos valores, nas respostas ou nos dados do relatório exige nova validação
  function assinatura(st, c) {
    const { validado, ...p } = st.prestacao;
    const s = JSON.stringify([p, st.processo, Object.values(c.deb).map((v) => cent(v)), c.debC, c.perc, c.rec]);
    let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return `v1-${s.length}-${h.toString(36)}`;
  }
  // Empresa ou pessoa física: pelo CPF/CNPJ do cliente ou, sem ele, pelo tipo societário no nome
  function sugerirTratamento(st) {
    const a = st.processo.cliente === 'reu', nome = a ? st.processo.reu : st.processo.autor, doc = String((a ? st.processo.cpfReu : st.processo.cpfAutor) || '').replace(/\D/g, '');
    if (doc.length === 14) return 'empresa';
    if (doc.length === 11) return 'pessoa';
    return /\b(ltda|eireli|s\/?a|s\.a\.?|me|epp|slu|cia|companhia|associaç\S*|condom[ií]nio|instituto|fundação|cooperativa)\b\.?/i.test(nome || '') ? 'empresa' : '';
  }

  // ======================= TEXTO DO RELATÓRIO (modelo do escritório) =======================
  const NB = '\u00a0';
  const R$ = (c) => fmtBRL(reais(c)).replace(' ', NB);
  const pct = (u) => (u === 1000000 ? '100%' : `${fmtNum(u / 10000, 4)}%`);
  const pc = (v) => `${fmtNum(v, Number.isInteger(v) ? 0 : 2)}%`;
  const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const extenso = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d === 1 ? '1º' : d} de ${MES[m - 1]} de ${y}`; };
  const lista = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} e ${a[a.length - 1]}`);

  // Descrições da tabela (relatório e tela)
  function descricoes(st, c) {
    const p = st.prestacao, d = c.deb, emp = p.tratamento === 'empresa', mul = d.multa523 > 0;
    const soma = mul ? 'da soma da indenização e da multa' : 'da indenização';
    const porMod = c.mods.map((m) => `${pc(m.perc || 0)} (${m.nome})`);
    let cli, con;
    if (!(c.bruto.contratuais > 0)) { cli = mul ? 'Soma da indenização e da multa' : 'Valor integral da indenização'; con = ''; }
    else if (c.porModalidade) {
      const b = mul && p.sobreMulta ? 'indenização e da multa' : 'indenização';
      cli = `${mul ? 'Indenização e multa' : 'Indenização'}, menos os honorários contratuais de ${lista(porMod)}${mul && !p.sobreMulta ? ', que não incidem sobre a multa' : ''}`;
      con = `honorários contratuais da ${b}: ${lista(porMod)}`;
    } else if (mul && !p.sobreMulta) { cli = `${pc(100 - p.perc)} da indenização, mais a multa integral`; con = `${pc(p.perc)} da indenização`; }
    else { cli = `${pc(100 - p.perc)} ${soma}`; con = `${pc(p.perc)} ${soma}`; }
    const suc = d.honConhecimento > 0 && d.honCumprimento > 0 ? 'Honorários da ação e da cobrança' : d.honConhecimento > 0 ? 'Honorários da ação' : d.honCumprimento > 0 ? 'Honorários da cobrança' : '';
    const M = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    return {
      cliente: [emp ? `Indenização${mul ? ' e multa' : ''} da sua empresa` : `Sua indenização${mul ? ' e multa' : ''}`, cli],
      custas: [emp ? 'Reembolso de custas da sua empresa' : 'Seu reembolso de custas', 'Total das custas a reembolsar'],
      honorarios: ['Honorários advocatícios', suc && con ? `${suc}, mais ${con}` : suc || M(con)],
    };
  }

  // Blocos do documento: { p: [[texto, negrito?], …], recuo } | { vazio } | { tabela }
  function documento(st, r, c) {
    const p = st.prestacao, d = c.deb, D = descricoes(st, c), emp = p.tratamento === 'empresa';
    const mul = d.multa523 > 0, lev = R$(c.levantadoC);
    const b = [], P = (runs, x = {}) => b.push({ p: runs.map((q) => (Array.isArray(q) ? q : [q])), ...x }), V = (x = {}) => b.push({ vazio: true, ...x });
    P([[`Prestação de contas do levantamento${c.levantadoC < cent(d.total) - cent(r.totais.creditos) ? ' parcial' : ''}`, true]]);
    V(); V();
    P([`Processo n.º ${st.processo.numero.trim()}`]); V();
    P([`Autor: ${st.processo.autor.trim()}`]); P([`Réu: ${st.processo.reu.trim()}`]); V();
    const banco = (p.banco || '').trim();
    const extrato = banco ? `o extrato ${/^(caixa|cooperativa)/i.test(banco) ? 'da' : 'do'} ${banco}` : 'o extrato bancário';
    const alv = p.alvara > 0 ? cent(p.alvara) : null;
    P([`Prezado Cliente, em ${extenso(p.dataCredito)}, foram creditados ${lev} na ${p.conta.trim()}. `
      + (alv === null ? `Para esta prestação de contas, usamos o valor que efetivamente entrou na conta, conforme ${extrato}.`
        : alv === c.levantadoC ? `É o mesmo valor indicado no alvará judicial, conforme ${extrato}.`
          : `O alvará judicial indicava ${R$(alv)}. Para esta prestação de contas, usamos o valor que efetivamente entrou na conta, conforme ${extrato}.`)]);
    V(); P([['Destinação do valor recebido', true]]); V();
    const comp = [];
    if (d.indenizacao > 0) comp.push(`pela indenização de ${R$(cent(d.indenizacao))}`);
    if (mul) comp.push(`pela multa de ${R$(cent(d.multa523))}`);
    if (d.custas > 0) comp.push(`pelo reembolso de custas de ${R$(cent(d.custas))}`);
    if (d.honConhecimento > 0) comp.push(`pelos honorários da ação de ${R$(cent(d.honConhecimento))}`);
    if (d.honCumprimento > 0) comp.push(`pelos honorários da fase de cobrança de ${R$(cent(d.honCumprimento))}`);
    P(['O débito total apurado na planilha é de ', [R$(cent(d.total)), true], comp.length > 1 ? `. Esse valor é composto ${lista(comp)}.` : `. Esse valor corresponde ${d.indenizacao > 0 ? 'à indenização' : 'às verbas indicadas abaixo'}.`]); V();
    if (r.creditos.length) { P([`A planilha também registra ${R$(cent(r.totais.creditos))} em valores depositados ou penhorados. Esse abatimento não altera as proporções abaixo, calculadas sobre o débito total.`]); V(); }
    P(['Para dividir os ', [lev, true], ' recebidos, primeiro calculamos quanto cada parcela representa no débito total. Em seguida, aplicamos essa mesma proporção ao valor recebido.']); V();
    const linhas = ['cliente', 'custas', 'honorarios'].filter((k) => c.bruto[k] > 0).map((k) => [...D[k], R$(c.debC[k]), pct(c.perc[k]), R$(c.rec[k])]);
    b.push({ tabela: { cab: ['Destinação', 'Como é calculada', 'Parcela no débito total', 'Proporção do débito', 'Parcela do valor recebido'], linhas, total: ['Total', '', R$(c.debC.total), '100%', lev] } });
    V();
    const partes = [];
    if (c.rec.cliente > 0) partes.push([R$(c.rec.cliente), `indenização${mul ? ' e multa' : ''}`]);
    if (c.rec.custas > 0) partes.push([R$(c.rec.custas), 'reembolso de custas']);
    P(['Assim, o ', [`valor a repassar ${emp ? 'à sua empresa' : 'a você'} é de ${R$(c.repasseC)}`, true], partes.length > 1 ? `, somando ${lista(partes.map((x) => x.join(' de ')))}.` : partes.length ? `, a título de ${partes[0][1]}.` : '.'], { recuo: true }); V();
    const aj = Math.abs(c.rec.ajuste);
    P([`A planilha calcula as proporções antes de arredondar os valores para centavos.${aj ? ` No valor recebido, o ajuste de ${R$(aj)} foi feito ${c.bruto.honorarios > 0 ? 'nos honorários' : 'na indenização'} para que a divisão fechasse em ${lev}.` : ''}`], { recuo: true }); V();
    const an = [p.anexoAlvara && 'o alvará', p.anexoExtrato && 'o extrato bancário', p.anexoPlanilha && 'a planilha'].filter(Boolean);
    if (an.length) { const s = lista(an); P([`${s.charAt(0).toUpperCase()}${s.slice(1)} ${an.length > 1 ? 'acompanham' : 'acompanha'} esta prestação de contas.`]); V(); }
    P([`${p.cidade.trim()}, ${extenso(p.dataRelatorio)}.`], { junto: true }); V({ junto: true });
    P([p.assina.trim()], { junto: true }); if (!vazio(p.oab)) P([p.oab.trim()]);
    return b;
  }

  function nomeArquivo(st, tipo, ext) {
    const n = (st.processo.numero || 'processo').replace(/[\\/:*?"<>|]/g, '-').trim();
    return `Prestação de contas - ${tipo ? tipo + ' - ' : ''}${n} - ${fmtData(st.prestacao.dataCredito).replace(/\//g, '.')}.${ext}`;
  }

  // ======================= WORD (com a logomarca do escritório) =======================
  const xml = (s) => String(s).replace(/[&<>"]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
  const rPr = (neg, tam) => `<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${neg ? '<w:b/><w:bCs/>' : ''}<w:color w:val="000000"/><w:sz w:val="${tam}"/><w:szCs w:val="${tam}"/></w:rPr>`;
  function pWord(runs, { recuo, junto, tam = 24, esq } = {}) {
    return `<w:p><w:pPr>${junto ? '<w:keepNext/>' : ''}${recuo ? '<w:ind w:firstLine="567"/>' : ''}${esq ? '<w:jc w:val="left"/>' : ''}${rPr(false, tam)}</w:pPr>${runs.map(([t, n]) => `<w:r>${rPr(n, tam)}<w:t xml:space="preserve">${xml(t)}</w:t></w:r>`).join('')}</w:p>`;
  }
  function tabelaWord(t) {
    const L = [2130, 3140, 1473, 1408, 1478], bd = (n) => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`;
    const linha = (cels, neg, cab) => `<w:tr><w:trPr><w:cantSplit/>${cab ? '<w:tblHeader/>' : ''}<w:tblCellSpacing w:w="15" w:type="dxa"/></w:trPr>${cels.map((x, i) => `<w:tc><w:tcPr><w:tcW w:w="${L[i]}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${pWord([[x, neg]], { tam: 20, esq: true })}</w:tc>`).join('')}</w:tr>`;
    return `<w:tbl><w:tblPr><w:tblW w:w="${L.reduce((a, b) => a + b)}" w:type="dxa"/><w:tblCellSpacing w:w="15" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(bd).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="15" w:type="dxa"/><w:left w:w="15" w:type="dxa"/><w:bottom w:w="15" w:type="dxa"/><w:right w:w="15" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${L.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${linha(t.cab, true, true)}${t.linhas.map((l) => linha(l)).join('')}${linha(t.total, true)}</w:tbl>`;
  }
  async function gerarWord(st, r, c) {
    const { carregar, baixar, LIBS } = Relatorios.util;
    await carregar(LIBS.jszip);
    const M = window.MARCA, W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', OX = 'http://schemas.openxmlformats.org/', REL = OX + 'officeDocument/2006/relationships/', CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
    const corpo = documento(st, r, c).map((b) => (b.tabela ? tabelaWord(b.tabela) : pWord(b.p || [], b))).join('');
    const cx = Math.round(34 * 36000), cy = Math.round(cx * M.completoAlt / M.completoLarg); // logomarca com 34 mm, como no demonstrativo
    const logo = `<w:drawing><wp:inline xmlns:wp="${OX}drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="Logomarca" descr="ILM Advogados"/><a:graphic xmlns:a="${OX}drawingml/2006/main"><a:graphicData uri="${OX}drawingml/2006/picture"><pic:pic xmlns:pic="${OX}drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
    const campo = (n) => `<w:r><w:rPr><w:color w:val="5A645F"/><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:color w:val="5A645F"/><w:sz w:val="15"/></w:rPr><w:instrText xml:space="preserve"> ${n} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const cinza = (t) => `<w:r><w:rPr><w:color w:val="5A645F"/><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve">${t}</w:t></w:r>`;
    const agora = new Date().toISOString().slice(0, 19) + 'Z', zip = new JSZip();
    zip.file('[Content_Types].xml', `${X}<Types xmlns="${OX}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>${[['document', 'document.main'], ['styles', 'styles'], ['header1', 'header'], ['footer1', 'footer']].map(([n, t]) => `<Override PartName="/word/${n}.xml" ContentType="${CT}${t}+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
    zip.file('_rels/.rels', `${X}<Relationships xmlns="${OX}package/2006/relationships"><Relationship Id="rId1" Type="${REL}officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="${OX}package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
    zip.file('docProps/core.xml', `${X}<cp:coreProperties xmlns:cp="${OX}package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Prestação de contas</dc:title><dc:creator>ILM Advogados</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${agora}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${agora}</dcterms:modified></cp:coreProperties>`);
    zip.file('word/_rels/document.xml.rels', `${X}<Relationships xmlns="${OX}package/2006/relationships"><Relationship Id="rId1" Type="${REL}styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}header" Target="header1.xml"/><Relationship Id="rId3" Type="${REL}footer" Target="footer1.xml"/></Relationships>`);
    zip.file('word/_rels/header1.xml.rels', `${X}<Relationships xmlns="${OX}package/2006/relationships"><Relationship Id="rId1" Type="${REL}image" Target="media/logo.png"/></Relationships>`);
    zip.file('word/media/logo.png', M.completo.split(',')[1], { base64: true });
    zip.file('word/styles.xml', `${X}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="both"/></w:pPr></w:style></w:styles>`);
    zip.file('word/header1.xml', `${X}<w:hdr ${W}><w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="9" w:space="4" w:color="806E50"/></w:pBdr><w:jc w:val="right"/></w:pPr><w:r>${logo}</w:r></w:p></w:hdr>`);
    zip.file('word/footer1.xml', `${X}<w:ftr ${W}><w:p><w:pPr><w:jc w:val="right"/></w:pPr>${cinza('Página ')}${campo('PAGE')}${cinza(' de ')}${campo('NUMPAGES')}</w:p></w:ftr>`);
    zip.file('word/document.xml', `${X}<w:document ${W}><w:body>${corpo}<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1985" w:right="1134" w:bottom="1134" w:left="1134" w:header="454" w:footer="454" w:gutter="0"/></w:sectPr></w:body></w:document>`);
    baixar(await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), nomeArquivo(st, '', 'docx'));
  }

  // ======================= PDF (mesmo cabeçalho do demonstrativo) =======================
  async function gerarPdf(st, r, c) {
    const { carregar, baixar, LIBS } = Relatorios.util;
    await carregar(LIBS.jspdf); await carregar(LIBS.autotable);
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    doc.setProperties({ title: 'Prestação de contas', author: 'ILM Advogados' });
    const E = 20, L = 170, BAIXO = 276, ENTRE = 4.87, TOPO = [38, 38], M = window.MARCA;
    let pag = 0, y = 0;
    const fundo = () => { const lw = 34, lh = lw * M.completoAlt / M.completoLarg; doc.addImage(M.completo, 'PNG', E + L - lw, 22.5 - lh, lw, lh, 'logo', 'FAST'); doc.setDrawColor(128, 110, 80); doc.setLineWidth(0.4); doc.line(E, 24.5, E + L, 24.5); pag++; };
    const nova = () => { doc.addPage(); fundo(); y = TOPO[1]; };
    fundo(); y = TOPO[0];
    const fonte = (n, tam = 12) => { doc.setFont('helvetica', n ? 'bold' : 'normal'); doc.setFontSize(tam); doc.setTextColor(0); };
    // largura letra a letra: o jsPDF desconta o kerning ao medir, mas não o aplica ao escrever
    const cache = {};
    const larg = (t, n) => { fonte(n); let s = 0; for (const x of t) { const k = (n ? 'b' : 'n') + x; s += cache[k] ??= doc.getTextWidth(x); } return s; };
    // parágrafo justificado com trechos em negrito
    function paragrafo(runs, recuo) {
      const pal = [[]];
      runs.forEach(([t, n]) => t.split(' ').forEach((s, i) => { if (i) pal.push([]); if (s) pal[pal.length - 1].push({ t: s.replace(/\u00a0/g, ' '), n }); }));
      const ws = pal.filter((p) => p.length).map((p) => ({ p, w: p.reduce((s, x) => s + larg(x.t, x.n), 0) })), esp = larg(' ');
      let lin = [], w = recuo ? 10 : 0; const lns = [];
      for (const x of ws) { if (lin.length && w + esp + x.w > L) { lns.push([lin, w]); lin = []; w = 0; } w += (lin.length ? esp : 0) + x.w; lin.push(x); }
      lns.push([lin, w]);
      // não deixa uma linha sozinha no fim ou no começo da página
      const cabem = Math.max(0, Math.floor((BAIXO - y) / ENTRE + 1e-6) + 1);
      let quebra = lns.length > cabem ? cabem : -1;
      if (quebra > 0 && lns.length - quebra === 1) quebra--;
      if (quebra === 1) quebra = 0;
      lns.forEach(([ps, wl], i) => {
        if (i === quebra || y > BAIXO + 0.01) nova();
        const e = i < lns.length - 1 && ps.length > 1 ? esp + (L - wl) / (ps.length - 1) : esp;
        let x = E + (recuo && !i ? 10 : 0);
        ps.forEach((q) => { q.p.forEach((s) => { fonte(s.n); doc.text(s.t, x, y); x += larg(s.t, s.n); }); x += e; });
        y += ENTRE;
      });
    }
    const blocos = documento(st, r, c);
    blocos.forEach((b, i) => {
      if (b.junto && !(i && blocos[i - 1].junto)) { const n = blocos.slice(i).length; if (y + (n - 1) * ENTRE > BAIXO) nova(); }
      if (b.vazio) { if (y > TOPO[pag > 1 ? 1 : 0]) y += ENTRE; return; }
      if (b.p) { paragrafo(b.p, b.recuo); return; }
      const t = b.tabela, larguras = [36.5, 55, 27.5, 24, 27];
      const pagAntes = doc.getNumberOfPages();
      doc.autoTable({
        startY: y - 3.6, margin: { left: E, right: 20, top: TOPO[1] - 4, bottom: 297 - BAIXO }, tableWidth: L, theme: 'grid', rowPageBreak: 'avoid',
        head: [t.cab], body: [...t.linhas, t.total].map((l) => l.map((s) => s.replace(/\u00a0/g, ' '))),
        styles: { font: 'helvetica', fontSize: 10, textColor: 0, lineColor: 0, lineWidth: 0.15, cellPadding: 0.8, valign: 'middle', fillColor: false },
        headStyles: { fontStyle: 'bold', fillColor: false, textColor: 0, lineColor: 0, lineWidth: 0.15 },
        columnStyles: Object.fromEntries(larguras.map((w, k) => [k, { cellWidth: w }])),
        didParseCell: (d) => { if (d.section === 'body' && d.row.index === t.linhas.length) d.cell.styles.fontStyle = 'bold'; },
        willDrawPage: () => { if (doc.getNumberOfPages() > pagAntes && pag < doc.getNumberOfPages()) fundo(); },
      });
      y = doc.lastAutoTable.finalY + 3.6;
    });
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(90, 100, 95); doc.text(`Página ${i} de ${n}`, E + L, 289, { align: 'right' }); }
    baixar(doc.output('blob'), nomeArquivo(st, '', 'pdf'));
  }

  // ======================= PLANILHA (segunda folha do Excel do cálculo, com fórmulas) =======================
  // ref: células da folha “Atualização” { deb: {idDoDébito: linha}, principal, multa523, custas, honorarios, hon523, total }
  function folhaExcel(wb, st, r, c, ref) {
    const p = st.prestacao, D = descricoes(st, c), ws = wb.addWorksheet('Prestação de contas', { pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    const MOEDA = '"R$" #,##0.00', PC = '0.0000%', VERDE = 'FF0D2A25', FUNDO = 'FFEDF2EF';
    [46, 60, 20, 18, 20].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    let R = 1; const A = (l) => (l ? `'Atualização'!${l}` : '0');
    const titulo = (s) => { R++; ws.getCell(`A${R}`).value = s; ws.getCell(`A${R}`).font = { bold: true, size: 12, color: { argb: VERDE } }; R++; };
    const cab = (v) => { v.forEach((s, i) => { const x = ws.getRow(R).getCell(i + 1); x.value = s; x.font = { bold: true, color: { argb: 'FFFFFFFF' } }; x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERDE } }; x.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' }; }); R++; };
    const linha = (v, fmts = [], forte) => { v.forEach((s, i) => { const x = ws.getRow(R).getCell(i + 1); x.value = s; if (fmts[i]) x.numFmt = fmts[i]; x.alignment = { wrapText: true, vertical: 'middle' }; if (forte) { x.font = { bold: true }; x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FUNDO } }; } }); return R++; };
    const F = (formula, result) => ({ formula, result });
    ws.getCell('A1').value = 'Prestação de contas'; ws.getCell('A1').font = { bold: true, size: 14, color: { argb: VERDE } }; R = 2;
    linha(['Processo', st.processo.numero]); linha(['Autor', st.processo.autor]); linha(['Réu', st.processo.reu]);
    linha(['Data do crédito', fmtData(p.dataCredito)]);
    const rLev = linha(['Valor efetivamente levantado', reais(c.levantadoC)], [null, MOEDA], true); ws.getCell(`B${rLev}`).alignment = { horizontal: 'left' };

    titulo('COMPOSIÇÃO DO DÉBITO'); cab(['Rubrica', 'Origem', 'Valor']);
    const m3 = [null, null, MOEDA], d = c.deb;
    const rI = linha(['Indenização', 'Subtotal dos débitos', F(A(ref.principal), d.indenizacao)], m3);
    const rM = linha(['Multa do art. 523 do CPC', '10% sobre o subtotal', F(A(ref.multa523), d.multa523)], m3);
    const rC = linha(['Custas processuais', 'Total das custas', F(A(ref.custas), d.custas)], m3);
    const rH = linha(['Honorários da fase de conhecimento', 'Honorários de sucumbência', F(A(ref.honorarios), d.honConhecimento)], m3);
    const rH5 = linha(['Honorários da fase de cumprimento', 'Honorários de 10% do art. 523 do CPC', F(A(ref.hon523), d.honCumprimento)], m3);
    const rT = linha(['Total do débito', '', F(`SUM(C${rI}:C${rH5})`, d.total)], m3, true);

    titulo('HONORÁRIOS CONTRATUAIS'); cab(['Modalidade de indenização', '', 'Valor', 'Percentual', 'Honorários contratuais']);
    const f5 = [null, null, MOEDA, '0.00%', MOEDA], r0 = R;
    c.mods.forEach((m) => {
      const cel = m.ids.map((id) => ref.deb[id]).filter(Boolean);
      const v = c.mods.length === 1 ? F(`C${rI}`, m.valor) : cel.length && cel.length <= 200 ? F(cel.map((x) => A(`J${x}`)).join('+'), m.valor) : m.valor;
      linha([m.nome, '', v, (m.perc || 0) / 100, F(`C${R}*D${R}`, m.contratuais)], f5);
    });
    const r1 = R - 1;
    linha(['Multa do art. 523 do CPC', p.contratuais !== true || !(d.multa523 > 0) ? '' : p.sobreMulta ? 'Incide, na mesma proporção das modalidades' : 'O contrato não prevê incidência',
      F(`C${rM}`, d.multa523), '', p.sobreMulta && p.contratuais && d.indenizacao > 0 ? F(`C${R}*SUM(E${r0}:E${r1})/SUM(C${r0}:C${r1})`, c.contrMulta) : 0], f5);
    const rCt = linha(['Total dos honorários contratuais', '', '', '', F(`SUM(E${r0}:E${R - 1})`, c.bruto.contratuais)], f5, true);

    titulo('PROPORÇÃO E DISTRIBUIÇÃO DO VALOR LEVANTADO'); cab(['Destinação', 'Como é calculada', 'Parcela no débito total', 'Proporção do débito', 'Parcela do valor levantado']);
    const g = [null, null, MOEDA, PC, MOEDA], L = `$B$${rLev}`, T = `$C$${rT}`, rCli = R, rCus = R + 1, rHon = R + 2, temHon = c.bruto.honorarios > 0;
    const X = (k, form, rec) => linha([k === 'cliente' ? 'Indenização líquida do cliente' : k === 'custas' ? 'Retorno de custas processuais' : 'Honorários advocatícios', D[k][1], F(form, c.bruto[k]), F(`C${R}/${T}`, c.coef[k]), F(rec, reais(c.rec[k]))], g);
    X('cliente', `C${rI}+C${rM}-E${rCt}`, temHon || !(c.bruto.cliente > 0) ? `ROUND(D${rCli}*${L},2)` : `${L}-E${rCus}`);
    X('custas', `C${rC}`, `ROUND(D${rCus}*${L},2)`);
    X('honorarios', `E${rCt}+C${rH}+C${rH5}`, temHon ? `${L}-E${rCli}-E${rCus}` : '0');
    linha(['Total', '', F(`SUM(C${rCli}:C${rHon})`, d.total), F(`SUM(D${rCli}:D${rHon})`, 1), F(`SUM(E${rCli}:E${rHon})`, reais(c.levantadoC))], g, true);
    R++;
    cab(['Honorários, separados', '', 'Parcela no débito total', 'Proporção do débito', 'Parcela do valor levantado']);
    const rSu = R + 1, temC = c.bruto.contratuais > 0;
    linha(['Honorários contratuais', '', F(`E${rCt}`, c.bruto.contratuais), F(`C${R}/${T}`, c.coef.contratuais), F(temC ? `E${rHon}-E${rSu}` : '0', reais(c.rec.contratuais))], g);
    linha(['Honorários sucumbenciais', '', F(`C${rH}+C${rH5}`, c.bruto.sucumbenciais), F(`C${R}/${T}`, c.coef.sucumbenciais), F(temC ? `ROUND(D${R}*${L},2)` : `E${rHon}`, reais(c.rec.sucumbenciais))], g);
    R++;
    linha(['Valor a repassar ao cliente', 'Indenização líquida mais custas', '', '', F(`E${rCli}+E${rCus}`, reais(c.repasseC))], g, true);
    linha([`Os coeficientes não são arredondados. O arredondamento é feito só no valor em reais, e a diferença de centavos, quando existe, fica ${temHon ? 'nos honorários' : 'na indenização'}.`]);
    ws.mergeCells(`A${R - 1}:E${R - 1}`); ws.getCell(`A${R - 1}`).font = { italic: true, color: { argb: 'FF5A6473' } };
  }

  window.Prestacao = { calcular, modalidades, nomeModalidade, sugerirTratamento, descricoes, documento, gerarPdf, gerarWord, folhaExcel, nomeArquivo, util: { cent, reais, pct } };
})();
