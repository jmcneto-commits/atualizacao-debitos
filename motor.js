// Motor de cálculo da Atualização de Débitos. Funções puras: recebem o estado do cálculo e a base de índices
// e devolvem o resultado linha a linha. Nenhuma função aqui mexe na tela.
(function () {
  'use strict';

  // ---------- datas ----------
  const pad = (n) => String(n).padStart(2, '0');
  function parseISO(s) { const [y, m, d] = s.split('-').map(Number); return { y, m, d }; }
  function iso(y, m, d) { return `${y}-${pad(m)}-${pad(d)}`; }
  function comp(s) { return s ? s.slice(0, 7) : ''; }              // 'AAAA-MM-DD' -> 'AAAA-MM'
  function maxISO(a, b) { return a > b ? a : b; }
  function addDias(s, n) {
    const { y, m, d } = parseISO(s);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  function compAnterior(c) { let [y, m] = c.split('-').map(Number); m--; if (m < 1) { m = 12; y--; } return `${y}-${pad(m)}`; }
  function diasNoMes(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  // Diferença entre duas datas em meses completos + dias restantes (fim exclusivo).
  function difMeses(ini, fim) {
    if (fim <= ini) return { meses: 0, dias: 0 };
    const a = parseISO(ini), b = parseISO(fim);
    let meses = (b.y - a.y) * 12 + (b.m - a.m);
    let ancora = somaMeses(a, meses);
    if (ancora > fim) { meses -= 1; ancora = somaMeses(a, meses); }
    const dias = Math.round((Date.parse(fim) - Date.parse(ancora)) / 86400000);
    return { meses, dias };
  }
  function somaMeses(a, n) {
    const t = a.m - 1 + n, y = a.y + Math.floor(t / 12), m = ((t % 12) + 12) % 12 + 1;
    return iso(y, m, Math.min(a.d, diasNoMes(y, m)));
  }
  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function fmtComp(c) { if (!c) return ''; const [y, m] = c.split('-'); return `${MESES[+m - 1]}/${y}`; }
  function fmtData(s) { if (!s) return ''; const { y, m, d } = parseISO(s); return `${pad(d)}/${pad(m)}/${y}`; }
  function hojeISO() { const d = new Date(); return iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); }

  // ---------- índices ----------
  const NOMES_INDICE = { INPC: 'INPC', IPCA: 'IPCA', IGPM: 'IGP-M', INCCDI: 'INCC-DI', INCCM: 'INCC-M', NENHUM: 'Sem correção', SELIC: 'Selic' };
  const CONVENCOES = {
    escritorio: 'valor ÷ índice do mês do vencimento × índice do mês final',
    bcb: 'variações do mês do vencimento ao mês final, inclusive (Calculadora do Cidadão/BCB)',
  };
  const FONTE_CURTA = { INPC: 'IBGE, SIDRA 1736', IPCA: 'IBGE, SIDRA 1737', IGPM: 'FGV, BCB/SGS 28655', INCCDI: 'FGV, BCB/SGS 192', INCCM: 'FGV, BCB/SGS 7456' };

  function criarBase(raw) {
    const mensais = {};
    for (const [id, s] of Object.entries(raw.mensais)) {
      const mapa = new Map();
      let { y, m } = parseISO(s.inicio + '-01');
      for (const v of s.valores) { mapa.set(`${y}-${pad(m)}`, v); m++; if (m > 12) { m = 1; y++; } }
      // número-índice da base (mês anterior ao primeiro valor = 100), usado na convenção do BCB
      if (s.base100) mapa.set(compAnterior(s.inicio), 100);
      const ultima = [...mapa.keys()].sort().pop();
      mensais[id] = { id, nome: s.nome, fonte: s.fonte, inicio: s.inicio, ultima, mapa, provisorios: s.provisorios || [] };
    }
    const dias = raw.selic.dias.map(([n, t]) => {
      const s = String(n); return [`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`, t];
    });
    return {
      geradoEm: raw.geradoEm, mensais,
      selic: { nome: raw.selic.nome, fonte: raw.selic.fonte, dias, primeiro: dias[0][0], ultimo: dias[dias.length - 1][0] },
    };
  }

  function indiceMes(base, id, c) {
    const s = base.mensais[id];
    if (!s) throw new Error(`Índice ${id} não existe na base.`);
    const v = s.mapa.get(c);
    if (v === undefined) {
      const err = new Error(`${s.nome} de ${fmtComp(c)} não está na base (disponível de ${fmtComp(s.inicio)} a ${fmtComp(s.ultima)}).`);
      err.codigo = c > s.ultima ? 'INDICE_FUTURO' : 'INDICE_ANTIGO'; err.indice = id; err.ultima = s.ultima;
      throw err;
    }
    return v;
  }

  // Fator Selic acumulado: produto de (1 + taxa diária) para cada dia útil d com ini <= d < fim.
  // É a convenção da Calculadora do Cidadão (BCB): conta o dia inicial e não conta o dia final.
  function fatorSelic(base, ini, fim) {
    if (!ini || !fim || fim <= ini) return { fator: 1, falta: false };
    let f = 1;
    for (const [d, t] of base.selic.dias) { if (d >= fim) break; if (d >= ini) f *= 1 + t / 100; }
    let falta = false;
    let d = maxISO(addDias(base.selic.ultimo, 1), ini);
    while (d < fim) { const wd = new Date(d + 'T00:00:00Z').getUTCDay(); if (wd !== 0 && wd !== 6) { falta = true; break; } d = addDias(d, 1); }
    return { fator: f, falta };
  }

  // ---------- regras ----------
  function ehCustas(ref) { return /^\s*custas/i.test(ref || ''); }
  const modoSelic = (st) => st.modo === 'selic';
  // Selic depois do marco (só no modo "correção e juros")
  const marcoAtivo = (st) => st.modo === 'correcao' && st.selic.ativo && !!st.selic.inicio;

  function compFimIndice(st, custasSoIndice) {
    if (marcoAtivo(st) && !custasSoIndice) return comp(addDias(st.selic.inicio, -1));
    if (!modoSelic(st) && st.correcao.fim === 'competencia' && st.correcao.compFim) return st.correcao.compFim;
    return comp(st.processo.dataFinal);
  }

  function contarMeses(st, ini, fim) {
    const { meses, dias } = difMeses(ini, fim);
    return st.juros.contagem === 'proRata' ? meses + dias / 30 : meses;
  }

  // Fator do índice entre duas competências, conforme a convenção escolhida
  function aplicarIndice(st, base, out, id, compIni, compFim) {
    const conv = st.correcao.convencao === 'bcb' ? 'bcb' : 'escritorio';
    const compBase = conv === 'bcb' ? compAnterior(compIni) : compIni;
    out.idxIni = indiceMes(base, id, compBase);
    out.idxFim = indiceMes(base, id, compFim);
    out.compBase = compBase;
    out.corrigido = out.valor / out.idxIni * out.idxFim;   // mesma ordem de operações da planilha-modelo
  }

  function calcularLinha(st, base, ln) {
    const out = { id: ln.id, ref: ln.ref, valor: ln.valor, venc: ln.venc, custas: ehCustas(ln.ref), erros: [], avisos: [] };
    const custasSoIndice = out.custas && st.selic.custas === 'indice' && (modoSelic(st) || marcoAtivo(st));
    const dataFinal = st.processo.dataFinal;
    out.idxIni = null; out.idxFim = null; out.corrigido = ln.valor;
    out.meses = 0; out.juros = 0; out.mesesManual = false; out.taxaJuros = st.juros.taxa;
    out.fatorSelic = 1; out.iniSelic = null;
    const indice = st.correcao.indice;
    out.indice = indice;

    if (modoSelic(st) && !custasSoIndice) {
      // Selic desde o vencimento, sem outro índice e sem juros (art. 406 do Código Civil)
      out.iniSelic = ln.venc;
      const r = fatorSelic(base, ln.venc, dataFinal);
      out.fatorSelic = r.fator; if (r.falta) out.avisos.push('SELIC_INCOMPLETA');
      out.atualizado = ln.valor * out.fatorSelic;
    } else {
      const usaSelic = marcoAtivo(st) && !custasSoIndice;
      // Correção monetária
      const iniCorr = !custasSoIndice && st.correcao.inicio === 'data' && st.correcao.dataInicio ? maxISO(st.correcao.dataInicio, ln.venc) : ln.venc;
      const compIni = comp(iniCorr), compFim = compFimIndice(st, custasSoIndice);
      out.compIni = compIni; out.compFim = compFim;
      if (indice !== 'NENHUM' && compIni <= compFim && (!usaSelic || iniCorr < st.selic.inicio)) {
        try { aplicarIndice(st, base, out, indice, compIni, compFim); }
        catch (e) { out.erros.push(e.message); if (e.codigo) out.erroIndice = e; }
      }
      // Juros (custas: só correção, sem juros)
      if (!out.custas && st.juros.taxa > 0) {
        const iniJ = st.juros.inicio === 'data' && st.juros.dataInicio ? maxISO(st.juros.dataInicio, ln.venc) : ln.venc;
        const fimJ = usaSelic ? st.selic.inicio : dataFinal;
        out.iniJuros = iniJ; out.fimJuros = fimJ;
        if (ln.mesesManual !== null && ln.mesesManual !== undefined && ln.mesesManual !== '') { out.meses = Number(ln.mesesManual); out.mesesManual = true; }
        else out.meses = iniJ < fimJ ? contarMeses(st, iniJ, fimJ) : 0;
        out.juros = out.corrigido * (out.meses * st.juros.taxa / 100);
      }
      // Selic depois do marco (substitui correção e juros; parcela vencida depois do marco: desde o vencimento)
      if (usaSelic) {
        out.iniSelic = maxISO(st.selic.inicio, iniCorr);
        const r = fatorSelic(base, out.iniSelic, dataFinal);
        out.fatorSelic = r.fator; if (r.falta) out.avisos.push('SELIC_INCOMPLETA');
      }
      out.atualizado = (out.corrigido + out.juros) * out.fatorSelic;
    }

    // Multa contratual (não incide sobre custas)
    out.multa = 0;
    if (st.multa.ativo && !out.custas && st.multa.perc > 0) out.multa = baseMulta(st, out) * st.multa.perc / 100;
    out.subtotal = out.atualizado + out.multa;
    return out;
  }

  // Base da multa: (a) só o valor corrigido; (b) corrigido + juros anteriores à Selic; (c) valor atualizado pela Selic
  const BASES_MULTA = {
    corrigido: 'Somente o valor corrigido',
    antesSelic: 'Valor corrigido acrescido dos juros anteriores à aplicação da Selic',
    atualizado: 'Valor atualizado pela Selic',
  };
  function basesMultaPermitidas(st) {
    if (modoSelic(st)) return ['atualizado'];
    if (st.modo === 'correcao' && st.selic.ativo === true) return ['corrigido', 'antesSelic', 'atualizado'];
    return ['corrigido', 'antesSelic'];
  }
  function baseMulta(st, l) {
    if (modoSelic(st) || st.multa.base === 'atualizado') return l.atualizado;
    if (st.multa.base === 'corrigido') return l.corrigido;
    return l.corrigido + l.juros;
  }
  function temCustas(st) { return st.debitos.some((d) => ehCustas(d.ref)); }

  // ---------- honorários sobre o valor atualizado da causa ----------
  // 1) valor da causa corrigido, sem juros, do ajuizamento até a decisão que fixou os honorários;
  // 2) percentual sobre essa base; 3) honorários corrigidos da decisão até o vencimento;
  // 4) do vencimento até a data final, pelos critérios do cálculo, com juros de mora desde o trânsito em julgado.
  function fatorEntre(base, id, compBase, compFim) {
    if (!id || id === 'NENHUM' || !compBase || !compFim || compFim <= compBase) return { fator: 1 };
    const a = indiceMes(base, id, compBase), b = indiceMes(base, id, compFim);
    return { fator: b / a, idxIni: a, idxFim: b, compBase, compFim };
  }
  function calcularHonCausa(st, base) {
    const h = st.honorarios, c = h.causa, dataFinal = st.processo.dataFinal;
    const out = { etapas: [], erros: [], avisos: [], atualizado: 0, juros: 0, meses: 0, fatorSelic: 1 };
    if (!(c.valor > 0) || !c.ajuizamento || !c.decisao || !c.vencimento || !c.transito || !dataFinal || !(h.perc > 0)) return out;
    const id = st.correcao.indice || 'INPC';
    const nome = NOMES_INDICE[id] || id;
    const bcb = st.correcao.convencao === 'bcb';
    const fx = (f) => (f.idxIni ? `${nome} ${fmtComp(f.compFim)} ${fmtNum(f.idxFim, 4)} ÷ ${fmtComp(f.compBase)} ${fmtNum(f.idxIni, 4)} = ${fmtNum(f.fator, 7)}` : 'sem variação do índice no período');
    try {
      let v = c.valor;
      out.etapas.push({ rot: `Valor da causa no ajuizamento (${fmtData(c.ajuizamento)})`, calc: '', valor: v });
      const cIni = bcb ? compAnterior(comp(c.ajuizamento)) : comp(c.ajuizamento);
      const f1 = id === 'NENHUM' ? { fator: 1 } : fatorEntre(base, id, cIni, comp(c.decisao));
      v *= f1.fator; out.baseCausa = v; out.f1 = f1;
      out.etapas.push({ rot: `Valor da causa corrigido até a decisão (${fmtData(c.decisao)}), sem juros`, calc: fx(f1), valor: v, fator: f1.fator });
      v *= h.perc / 100; out.fixados = v;
      out.etapas.push({ rot: `Honorários de ${fmtNum(h.perc)}% sobre o valor atualizado da causa`, calc: `${fmtNum(h.perc)}% × ${fmtNum(out.baseCausa, 2)}`, valor: v, perc: h.perc });
      const f3 = fatorEntre(base, id, comp(c.decisao), comp(c.vencimento));
      v *= f3.fator; out.noVencimento = v; out.f3 = f3;
      out.etapas.push({ rot: `Honorários corrigidos até o vencimento (${fmtData(c.vencimento)})`, calc: fx(f3), valor: v, fator: f3.fator });
      // a partir do vencimento: critérios do cálculo; a Selic nunca começa antes do trânsito em julgado
      let iniSelic = null;
      if (modoSelic(st)) iniSelic = maxISO(c.vencimento, c.transito);
      else if (marcoAtivo(st)) iniSelic = maxISO(maxISO(st.selic.inicio, c.vencimento), c.transito);
      if (iniSelic && iniSelic >= dataFinal) iniSelic = null;
      const compFimIdx = iniSelic ? comp(addDias(iniSelic, -1)) : (modoSelic(st) ? comp(dataFinal) : compFimIndice(st, false));
      const f4 = fatorEntre(base, id, comp(c.vencimento), compFimIdx);
      v *= f4.fator; out.corrigido = v; out.f4 = f4;
      out.etapas.push({ rot: `Correção do vencimento até ${fmtComp(f4.compFim || compFimIdx)}`, calc: fx(f4), valor: v, fator: f4.fator });
      if (st.modo === 'correcao' && st.juros.taxa > 0) {
        const fimJ = iniSelic || dataFinal;
        out.meses = c.transito < fimJ ? contarMeses(st, c.transito, fimJ) : 0;
        out.juros = v * out.meses * st.juros.taxa / 100;
        v += out.juros;
        out.etapas.push({ rot: `Juros de mora de ${fmtNum(st.juros.taxa)}% ao mês, do trânsito em julgado (${fmtData(c.transito)}) até ${fmtData(iniSelic ? addDias(iniSelic, -1) : fimJ)}`, calc: `${fmtNum(out.meses, Number.isInteger(out.meses) ? 0 : 2)} meses × ${fmtNum(st.juros.taxa)}% = ${fmtNum(out.juros, 2)}`, valor: v, meses: out.meses, juros: out.juros });
      }
      if (iniSelic) {
        const r = fatorSelic(base, iniSelic, dataFinal);
        out.fatorSelic = r.fator; out.iniSelic = iniSelic; if (r.falta) out.avisos.push('SELIC_INCOMPLETA');
        v *= r.fator;
        out.etapas.push({ rot: `Selic de ${fmtData(iniSelic)} a ${fmtData(dataFinal)}`, calc: `fator ${fmtNum(r.fator, 8)}`, valor: v, fator: r.fator, selic: true });
      }
      out.atualizado = v;
    } catch (e) { out.erros.push(e.message); if (e.codigo) out.erroIndice = e; }
    return out;
  }

  function calcularCredito(st, base, cr) {
    const out = { id: cr.id, descricao: cr.descricao, valor: cr.valor, data: cr.data, criterio: cr.criterio, erros: [], avisos: [] };
    const dataFinal = st.processo.dataFinal;
    out.corrigido = cr.valor; out.idxIni = null; out.idxFim = null; out.fatorSelic = 1; out.juros = 0; out.meses = 0;
    const jurosAtivo = jurosPermitido(st, cr) && cr.juros && cr.juros.ativo;
    if (cr.criterio === 'debitos') {
      const fake = { id: cr.id, ref: 'credito', valor: cr.valor, venc: cr.data, mesesManual: null };
      const st2 = { ...st, juros: { ...st.juros, taxa: jurosAtivo ? cr.juros.taxa : 0, inicio: 'data', dataInicio: jurosAtivo ? (cr.juros.inicio || cr.data) : cr.data }, correcao: { ...st.correcao, inicio: 'vencimento' }, multa: { ativo: false } };
      const r = calcularLinha(st2, base, fake);
      Object.assign(out, { corrigido: r.corrigido, idxIni: r.idxIni, idxFim: r.idxFim, compIni: r.compIni, compFim: r.compFim, indice: r.indice, juros: r.juros, meses: r.meses, fatorSelic: r.fatorSelic, iniSelic: r.iniSelic, atualizado: r.atualizado });
      out.erros.push(...r.erros); out.avisos.push(...r.avisos);
      return out;
    }
    if (cr.criterio === 'SELIC') {
      const r = fatorSelic(base, cr.data, dataFinal);
      out.fatorSelic = r.fator; out.iniSelic = cr.data; if (r.falta) out.avisos.push('SELIC_INCOMPLETA');
    } else if (cr.criterio !== 'NENHUM') {
      try { out.indice = cr.criterio; out.compIni = comp(cr.data); out.compFim = comp(dataFinal); aplicarIndice(st, base, out, cr.criterio, out.compIni, out.compFim); }
      catch (e) { out.erros.push(e.message); }
    }
    if (jurosAtivo) {
      const ini = cr.juros.inicio || cr.data;
      out.meses = ini < dataFinal ? contarMeses(st, ini, dataFinal) : 0;
      out.juros = out.corrigido * (out.meses * cr.juros.taxa / 100);
    }
    out.atualizado = (out.corrigido + out.juros) * out.fatorSelic;
    return out;
  }
  // Juros sobre crédito só fazem sentido quando o critério não é a Selic (que já embute juros)
  function jurosPermitido(st, cr) { return !(cr.criterio === 'SELIC' || (cr.criterio === 'debitos' && modoSelic(st))); }

  // ---------- validação ----------
  function pendencias(st) {
    const p = [];
    const pr = st.processo;
    if (!pr.autor || !pr.autor.trim()) p.push('Nome do autor');
    if (!pr.reu || !pr.reu.trim()) p.push('Nome do réu');
    if (pr.cliente !== 'autor' && pr.cliente !== 'reu') p.push('Qual parte é nosso cliente');
    if (!pr.numero || !pr.numero.trim()) p.push('Número do processo ou protocolo');
    if (pr.tipoData !== 'atualizacao' && pr.tipoData !== 'pagamento') p.push('Débito em aberto ou data do pagamento');
    if (!pr.dataFinal) p.push(pr.tipoData === 'pagamento' ? 'Data do pagamento' : 'Data final da atualização');
    else if (pr.tipoData === 'atualizacao' && !pr.dataConfirmada) p.push(`Confirmar a atualização até ${fmtData(pr.dataFinal)}`);
    if (!st.debitos.length) p.push('Ao menos um débito');
    st.debitos.forEach((d, i) => {
      const falta = [];
      if (!d.ref || !d.ref.trim()) falta.push('referência');
      if (!(d.valor > 0)) falta.push('valor');
      if (!d.venc) falta.push('vencimento');
      if (falta.length) p.push(`Débito ${i + 1}: ${falta.join(', ')}`);
      else if (pr.dataFinal && d.venc > pr.dataFinal) p.push(`Débito ${i + 1}: vencimento posterior à data final`);
    });
    if (st.modo !== 'selic' && st.modo !== 'correcao') p.push('Critério: Selic ou correção monetária e juros');
    const custas = temCustas(st);
    if (st.modo === 'selic' && custas && !st.selic.custas) p.push('Critério das custas processuais');
    if (st.modo === 'correcao') {
      if (!st.correcao.indice) p.push('Índice de correção');
      if (!st.correcao.convencao) p.push('Forma de aplicar o índice');
      if (!st.correcao.inicio) p.push('Quando começa a correção');
      else if (st.correcao.inicio === 'data' && !st.correcao.dataInicio) p.push('Data de início da correção');
      if (st.juros.taxa === null || st.juros.taxa === undefined || st.juros.taxa === '' || isNaN(st.juros.taxa) || st.juros.taxa < 0) p.push('Taxa de juros (0 se não houver)');
      if (st.juros.taxa > 0) {
        if (!st.juros.inicio) p.push('Quando começam os juros');
        else if (st.juros.inicio === 'data' && !st.juros.dataInicio) p.push('Data de início dos juros');
        if (!st.juros.contagem) p.push('Contagem dos juros');
      }
      if (st.selic.ativo !== true && st.selic.ativo !== false) p.push('Aplicar ou não a Selic a partir de setembro de 2024');
      if (st.selic.ativo === true) {
        if (!st.selic.inicio) p.push('Data de início da Selic');
        if (custas && !st.selic.custas) p.push('Critério das custas processuais a partir da Selic');
      }
      if (st.selic.ativo === false) {
        if (!st.correcao.fim) p.push('Até quando o índice é aplicado');
        else if (st.correcao.fim === 'competencia' && !st.correcao.compFim) p.push('Competência final do índice');
      }
    }
    if (st.multa.ativo) {
      if (!st.multa.natureza) p.push('Natureza da multa');
      if (!(st.multa.perc > 0)) p.push('Percentual da multa');
      if (!st.multa.base || !basesMultaPermitidas(st).includes(st.multa.base)) p.push('Base de cálculo da multa');
    }
    if (st.honorarios.ativo) {
      const h = st.honorarios, c = h.causa;
      if (h.base !== 'condenacao' && h.base !== 'causa') p.push('Base de cálculo dos honorários de sucumbência');
      if (!(h.perc > 0)) p.push('Percentual dos honorários de sucumbência');
      if (h.base === 'causa') {
        if (!(c.valor > 0)) p.push('Honorários: valor da causa no ajuizamento');
        if (!c.ajuizamento) p.push('Honorários: data do ajuizamento');
        if (!c.decisao) p.push('Honorários: data da decisão que fixou os honorários');
        if (!c.vencimento) p.push('Honorários: vencimento');
        if (!c.transito) p.push('Honorários: data do trânsito em julgado');
        if (c.ajuizamento && c.decisao && c.decisao < c.ajuizamento) p.push('Honorários: a decisão é anterior ao ajuizamento');
        if (c.decisao && c.vencimento && c.vencimento < c.decisao) p.push('Honorários: o vencimento é anterior à decisão');
        if (pr.dataFinal && [c.ajuizamento, c.decisao, c.vencimento, c.transito].some((d) => d && d > pr.dataFinal)) p.push('Honorários: há data posterior à data final do cálculo');
      }
    }
    st.creditos.forEach((c, i) => {
      const falta = [];
      if (!c.descricao || !c.descricao.trim()) falta.push('descrição');
      if (!(c.valor > 0)) falta.push('valor');
      if (!c.data) falta.push('data');
      if (jurosPermitido(st, c) && c.juros && c.juros.ativo) {
        if (!(c.juros.taxa > 0)) falta.push('taxa de juros');
        if (!c.juros.inicio) falta.push('data de início dos juros');
        else if (!c.juros.confirmado) falta.push('confirmar a data de início dos juros');
      }
      if (falta.length) p.push(`Crédito ${i + 1}: ${falta.join(', ')}`);
    });
    return p;
  }

  // ---------- cálculo completo ----------
  function calcular(st, base) {
    const pend = pendencias(st);
    const pronto0 = st.modo === 'selic' || st.modo === 'correcao';
    const linhas = pronto0 ? st.debitos.filter((d) => d.valor > 0 && d.venc).map((d) => calcularLinha(st, base, d)) : [];
    const principais = linhas.filter((l) => !l.custas), custas = linhas.filter((l) => l.custas);
    const soma = (arr, k) => arr.reduce((s, x) => s + (x[k] || 0), 0);
    const t = {};
    t.originalPrincipal = soma(principais, 'valor');
    t.corrigidoPrincipal = soma(principais, 'corrigido');
    t.jurosPrincipal = soma(principais, 'juros');
    t.atualizadoPrincipal = soma(principais, 'atualizado');
    t.multa = soma(principais, 'multa');
    t.principal = soma(principais, 'subtotal');
    t.originalCustas = soma(custas, 'valor');
    t.custas = soma(custas, 'subtotal');
    const honCausa = pronto0 && st.honorarios.ativo && st.honorarios.base === 'causa' ? calcularHonCausa(st, base) : null;
    if (!st.honorarios.ativo || !(st.honorarios.perc > 0)) t.honorarios = 0;
    else if (honCausa) t.honorarios = honCausa.atualizado;
    else t.honorarios = (t.principal + (st.honorarios.incluirCustas ? t.custas : 0)) * st.honorarios.perc / 100;
    t.subtotal = t.principal + t.custas + t.honorarios;
    t.multa523 = st.art523.multa ? t.subtotal * 0.10 : 0;
    t.hon523 = st.art523.honorarios ? t.subtotal * 0.10 : 0;
    t.totalDebito = t.subtotal + t.multa523 + t.hon523;
    const creditos = pronto0 ? st.creditos.filter((c) => c.valor > 0 && c.data).map((c) => calcularCredito(st, base, c)) : [];
    t.creditos = soma(creditos, 'atualizado');
    t.saldo = t.totalDebito - t.creditos;
    t.parteCredor = t.principal + t.custas + t.multa523;
    t.parteHonorarios = t.honorarios + t.hon523;

    const todos = [...linhas, ...creditos, ...(honCausa ? [{ ...honCausa, ref: 'Honorários sobre o valor da causa' }] : [])];
    const erros = todos.flatMap((l) => l.erros.map((e) => `${l.ref || l.descricao}: ${e}`));
    const errosUnicos = [...new Set(todos.flatMap((l) => l.erros))];
    const selicIncompleta = todos.some((l) => l.avisos.includes('SELIC_INCOMPLETA'));
    const erroIndice = todos.find((l) => l.erroIndice)?.erroIndice || null;
    return { linhas, principais, custas, creditos, honCausa, totais: t, pendencias: pend, erros, errosUnicos, erroIndice, selicIncompleta, pronto: pend.length === 0 && erros.length === 0 };
  }

  // Critérios do cálculo em tabela: [critério, índice ou taxa, período, observação]
  function criteriosTabela(st, base) {
    const L = [];
    const nomeIdx = NOMES_INDICE[st.correcao.indice] || st.correcao.indice;
    const df = fmtData(st.processo.dataFinal);
    const fonteIdx = FONTE_CURTA[st.correcao.indice] || '';
    const custasIdx = st.selic.custas === 'indice';
    if (st.modo === 'selic') {
      L.push(['Atualização pela Selic', 'Taxa Selic diária (BCB, série 11)', `do vencimento de cada parcela até ${df}`, 'Art. 406 do Código Civil. Engloba correção e juros, sem outro índice ou juros. Conta o dia inicial, não o final.']);
      L.push(custasIdx
        ? ['Custas processuais', `${nomeIdx}, só correção`, `da data de cada despesa até ${fmtComp(comp(st.processo.dataFinal))}`, `Sem juros e sem Selic. ${fonteIdx}`]
        : ['Custas processuais', 'Taxa Selic diária (BCB)', `da data de cada despesa até ${df}`, 'Mesmo critério dos débitos.']);
    } else if (st.modo === 'correcao') {
      const marco = marcoAtivo(st);
      const fimIdx = marco ? fmtComp(comp(addDias(st.selic.inicio, -1))) : (st.correcao.fim === 'competencia' && st.correcao.compFim ? fmtComp(st.correcao.compFim) : fmtComp(comp(st.processo.dataFinal)));
      const iniCorr = st.correcao.inicio === 'vencimento' ? 'do vencimento de cada parcela' : `de ${fmtData(st.correcao.dataInicio)} (ou do vencimento, se posterior)`;
      if (st.correcao.indice === 'NENHUM') L.push(['Correção monetária', 'Sem correção por índice', '', '']);
      else L.push(['Correção monetária', `${nomeIdx} (${fonteIdx})`, `${iniCorr} até ${fimIdx}`, `${CONVENCOES[st.correcao.convencao === 'bcb' ? 'bcb' : 'escritorio']}.`]);
      if (st.juros.taxa > 0) {
        const iniJ = st.juros.inicio === 'vencimento' ? 'do vencimento de cada parcela' : `de ${fmtData(st.juros.dataInicio)} (ou do vencimento, se posterior)`;
        const fimJ = marco ? fmtData(addDias(st.selic.inicio, -1)) : df;
        L.push(['Juros de mora', `${fmtNum(st.juros.taxa)}% ao mês, simples`, `${iniJ} até ${fimJ}`, `Sobre o valor corrigido; contagem em ${st.juros.contagem === 'proRata' ? 'meses e fração (pro rata die, mês de 30 dias)' : 'meses completos'}.`]);
      } else L.push(['Juros de mora', 'Sem juros', '', '']);
      if (marco) L.push(['Selic', 'Taxa Selic diária (BCB, série 11)', `de ${fmtData(st.selic.inicio)} até ${df}`, 'Substitui índice e juros, sobre o corrigido com juros. Parcela vencida depois: desde o vencimento. Conta o dia inicial, não o final.']);
      L.push(marco && !custasIdx
        ? ['Custas processuais', `${nomeIdx}; depois, Selic`, `da data de cada despesa até ${df}`, `Só correção até ${fimIdx}, sem juros; Selic a partir de ${fmtData(st.selic.inicio)}.`]
        : ['Custas processuais', `${nomeIdx}, só correção`, `da data de cada despesa até ${fmtComp(comp(st.processo.dataFinal))}`, 'Sem juros.']);
    }
    if (st.multa.ativo) {
      const obs = { corrigido: 'Sobre o valor corrigido de cada parcela, sem os juros, exceto custas.', antesSelic: 'Sobre o valor corrigido com os juros anteriores à Selic, exceto custas.', atualizado: 'Sobre o valor atualizado pela Selic de cada parcela, exceto custas.' };
      L.push([`Multa ${st.multa.natureza}`, `${fmtNum(st.multa.perc)}%`, '', obs[modoSelic(st) ? 'atualizado' : st.multa.base] || '']);
    }
    if (st.honorarios.ativo && st.honorarios.base === 'causa') {
      const c = st.honorarios.causa, nomeH = NOMES_INDICE[st.correcao.indice] || st.correcao.indice;
      const depois = st.modo === 'selic' ? 'Selic desde o vencimento (ou do trânsito, se posterior)' : `critérios dos débitos a partir do vencimento; juros desde o trânsito em julgado (${fmtData(c.transito)})`;
      L.push(['Honorários de sucumbência', `${fmtNum(st.honorarios.perc)}% sobre o valor atualizado da causa`, `causa corrigida de ${fmtData(c.ajuizamento)} a ${fmtData(c.decisao)}; honorários até ${df}`, `Causa pelo ${nomeH}, sem juros; honorários corrigidos até o vencimento (${fmtData(c.vencimento)}); depois, ${depois}.`]);
    } else if (st.honorarios.ativo) L.push(['Honorários de sucumbência', `${fmtNum(st.honorarios.perc)}%`, '', st.honorarios.incluirCustas ? 'Sobre a condenação, incluídas as custas.' : 'Sobre a condenação (débitos e multa, sem custas).']);
    if (st.art523.multa) L.push(['Multa do art. 523, § 1º, do CPC', '10%', '', 'Sobre o débito (condenação, custas e honorários de sucumbência).']);
    if (st.art523.honorarios) L.push(['Honorários do art. 523, § 1º, do CPC', '10%', '', 'Sobre o débito (condenação, custas e honorários de sucumbência).']);
    st.creditos.filter((c) => c.valor > 0 && c.data).forEach((c) => {
      const crit = c.criterio === 'debitos' ? 'Mesmo critério dos débitos' : c.criterio === 'SELIC' ? 'Taxa Selic diária (BCB)' : c.criterio === 'NENHUM' ? 'Sem correção' : NOMES_INDICE[c.criterio];
      const jur = jurosPermitido(st, c) && c.juros?.ativo ? `; juros de ${fmtNum(c.juros.taxa)}% ao mês desde ${fmtData(c.juros.inicio)}` : '';
      L.push([`Crédito: ${c.descricao}`, crit + jur, `de ${fmtData(c.data)} até ${df}`, 'Abatido do total do débito atualizado.']);
    });
    return L;
  }
  // Versão em texto corrido (uma frase por critério)
  function criterios(st, base) { return criteriosTabela(st, base).map(([a, b, c, d]) => `${a}: ${b}${c ? `, ${c}` : ''}.${d ? ' ' + d : ''}`); }

  function fmtNum(n, casas) {
    if (n === null || n === undefined || isNaN(n)) return '';
    const c = casas === undefined ? (Number.isInteger(n) ? 0 : 2) : casas;
    return Number(n).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
  }
  function fmtBRL(n) { return 'R$ ' + fmtNum(n || 0, 2); }

  // CPF/CNPJ: formata e confere os dígitos verificadores
  function docInfo(s) {
    const d = String(s || '').replace(/\D/g, '');
    if (!d) return { fmt: '', ok: true, tipo: '' };
    if (d.length === 11) {
      const calc = (n) => { let s2 = 0; for (let i = 0; i < n; i++) s2 += +d[i] * (n + 1 - i); const r = (s2 * 10) % 11; return r === 10 ? 0 : r; };
      const ok = !/^(\d)\1+$/.test(d) && calc(9) === +d[9] && calc(10) === +d[10];
      return { fmt: d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4'), ok, tipo: 'CPF' };
    }
    if (d.length === 14) {
      const calc = (n) => { const w = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; let s2 = 0; for (let i = 0; i < n; i++) s2 += +d[i] * w[i]; const r = s2 % 11; return r < 2 ? 0 : 11 - r; };
      const ok = !/^(\d)\1+$/.test(d) && calc(12) === +d[12] && calc(13) === +d[13];
      return { fmt: d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5'), ok, tipo: 'CNPJ' };
    }
    return { fmt: s, ok: false, tipo: '' };
  }

  // Estado inicial de um cálculo novo. Só o INPC vem pré-selecionado; os demais critérios começam em branco
  // e exigem escolha expressa (cada um aparece em vermelho-claro até ser preenchido).
  function novoEstado() {
    return {
      versao: 3,
      processo: { autor: '', cpfAutor: '', reu: '', cpfReu: '', cliente: '', numero: '', tipoData: '', dataFinal: '', dataConfirmada: false },
      modo: '',
      correcao: { indice: 'INPC', convencao: '', inicio: '', dataInicio: '', fim: '', compFim: '' },
      juros: { taxa: null, inicio: '', dataInicio: '', contagem: '' },
      selic: { ativo: null, inicio: '', custas: '' },
      multa: { ativo: false, natureza: '', perc: null, base: '' },
      honorarios: { ativo: false, base: '', perc: null, incluirCustas: false, causa: { valor: null, ajuizamento: '', decisao: '', vencimento: '', transito: '' } },
      art523: { multa: false, honorarios: false },
      debitos: [],
      creditos: [],
      obs: '',
      // Prestação de contas (prestacao.js): honorários contratuais, valor levantado e dados do relatório ao cliente
      prestacao: {
        contratuais: null, perc: null, sobreMulta: null, mesmoPerc: null, percs: {},
        levantado: null, dataCredito: '', alvara: null, conta: 'conta do advogado José Mendonça', banco: '',
        tratamento: '', cidade: 'Goiânia', dataRelatorio: '', assina: 'José Mendonça C. Neto', oab: 'OAB/GO 26.910',
        anexoAlvara: true, anexoExtrato: true, anexoPlanilha: true, validado: '',
      },
    };
  }

  window.Motor = { criarBase, indiceMes, fatorSelic, calcular, calcularLinha, calcularHonCausa, pendencias, criterios, criteriosTabela, novoEstado, difMeses, ehCustas, jurosPermitido, docInfo,
    basesMultaPermitidas, temCustas, BASES_MULTA,
    util: { comp, addDias, compAnterior, fmtComp, fmtData, fmtNum, fmtBRL, maxISO, hojeISO, NOMES_INDICE, CONVENCOES, MESES } };
})();
