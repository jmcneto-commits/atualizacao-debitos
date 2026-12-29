// Relatórios (PDF e Excel), leitura de planilhas e demonstrativos, leitura com o Claude e busca de índices no BCB.
// As bibliotecas são carregadas sob demanda: o programa abre e calcula mesmo sem internet;
// gerar PDF/Excel, ler PDF/Excel e ler com o Claude precisam de internet.
(function () {
  'use strict';
  const { fmtBRL, fmtNum, fmtData, fmtComp, addDias, hojeISO, NOMES_INDICE } = Motor.util;
  const LIBS = {
    jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    autotable: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
    exceljs: 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js',
    jszip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
    pdfjs: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    pdfjsWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
    anthropic: 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.10.0/+esm',
  };
  const MODELO_CLAUDE = 'claude-opus-5-5';
  const carregadas = {};
  function carregar(url) {
    if (!carregadas[url]) {
      carregadas[url] = new Promise((ok, falha) => {
        const s = document.createElement('script'); s.src = url; s.async = true;
        s.onload = ok; s.onerror = () => { delete carregadas[url]; falha(new Error('sem acesso à internet para carregar a biblioteca necessária')); };
        document.head.appendChild(s);
      });
    }
    return carregadas[url];
  }
  function baixar(blob, nome) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function nomeArquivo(st, ext) {
    const n = (st.processo.numero || 'calculo').replace(/[\\/:*?"<>|]/g, '-').trim();
    return `Atualização de débito - ${n} - ${fmtData(st.processo.dataFinal).replace(/\//g, '.')}.${ext}`;
  }
  const fmtIdx = (v) => (v === null || v === undefined ? '' : fmtNum(v, Math.abs(v * 100 - Math.round(v * 100)) < 1e-6 ? 2 : 4));
  const fmtMeses = (m) => fmtNum(m, Number.isInteger(m) ? 0 : 2);
  const comDoc = (nome, doc) => (doc ? `${nome} (${doc})` : nome);
  const nomeCliente = (st) => (st.processo.cliente === 'autor' ? `${st.processo.autor} (autor)` : st.processo.cliente === 'reu' ? `${st.processo.reu} (réu)` : '');
  // O demonstrativo costuma ir aos autos: os dados da prestação de contas (honorários contratuais) não viajam nele
  const semPrestacao = (st) => { const { prestacao, ...resto } = st; return resto; };
  const sinal = (v) => (v < 0 ? '-' + fmtBRL(-v) : fmtBRL(v));

  // Colunas da memória de cálculo (tela e PDF), conforme o critério
  function colunasMemoria(st) {
    const C = [];
    C.push({ titulo: 'Referência', txt: (l) => l.ref });
    C.push({ titulo: 'Valor', num: true, txt: (l) => fmtNum(l.valor, 2) });
    C.push({ titulo: 'Vencimento', txt: (l) => fmtData(l.venc) });
    if (st.modo === 'correcao') {
      C.push({ titulo: 'Índice', num: true, txt: (l) => fmtIdx(l.idxIni) });
      C.push({ titulo: 'Valor corrigido', num: true, txt: (l) => fmtNum(l.corrigido, 2) });
      if (st.juros.taxa > 0) {
        C.push({ titulo: 'Meses', num: true, txt: (l) => (l.custas ? '' : fmtMeses(l.meses) + (l.mesesManual ? '*' : '')) });
        C.push({ titulo: `Juros ${fmtNum(st.juros.taxa)}% a.m.`, num: true, txt: (l) => (l.custas ? '' : fmtNum(l.juros, 2)) });
      }
    }
    if (st.modo === 'selic' || st.selic.ativo) {
      C.push({ titulo: 'Fator Selic', num: true, txt: (l) => (l.fatorSelic !== 1 ? fmtNum(l.fatorSelic, 8) : '') });
      C.push({ titulo: 'Com Selic', num: true, txt: (l) => fmtNum(l.atualizado, 2) });
    }
    if (st.multa.ativo) C.push({ titulo: `Multa ${fmtNum(st.multa.perc)}%`, num: true, txt: (l) => (l.custas ? '' : fmtNum(l.multa, 2)) });
    C.push({ titulo: 'Subtotal', num: true, txt: (l) => fmtNum(l.subtotal, 2) });
    return C;
  }
  function cabecalhoMemoria(st, r) {
    const p0 = r.linhas.find((l) => l.idxFim);
    const partes = [];
    if (st.modo === 'selic') partes.push(`Selic diária do vencimento de cada parcela até ${fmtData(st.processo.dataFinal)} (conta o dia inicial, não o final)`);
    else {
      if (st.correcao.indice !== 'NENHUM' && p0) partes.push(`${NOMES_INDICE[st.correcao.indice]} final (${fmtComp(p0.compFim)}): ${fmtIdx(p0.idxFim)}`);
      if (st.selic.ativo) partes.push(`Selic de ${fmtData(st.selic.inicio)} a ${fmtData(st.processo.dataFinal)} (conta o dia inicial, não o final)`);
    }
    partes.push(`${st.processo.tipoData === 'pagamento' ? 'Pagamento em' : 'Atualizado até'} ${fmtData(st.processo.dataFinal)}`);
    if (r.linhas.some((l) => l.mesesManual)) partes.push('* meses ajustados à mão');
    return partes.join(' · ');
  }

  // Linhas do resumo (as mesmas no PDF e no Excel)
  function linhasResumo(st, r) {
    const t = r.totais, L = [];
    L.push(['Débitos atualizados', t.atualizadoPrincipal, '']);
    if (st.multa.ativo) L.push([`Multa ${st.multa.natureza} de ${fmtNum(st.multa.perc)}%`, t.multa, '']);
    if (r.custas.length) L.push(['Custas processuais atualizadas', t.custas, '']);
    if (st.honorarios.ativo) L.push([`Honorários de sucumbência de ${fmtNum(st.honorarios.perc)}%${r.honCausa ? ' sobre o valor atualizado da causa' : ''}`, t.honorarios, '']);
    L.push(['Subtotal', t.subtotal, 'sub']);
    if (st.art523.multa) L.push(['Multa de 10% (art. 523, § 1º, do CPC)', t.multa523, '']);
    if (st.art523.honorarios) L.push(['Honorários de 10% (art. 523, § 1º, do CPC)', t.hon523, '']);
    L.push(['Total do débito atualizado', t.totalDebito, 'tot']);
    if (r.creditos.length) L.push(['(-) Créditos atualizados (depósitos e penhoras)', -t.creditos, '']);
    return L;
  }
  const rotuloFinal = (r) => (r.creditos.length ? 'SALDO REMANESCENTE' : 'VALOR TOTAL ATUALIZADO');

  // ======================= PDF =======================
  async function gerarPdf(st, r, base) {
    await carregar(LIBS.jspdf); await carregar(LIBS.autotable);
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const VERDE = [13, 42, 37], OURO = [128, 110, 80], CINZA = [90, 100, 95], FUNDO = [237, 242, 239], ZEBRA = [243, 245, 244];
    const margem = 16, W1 = 210;
    const t = r.totais;

    // ---- Página 1: resumo, valor final em destaque, critérios ----
    let y = 16;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...CINZA);
    const M = window.MARCA;
    if (M && M.completo) { const lw = 34, lh = lw * M.completoAlt / M.completoLarg; doc.addImage(M.completo, 'PNG', W1 - margem - lw, y + 0.5 - lh, lw, lh, 'logo', 'FAST'); }
    doc.setDrawColor(...OURO); doc.setLineWidth(0.4); doc.line(margem, y + 2.5, W1 - margem, y + 2.5);
    y += 11.5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...VERDE);
    doc.text('Demonstrativo de atualização de débito', margem, y);
    y += 3;
    const dados = [
      ['Autor', comDoc(st.processo.autor, st.processo.cpfAutor)], ['Réu', comDoc(st.processo.reu, st.processo.cpfReu)], ['Nosso cliente', nomeCliente(st)],
      ['Processo / protocolo', st.processo.numero],
      [st.processo.tipoData === 'pagamento' ? 'Data do pagamento' : 'Atualizado até', fmtData(st.processo.dataFinal)],
      ['Data do cálculo', fmtData(hojeISO())],
    ];
    doc.autoTable({ startY: y, body: dados, theme: 'plain', margin: { left: margem, right: margem },
      styles: { fontSize: 9.3, cellPadding: { top: 0.9, bottom: 0.9, left: 1.5, right: 1.5 }, textColor: [20, 25, 35] },
      columnStyles: { 0: { cellWidth: 40, textColor: CINZA } } });
    y = doc.lastAutoTable.finalY + 5;

    // Valor final em destaque
    doc.setFillColor(...FUNDO); doc.setDrawColor(...VERDE); doc.setLineWidth(0.6);
    doc.roundedRect(margem, y, W1 - 2 * margem, 19, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...VERDE);
    doc.text(rotuloFinal(r), margem + 5, y + 7.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.3); doc.setTextColor(...CINZA);
    doc.text(`${st.processo.tipoData === 'pagamento' ? 'para pagamento em' : 'atualizado até'} ${fmtData(st.processo.dataFinal)}`, margem + 5, y + 13.5);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.setTextColor(...VERDE);
    doc.text(fmtBRL(t.saldo), W1 - margem - 5, y + 12.5, { align: 'right' });
    y += 25;

    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...VERDE); doc.text('Resumo do cálculo', margem, y); y += 2;
    const res = linhasResumo(st, r);
    res.push([r.creditos.length ? 'Saldo remanescente' : 'Valor total atualizado', t.saldo, 'fim']);
    doc.autoTable({ startY: y, head: [['Verba', 'Valor']], body: res.map(([a, v]) => [a, sinal(v)]), theme: 'grid', margin: { left: margem, right: margem },
      headStyles: { fillColor: VERDE, fontSize: 8.8 }, styles: { fontSize: 9, cellPadding: 1.2, lineColor: [208, 216, 211] },
      alternateRowStyles: { fillColor: ZEBRA }, columnStyles: { 1: { halign: 'right', cellWidth: 45 } },
      didParseCell: (d) => { if (d.section !== 'body') return; const k = res[d.row.index][2]; if (k) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = k === 'sub' ? [228, 234, 230] : FUNDO; } if (k === 'fim') { d.cell.styles.fontSize = 11; d.cell.styles.textColor = VERDE; } } });
    y = doc.lastAutoTable.finalY + 4;
    if (st.honorarios.ativo || st.art523.honorarios) {
      const tot = t.totalDebito || 1;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.3); doc.setTextColor(...CINZA);
      const txt = `Composição do total antes dos créditos: crédito da parte (débitos, custas e multas) ${fmtBRL(t.parteCredor)} (${fmtNum(t.parteCredor / tot * 100, 2)}%); honorários advocatícios ${fmtBRL(t.parteHonorarios)} (${fmtNum(t.parteHonorarios / tot * 100, 2)}%).`;
      const ls = doc.splitTextToSize(txt, W1 - 2 * margem); doc.text(ls, margem, y + 2); y += ls.length * 3.6 + 4;
    }

    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...VERDE); doc.text('Critérios utilizados', margem, y + 2); y += 4;
    const crit = Motor.criteriosTabela(st, base);
    doc.autoTable({ startY: y, head: [['Critério', 'Índice ou taxa', 'Período de aplicação', 'Observação']], body: crit, theme: 'grid', margin: { left: margem, right: margem, bottom: 14 },
      rowPageBreak: 'avoid', headStyles: { fillColor: VERDE, fontSize: 8 }, styles: { fontSize: 7.6, cellPadding: 1.1, lineColor: [208, 216, 211], valign: 'top' }, alternateRowStyles: { fillColor: ZEBRA },
      columnStyles: { 0: { cellWidth: 34, fontStyle: 'bold' }, 1: { cellWidth: 38 }, 2: { cellWidth: 44 } } });

    // ---- Páginas seguintes: memória de cálculo (paisagem) ----
    const addPageOrig = doc.addPage.bind(doc);
    doc.addPage = (f, o) => addPageOrig(f || 'a4', o || 'landscape');
    doc.addPage();
    y = 14;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...VERDE); doc.text('Memória de cálculo', margem, y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.4); doc.setTextColor(...CINZA);
    doc.text(doc.splitTextToSize(`${st.processo.autor} × ${st.processo.reu} · ${st.processo.numero}. ${cabecalhoMemoria(st, r)}`, 297 - 2 * margem), margem, y + 5); y += 13;

    const cols = colunasMemoria(st);
    const estilo = { theme: 'striped', margin: { left: margem, right: margem, top: 14, bottom: 14 }, headStyles: { fillColor: VERDE, fontSize: 7.6, halign: 'center' },
      styles: { fontSize: 7.6, cellPadding: 1.1, halign: 'right' }, alternateRowStyles: { fillColor: ZEBRA }, columnStyles: { 0: { halign: 'left' }, 2: { halign: 'center' } },
      footStyles: { fillColor: FUNDO, textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 7.8, halign: 'right' } };
    const rodapeLinha = (n, rot, v) => [[{ content: rot, colSpan: n - 1, styles: { halign: 'left' } }, fmtNum(v, 2)]];
    if (r.principais.length) {
      doc.autoTable({ ...estilo, startY: y, head: [cols.map((c) => c.titulo)], body: r.principais.map((l) => cols.map((c) => c.txt(l))), foot: rodapeLinha(cols.length, 'Subtotal dos débitos', t.principal), showFoot: 'lastPage' });
      y = doc.lastAutoTable.finalY + 5;
    }
    if (r.custas.length) {
      const colsC = cols.filter((c) => !/^(Meses|Juros|Multa)/.test(c.titulo));
      doc.autoTable({ ...estilo, startY: y, head: [colsC.map((c) => (c.titulo === 'Referência' ? 'Custas' : c.titulo === 'Vencimento' ? 'Data' : c.titulo))], body: r.custas.map((l) => colsC.map((c) => c.txt(l))),
        foot: rodapeLinha(colsC.length, 'Total das custas processuais', t.custas), showFoot: 'lastPage' });
      y = doc.lastAutoTable.finalY + 5;
    }
    if (r.honCausa && r.honCausa.etapas.length) {
      doc.autoTable({ ...estilo, pageBreak: 'avoid', startY: y, head: [['Honorários sobre o valor atualizado da causa', 'Cálculo', 'Valor']],
        body: r.honCausa.etapas.map((e) => [e.rot, e.calc, fmtNum(e.valor, 2)]), columnStyles: { 0: { halign: 'left', cellWidth: 120 }, 1: { halign: 'left' }, 2: { cellWidth: 34 } },
        foot: rodapeLinha(3, `Honorários atualizados até ${fmtData(st.processo.dataFinal)}`, r.honCausa.atualizado), showFoot: 'lastPage' });
      y = doc.lastAutoTable.finalY + 5;
    }
    const verbas = linhasResumo(st, r); verbas.push([r.creditos.length ? 'Saldo remanescente' : 'Valor total atualizado', t.saldo, 'tot']);
    doc.autoTable({ ...estilo, pageBreak: 'avoid', startY: y, head: [['Verbas', 'Valor']], body: verbas.map(([a, v]) => [a, fmtNum(v, 2)]), tableWidth: 150, columnStyles: { 0: { halign: 'left' }, 1: { cellWidth: 40 } },
      didParseCell: (d) => { if (d.section === 'body' && verbas[d.row.index][2]) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = FUNDO; } } });
    y = doc.lastAutoTable.finalY + 5;
    if (r.creditos.length) {
      const colsCr = ['Crédito', 'Valor', 'Data', 'Critério', 'Índice inicial', 'Índice final', 'Valor corrigido', 'Juros', 'Fator Selic', 'Atualizado'];
      doc.autoTable({ ...estilo, pageBreak: 'avoid', startY: y, head: [colsCr], body: r.creditos.map((c) => [c.descricao, fmtNum(c.valor, 2), fmtData(c.data), nomeCriterio(c.criterio), fmtIdx(c.idxIni), fmtIdx(c.idxFim), fmtNum(c.corrigido, 2), c.juros ? fmtNum(c.juros, 2) : '', c.fatorSelic !== 1 ? fmtNum(c.fatorSelic, 8) : '', fmtNum(c.atualizado, 2)]),
        columnStyles: { 0: { halign: 'left' }, 2: { halign: 'center' }, 3: { halign: 'left' } }, foot: rodapeLinha(colsCr.length, 'Total dos créditos atualizados', t.creditos), showFoot: 'lastPage' });
      y = doc.lastAutoTable.finalY + 5;
    }
    if (r.linhas.some((l) => l.mesesManual)) { doc.setFontSize(7.5); doc.setTextColor(...CINZA); doc.text('* Quantidade de meses de juros informada manualmente.', margem, Math.min(y, 200)); }

    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      const w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...CINZA);
      doc.text(`${st.processo.numero} · cálculo de ${fmtData(hojeISO())}`, margem, h - 8);
      doc.text(`Página ${i} de ${n}`, w - margem, h - 8, { align: 'right' });
    }
    doc.addPage = addPageOrig;
    // Dados para retomar o cálculo depois (metadados XMP do PDF, invisíveis na impressão)
    doc.addMetadata(MARCA_PDF + paraBase64(JSON.stringify({ programa: 'atualizacao-debitos', versao: 3, salvoEm: new Date().toISOString(), estado: semPrestacao(st) })) + ':FIM', 'http://atualizacao-debitos.local/');
    baixar(doc.output('blob'), nomeArquivo(st, 'pdf'));
  }
  const MARCA_PDF = 'ILMATDEB:v3:';
  const paraBase64 = (s) => btoa(unescape(encodeURIComponent(s)));
  const deBase64 = (s) => decodeURIComponent(escape(atob(s)));

  // ======================= ABRIR CÁLCULO EM PDF =======================
  // PDF gerado por esta versão: os dados voltam por inteiro. PDF anterior (sem os dados gravados):
  // lê o texto da memória de cálculo e recupera partes, débitos e créditos; os critérios são escolhidos de novo.
  async function lerPdfCalculo(file) {
    const buf = await file.arrayBuffer();
    const bruto = new TextDecoder('latin1').decode(new Uint8Array(buf));
    const m = bruto.match(/ILMATDEB:v\d+:([A-Za-z0-9+/=]+):FIM/);
    if (m) {
      const obj = JSON.parse(deBase64(m[1]));
      return { tipo: 'programa', origem: 'pdf', estado: obj.estado, detalhes: [] };
    }
    return lerPdfSemDados(new File([buf], file.name, { type: 'application/pdf' }));
  }
  async function lerPdfSemDados(file) {
    const linhas = await lerTextoPdf(file);
    const st = Motor.novoEstado();
    const det = [];
    const txt = (l) => l.texto.replace(/\s+/g, ' ').trim();
    const tudo = linhas.map(txt).join('\n');
    if (!/memória de cálculo|demonstrativo de atualização/i.test(tudo)) throw new Error('este PDF não parece ser um cálculo de atualização de débito. Para demonstrativo de cobrança, use “Ler demonstrativo” na seção 2.');
    // dados da página 1
    const campo = (rx) => { const l = linhas.find((x) => x.pagina === 1 && rx.test(txt(x))); return l ? txt(l).replace(rx, '').trim() : ''; };
    const separaDoc = (s) => { const d = s.match(/\s*\(([\d./-]{11,18})\)\s*$/); return d ? [s.slice(0, d.index).trim(), d[1]] : [s, '']; };
    [st.processo.autor, st.processo.cpfAutor] = separaDoc(campo(/^Autor\s+/));
    [st.processo.reu, st.processo.cpfReu] = separaDoc(campo(/^Réu\s+/));
    st.processo.numero = campo(/^Processo \/ protocolo\s+/);
    const cli = campo(/^Nosso cliente\s+/);
    st.processo.cliente = /\(autor\)\s*$/.test(cli) ? 'autor' : /\(réu\)\s*$/.test(cli) ? 'reu' : '';
    const dPag = campo(/^Data do pagamento\s+/), dAtu = campo(/^Atualizado até\s+/);
    if (dPag) { st.processo.tipoData = 'pagamento'; st.processo.dataFinal = lerDataTexto(dPag); st.processo.dataConfirmada = !!st.processo.dataFinal; }
    else if (dAtu) { st.processo.tipoData = 'atualizacao'; st.processo.dataFinal = lerDataTexto(dAtu); }
    // critérios: só o que o relatório diz com segurança; o resto fica em branco para escolha expressa
    if (/Atualização pela Selic/.test(tudo)) { st.modo = 'selic'; det.push('Critério: Selic desde o vencimento.'); }
    else if (/Correção monetária/.test(tudo)) {
      st.modo = 'correcao';
      const idx = Object.entries(NOMES_INDICE).find(([k, n]) => !['NENHUM', 'SELIC'].includes(k) && new RegExp(`(^|\\n)Correção monetária\\s+${n.replace('-', '\\-')}\\b`).test(tudo));
      if (idx) st.correcao.indice = idx[0];
      det.push(`Critério: correção monetária e juros${idx ? `, pelo ${idx[1]}` : ''}.`);
      const j = tudo.match(/Juros de mora\s+([\d.,]+)% ao mês/);
      if (j) { st.juros.taxa = Number(j[1].replace(/\./g, '').replace(',', '.')); det.push(`Juros de ${j[1]}% ao mês.`); }
      const s = tudo.match(/\nSelic\s+Taxa Selic[^\n]*?de (\d{2}\/\d{2}\/\d{4}) até/);
      if (s) { st.selic.ativo = true; st.selic.inicio = lerDataTexto(s[1]); det.push(`Selic a partir de ${s[1]}.`); }
    }
    const mm = tudo.match(/\nMulta (moratória|compensatória) de ([\d.,]+)%/);
    if (mm) { Object.assign(st.multa, { ativo: true, natureza: mm[1], perc: Number(mm[2].replace(',', '.')) }); det.push(`Multa ${mm[1]} de ${mm[2]}% (escolha a base de cálculo).`); }
    const hh = tudo.match(/\nHonorários de sucumbência de ([\d.,]+)%( sobre o valor atualizado da causa)?/);
    if (hh) { Object.assign(st.honorarios, { ativo: true, perc: Number(hh[1].replace(',', '.')), base: hh[2] ? 'causa' : 'condenacao' }); det.push(hh[2] ? `Honorários de ${hh[1]}% sobre o valor atualizado da causa: informe o valor da causa e as datas.` : `Honorários de sucumbência de ${hh[1]}% sobre a condenação.`); }
    if (/\nMulta de 10% \(art\. 523/.test(tudo)) { st.art523.multa = true; det.push('Multa de 10% do art. 523 do CPC.'); }
    if (/\nHonorários de 10% \(art\. 523/.test(tudo)) { st.art523.honorarios = true; det.push('Honorários de 10% do art. 523 do CPC.'); }
    // memória (páginas 2 em diante): 1º valor da linha = valor originário; 1ª data = vencimento
    const IGNORAR = /×|\bfinal \(|atualizado até|pagamento em|valor da causa|honorários|juros de mora|selic de|correção do|^total|^subtotal|^saldo|página \d/i;
    const memoria = linhas.filter((l) => l.pagina >= 2 && !IGNORAR.test(txt(l)));
    const cand = extrairLancamentos(memoria, { colValor: 0, colData: 0, refPadrao: '' }).filter((c) => c.ok);
    const CREDITO = /penhora|dep[oó]sito|bloqueio|pagamento|abatimento|cr[eé]dito/i;
    for (const c of cand) {
      if (CREDITO.test(c.ref)) {
        const crit = /Mesmo dos débitos/i.test(c.texto) ? 'debitos' : /\bSelic\b/.test(c.texto) ? 'SELIC' : (Object.entries(NOMES_INDICE).find(([k, n]) => k !== 'SELIC' && c.texto.includes(n)) || ['debitos'])[0];
        st.creditos.push({ id: `c${st.creditos.length}`, descricao: c.ref.replace(/\s*(Mesmo dos débitos|Selic|Sem correção|INPC|IPCA|IGP-M|INCC-DI|INCC-M)\b.*$/i, '').trim(), valor: c.valor, data: c.venc, criterio: crit, juros: { ativo: false, taxa: 1, inicio: '', confirmado: false } });
      } else {
        // com juros, a memória traz a coluna "Meses" logo depois do índice: o número sobra no fim da referência
        const ref = st.juros.taxa > 0 && !Motor.ehCustas(c.ref) ? c.ref.replace(/\s+\d{1,4}\*?$/, '') : c.ref;
        st.debitos.push({ id: `d${st.debitos.length}`, ref: ref || 'Parcela', valor: c.valor, venc: c.venc, mesesManual: null });
      }
    }
    if (!st.debitos.length) throw new Error('não encontrei as linhas da memória de cálculo neste PDF.');
    det.push('PDF sem os dados gravados (gerado antes desta versão): débitos e créditos foram lidos do texto da memória de cálculo. Confira a tabela de débitos e escolha os critérios em branco.');
    return { tipo: 'pdf', origem: 'pdf', estado: st, detalhes: det };
  }
  async function lerCalculo(file) {
    return /\.pdf$/i.test(file.name) || file.type === 'application/pdf' ? lerPdfCalculo(file) : lerExcel(file);
  }
  function nomeCriterio(c) { return c === 'debitos' ? 'Mesmo dos débitos' : c === 'SELIC' ? 'Selic' : c === 'NENHUM' ? 'Sem correção' : (NOMES_INDICE[c] || c); }

  // ======================= EXCEL (uma aba: resumo, critérios, memória) =======================
  // prest (opcional): resultado da prestação de contas; acrescenta a segunda folha e guarda os dados dela no arquivo
  async function gerarExcel(st, r, base, prest) {
    await carregar(LIBS.exceljs);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Atualização de Débitos · ILM Advogados'; wb.created = new Date();
    const MOEDA = '"R$" #,##0.00', DATA = 'dd/mm/yyyy', IDX = '#,##0.00##', FATOR = '0.00000000';
    const VERDE = 'FF0D2A25', FUNDO = 'FFEDF2EF', ZEBRA = 'FFF3F5F4', CINZA_T = 'FFE4EAE6';
    const t = r.totais;
    const dt = (s) => (s ? new Date(s + 'T00:00:00Z') : null);
    const pintar = (row, cor, n = 12) => { for (let i = 1; i <= n; i++) row.getCell(i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: cor } }; };
    const negrito = (row) => { for (let i = 1; i <= 12; i++) row.getCell(i).font = { ...(row.getCell(i).font || {}), bold: true }; };
    const cabecalho = (row, valores) => { row.values = valores; for (let i = 1; i <= 12; i++) { const c = row.getCell(i); c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERDE } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; } };
    const ws = wb.addWorksheet('Atualização', { pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    [34, 15, 12, 11, 16, 8, 16, 16, 14, 18, 11, 13].forEach((w, i) => { ws.getColumn(i + 1).width = w; });

    // ---- Planejamento das linhas (para as fórmulas do resumo apontarem para a memória) ----
    const res = linhasResumo(st, r);
    const crit = Motor.criteriosTabela(st, base);
    const R_DADOS = 4, nDados = 6;
    const R_FINAL = R_DADOS + nDados + 1;               // valor final em destaque
    const R_RES = R_FINAL + 3;                          // título do resumo
    const R_CRIT = R_RES + 1 + res.length + 1 + 2;      // título dos critérios
    const R_MEM = R_CRIT + 2 + crit.length + 2;         // título da memória
    let lin = R_MEM + 3;                                // primeira linha de dados da memória (após título, cabeçalho de texto e cabeçalho de colunas)

    // ---- Memória de cálculo ----
    ws.getCell(`A${R_MEM}`).value = 'MEMÓRIA DE CÁLCULO'; ws.getCell(`A${R_MEM}`).font = { bold: true, size: 12, color: { argb: VERDE } };
    ws.mergeCells(`A${R_MEM + 1}:L${R_MEM + 1}`); ws.getCell(`A${R_MEM + 1}`).value = cabecalhoMemoria(st, r); ws.getCell(`A${R_MEM + 1}`).font = { italic: true, color: { argb: 'FF5A6473' } };
    const taxa = st.juros.taxa || 0, perc = st.multa.perc;
    cabecalho(ws.getRow(R_MEM + 2), ['Referência', 'Valor', 'Vencimento', 'Índice', 'Valor corrigido', 'Meses', `Juros de ${fmtNum(taxa)}% a.m.`, 'Com Selic', `Multa de ${fmtNum(perc)}%`, 'Subtotal', 'Índice final', 'Fator Selic']);
    ws.getRow(R_MEM + 2).height = 30;
    const fmtLinha = (row) => { row.getCell(2).numFmt = MOEDA; row.getCell(3).numFmt = DATA; row.getCell(4).numFmt = IDX; [5, 7, 8, 9, 10].forEach((k) => { row.getCell(k).numFmt = MOEDA; }); row.getCell(11).numFmt = IDX; row.getCell(12).numFmt = FATOR; };
    let zebra = 0;
    const linhaDe = {};
    const escreverLinha = (l) => {
      const R = lin++, row = ws.getRow(R); linhaDe[l.id] = R;
      row.getCell(1).value = l.ref; row.getCell(2).value = l.valor; row.getCell(3).value = dt(l.venc);
      if (l.idxIni) { row.getCell(4).value = l.idxIni; row.getCell(11).value = l.idxFim; row.getCell(5).value = { formula: `B${R}/D${R}*K${R}`, result: l.corrigido }; }
      else row.getCell(5).value = { formula: `B${R}`, result: l.corrigido };
      if (!l.custas && l.meses) { row.getCell(6).value = l.meses; row.getCell(7).value = { formula: `E${R}*F${R}*${taxa}/100`, result: l.juros }; }
      else row.getCell(7).value = 0;
      row.getCell(12).value = l.fatorSelic;
      row.getCell(8).value = { formula: `(E${R}+G${R})*L${R}`, result: l.atualizado };
      if (!l.custas && st.multa.ativo) row.getCell(9).value = { formula: st.modo === 'selic' || st.multa.base === 'atualizado' ? `H${R}*${perc}/100` : st.multa.base === 'corrigido' ? `E${R}*${perc}/100` : `(E${R}+G${R})*${perc}/100`, result: l.multa };
      else row.getCell(9).value = 0;
      row.getCell(10).value = { formula: `H${R}+I${R}`, result: l.subtotal };
      fmtLinha(row); if (zebra++ % 2) pintar(row, ZEBRA);
      return R;
    };
    const linhaTotal = (rotulo, formula, valor, destaque) => {
      const R = lin++, row = ws.getRow(R);
      row.getCell(1).value = rotulo; row.getCell(10).value = { formula, result: valor }; row.getCell(10).numFmt = MOEDA;
      negrito(row); pintar(row, destaque ? FUNDO : CINZA_T); return R;
    };
    let rSubDeb = null, rCustas = null, iniDeb = null;
    if (r.principais.length) { iniDeb = lin; zebra = 0; r.principais.forEach(escreverLinha); rSubDeb = linhaTotal('Subtotal dos débitos', `SUM(J${iniDeb}:J${lin - 1})`, t.principal); }
    if (r.custas.length) { const a = lin; zebra = 0; r.custas.forEach(escreverLinha); rCustas = linhaTotal('Total das custas processuais', `SUM(J${a}:J${lin - 1})`, t.custas); }
    const refDeb = rSubDeb ? `J${rSubDeb}` : '0', refCus = rCustas ? `J${rCustas}` : '0';
    let rHon = null;
    if (st.honorarios.ativo && r.honCausa) {
      // etapas dos honorários sobre o valor da causa: cada linha parte do valor da anterior (coluna J)
      lin++;
      cabecalho(ws.getRow(lin++), ['Honorários sobre o valor atualizado da causa', '', '', 'Fator', '', 'Meses', 'Juros', '', '', 'Valor', '', '']);
      let ant = null; zebra = 0;
      r.honCausa.etapas.forEach((e, i) => {
        const R = lin++, row = ws.getRow(R);
        ws.mergeCells(`A${R}:C${R}`); row.getCell(1).value = e.rot; row.getCell(1).alignment = { wrapText: true, vertical: 'top' };
        ws.mergeCells(`K${R}:L${R}`); row.getCell(11).value = e.calc; row.getCell(11).font = { size: 9, color: { argb: 'FF5A6473' } }; row.getCell(11).alignment = { wrapText: true, vertical: 'top' };
        let f;
        if (i === 0) f = null;
        else if (e.perc !== undefined) f = `J${ant}*${e.perc}/100`;
        else if (e.juros !== undefined) { row.getCell(6).value = e.meses; row.getCell(7).value = { formula: `J${ant}*F${R}*${st.juros.taxa}/100`, result: e.juros }; row.getCell(7).numFmt = MOEDA; f = `J${ant}+G${R}`; }
        else { row.getCell(4).value = e.fator; row.getCell(4).numFmt = e.selic ? FATOR : '0.0000000'; f = `J${ant}*D${R}`; }
        row.getCell(10).value = f ? { formula: f, result: e.valor } : e.valor; row.getCell(10).numFmt = MOEDA;
        ws.getRow(R).height = 28;
        if (zebra++ % 2) pintar(row, ZEBRA);
        ant = R;
      });
      rHon = linhaTotal(`Honorários de sucumbência (${fmtNum(st.honorarios.perc)}% sobre o valor atualizado da causa)`, `J${ant}`, t.honorarios);
    } else if (st.honorarios.ativo) rHon = linhaTotal(`Honorários de sucumbência (${fmtNum(st.honorarios.perc)}%)`, `(${refDeb}${st.honorarios.incluirCustas ? `+${refCus}` : ''})*${st.honorarios.perc}/100`, t.honorarios);
    const rSub = linhaTotal('Subtotal', `${refDeb}+${refCus}${rHon ? `+J${rHon}` : ''}`, t.subtotal);
    const r523h = st.art523.honorarios ? linhaTotal('Honorários de 10% (art. 523 do CPC)', `J${rSub}*10%`, t.hon523) : null;
    const r523m = st.art523.multa ? linhaTotal('Multa de 10% (art. 523 do CPC)', `J${rSub}*10%`, t.multa523) : null;
    const rTot = linhaTotal('Total do débito atualizado', `J${rSub}${r523h ? `+J${r523h}` : ''}${r523m ? `+J${r523m}` : ''}`, t.totalDebito, true);
    let rSaldo = rTot;
    const credRows = [];
    if (r.creditos.length) {
      lin++;
      cabecalho(ws.getRow(lin++), ['Créditos (depósitos e penhoras)', 'Valor', 'Data', 'Índice', 'Valor corrigido', 'Meses', 'Juros', 'Atualizado', 'Critério', 'A abater', 'Índice final', 'Fator Selic']);
      zebra = 0;
      r.creditos.forEach((c) => {
        const R = lin++, row = ws.getRow(R);
        const taxaC = st.creditos.find((x) => x.id === c.id)?.juros.taxa || 0;
        row.getCell(1).value = c.descricao; row.getCell(2).value = c.valor; row.getCell(3).value = dt(c.data);
        if (c.idxIni) { row.getCell(4).value = c.idxIni; row.getCell(11).value = c.idxFim; row.getCell(5).value = { formula: `B${R}/D${R}*K${R}`, result: c.corrigido }; }
        else row.getCell(5).value = { formula: `B${R}`, result: c.corrigido };
        row.getCell(6).value = c.meses || 0;
        row.getCell(7).value = c.juros ? { formula: `E${R}*F${R}*${taxaC}/100`, result: c.juros } : 0;
        row.getCell(12).value = c.fatorSelic;
        row.getCell(8).value = { formula: `(E${R}+G${R})*L${R}`, result: c.atualizado };
        row.getCell(9).value = nomeCriterio(c.criterio);
        row.getCell(10).value = { formula: `-H${R}`, result: -c.atualizado };
        fmtLinha(row); if (zebra++ % 2) pintar(row, ZEBRA); credRows.push(R);
      });
      rSaldo = linhaTotal('Saldo remanescente', `J${rTot}+SUM(J${credRows[0]}:J${credRows[credRows.length - 1]})`, t.saldo, true);
    }
    if (r.linhas.some((l) => l.mesesManual)) { lin++; ws.getRow(lin).getCell(1).value = 'Meses de juros informados manualmente em uma ou mais linhas.'; ws.getRow(lin).getCell(1).font = { italic: true, color: { argb: 'FF5A6473' } }; }

    // ---- Topo: dados ----
    if (window.MARCA && window.MARCA.completo) { const M = window.MARCA, lw = 170; ws.addImage(wb.addImage({ base64: M.completo, extension: 'png' }), { tl: { col: 9.15, row: 0.15 }, ext: { width: lw, height: Math.round(lw * M.completoAlt / M.completoLarg) }, editAs: 'oneCell' }); }
    ws.getCell('A2').value = 'Demonstrativo de atualização de débito'; ws.getCell('A2').font = { bold: true, size: 14, color: { argb: VERDE } };
    const dados = [['Autor', comDoc(st.processo.autor, st.processo.cpfAutor)], ['Réu', comDoc(st.processo.reu, st.processo.cpfReu)], ['Nosso cliente', nomeCliente(st)], ['Processo / protocolo', st.processo.numero],
      [st.processo.tipoData === 'pagamento' ? 'Data do pagamento' : 'Atualizado até', dt(st.processo.dataFinal)], ['Data do cálculo', dt(hojeISO())]];
    dados.forEach(([a, b], i) => { const R = R_DADOS + i; ws.getCell(`A${R}`).value = a; ws.getCell(`A${R}`).font = { color: { argb: 'FF5A6473' } }; ws.mergeCells(`B${R}:H${R}`); ws.getCell(`B${R}`).value = b; if (b instanceof Date) { ws.getCell(`B${R}`).numFmt = DATA; ws.getCell(`B${R}`).alignment = { horizontal: 'left' }; } });

    // ---- Valor final em destaque ----
    const M = (cel) => cel;
    ws.mergeCells(`A${R_FINAL}:H${R_FINAL + 1}`);
    ws.getCell(`A${R_FINAL}`).value = `${rotuloFinal(r)} ${st.processo.tipoData === 'pagamento' ? 'PARA PAGAMENTO EM' : 'ATÉ'} ${fmtData(st.processo.dataFinal)}`;
    ws.getCell(`A${R_FINAL}`).font = { bold: true, size: 13, color: { argb: VERDE } }; ws.getCell(`A${R_FINAL}`).alignment = { vertical: 'middle' };
    ws.mergeCells(`I${R_FINAL}:L${R_FINAL + 1}`);
    ws.getCell(`I${R_FINAL}`).value = { formula: M(`J${rSaldo}`), result: t.saldo };
    ws.getCell(`I${R_FINAL}`).numFmt = MOEDA; ws.getCell(`I${R_FINAL}`).font = { bold: true, size: 16, color: { argb: VERDE } }; ws.getCell(`I${R_FINAL}`).alignment = { horizontal: 'right', vertical: 'middle' };
    for (const R of [R_FINAL, R_FINAL + 1]) { pintar(ws.getRow(R), FUNDO); }

    // ---- Resumo ----
    ws.getCell(`A${R_RES}`).value = 'RESUMO DO CÁLCULO'; ws.getCell(`A${R_RES}`).font = { bold: true, size: 12, color: { argb: VERDE } };
    const somaMulta = rSubDeb ? `SUM(I${iniDeb}:I${rSubDeb - 1})` : '0';
    res.forEach(([rot, v, est], i) => {
      const R = R_RES + 1 + i;
      let f = null;
      if (rot === 'Débitos atualizados') f = rSubDeb ? `J${rSubDeb}-${somaMulta}` : null;
      else if (rot.startsWith('Multa ') && !rot.includes('523')) f = somaMulta;
      else if (rot.startsWith('Custas')) f = `J${rCustas}`;
      else if (rot.startsWith('Honorários de sucumbência')) f = `J${rHon}`;
      else if (rot === 'Subtotal') f = `J${rSub}`;
      else if (rot.startsWith('Multa de 10%')) f = `J${r523m}`;
      else if (rot.startsWith('Honorários de 10%')) f = `J${r523h}`;
      else if (rot.startsWith('Total do débito')) f = `J${rTot}`;
      else if (rot.startsWith('(-) Créditos')) f = `SUM(J${credRows[0]}:J${credRows[credRows.length - 1]})`;
      ws.mergeCells(`A${R}:I${R}`); ws.getCell(`A${R}`).value = rot;
      ws.getCell(`J${R}`).value = f ? { formula: f, result: v } : v; ws.getCell(`J${R}`).numFmt = MOEDA;
      const row = ws.getRow(R);
      if (est) { negrito(row); pintar(row, est === 'tot' ? FUNDO : CINZA_T, 10); } else if (i % 2) pintar(row, ZEBRA, 10);
    });
    const rFimRes = R_RES + 1 + res.length;
    ws.mergeCells(`A${rFimRes}:I${rFimRes}`); ws.getCell(`A${rFimRes}`).value = r.creditos.length ? 'Saldo remanescente' : 'Valor total atualizado';
    ws.getCell(`J${rFimRes}`).value = { formula: `J${rSaldo}`, result: t.saldo }; ws.getCell(`J${rFimRes}`).numFmt = MOEDA;
    negrito(ws.getRow(rFimRes)); pintar(ws.getRow(rFimRes), FUNDO, 10); ws.getCell(`J${rFimRes}`).font = { bold: true, size: 12, color: { argb: VERDE } };

    // ---- Critérios ----
    ws.getCell(`A${R_CRIT}`).value = 'CRITÉRIOS UTILIZADOS'; ws.getCell(`A${R_CRIT}`).font = { bold: true, size: 12, color: { argb: VERDE } };
    const hc = ws.getRow(R_CRIT + 1);
    [['A', 'B', 'Critério'], ['C', 'E', 'Índice ou taxa'], ['F', 'I', 'Período de aplicação'], ['J', 'L', 'Observação']].forEach(([a, b, tx]) => { ws.mergeCells(`${a}${hc.number}:${b}${hc.number}`); ws.getCell(`${a}${hc.number}`).value = tx; });
    for (let i = 1; i <= 12; i++) { const c = hc.getCell(i); c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERDE } }; }
    crit.forEach((linha, i) => {
      const R = R_CRIT + 2 + i;
      [['A', 'B'], ['C', 'E'], ['F', 'I'], ['J', 'L']].forEach(([a, b], k) => { ws.mergeCells(`${a}${R}:${b}${R}`); const c = ws.getCell(`${a}${R}`); c.value = linha[k]; c.alignment = { wrapText: true, vertical: 'top' }; if (k === 0) c.font = { bold: true }; });
      ws.getRow(R).height = Math.max(16, Math.ceil(Math.max(linha[3].length / 50, linha[2].length / 50, linha[1].length / 36, linha[0].length / 40)) * 14);
      if (i % 2) pintar(ws.getRow(R), ZEBRA);
    });

    if (prest) { const J = (x) => (x ? `J${x}` : null); window.Prestacao.folhaExcel(wb, st, r, prest, { deb: linhaDe, principal: J(rSubDeb), custas: J(rCustas), honorarios: J(rHon), multa523: J(r523m), hon523: J(r523h), total: J(rTot) }); }

    // ---- Dados para retomar o cálculo depois (folha oculta, não aparece para o usuário) ----
    const wsD = wb.addWorksheet('_dados', { state: 'veryHidden' });
    const json = JSON.stringify({ programa: 'atualizacao-debitos', versao: 3, salvoEm: new Date().toISOString(), estado: prest ? st : semPrestacao(st) });
    wsD.getCell('A1').value = 'atualizacao-debitos';
    for (let i = 0, R = 2; i < json.length; i += 30000, R++) wsD.getCell(`A${R}`).value = json.slice(i, i + 30000);

    const buf = await wb.xlsx.writeBuffer();
    baixar(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), prest ? window.Prestacao.nomeArquivo(st, 'planilha', 'xlsx') : nomeArquivo(st, 'xlsx'));
  }

  // ======================= LER EXCEL =======================
  function valorCelula(c) {
    let v = c.value;
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('result' in v) v = v.result;
      else if (v.richText) v = v.richText.map((x) => x.text).join('');
      else if ('text' in v) v = v.text;
      else if (v.error) v = null;
    }
    return v;
  }
  const isoDeDate = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  function lerDataTexto(s) {
    const m = String(s).match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
    if (!m) return '';
    let y = +m[3]; if (y < 100) y += y < 50 ? 2000 : 1900;
    return `${y}-${String(+m[2]).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`;
  }

  async function lerExcel(file) {
    await carregar(LIBS.exceljs);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const wsD = wb.getWorksheet('_dados');
    if (wsD && wsD.getCell('A1').value === 'atualizacao-debitos') {
      let s = ''; for (let R = 2; ; R++) { const v = wsD.getCell(`A${R}`).value; if (!v) break; s += v; }
      const obj = JSON.parse(s);
      return { tipo: 'programa', estado: obj.estado, detalhes: [] };
    }
    return lerPlanilhaModelo(wb.worksheets[0]);
  }

  // Planilha no desenho da planilha-modelo do escritório (Referência · Valor · Data · Índice · ...)
  function lerPlanilhaModelo(ws) {
    const st = Motor.novoEstado();
    // critérios da planilha-modelo (o usuário confere na tela antes de gerar)
    st.modo = 'correcao'; st.juros.taxa = 0; st.selic.ativo = false;
    Object.assign(st.correcao, { convencao: 'escritorio', inicio: 'vencimento', fim: 'final' });
    Object.assign(st.juros, { inicio: 'vencimento', contagem: 'meses' });
    st.selic.custas = 'selic';
    Object.assign(st.multa, { natureza: 'moratória', perc: 10, base: 'antesSelic' });
    const det = [];
    let cab = null;
    const cols = {};
    ws.eachRow({ includeEmpty: false }, (row, R) => {
      if (cab) return;
      const textos = {}; row.eachCell((c, k) => { textos[k] = norm(valorCelula(c)); });
      const kRef = Object.keys(textos).find((k) => textos[k] === 'referencia');
      const kVal = Object.keys(textos).find((k) => textos[k] === 'valor');
      if (kRef && kVal) {
        cab = R; cols.ref = +kRef; cols.valor = +kVal;
        for (const [k, t] of Object.entries(textos)) {
          if (t === 'data' || t === 'vencimento') cols.data = +k;
          else if (t === 'meses') cols.meses = +k;
          else if (/^indice/.test(t)) cols.indice = +k;
          else if (/^juros/.test(t)) { cols.juros = +k; const m = t.match(/(\d+(?:[.,]\d+)?)\s*%/); if (m) { st.juros.taxa = +m[1].replace(',', '.'); det.push(`Juros de ${fmtNum(st.juros.taxa)}% ao mês`); } }
          else if (/^selic/.test(t)) { cols.selic = +k; st.selic.ativo = true; st.selic.inicio = '2024-09-01'; det.push('Selic a partir de setembro de 2024 (coluna “SELIC”). As planilhas antigas contavam a Selic desde 30/08/2024; o programa usa 01/09/2024. Para reproduzir a planilha antiga, altere “Selic a partir de” para 30/08/2024.'); }
          else if (/^multa/.test(t)) { cols.multa = +k; const m = t.match(/(\d+(?:[.,]\d+)?)\s*%/); st.multa.ativo = true; if (m) st.multa.perc = +m[1].replace(',', '.'); }
        }
      }
    });
    if (!cab) throw new Error('não encontrei o cabeçalho “Referência / Valor / Data”. Esta planilha não está no formato da planilha-modelo.');

    for (let R = 1; R < cab; R++) {
      const row = ws.getRow(R);
      const a = norm(valorCelula(row.getCell(1))), b = valorCelula(row.getCell(2));
      if (/processo|protocolo/.test(a) && b && !/^x+$/i.test(String(b).trim())) st.processo.numero = String(b).trim();
      if (/cnpj|cpf/.test(a) && b && !/^x+$/i.test(String(b).trim())) det.push(`CPF/CNPJ na planilha: ${String(b).trim()} (informe na parte correspondente)`);
      if (a === 'data' && b) { st.processo.dataFinal = b instanceof Date ? isoDeDate(b) : lerDataTexto(b); st.processo.tipoData = 'atualizacao'; }
      const idx = a.match(/\b(inpc|ipca|igp-?m|incc)\b/);
      if (idx) { const id = { inpc: 'INPC', ipca: 'IPCA', igpm: 'IGPM', 'igp-m': 'IGPM', incc: 'INCCDI' }[idx[1]]; st.correcao.indice = id; det.push(`Correção pelo ${NOMES_INDICE[id]} (${String(valorCelula(row.getCell(1))).trim()})`); }
    }
    if (st.processo.dataFinal) det.push(`Data da planilha: ${fmtData(st.processo.dataFinal)}. Ao abrir, o programa propõe atualizar até hoje e pede confirmação.`);
    if (st.multa.ativo) det.push(`Multa de ${fmtNum(st.multa.perc)}% sobre as parcelas`);

    let votosMultaSelic = 0, votosMultaAntes = 0;
    const letra = (k) => String.fromCharCode(64 + k);
    ws.eachRow({ includeEmpty: false }, (row, R) => {
      if (R <= cab) return;
      const ref = valorCelula(row.getCell(cols.ref));
      const valor = valorCelula(row.getCell(cols.valor));
      const dv = cols.data ? valorCelula(row.getCell(cols.data)) : null;
      const data = dv instanceof Date ? isoDeDate(dv) : (typeof dv === 'string' ? lerDataTexto(dv) : '');
      const nref = norm(ref);
      if (typeof ref === 'string' && typeof valor === 'number' && data) {
        if (/penhora|deposito|bloqueio|pagamento|abatimento/.test(nref)) {
          st.creditos.push({ id: `c${R}`, descricao: String(ref).trim(), valor, data, criterio: 'debitos', juros: { ativo: false, taxa: 1, inicio: '', confirmado: false } });
        } else {
          const m = cols.meses ? valorCelula(row.getCell(cols.meses)) : null;
          st.debitos.push({ id: `d${R}`, ref: String(ref).trim(), valor, venc: data, mesesManual: typeof m === 'number' ? m : null });
          if (cols.multa && cols.selic) {
            const f = row.getCell(cols.multa).formula || '';
            if (f) { if (f.includes(`${letra(cols.selic)}${R}`)) votosMultaSelic++; else votosMultaAntes++; }
          }
        }
        return;
      }
      if (typeof ref === 'string') {
        const pct = nref.match(/(\d+(?:[.,]\d+)?)\s*%/);
        if (/honorario/.test(nref) && /523/.test(nref)) st.art523.honorarios = true;
        else if (/multa/.test(nref) && /523/.test(nref)) st.art523.multa = true;
        else if (/honorario/.test(nref) && pct) { st.honorarios.ativo = true; st.honorarios.base = 'condenacao'; st.honorarios.perc = +pct[1].replace(',', '.'); }
      }
    });
    if (votosMultaSelic > votosMultaAntes) st.multa.base = 'atualizado';
    if (st.multa.ativo && votosMultaSelic && votosMultaAntes) det.push(`Atenção: a multa usa bases diferentes na planilha (${votosMultaAntes} linha(s) antes da Selic, ${votosMultaSelic} com a Selic). O programa usa uma só base para todas: ${st.multa.base === 'atualizado' ? 'com a Selic' : 'antes da Selic'}.`);
    if (st.honorarios.ativo) det.push(`Honorários de sucumbência de ${fmtNum(st.honorarios.perc)}%`);
    if (st.art523.multa) det.push('Multa de 10% do art. 523 do CPC');
    if (st.art523.honorarios) det.push('Honorários de 10% do art. 523 do CPC');
    if (st.creditos.length) det.push(`${st.creditos.length} crédito(s) a abater, com o mesmo critério dos débitos`);
    det.push('Autor, réu e cliente não constam da planilha-modelo: preencha na tela.');
    return { tipo: 'legado', estado: st, detalhes: det, temMeses: st.debitos.some((d) => d.mesesManual !== null) };
  }

  // ======================= LER PDF (no computador) =======================
  // Devolve as linhas do PDF com a posição horizontal de cada pedaço de texto, para achar a coluna do valor original.
  async function lerTextoPdf(file) {
    await carregar(LIBS.pdfjs);
    const pdfjs = window.pdfjsLib;
    pdfjs.GlobalWorkerOptions.workerSrc = LIBS.pdfjsWorker;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const linhas = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const vp = page.getViewport({ scale: 1 });   // coordenadas da página como ela aparece (trata páginas giradas)
      const grupos = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const tx = pdfjs.Util.transform(vp.transform, it.transform);
        const x = tx[4], y = tx[5];
        let g = grupos.find((gr) => Math.abs(gr.y - y) < 3);
        if (!g) { g = { y, itens: [] }; grupos.push(g); }
        // relatórios que simulam negrito escrevem o mesmo texto duas vezes no mesmo lugar
        if (g.itens.some((q) => q.s === it.str && Math.abs(q.x - x) < 2)) continue;
        g.itens.push({ x, w: it.width || 0, s: it.str });
      }
      grupos.sort((a, b) => a.y - b.y);
      for (const g of grupos) {
        g.itens.sort((a, b) => a.x - b.x);
        let s = '', fim = null;
        const pos = [];
        for (const it of g.itens) { if (fim !== null) s += it.x - fim > 1.5 ? '   ' : ''; pos.push({ ini: s.length, fim: s.length + it.s.length, x: it.x, w: it.w }); s += it.s; fim = it.x + it.w; }
        linhas.push({ texto: s.replace(/\s+$/, ''), pos, pagina: p });
      }
    }
    return linhas;
  }
  // centro horizontal (no PDF) do trecho [i, j) da linha
  function centroX(linha, i, j) {
    if (!linha.pos) return null;
    const p = linha.pos.find((q) => i >= q.ini && i < q.fim) || linha.pos.find((q) => j > q.ini && j <= q.fim);
    if (!p) return null;
    const len = p.fim - p.ini || 1;
    return p.x + p.w * (((i + j) / 2 - p.ini) / len);
  }

  const RX_DATA = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g;
  const RX_VENC = /venc(?:imento|to|\.)?\s*:?\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})/i;
  const RX_COMP = /\b(\d{1,2})\/(\d{4})\b/g;
  const RX_MES = /\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\.?\s*[/ -]\s*(\d{4}|\d{2})\b/gi;
  const RX_VALOR = /(?:R\$\s*)?-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}(?!\d)/g;
  const RX_COL_ORIGINAL = /(vl\.?|valor)\s*(principal|original|origin[aá]rio|nominal|de face|do t[ií]tulo|da parcela)|\bprincipal\b|\boriginal\b|\bnominal\b/i;
  const RX_TOTALIZADOR = /\b(total|totais|subtotal|saldo|acordo|resumo)\b|parcela\(s\)|inadimp/i;  // linhas a conferir: vêm desmarcadas
  const isoD = (d, m, y) => { let yy = +y; if (String(y).length === 2) yy += yy < 50 ? 2000 : 1900; const mm = +m, dd = +d; return mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31 ? `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}` : ''; };

  function extrairLancamentos(linhas, opt) {
    const L = linhas.map((l) => (typeof l === 'string' ? { texto: l } : l));
    // Coluna do valor original: posição do título "valor principal / original / nominal" no cabeçalho
    // mais recente (cada página pode ter o próprio cabeçalho, em posição diferente)
    let xOriginal = null;
    const out = [];
    for (const l of L) {
      const texto = String(l.texto || '').replace(/\t/g, '   '); // sem trim: as posições precisam bater com l.pos
      if (!texto.trim()) continue;
      if (opt.colValor === 'auto' && l.pos) {
        const m = RX_COL_ORIGINAL.exec(texto);
        const temValor = new RegExp(RX_VALOR.source).test(texto);
        if (m && !temValor) { const x = centroX(l, m.index, m.index + m[0].length); if (x !== null) xOriginal = x; continue; }
      }
      let resto = texto;
      const datas = [];
      const mv = texto.match(RX_VENC);
      if (mv) { const d = isoD(mv[1], mv[2], mv[3]); if (d) datas.push(d); }
      for (const m of texto.matchAll(RX_DATA)) { const d = isoD(m[1], m[2], m[3]); if (d && !datas.includes(d)) datas.push(d); resto = resto.replace(m[0], ' '); }
      if (!datas.length) {
        for (const m of texto.matchAll(RX_COMP)) { const mm = +m[1]; if (mm >= 1 && mm <= 12) { datas.push(`${m[2]}-${String(mm).padStart(2, '0')}-01`); resto = resto.replace(m[0], ' '); } }
        for (const m of texto.matchAll(RX_MES)) {
          const mm = Motor.util.MESES.indexOf(m[1].toLowerCase().slice(0, 3)) + 1; let y = +m[2]; if (m[2].length === 2) y += 2000;
          datas.push(`${y}-${String(mm).padStart(2, '0')}-01`); resto = resto.replace(m[0], ' ');
        }
      }
      const valores = [];
      for (const m of texto.matchAll(RX_VALOR)) valores.push({ v: Number(m[0].replace(/R\$\s*/, '').replace(/\./g, '').replace(',', '.')), x: centroX(l, m.index, m.index + m[0].length) });
      resto = resto.replace(RX_VALOR, ' ').replace(/-?\d[\d.]*,\d+\*?/g, ' ').replace(/\b\d+\*/g, ' ');
      if (!datas.length || !valores.length) continue;
      const pega = (arr, i) => (i < 0 ? arr[arr.length - 1] : arr[Math.min(i, arr.length - 1)]);
      let valor;
      if (opt.colValor === 'auto') {
        if (xOriginal !== null && valores.some((q) => q.x !== null)) valor = valores.filter((q) => q.x !== null).sort((a, b) => Math.abs(a.x - xOriginal) - Math.abs(b.x - xOriginal))[0].v;
        else valor = valores[0].v;
      } else valor = pega(valores, opt.colValor).v;
      const venc = mv ? datas[0] : pega(datas, opt.colData);
      // referência: texto que sobra, sem códigos, CPF/CNPJ e rótulos
      let ref = resto.replace(/R\$/g, ' ')
        .replace(/\d{2,3}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{3}\.\d{3}\.\d{3}-\d{2}/g, ' ')
        .replace(/\b\d{5,}\b/g, ' ')
        .replace(/venc(?:imento|to|\.)?\s*:?/gi, ' ')
        .replace(/[|]/g, ' ')
        .replace(/^\s*\d{1,4}\s*[-–.)]?\s+/, '')
        .replace(/\s{2,}/g, ' ').replace(/^[\s;:,-]+|[\s;:,-]+$/g, '').trim();
      if (opt.refPadrao) ref = opt.refPadrao;
      if (!ref || /^\d+$/.test(ref)) ref = 'Parcela';
      const totalizador = RX_TOTALIZADOR.test(texto);
      out.push({ ref: ref.slice(0, 80), valor: Math.abs(valor), venc, texto: texto.trim(), ok: valor > 0 && !totalizador });
    }
    return out;
  }

  // ======================= LER COM O CLAUDE (API da Anthropic) =======================
  const ESQUEMA_PARCELAS = {
    type: 'object',
    properties: {
      parcelas: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            referencia: { type: 'string', description: 'Descrição curta da parcela (ex.: "Mensalidade competência 12/2025").' },
            valor_original: { type: 'number', description: 'Valor nominal/original/principal da parcela, sem correção, multa ou juros.' },
            vencimento: { type: 'string', description: 'Data de vencimento no formato AAAA-MM-DD; string vazia se o documento não a informar.' },
            competencia: { type: 'string', description: 'Competência no formato MM/AAAA, se houver; senão string vazia.' },
            observacao: { type: 'string', description: 'Qualquer ressalva sobre a leitura desta linha; senão string vazia.' },
          },
          required: ['referencia', 'valor_original', 'vencimento', 'competencia', 'observacao'],
          additionalProperties: false,
        },
      },
      avisos: { type: 'array', items: { type: 'string' }, description: 'Observações gerais sobre o documento (linhas ignoradas, totais que não batem, partes ilegíveis).' },
    },
    required: ['parcelas', 'avisos'],
    additionalProperties: false,
  };
  const INSTRUCOES_CLAUDE = `Você recebe um demonstrativo ou relatório de débito em PDF, usado por um escritório de advocacia para atualizar o débito.
Extraia cada parcela devida, com o valor nominal (original, principal, de face) e a data de vencimento.
Regras:
- O valor nominal é o valor da parcela antes de correção monetária, multa e juros. Quando o documento trouxer também valor atualizado, corrigido, de cobrança ou total, ignore esses e use o nominal. Se a coluna de "valor de cobrança" coincidir com a de principal, use a de principal.
- Não inclua linhas de totais, subtotais, resumos ou consolidados (por exemplo, uma linha de acordo que só resume parcelas listadas em outra parte). Se uma linha de acordo for a única fonte de alguma dívida, inclua-a e explique em "observacao".
- Vencimento em AAAA-MM-DD. Se houver só a competência, deixe "vencimento" vazio e preencha "competencia".
- Não invente valores nem datas. Se algo estiver ilegível ou ambíguo, registre em "avisos" ou em "observacao".
- Mantenha a ordem em que as parcelas aparecem no documento.`;

  async function lerComClaude(file, apiKey) {
    let Anthropic;
    try { ({ default: Anthropic } = await import(LIBS.anthropic)); }
    catch (e) { throw new Error('sem acesso à internet para carregar a biblioteca da Anthropic'); }
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    const b64 = btoa(bin);
    let resp;
    try {
      resp = await client.beta.messages.create({
        model: MODELO_CLAUDE,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: ESQUEMA_PARCELAS } },
        system: INSTRUCOES_CLAUDE,
        messages: [{ role: 'user', content: [
          { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64 } },
          { type: 'text', text: 'Extraia as parcelas deste demonstrativo conforme as regras.' },
        ] }],
      });
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new Error('chave da API inválida. Confira em “Chave do Claude”.');
      if (e instanceof Anthropic.PermissionDeniedError) throw new Error('a chave não tem permissão para este modelo.');
      if (e instanceof Anthropic.RateLimitError) throw new Error('limite de uso da API atingido. Tente de novo em alguns minutos.');
      if (e instanceof Anthropic.APIConnectionError) throw new Error('sem conexão com a API da Anthropic.');
      if (e instanceof Anthropic.APIError) throw new Error(`a API respondeu ${e.status}: ${e.message}`);
      throw e;
    }
    if (resp.stop_reason === 'refusal') throw new Error('a leitura foi recusada pela API.');
    if (resp.stop_reason === 'max_tokens') throw new Error('o documento é longo demais para uma leitura. Divida o PDF e leia por partes.');
    const txt = resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    let dados;
    try { dados = JSON.parse(txt); } catch (e) { throw new Error('a resposta não veio no formato esperado.'); }
    return dados;
  }

  // ======================= ÍNDICES NO BCB =======================
  const SGS = { INPC: 188, IPCA: 433, IGPM: 28655, INCCDI: 192, INCCM: 7456 };
  async function getJson(url) {
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (r.status === 404) return [];
    if (!r.ok) throw new Error(`BCB respondeu ${r.status}`);
    const j = await r.json();
    return Array.isArray(j) ? j : [];
  }
  async function buscarIndicesBCB(raw) {
    const extra = { mensais: {}, selic: [] };
    for (const [id, s] of Object.entries(raw.mensais)) {
      if (!SGS[id]) continue;
      let [y, m] = s.inicio.split('-').map(Number); m += s.valores.length; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12) + 1;
      const dados = await getJson(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${SGS[id]}/dados?formato=json&dataInicial=01/${String(m).padStart(2, '0')}/${y}`);
      let ant = s.valores[s.valores.length - 1];
      extra.mensais[id] = [];
      for (const d of dados) {
        const c = `${d.data.slice(6, 10)}-${d.data.slice(3, 5)}`;
        let v = ant * (1 + Number(d.valor) / 100);
        if (id === 'INPC' || id === 'IPCA') v = Math.round(v * 100) / 100; // o IBGE publica o número-índice com 2 casas
        extra.mensais[id].push([c, v]); ant = v;
      }
    }
    const ult = String(raw.selic.dias[raw.selic.dias.length - 1][0]);
    const ini = addDias(`${ult.slice(0, 4)}-${ult.slice(4, 6)}-${ult.slice(6, 8)}`, 1);
    const dados = await getJson(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.11/dados?formato=json&dataInicial=${fmtData(ini)}&dataFinal=${fmtData(hojeISO())}`);
    extra.selic = dados.map((d) => [Number(d.data.slice(6, 10) + d.data.slice(3, 5) + d.data.slice(0, 2)), Number(d.valor)]).filter((d) => d[0] > Number(ult));
    return extra;
  }

  window.Relatorios = { util: { carregar, baixar, LIBS }, gerarPdf, gerarExcel, lerExcel, lerCalculo, lerPdfCalculo,lerTextoPdf, extrairLancamentos, lerComClaude, buscarIndicesBCB, colunasMemoria, cabecalhoMemoria, _lerPlanilhaModelo: lerPlanilhaModelo };
})();
