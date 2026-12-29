// Tela do programa de Atualização de Débitos. Liga o formulário ao motor (motor.js) e aos relatórios (relatorios.js).
(function () {
  'use strict';
  const { fmtBRL, fmtNum, fmtData, fmtComp, hojeISO, NOMES_INDICE } = Motor.util;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const CHAVE_RASCUNHO = 'atualizacaoDebitos.rascunho';
  const CHAVE_EXTRA = 'atualizacaoDebitos.indicesExtra';
  const CHAVE_CLAUDE = 'atualizacaoDebitos.claudeKey';
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento: segue sem rascunho */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* idem */ } },
  };

  // ---------- base de índices (oficial + meses buscados neste computador) ----------
  let base;
  function montarBase() {
    const raw = JSON.parse(JSON.stringify(window.INDICES));
    let extra = null;
    try { extra = JSON.parse(ls.get(CHAVE_EXTRA) || 'null'); } catch (e) { extra = null; }
    if (extra) {
      for (const [id, pts] of Object.entries(extra.mensais || {})) {
        const s = raw.mensais[id]; if (!s) continue;
        const ultima = ultimaComp(s);
        const novos = pts.filter(([c]) => c > ultima).sort((a, b) => (a[0] < b[0] ? -1 : 1));
        let esperado = proxComp(ultima);
        s.provisorios = [];
        for (const [c, v] of novos) { if (c !== esperado) break; s.valores.push(v); s.provisorios.push(c); esperado = proxComp(c); }
      }
      const ult = raw.selic.dias[raw.selic.dias.length - 1][0];
      for (const d of (extra.selic || [])) if (d[0] > ult) raw.selic.dias.push(d);
      raw.selic.dias.sort((a, b) => a[0] - b[0]);
    }
    base = Motor.criarBase(raw);
    const temExtra = extra && ((extra.selic || []).length || Object.values(extra.mensais || {}).some((a) => a.length));
    base.extraEm = temExtra ? extra.em : null;
    $('#baseInfo').textContent = `índices: INPC até ${fmtComp(base.mensais.INPC.ultima)} · Selic até ${fmtData(base.selic.ultimo)}`;
  }
  function ultimaComp(s) { let [y, m] = s.inicio.split('-').map(Number); m += s.valores.length - 1; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12) + 1; return `${y}-${String(m).padStart(2, '0')}`; }
  function proxComp(c) { let [y, m] = c.split('-').map(Number); m++; if (m > 12) { m = 1; y++; } return `${y}-${String(m).padStart(2, '0')}`; }

  // ---------- estado ----------
  let st;
  let seq = 0;
  const novoId = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;
  function carregarRascunho() {
    try { const s = JSON.parse(ls.get(CHAVE_RASCUNHO) || 'null'); if (s && [1, 2, 3].includes(s.versao)) return normalizar(s); } catch (e) { /* rascunho ilegível */ }
    return Motor.novoEstado();
  }
  // Garante que um estado vindo de arquivo ou rascunho tem todos os campos (e converte as versões 1 e 2)
  function normalizar(s) {
    const n = Motor.novoEstado();
    const v1 = s.versao === 1, antigo = (s.versao || 1) < 3;
    for (const k of Object.keys(n)) {
      if (Array.isArray(n[k])) n[k] = Array.isArray(s[k]) ? s[k] : [];
      else if (n[k] && typeof n[k] === 'object') n[k] = { ...n[k], ...(s[k] || {}) };
      else if (s[k] !== undefined) n[k] = s[k];
    }
    n.honorarios.causa = { ...Motor.novoEstado().honorarios.causa, ...((s.honorarios && s.honorarios.causa) || {}) };
    n.prestacao.percs = { ...(n.prestacao.percs || {}) };
    n.versao = 3;
    if (v1) {
      n.modo = 'correcao';
      if (s.juros && s.juros.ativo === false) n.juros.taxa = 0;
      n.processo.dataConfirmada = !!n.processo.dataFinal;
    }
    // cálculos das versões 1 e 2 já traziam os critérios escolhidos; a versão 3 só acrescenta a base dos honorários
    if (antigo && n.honorarios.ativo && !n.honorarios.base) n.honorarios.base = 'condenacao';
    delete n.juros.ativo;
    n.debitos = n.debitos.map((d) => ({ id: d.id || novoId('d'), ref: d.ref || '', valor: Number(d.valor) || 0, venc: d.venc || '', mesesManual: d.mesesManual === '' || d.mesesManual === undefined ? null : d.mesesManual }));
    n.creditos = n.creditos.map((c) => ({ id: c.id || novoId('c'), descricao: c.descricao || '', valor: Number(c.valor) || 0, data: c.data || '', criterio: c.criterio || 'debitos', juros: { ativo: false, taxa: 1, inicio: '', confirmado: false, ...(c.juros || {}) } }));
    return n;
  }
  let tSalvar = null;
  function salvar() { clearTimeout(tSalvar); tSalvar = setTimeout(() => ls.set(CHAVE_RASCUNHO, JSON.stringify(st)), 300); }

  function getK(path) { return path.split('.').reduce((o, k) => (o ? o[k] : undefined), st); }
  function setK(path, v) { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], st)[last] = v; }

  // ---------- números ----------
  function parseNum(s) {
    if (typeof s === 'number') return s;
    if (s === null || s === undefined) return null;
    let t = String(s).replace(/R\$/g, '').replace(/\s/g, '');
    if (!t) return null;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  // ---------- campos obrigatórios (vermelho-claro quando em branco) ----------
  const vazio = (v) => v === null || v === undefined || (typeof v === 'string' && !v.trim()) || (typeof v === 'number' && isNaN(v));
  const REGRAS = {
    'processo.autor': () => vazio(st.processo.autor),
    'processo.reu': () => vazio(st.processo.reu),
    'processo.numero': () => vazio(st.processo.numero),
    'processo.dataFinal': () => vazio(st.processo.dataFinal) || (st.processo.tipoData === 'atualizacao' && !st.processo.dataConfirmada),
    'processo.cliente': () => !st.processo.cliente,
    'processo.tipoData': () => !st.processo.tipoData,
    modo: () => !st.modo,
    'correcao.indice': () => (st.modo === 'correcao' || custasIndiceVisivel() || honIndiceVisivel()) && vazio(st.correcao.indice),
    'correcao.convencao': () => st.modo === 'correcao' && vazio(st.correcao.convencao),
    'correcao.inicio': () => st.modo === 'correcao' && !st.correcao.inicio,
    'correcao.dataInicio': () => st.modo === 'correcao' && st.correcao.inicio === 'data' && vazio(st.correcao.dataInicio),
    'correcao.fim': () => st.modo === 'correcao' && st.selic.ativo === false && !st.correcao.fim,
    'correcao.compFim': () => st.modo === 'correcao' && st.selic.ativo === false && st.correcao.fim === 'competencia' && vazio(st.correcao.compFim),
    'juros.taxa': () => st.modo === 'correcao' && (vazio(st.juros.taxa) || st.juros.taxa < 0),
    'juros.inicio': () => st.modo === 'correcao' && st.juros.taxa > 0 && !st.juros.inicio,
    'juros.dataInicio': () => st.modo === 'correcao' && st.juros.taxa > 0 && st.juros.inicio === 'data' && vazio(st.juros.dataInicio),
    'juros.contagem': () => st.modo === 'correcao' && st.juros.taxa > 0 && !st.juros.contagem,
    'selic.ativo': () => st.modo === 'correcao' && st.selic.ativo !== true && st.selic.ativo !== false,
    'selic.inicio': () => st.modo === 'correcao' && st.selic.ativo === true && vazio(st.selic.inicio),
    'selic.custas': () => (st.modo === 'selic' || (st.modo === 'correcao' && st.selic.ativo === true)) && Motor.temCustas(st) && !st.selic.custas,
    'multa.natureza': () => st.multa.ativo && !st.multa.natureza,
    'multa.perc': () => st.multa.ativo && !(st.multa.perc > 0),
    'multa.base': () => st.multa.ativo && !st.multa.base,
    'honorarios.base': () => st.honorarios.ativo && !st.honorarios.base,
    'honorarios.perc': () => st.honorarios.ativo && !(st.honorarios.perc > 0),
    'honorarios.causa.valor': () => honCausa() && !(st.honorarios.causa.valor > 0),
    'honorarios.causa.ajuizamento': () => honCausa() && vazio(st.honorarios.causa.ajuizamento),
    'honorarios.causa.decisao': () => honCausa() && (vazio(st.honorarios.causa.decisao) || st.honorarios.causa.decisao < st.honorarios.causa.ajuizamento),
    'honorarios.causa.vencimento': () => honCausa() && (vazio(st.honorarios.causa.vencimento) || st.honorarios.causa.vencimento < st.honorarios.causa.decisao),
    'honorarios.causa.transito': () => honCausa() && vazio(st.honorarios.causa.transito),
  };
  // Prestação de contas (só valem nesta aba; não impedem o demonstrativo)
  Object.assign(REGRAS, {
    'prestacao.contratuais': () => st.prestacao.contratuais === null,
    'prestacao.mesmoPerc': () => st.prestacao.contratuais === true && modsPrest().length > 1 && st.prestacao.mesmoPerc === null,
    'prestacao.perc': () => st.prestacao.contratuais === true && !percPorModalidade() && !(st.prestacao.perc > 0 && st.prestacao.perc <= 100),
    'prestacao.sobreMulta': () => st.prestacao.contratuais === true && st.art523.multa && st.prestacao.sobreMulta === null,
    'prestacao.levantado': () => !(st.prestacao.levantado > 0),
    'prestacao.dataCredito': () => vazio(st.prestacao.dataCredito),
    'prestacao.tratamento': () => !st.prestacao.tratamento,
    'prestacao.conta': () => vazio(st.prestacao.conta),
    'prestacao.cidade': () => vazio(st.prestacao.cidade),
    'prestacao.dataRelatorio': () => vazio(st.prestacao.dataRelatorio),
    'prestacao.assina': () => vazio(st.prestacao.assina),
  });
  let ultimo = null; // último resultado do motor, usado pela aba de prestação de contas
  const modsPrest = () => (ultimo ? Prestacao.modalidades(ultimo) : []);
  const percPorModalidade = () => st.prestacao.mesmoPerc === false && modsPrest().length > 1;
  const honCausa = () => st.honorarios.ativo && st.honorarios.base === 'causa';
  const custasIndiceVisivel = () => st.modo === 'selic' && st.selic.custas === 'indice';
  const honIndiceVisivel = () => st.modo === 'selic' && honCausa();
  function marcarObrigatorios() {
    $$('[data-k]').forEach((el) => {
      if (el.type === 'radio' || el.type === 'checkbox') return;
      const r = REGRAS[el.dataset.k];
      el.classList.toggle('falta', !!(r && r()));
    });
    $$('[data-grupo]').forEach((el) => { const r = REGRAS[el.dataset.grupo]; el.classList.toggle('falta', !!(r && r())); });
    $$('#tDeb tbody tr[data-i]').forEach((tr) => {
      const d = st.debitos[+tr.dataset.i]; if (!d) return;
      $('[data-f="ref"]', tr).classList.toggle('falta', vazio(d.ref));
      $('[data-f="valor"]', tr).classList.toggle('falta', !(d.valor > 0));
      $('[data-f="venc"]', tr).classList.toggle('falta', vazio(d.venc));
    });
    $$('#tCred tbody tr[data-i]').forEach((tr) => {
      const c = st.creditos[+tr.dataset.i]; if (!c) return;
      $('[data-f="descricao"]', tr).classList.toggle('falta', vazio(c.descricao));
      $('[data-f="valor"]', tr).classList.toggle('falta', !(c.valor > 0));
      $('[data-f="data"]', tr).classList.toggle('falta', vazio(c.data));
      const jur = c.juros.ativo && Motor.jurosPermitido(st, c);
      $('[data-f="juros.taxa"]', tr).classList.toggle('falta', jur && !(c.juros.taxa > 0));
      $('[data-f="juros.inicio"]', tr).classList.toggle('falta', jur && (vazio(c.juros.inicio) || !c.juros.confirmado));
    });
  }

  // ---------- formulário ----------
  function montarSelects() {
    const html = Object.values(base.mensais).map((s) => `<option value="${s.id}">${s.nome} (até ${fmtComp(s.ultima)})</option>`).join('');
    $$('.selIndice').forEach((sel) => { sel.innerHTML = html + (sel.closest('#pnCorr') ? '<option value="NENHUM">Sem correção</option>' : ''); });
  }
  function preencherForm() {
    $$('[data-k]').forEach((el) => {
      const v = getK(el.dataset.k);
      if (el.type === 'radio') el.checked = v !== null && v !== undefined && v !== '' && String(v) === el.value;
      else if (el.type === 'checkbox') el.checked = !!v;
      else if (el.dataset.tipo === 'num') el.value = v === null || v === undefined ? '' : fmtNum(v);
      else if (el.dataset.tipo === 'moeda') el.value = v === null || v === undefined ? '' : fmtNum(v, 2);
      else el.value = v ?? '';
    });
    atualizarDocs();
    atualizarVisibilidade();
  }
  function atualizarDocs() {
    $$('[data-tipo="doc"]').forEach((el) => {
      const info = Motor.docInfo(getK(el.dataset.k));
      $(`[data-aviso="${el.dataset.k}"]`).textContent = getK(el.dataset.k) && !info.ok ? 'CPF ou CNPJ não confere. Verifique os números.' : '';
    });
  }
  function atualizarVisibilidade() {
    const corr = st.modo === 'correcao';
    $('#pnSelic').hidden = st.modo !== 'selic';
    $('#pnCorr').hidden = !corr;
    $('[data-so="custasIndice"]').hidden = !custasIndiceVisivel();
    $('#corrDataIni').hidden = st.correcao.inicio !== 'data';
    $('#corrCompFim').hidden = st.correcao.fim !== 'competencia';
    const comJuros = st.juros.taxa > 0;
    $('#boxJurIni').hidden = !comJuros; $('#boxJurCont').hidden = !comJuros;
    $('#jurDataIni').hidden = st.juros.inicio !== 'data';
    $('#boxMarco').hidden = st.selic.ativo !== true;
    $('#boxCorrFim').hidden = st.selic.ativo !== false;
    $('#blMulta').classList.toggle('off', !st.multa.ativo);
    $('#blHon').classList.toggle('off', !st.honorarios.ativo);
    // base da multa: só as opções que se aplicam ao critério escolhido
    const permitidas = Motor.basesMultaPermitidas(st);
    if (st.multa.base && !permitidas.includes(st.multa.base)) st.multa.base = '';
    $$('[data-k="multa.base"]').forEach((r) => { const ok = permitidas.includes(r.value); r.disabled = !ok; r.closest('label').classList.toggle('indisp', !ok); r.checked = r.value === st.multa.base; });
    $('#notaMultaBase').textContent = st.modo === 'selic' ? 'No critério Selic não há valor corrigido nem juros separados: a multa só pode incidir sobre o valor atualizado pela Selic.'
      : st.modo === 'correcao' && st.selic.ativo !== true ? 'A opção (c) só se aplica quando há Selic a partir de setembro de 2024.' : '';
    // honorários
    $('#boxHonCustas').hidden = st.honorarios.base !== 'condenacao';
    $('#boxHonCausa').hidden = !honCausa();
    $('[data-so="honIndice"]').hidden = !honIndiceVisivel();
    $('#notaHonCausa').textContent = st.modo === 'selic'
      ? 'O valor da causa é corrigido pelo índice, sem juros, até a decisão; sobre ele se aplica o percentual. Os honorários são corrigidos pelo índice até o vencimento e, depois, recebem a Selic até a data final. A Selic não começa antes do trânsito em julgado.'
      : 'O valor da causa é corrigido pelo índice dos débitos, sem juros, até a decisão; sobre ele se aplica o percentual. Os honorários são corrigidos até o vencimento e, depois, seguem o índice dos débitos (e a Selic, se escolhida). Os juros de mora correm desde o trânsito em julgado.';
    $('#lblDataFinal').textContent = st.processo.tipoData === 'pagamento' ? 'Data do pagamento' : 'Atualizar até';
    const ini = st.selic.inicio;
    $('#notaMarco').textContent = ini
      ? `O índice e os juros escolhidos valem até ${fmtData(Motor.util.addDias(ini, -1))}. A partir de ${fmtData(ini)}, só a Selic diária do BCB (conta o dia inicial e não o dia final), sem outro índice nem outros juros. Parcelas vencidas depois dessa data recebem a Selic desde o próprio vencimento.`
      : '';
    // confirmação da data
    const precisa = st.processo.tipoData === 'atualizacao' && st.processo.dataFinal && !st.processo.dataConfirmada;
    $('#boxConfirma').hidden = !precisa;
    if (precisa) $('#txtConfirma').textContent = `Confirma a atualização até ${fmtData(st.processo.dataFinal)}?`;
    marcarObrigatorios();
  }
  function ligarForm() {
    $$('[data-k]').forEach((el) => {
      const ev = el.type === 'radio' || el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, () => {
        let v;
        if (el.type === 'radio') { if (!el.checked) return; v = el.value === 'true' ? true : el.value === 'false' ? false : el.value; }
        else if (el.type === 'checkbox') v = el.checked;
        else if (el.dataset.tipo === 'num' || el.dataset.tipo === 'moeda') v = parseNum(el.value);
        else v = el.value;
        setK(el.dataset.k, v);
        // "Sim" na Selic a partir de setembro de 2024: a data de início é 01/09/2024 (alterável)
        if (el.dataset.k === 'selic.ativo' && v === true && !st.selic.inicio) { st.selic.inicio = '2024-09-01'; $('[data-k="selic.inicio"]').value = st.selic.inicio; }
        if (el.tagName === 'SELECT' && el.dataset.k === 'correcao.indice') $$('.selIndice').forEach((s) => { if (s !== el) s.value = v; });
        if (el.dataset.k === 'selic.custas') $$('[data-k="selic.custas"]').forEach((s) => { if (s !== el) s.value = v; });
        if (el.dataset.k === 'processo.tipoData') aoEscolherTipoData(v);
        if (el.dataset.k === 'processo.dataFinal') st.processo.dataConfirmada = !!v; // data digitada pelo usuário = escolha expressa
        if (el.dataset.tipo === 'doc') atualizarDocs();
        atualizarVisibilidade();
        if (el.dataset.k === 'modo') renderCreditos();
        recalcular();
      });
      if (el.dataset.tipo === 'num') el.addEventListener('blur', () => { const v = getK(el.dataset.k); el.value = v === null || v === undefined ? '' : fmtNum(v); });
      if (el.dataset.tipo === 'moeda') el.addEventListener('blur', () => { const v = getK(el.dataset.k); el.value = v === null || v === undefined ? '' : fmtNum(v, 2); });
      if (el.dataset.tipo === 'doc') el.addEventListener('blur', () => { const info = Motor.docInfo(el.value); if (info.ok && info.fmt) { el.value = info.fmt; setK(el.dataset.k, info.fmt); salvar(); } });
    });
    $('#btConfirmarData').addEventListener('click', confirmarData);
    $('#btAlterarData').addEventListener('click', alterarData);
    $('#dlgConfirmar').addEventListener('click', () => { $('#dlgData').close(); confirmarData(); });
    $('#dlgAlterar').addEventListener('click', () => { $('#dlgData').close(); alterarData(); });
    $('#dlgData').addEventListener('cancel', (e) => e.preventDefault()); // exige resposta expressa
  }
  function aoEscolherTipoData(v) {
    if (v === 'atualizacao') propostaHoje();
    else { st.processo.dataConfirmada = !!st.processo.dataFinal; $('#inDataFinal').focus(); }
  }
  function propostaHoje() {
    st.processo.dataFinal = hojeISO();
    st.processo.dataConfirmada = false;
    $('#inDataFinal').value = st.processo.dataFinal;
    $('#txtDlgData').textContent = `Confirma a atualização até ${fmtData(st.processo.dataFinal)}?`;
    atualizarVisibilidade();
    $('#dlgData').showModal();
  }
  function confirmarData() { st.processo.dataConfirmada = true; atualizarVisibilidade(); recalcular(); toast(`Atualização até ${fmtData(st.processo.dataFinal)} confirmada.`); }
  function alterarData() { st.processo.dataConfirmada = false; atualizarVisibilidade(); const el = $('#inDataFinal'); el.focus(); if (el.showPicker) { try { el.showPicker(); } catch (e) { /* navegador sem seletor */ } } }

  // ---------- tabela de débitos ----------
  function renderDebitos() {
    const tb = $('#tDeb tbody');
    $('#acoesDebRodape').hidden = !st.debitos.length;
    podarSelecao();
    if (!st.debitos.length) { tb.innerHTML = '<tr><td colspan="7" class="vazio">Nenhum débito. Use “+ Linha”, “Gerar parcelas mensais” ou “Ler demonstrativo”.</td></tr>'; renderTotDeb(); atualizarSelecao('deb'); return; }
    tb.innerHTML = st.debitos.map((d, i) => `
      <tr data-i="${i}" class="${sel.deb.has(d.id) ? 'marcada' : ''}">
        <td class="sel"><input type="checkbox" data-sel ${sel.deb.has(d.id) ? 'checked' : ''} title="Marcar para editar em bloco"></td>
        <td class="idx">${i + 1}</td>
        <td><input type="text" list="refs" data-f="ref" value="${esc(d.ref)}" placeholder="Referência"></td>
        <td><input type="text" inputmode="decimal" data-f="valor" style="text-align:right" value="${d.valor ? fmtNum(d.valor, 2) : ''}" placeholder="0,00"></td>
        <td><input type="date" data-f="venc" value="${d.venc || ''}"></td>
        <td><input type="text" inputmode="decimal" data-f="mesesManual" style="text-align:right" value="${d.mesesManual === null || d.mesesManual === undefined ? '' : fmtNum(d.mesesManual)}" placeholder="auto"></td>
        <td><button class="btn x" data-del title="Excluir linha">✕</button></td>
      </tr>`).join('');
    renderTotDeb(); marcarObrigatorios(); atualizarSelecao('deb');
  }
  function renderTotDeb() {
    const tot = st.debitos.reduce((s, d) => s + (d.valor || 0), 0);
    $('#tDeb tfoot').innerHTML = st.debitos.length ? `<tr><td></td><td></td><td>${st.debitos.length} lançamento(s)</td><td class="n">${fmtBRL(tot)}</td><td colspan="3"></td></tr>` : '';
  }

  // ---------- seleção e edição em bloco (débitos e créditos) ----------
  const sel = { deb: new Set(), cred: new Set() };
  const ultimoClique = { deb: null, cred: null };
  const listaDe = (tipo) => (tipo === 'deb' ? st.debitos : st.creditos);
  function podarSelecao() {
    for (const tipo of ['deb', 'cred']) { const ids = new Set(listaDe(tipo).map((x) => x.id)); for (const id of [...sel[tipo]]) if (!ids.has(id)) sel[tipo].delete(id); }
  }
  function atualizarSelecao(tipo) {
    const lista = listaDe(tipo), n = sel[tipo].size;
    const todos = $(tipo === 'deb' ? '#selTodosDeb' : '#selTodosCred');
    todos.checked = lista.length > 0 && n === lista.length; todos.indeterminate = n > 0 && n < lista.length; todos.disabled = !lista.length;
    const bt = $(tipo === 'deb' ? '#btBlocoDeb' : '#btBlocoCred');
    bt.disabled = !n; bt.textContent = n ? `Editar em bloco (${n})` : 'Editar em bloco';
  }
  function ligarSelecao(tipo) {
    const tabela = $(tipo === 'deb' ? '#tDeb' : '#tCred');
    tabela.querySelector('tbody').addEventListener('click', (e) => {
      const cb = e.target.closest('[data-sel]'); if (!cb) return;
      const tr = cb.closest('tr[data-i]'), i = +tr.dataset.i, lista = listaDe(tipo);
      // Shift + clique marca (ou desmarca) o intervalo desde o último clique
      const faixa = e.shiftKey && ultimoClique[tipo] !== null ? [Math.min(i, ultimoClique[tipo]), Math.max(i, ultimoClique[tipo])] : [i, i];
      for (let k = faixa[0]; k <= faixa[1]; k++) { const id = lista[k].id; if (cb.checked) sel[tipo].add(id); else sel[tipo].delete(id); }
      ultimoClique[tipo] = i;
      $$('tr[data-i]', tabela).forEach((r) => { const it = lista[+r.dataset.i]; const on = sel[tipo].has(it.id); r.classList.toggle('marcada', on); $('[data-sel]', r).checked = on; });
      atualizarSelecao(tipo);
    });
    $(tipo === 'deb' ? '#selTodosDeb' : '#selTodosCred').addEventListener('change', (e) => {
      sel[tipo] = new Set(e.target.checked ? listaDe(tipo).map((x) => x.id) : []);
      ultimoClique[tipo] = null;
      if (tipo === 'deb') renderDebitos(); else renderCreditos();
    });
    $(tipo === 'deb' ? '#btBlocoDeb' : '#btBlocoCred').addEventListener('click', () => abrirBloco(tipo));
  }
  const CAMPOS_BLOCO = {
    deb: [['ref', 'Referência', 'texto'], ['valor', 'Valor originário', 'moeda'], ['venc', 'Vencimento', 'data'], ['mesesManual', 'Meses (ajuste)', 'meses']],
    cred: [['descricao', 'Descrição', 'texto'], ['valor', 'Valor', 'moeda'], ['data', 'Data (início da correção)', 'data'], ['criterio', 'Correção', 'criterio']],
  };
  const bloco = { tipo: 'deb' };
  function abrirBloco(tipo) {
    const n = sel[tipo].size; if (!n) { toast('Marque um ou mais lançamentos na primeira coluna.'); return; }
    bloco.tipo = tipo;
    const nome = tipo === 'deb' ? `débito${n > 1 ? 's' : ''}` : `lançamento${n > 1 ? 's' : ''}`;
    $('#bTitulo').textContent = tipo === 'deb' ? 'Editar débitos em bloco' : 'Editar depósitos e penhoras em bloco';
    $('#bInfo').innerHTML = `<b>${n} ${nome} marcado${n > 1 ? 's' : ''}.</b> Escolha o campo e o novo conteúdo. Só esse campo muda; os demais campos de cada ${tipo === 'deb' ? 'débito' : 'lançamento'} ficam como estão.`;
    $('#bCampo').innerHTML = '<option value="">Selecione o campo…</option>' + CAMPOS_BLOCO[tipo].map(([k, r]) => `<option value="${k}">${r}</option>`).join('');
    $('#bCampo').classList.add('falta');
    $('#bValorBox').innerHTML = ''; $('#bNota').textContent = '';
    $('#dlgBloco').showModal();
  }
  function campoBloco() { return CAMPOS_BLOCO[bloco.tipo].find(([k]) => k === $('#bCampo').value); }
  function montarValorBloco() {
    const c = campoBloco(), box = $('#bValorBox');
    $('#bCampo').classList.toggle('falta', !c);
    if (!c) { box.innerHTML = ''; $('#bNota').textContent = ''; return; }
    const [k, rot, tp] = c;
    let input;
    if (tp === 'texto') input = `<input type="text" id="bValor" list="${bloco.tipo === 'deb' ? 'refs' : 'refsCred'}" placeholder="${rot}">`;
    else if (tp === 'moeda') input = '<input type="text" id="bValor" inputmode="decimal" placeholder="0,00" style="text-align:right">';
    else if (tp === 'data') input = '<input type="date" id="bValor">';
    else if (tp === 'meses') input = '<input type="text" id="bValor" inputmode="decimal" placeholder="em branco = contagem automática">';
    else input = `<select id="bValor"><option value="">Selecione…</option>${opcoesCriterio('')}</select>`;
    box.innerHTML = `<label class="campo">Novo conteúdo de “${rot}”${input}</label>`;
    const notas = {
      ref: 'A referência de todos os marcados fica igual. Referência começando com “Custas” passa a ser tratada como custas (só correção).',
      venc: 'Todos os marcados passam a ter o mesmo vencimento.',
      mesesManual: 'Deixe em branco para voltar à contagem automática de meses em todos os marcados.',
      data: 'Nos lançamentos com juros, “Juros desde” passa a ser a nova data e precisa ser confirmada de novo.',
    };
    $('#bNota').textContent = notas[k] || '';
    const el = $('#bValor');
    const marcar = () => el.classList.toggle('falta', tp !== 'meses' && !el.value.trim());
    el.addEventListener('input', marcar); el.addEventListener('change', marcar); marcar(); el.focus();
  }
  function aplicarBloco() {
    const c = campoBloco(); if (!c) { toast('Escolha o campo a alterar.'); return; }
    const [k, rot, tp] = c, bruto = $('#bValor').value.trim();
    let v = bruto;
    if (tp === 'moeda') { v = parseNum(bruto); if (!(v > 0)) { toast('Informe um valor maior que zero.'); return; } }
    else if (tp === 'meses') { v = bruto === '' ? null : parseNum(bruto); if (bruto !== '' && (v === null || v < 0)) { toast('Informe um número de meses válido ou deixe em branco.'); return; } }
    else if (!bruto) { toast(`Informe o novo conteúdo de “${rot}”.`); return; }
    const alvo = listaDe(bloco.tipo).filter((x) => sel[bloco.tipo].has(x.id));
    let reconfirmar = 0;
    alvo.forEach((x) => {
      x[k] = v;
      if (bloco.tipo === 'cred' && k === 'data' && x.juros && x.juros.ativo) { x.juros.inicio = v; x.juros.confirmado = false; reconfirmar++; }
      if (bloco.tipo === 'cred' && k === 'criterio' && !Motor.jurosPermitido(st, x)) x.juros.ativo = false;
    });
    if (bloco.tipo === 'deb') renderDebitos(); else renderCreditos();
    recalcular(); $('#dlgBloco').close();
    toast(`“${rot}” alterado em ${alvo.length} ${bloco.tipo === 'deb' ? 'débito(s)' : 'lançamento(s)'}.${reconfirmar ? ` Confirme os juros de ${reconfirmar}.` : ''}`, 4000);
  }
  function excluirBloco() {
    const n = sel[bloco.tipo].size; if (!n) return;
    if (!confirm(`Excluir os ${n} ${bloco.tipo === 'deb' ? 'débito(s)' : 'lançamento(s)'} marcados?`)) return;
    if (bloco.tipo === 'deb') { st.debitos = st.debitos.filter((d) => !sel.deb.has(d.id)); sel.deb.clear(); renderDebitos(); }
    else { st.creditos = st.creditos.filter((c) => !sel.cred.has(c.id)); sel.cred.clear(); renderCreditos(); }
    recalcular(); $('#dlgBloco').close(); toast(`${n} excluído(s).`);
  }
  function opcoesCriterio(v) {
    return [['debitos', 'Mesmo critério dos débitos'], ['SELIC', 'Selic'], ...Object.values(base.mensais).map((s) => [s.id, s.nome]), ['NENHUM', 'Sem correção']]
      .map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('');
  }
  function ligarDebitos() {
    const tb = $('#tDeb tbody');
    tb.addEventListener('input', (e) => {
      const el = e.target, tr = el.closest('tr[data-i]'); if (!tr || !el.dataset.f) return;
      const d = st.debitos[+tr.dataset.i];
      if (el.dataset.f === 'valor') { d.valor = parseNum(el.value) || 0; renderTotDeb(); }
      else if (el.dataset.f === 'mesesManual') { const n = parseNum(el.value); d.mesesManual = el.value.trim() === '' ? null : n; }
      else d[el.dataset.f] = el.value;
      recalcular();
    });
    tb.addEventListener('blur', (e) => {
      const el = e.target, tr = el.closest('tr[data-i]'); if (!tr) return;
      if (el.dataset.f === 'valor') { const d = st.debitos[+tr.dataset.i]; if (d.valor) el.value = fmtNum(d.valor, 2); }
      marcarObrigatorios();
    }, true);
    tb.addEventListener('click', (e) => {
      if (!e.target.closest('[data-del]')) return;
      st.debitos.splice(+e.target.closest('tr').dataset.i, 1); renderDebitos(); recalcular();
    });
    tb.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const tr = e.target.closest('tr[data-i]'); if (!tr) return;
      e.preventDefault();
      const i = +tr.dataset.i;
      if (i === st.debitos.length - 1) addDebito();
      else $(`tr[data-i="${i + 1}"] input[data-f="${e.target.dataset.f}"]`, tb)?.focus();
    });
  }
  function addDebito(foco = true) {
    const ult = st.debitos[st.debitos.length - 1];
    st.debitos.push({ id: novoId('d'), ref: ult ? ult.ref : '', valor: 0, venc: '', mesesManual: null });
    renderDebitos(); recalcular();
    if (foco) $(`#tDeb tr[data-i="${st.debitos.length - 1}"] input[data-f="${ult ? 'valor' : 'ref'}"]`)?.focus();
  }

  // ---------- créditos ----------
  function renderCreditos() {
    const tb = $('#tCred tbody');
    podarSelecao();
    if (!st.creditos.length) { tb.innerHTML = '<tr><td colspan="10" class="vazio">Nenhum depósito ou penhora lançado.</td></tr>'; atualizarSelecao('cred'); return; }
    const opcoes = opcoesCriterio;
    tb.innerHTML = st.creditos.map((c, i) => {
      const permitido = Motor.jurosPermitido(st, c);
      const jur = c.juros.ativo && permitido;
      return `
      <tr data-i="${i}" class="${sel.cred.has(c.id) ? 'marcada' : ''}">
        <td class="sel"><input type="checkbox" data-sel ${sel.cred.has(c.id) ? 'checked' : ''} title="Marcar para editar em bloco"></td>
        <td class="idx">${i + 1}</td>
        <td><input type="text" data-f="descricao" list="refsCred" value="${esc(c.descricao)}" placeholder="Ex.: Penhora on-line (ev. 286)"></td>
        <td><input type="text" inputmode="decimal" data-f="valor" style="text-align:right" value="${c.valor ? fmtNum(c.valor, 2) : ''}" placeholder="0,00"></td>
        <td><input type="date" data-f="data" value="${c.data || ''}"></td>
        <td><select data-f="criterio">${opcoes(c.criterio)}</select></td>
        <td style="text-align:center"><input type="checkbox" data-f="juros.ativo" ${jur ? 'checked' : ''} ${permitido ? '' : 'disabled title="A Selic já engloba os juros"'}></td>
        <td><input type="text" inputmode="decimal" data-f="juros.taxa" style="text-align:right" value="${fmtNum(c.juros.taxa)}" ${jur ? '' : 'disabled'}></td>
        <td><div class="linha" style="gap:4px;flex-wrap:nowrap"><input type="date" data-f="juros.inicio" value="${c.juros.inicio || ''}" ${jur ? '' : 'disabled'}>${jur && !c.juros.confirmado ? '<button class="btn min ok" data-confirmar>Confirmar</button>' : ''}</div></td>
        <td><button class="btn x" data-del title="Excluir">✕</button></td>
      </tr>`;
    }).join('');
    marcarObrigatorios(); atualizarSelecao('cred');
  }
  function ligarCreditos() {
    const tb = $('#tCred tbody');
    const upd = (e) => {
      const el = e.target, tr = el.closest('tr[data-i]'); if (!tr || !el.dataset.f) return;
      const c = st.creditos[+tr.dataset.i];
      const f = el.dataset.f;
      if (f === 'valor') c.valor = parseNum(el.value) || 0;
      else if (f === 'juros.ativo') {
        c.juros.ativo = el.checked;
        if (el.checked) { c.juros.inicio = c.data || ''; c.juros.confirmado = false; }  // copia a data da correção, a confirmar
        renderCreditos();
        if (el.checked) { $(`#tCred tr[data-i="${tr.dataset.i}"] [data-f="juros.inicio"]`)?.focus(); toast('Data da correção copiada para os juros. Altere se for o caso e confirme.', 4000); }
      } else if (f === 'juros.taxa') c.juros.taxa = parseNum(el.value) || 0;
      else if (f === 'juros.inicio') { c.juros.inicio = el.value; if (c.juros.confirmado) { c.juros.confirmado = false; renderCreditos(); $(`#tCred tr[data-i="${tr.dataset.i}"] [data-f="juros.inicio"]`)?.focus(); } }
      else if (f === 'criterio') { c.criterio = el.value; renderCreditos(); }
      else c[f] = el.value;
      marcarObrigatorios();
      recalcular();
    };
    tb.addEventListener('input', (e) => { if (e.target.tagName !== 'SELECT' && e.target.type !== 'checkbox') upd(e); });
    tb.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT' || e.target.type === 'checkbox') upd(e); });
    tb.addEventListener('blur', () => marcarObrigatorios(), true);
    tb.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-i]'); if (!tr) return;
      if (e.target.closest('[data-del]')) { st.creditos.splice(+tr.dataset.i, 1); renderCreditos(); recalcular(); return; }
      if (e.target.closest('[data-confirmar]')) {
        const c = st.creditos[+tr.dataset.i];
        if (!c.juros.inicio) { toast('Informe a data de início dos juros.'); return; }
        c.juros.confirmado = true; renderCreditos(); recalcular(); toast(`Juros desde ${fmtData(c.juros.inicio)} confirmados.`);
      }
    });
  }

  // ---------- cálculo e resultado ----------
  let tCalc = null;
  function recalcular() { salvar(); marcarObrigatorios(); clearTimeout(tCalc); tCalc = setTimeout(calcularAgora, 120); }
  function calcularAgora() { const r = Motor.calcular(st, base); ultimo = r; renderPainel(r); renderMemoria(r); renderPrest(); }

  // ---------- prestação de contas (segunda aba, sobre o mesmo cálculo) ----------
  const naPrest = () => !$('#telaPrest').hidden;
  function irPara(aba) {
    const p = aba === 'prest';
    if (p) {
      if (!st.prestacao.tratamento) st.prestacao.tratamento = Prestacao.sugerirTratamento(st);
      if (!st.prestacao.validado) st.prestacao.dataRelatorio = hojeISO();
      preencherForm(); salvar();
    }
    $('#abasProg').hidden = false;
    $('#telaCalc').hidden = p; $('#telaPrest').hidden = !p;
    $('#abaCalc').classList.toggle('on', !p); $('#abaPrest').classList.toggle('on', p);
    $('#abaCalc').setAttribute('aria-selected', !p); $('#abaPrest').setAttribute('aria-selected', p);
    window.scrollTo(0, 0);
    calcularAgora();
  }
  function renderPrest() {
    if (!naPrest() || !ultimo) return;
    const r = ultimo, c = Prestacao.calcular(st, r), p = st.prestacao, d = c.deb, { pct, reais } = Prestacao.util;
    const D = Prestacao.descricoes(st, c), R = (x) => fmtBRL(reais(x)), pr = (v) => (d.total > 0 ? pct(Math.round(v / d.total * 1e6)) : '');
    $('#pVinculo').innerHTML = `Ligada ao cálculo <b>${esc(st.processo.numero || '(sem número)')}</b>: ${esc(st.processo.autor || '(autor)')} × ${esc(st.processo.reu || '(réu)')}${st.processo.dataFinal ? `, ${st.processo.tipoData === 'pagamento' ? 'na data do pagamento' : 'atualizado até'} ${fmtData(st.processo.dataFinal)}` : ''}. O que mudar lá muda aqui.`;
    // 1. composição, já agrupada
    const L = (rot, v, cls = '') => `<tr class="${cls}"><td>${esc(rot)}</td><td class="n">${fmtBRL(v)}</td><td class="n">${pr(v)}</td></tr>`;
    let h = '<div class="tabela-wrap"><table class="t-prest"><thead><tr><th>Rubrica</th><th class="n">Valor</th><th class="n">Proporção do débito</th></tr></thead><tbody>';
    h += L('Indenização', c.baseInd, 'sub') + L('Indenização atualizada', d.indenizacao, 'det') + (d.multa523 > 0 ? L('Multa do art. 523 do CPC', d.multa523, 'det') : '');
    h += L('Retorno de custas', d.custas, 'sub');
    h += L('Honorários sucumbenciais', d.honConhecimento + d.honCumprimento, 'sub') + L('Fase de conhecimento', d.honConhecimento, 'det') + L('Fase de cumprimento de sentença (art. 523)', d.honCumprimento, 'det');
    h += L('Total do débito', d.total, 'tot') + '</tbody></table></div>';
    $('#pComposicao').innerHTML = h;
    // 2. perguntas conforme o caso
    const com = p.contratuais === true, varias = c.mods.length > 1;
    $('#pBoxMesmo').hidden = !(com && varias); $('#pBoxPerc').hidden = !com || c.porModalidade; $('#pBoxMulta').hidden = !(com && d.multa523 > 0);
    const box = $('#pModalidades'); box.hidden = !(com && varias);
    const chave = JSON.stringify([c.mods.map((m) => [m.chave, m.nome]), c.porModalidade]);
    if (box.dataset.chave !== chave) { // só remonta quando muda a lista: não atrapalha quem está digitando
      box.dataset.chave = chave;
      box.innerHTML = `<div class="tabela-wrap"><table class="t-prest"><thead><tr><th>Modalidade de indenização</th><th class="n">Valor atualizado</th><th class="n" style="width:150px">Percentual (%)</th><th class="n">Honorários contratuais</th></tr></thead><tbody>${c.mods.map((m) => `<tr data-mod="${esc(m.chave)}"><td>${esc(m.nome)}</td><td class="n" data-v></td><td class="n">${c.porModalidade ? `<input type="text" inputmode="decimal" data-perc style="text-align:right">` : '<span data-p></span>'}</td><td class="n" data-h></td></tr>`).join('')}</tbody></table></div><p class="nota">As modalidades vêm da coluna “Referência” dos débitos. Parcelas da mesma natureza (Mensalidade 01/2024, 02/2024…) contam como uma só.</p>`;
    }
    c.mods.forEach((m) => {
      const tr = $$('tr[data-mod]', box).find((x) => x.dataset.mod === m.chave); if (!tr) return;
      $('[data-v]', tr).textContent = fmtBRL(m.valor); $('[data-h]', tr).textContent = fmtBRL(m.contratuais);
      const i = $('[data-perc]', tr);
      if (i) { if (document.activeElement !== i) i.value = m.perc === null || m.perc === undefined ? '' : fmtNum(m.perc); i.classList.toggle('falta', !(m.perc >= 0 && m.perc <= 100 && m.perc !== null)); }
      else $('[data-p]', tr).textContent = m.perc ? `${fmtNum(m.perc)}%` : '';
    });
    // 4. proporção e distribuição
    const temL = c.levantadoC > 0;
    const T = (rot, como, k, cls = '') => `<tr class="${cls}"><td>${esc(rot)}</td><td>${esc(como)}</td><td class="n">${R(c.debC[k])}</td><td class="n">${k === 'total' ? '100%' : pct(c.perc[k])}</td><td class="n">${temL ? R(c.rec[k]) : ''}</td></tr>`;
    if (!(d.total > 0) || p.contratuais === null) h = `<div class="vazio">${d.total > 0 ? 'Responda se existem honorários contratuais para ver a divisão.' : 'A divisão aparece quando o cálculo do débito tiver valores.'}</div>`;
    else {
      h = '<div class="tabela-wrap"><table class="t-prest"><thead><tr><th>Destinação</th><th>Como é calculada</th><th class="n">Parcela no débito</th><th class="n">Proporção</th><th class="n">Do valor levantado</th></tr></thead><tbody>';
      h += T('Indenização líquida do cliente', D.cliente[1], 'cliente') + T('Retorno de custas processuais', D.custas[1], 'custas') + T('Honorários advocatícios', D.honorarios[1], 'honorarios');
      h += T('Honorários contratuais', '', 'contratuais', 'det') + T('Honorários sucumbenciais', '', 'sucumbenciais', 'det') + T('Total', '', 'total', 'tot') + '</tbody></table></div>';
      const aj = c.rec.ajuste;
      h += `<p class="nota">Os coeficientes não são arredondados; só o resultado em reais vai para centavos.${temL ? (aj ? ` Ajuste de ${R(Math.abs(aj))} ${c.bruto.honorarios > 0 ? 'nos honorários' : 'na indenização'} para a soma fechar em ${R(c.levantadoC)}.` : ` A soma fecha em ${R(c.levantadoC)} sem nenhum ajuste.`) : ''}</p>`;
    }
    $('#pDistribuicao').innerHTML = h;
    // conferência
    const kpi = (rot, v, cls = '') => `<div class="kpi ${cls}"><span>${rot}</span><b>${R(v)}</b></div>`;
    h = kpi('Valor levantado', c.levantadoC) + kpi('Indenização do cliente', c.rec.cliente) + kpi('Custas', c.rec.custas) + kpi('Honorários contratuais', c.rec.contratuais) + kpi('Honorários sucumbenciais', c.rec.sucumbenciais) + kpi('Fica no escritório', c.rec.honorarios) + kpi('A repassar ao cliente', c.repasseC, 'saldo');
    if (p.contratuais === null || !temL) h = '<div class="nota" style="margin:0">Responda às perguntas e informe o valor levantado para ver a divisão.</div>';
    c.avisos.forEach((x) => { h += `<div class="pend"><b>Atenção:</b> ${esc(x)}</div>`; });
    if (c.pendencias.length) h += `<div class="pend"><b>Falta:</b><ul>${c.pendencias.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    const mudou = c.pronto && p.validado && !c.validado;
    if (mudou) h += '<div class="pend"><b>Validação desfeita:</b> algum dado mudou depois da conferência. Confira de novo.</div>';
    h += `<label class="valida"><input type="checkbox" id="pValida" ${c.validado ? 'checked' : ''} ${c.pronto ? '' : 'disabled'}><span>Conferi os cálculos e valido a divisão acima.</span></label>`;
    const off = c.validado ? '' : 'disabled title="Confira e valide os cálculos primeiro"';
    h += `<button class="btn pri" id="pGerar" ${off}>Gerar Prestação de Contas</button>`;
    h += `<div class="linha"><button class="btn min" id="pWord" ${off}>Em Word, para editar</button><button class="btn min" id="pExcel" ${off}>Planilha (Excel)</button></div>`;
    h += '<div class="nota" style="margin:0">Para retomar esta prestação de contas depois, guarde a planilha gerada aqui. O demonstrativo da outra aba não leva os honorários contratuais.</div>';
    const foco = document.activeElement && document.activeElement.id;
    $('#pPainel').innerHTML = h;
    if (foco === 'pValida') $('#pValida').focus();
    $('#pValida').addEventListener('change', (e) => { st.prestacao.validado = e.target.checked ? c.assinatura : ''; salvar(); renderPrest(); });
    $('#pGerar').addEventListener('click', () => exportarPrest('pdf'));
    $('#pWord').addEventListener('click', () => exportarPrest('word'));
    $('#pExcel').addEventListener('click', () => exportarPrest('excel'));
    marcarObrigatorios();
  }
  async function exportarPrest(tipo) {
    const r = Motor.calcular(st, base), c = Prestacao.calcular(st, r);
    if (!c.validado) { toast('Confira e valide os cálculos antes de gerar.'); renderPrest(); return; }
    try {
      toast({ pdf: 'Gerando a prestação de contas…', word: 'Gerando o Word…', excel: 'Gerando a planilha…' }[tipo], 4000);
      if (tipo === 'pdf') await Prestacao.gerarPdf(st, r, c); else if (tipo === 'word') await Prestacao.gerarWord(st, r, c); else await Relatorios.gerarExcel(st, r, base, c);
      toast('Arquivo gerado. Confira a pasta de downloads.');
    } catch (e) { console.error(e); toast('Falha ao gerar: ' + e.message, 6000); }
  }
  function ligarPrest() {
    $('#btPrestTopo').addEventListener('click', () => irPara('prest'));
    $('#abaPrest').addEventListener('click', () => irPara('prest'));
    $('#abaCalc').addEventListener('click', () => irPara('calc'));
    $('#pModalidades').addEventListener('input', (e) => { const tr = e.target.closest('tr[data-mod]'); if (!tr) return; st.prestacao.percs[tr.dataset.mod] = parseNum(e.target.value); recalcular(); });
  }
  function renderPainel(r) {
    const t = r.totais, p = $('#painel');
    const kpi = (rot, v, cls = '') => `<div class="kpi ${cls}"><span>${rot}</span><b>${fmtBRL(v)}</b></div>`;
    let h = '';
    h += kpi('Débitos (com multa)', t.principal);
    if (r.custas.length) h += kpi('Custas', t.custas);
    if (st.honorarios.ativo) h += kpi(`Honorários ${fmtNum(st.honorarios.perc || 0)}%${st.honorarios.base === 'causa' ? ' (causa)' : ''}`, t.honorarios);
    if (st.art523.multa) h += kpi('Multa art. 523 (10%)', t.multa523);
    if (st.art523.honorarios) h += kpi('Honorários art. 523 (10%)', t.hon523);
    h += kpi('Total do débito atualizado', t.totalDebito);
    if (r.creditos.length) h += kpi('(-) Créditos atualizados', t.creditos);
    h += kpi(r.creditos.length ? 'Saldo remanescente' : 'Total', t.saldo, 'saldo');
    if (st.processo.dataFinal) h += `<div class="nota">${st.processo.tipoData === 'pagamento' ? 'Pagamento em' : 'Atualizado até'} ${fmtData(st.processo.dataFinal)}${st.processo.tipoData === 'atualizacao' && !st.processo.dataConfirmada ? ' (a confirmar)' : ''}.</div>`;
    if (r.pendencias.length) h += `<div class="pend"><b>Falta preencher para concluir:</b><ul>${r.pendencias.slice(0, 12).map((x) => `<li>${esc(x)}</li>`).join('')}${r.pendencias.length > 12 ? `<li>e mais ${r.pendencias.length - 12}…</li>` : ''}</ul></div>`;
    if (r.errosUnicos.length) {
      h += `<div class="erro"><b>Não foi possível calcular:</b><ul style="margin:4px 0 0;padding-left:18px">${r.errosUnicos.slice(0, 5).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
      if (r.erroIndice && r.erroIndice.codigo === 'INDICE_FUTURO') h += `<button class="btn min" id="btUsarUltima" style="margin-top:6px">Aplicar o índice até ${fmtComp(r.erroIndice.ultima)} (último publicado)</button>`;
      h += '</div>';
    }
    if (r.selicIncompleta) h += `<div class="pend"><b>Atenção:</b> a Selic publicada vai até ${fmtData(base.selic.ultimo)}. Dias úteis depois disso e antes da data final ficaram sem taxa. Use “Base de índices” para buscar os dias novos.</div>`;
    if (r.pronto) h += '<div class="okbox">Cálculo completo. Pode gerar o relatório.</div>';
    h += `<div class="linha"><button class="btn pri" id="btPdf" ${r.pronto ? '' : 'disabled'}>Gerar PDF</button><button class="btn pri" id="btXlsx" ${r.pronto ? '' : 'disabled'}>Gerar Excel</button></div>`;
    h += `<button class="btn" id="btPrest" ${r.pronto ? '' : 'disabled title="Conclua o cálculo primeiro"'}>Prestação de Contas</button>`;
    p.innerHTML = h;
    $('#btUsarUltima')?.addEventListener('click', () => { st.correcao.fim = 'competencia'; st.correcao.compFim = r.erroIndice.ultima; if (st.selic.ativo) toast('Com a Selic ligada o índice para em ago/2024; confira a data.'); preencherForm(); recalcular(); });
    $('#btPdf').addEventListener('click', () => exportar('pdf'));
    $('#btXlsx').addEventListener('click', () => exportar('excel'));
    $('#btPrest').addEventListener('click', () => irPara('prest'));
  }
  function renderMemoria(r) {
    const el = $('#memoria');
    $('#tagLinhas').textContent = `${r.linhas.length} linha(s)`;
    if (!st.modo) { el.innerHTML = '<div class="vazio">Escolha o critério de atualização (Selic ou correção monetária e juros) para ver a memória de cálculo.</div>'; return; }
    if (!r.linhas.length) { el.innerHTML = '<div class="vazio">A memória de cálculo aparece aqui quando houver débitos com valor e vencimento.</div>'; return; }
    const cols = Relatorios.colunasMemoria(st);
    const linha = (l) => `<tr>${cols.map((c) => `<td class="${c.num ? 'n' : ''}">${esc(c.txt(l))}</td>`).join('')}</tr>`;
    const nCols = cols.length;
    const sub = (rot, v) => `<tr class="sub"><td colspan="${nCols - 1}">${rot}</td><td class="n">${fmtNum(v, 2)}</td></tr>`;
    const t = r.totais;
    let h = `<p class="nota" style="margin:0 0 8px">${esc(Relatorios.cabecalhoMemoria(st, r))}</p>`;
    h += `<div class="tabela-wrap memoria" style="max-height:520px"><table><thead><tr>${cols.map((c) => `<th class="${c.num ? 'n' : ''}">${esc(c.titulo)}</th>`).join('')}</tr></thead><tbody>`;
    h += r.principais.map(linha).join('');
    if (r.principais.length) h += sub('Subtotal dos débitos', t.principal);
    if (r.custas.length) { h += r.custas.map(linha).join(''); h += sub('Total das custas processuais', t.custas); }
    if (st.honorarios.ativo) h += sub(r.honCausa ? `Honorários de sucumbência (${fmtNum(st.honorarios.perc)}% sobre o valor atualizado da causa; etapas abaixo)` : `Honorários de sucumbência (${fmtNum(st.honorarios.perc)}%)`, t.honorarios);
    h += sub('Subtotal', t.subtotal);
    if (st.art523.honorarios) h += sub('Honorários de 10% (art. 523 do CPC)', t.hon523);
    if (st.art523.multa) h += sub('Multa de 10% (art. 523 do CPC)', t.multa523);
    h += `<tr class="tot"><td colspan="${nCols - 1}">Total do débito atualizado</td><td class="n">${fmtNum(t.totalDebito, 2)}</td></tr>`;
    r.creditos.forEach((c) => { h += `<tr><td colspan="${nCols - 1}">(-) ${esc(c.descricao)} · ${fmtBRL(c.valor)} em ${fmtData(c.data)}${c.fatorSelic !== 1 ? ` · fator Selic ${fmtNum(c.fatorSelic, 8)}` : ''}${c.idxIni ? ` · índice ${fmtNum(c.idxIni, 2)} → ${fmtNum(c.idxFim, 2)}` : ''}${c.juros ? ` · juros ${fmtNum(c.juros, 2)}` : ''}</td><td class="n" style="color:var(--ok)">-${fmtNum(c.atualizado, 2)}</td></tr>`; });
    if (r.creditos.length) h += `<tr class="tot"><td colspan="${nCols - 1}">Saldo remanescente</td><td class="n">${fmtNum(t.saldo, 2)}</td></tr>`;
    h += '</tbody></table></div>';
    if (r.honCausa && r.honCausa.etapas.length) {
      h += `<h3 style="font-size:13.5px;margin:16px 0 6px">Honorários sobre o valor atualizado da causa</h3><div class="tabela-wrap memoria"><table><thead><tr><th>Etapa</th><th>Cálculo</th><th class="n">Valor</th></tr></thead><tbody>`;
      h += r.honCausa.etapas.map((e) => `<tr><td>${esc(e.rot)}</td><td>${esc(e.calc)}</td><td class="n">${fmtNum(e.valor, 2)}</td></tr>`).join('');
      h += `<tr class="tot"><td colspan="2">Honorários atualizados até ${fmtData(st.processo.dataFinal)}</td><td class="n">${fmtNum(r.honCausa.atualizado, 2)}</td></tr></tbody></table></div>`;
    }
    el.innerHTML = h;
  }

  // ---------- exportação ----------
  async function exportar(tipo) {
    const r = Motor.calcular(st, base);
    if (!r.pronto) { toast('Complete os dados antes de gerar o relatório.'); return; }
    try {
      toast(tipo === 'pdf' ? 'Gerando PDF…' : 'Gerando Excel…', 4000);
      if (tipo === 'pdf') await Relatorios.gerarPdf(st, r, base); else await Relatorios.gerarExcel(st, r, base);
      toast('Arquivo gerado. Confira a pasta de downloads.');
    } catch (e) { console.error(e); toast('Falha ao gerar: ' + e.message, 6000); }
  }

  // ---------- diálogos ----------
  function ligarDialogos() {
    $$('dialog [data-fechar]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
    // Editar em bloco
    ligarSelecao('deb'); ligarSelecao('cred');
    $('#bCampo').addEventListener('change', montarValorBloco);
    $('#bAplicar').addEventListener('click', aplicarBloco);
    $('#bExcluir').addEventListener('click', excluirBloco);
    $('#bValorBox').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); aplicarBloco(); } });
    // Parcelas
    $('#btParcelas').addEventListener('click', () => $('#dlgParcelas').showModal());
    const infoParc = () => {
      const ini = $('#pIni').value, fim = $('#pFim').value;
      const n = ini && fim && fim >= ini ? listaParcelas(ini, fim).length : 0;
      $('#pInfo').textContent = n ? `${n} parcela(s), vencendo todo mês no dia ${+ini.slice(8)}.` : 'As parcelas vencem todo mês no mesmo dia do primeiro vencimento.';
    };
    ['#pIni', '#pFim'].forEach((s) => $(s).addEventListener('input', infoParc));
    $('#pGerar').addEventListener('click', () => {
      const ref = $('#pRef').value.trim(), valor = parseNum($('#pValor').value), ini = $('#pIni').value, fim = $('#pFim').value;
      if (!ref || !(valor > 0) || !ini || !fim || fim < ini) { toast('Preencha referência, valor e o período.'); return; }
      const datas = listaParcelas(ini, fim);
      st.debitos = st.debitos.filter((d) => d.ref || d.valor || d.venc);
      datas.forEach((venc) => st.debitos.push({ id: novoId('d'), ref, valor, venc, mesesManual: null }));
      renderDebitos(); recalcular(); $('#dlgParcelas').close(); toast(`${datas.length} parcela(s) adicionada(s).`);
    });
    // Ler demonstrativo
    $('#btImportar').addEventListener('click', () => { imp.linhas = []; imp.cand = []; imp.arquivo = null; $('#iPdf').value = ''; $('#iLerLocal').disabled = true; $('#iLerClaude').disabled = true; renderConf(true); $('#dlgImport').showModal(); });
    $$('#dlgImport .abas button').forEach((b) => b.addEventListener('click', () => {
      $$('#dlgImport .abas button').forEach((x) => x.classList.toggle('on', x === b));
      $$('#dlgImport [data-painel]').forEach((p) => { p.hidden = p.dataset.painel !== b.dataset.aba; });
    }));
    $('#iPdf').addEventListener('change', (e) => {
      imp.arquivo = e.target.files[0] || null;
      $('#iLerLocal').disabled = !imp.arquivo; $('#iLerClaude').disabled = !imp.arquivo;
      if (imp.arquivo) lerLocal();
    });
    $('#iLerLocal').addEventListener('click', lerLocal);
    $('#iLerClaude').addEventListener('click', lerClaude);
    $('#iCfgClaude').addEventListener('click', abrirCfgClaude);
    $('#cSalvar').addEventListener('click', () => { const k = $('#cKey').value.trim(); if (!k) { toast('Cole a chave da API.'); return; } ls.set(CHAVE_CLAUDE, k); $('#dlgClaude').close(); toast('Chave salva neste navegador.'); if (imp.pendenteClaude) { imp.pendenteClaude = false; lerClaude(); } });
    $('#cRemover').addEventListener('click', () => { ls.del(CHAVE_CLAUDE); $('#cKey').value = ''; $('#dlgClaude').close(); toast('Chave removida deste navegador.'); });
    $('#iAnalisar').addEventListener('click', () => { imp.linhas = $('#iTexto').value.split(/\r?\n/); imp.origem = 'texto colado'; imp.modo = 'local'; renderConf(); });
    ['#iColValor', '#iColData'].forEach((s) => $(s).addEventListener('change', () => renderConf()));
    $('#iRefPadrao').addEventListener('input', () => { if (imp.modo === 'claude') { imp.cand.forEach((c) => { if (!c.editado) c.ref = $('#iRefPadrao').value.trim() || c.refOriginal; }); renderConf(true); } else renderConf(); });
    $('#iAdicionar').addEventListener('click', () => {
      const sel = imp.cand.filter((c) => c.ok && c.valor > 0 && c.venc);
      st.debitos = st.debitos.filter((d) => d.ref || d.valor || d.venc);
      sel.forEach((c) => st.debitos.push({ id: novoId('d'), ref: c.ref || 'Parcela', valor: c.valor, venc: c.venc, mesesManual: null }));
      renderDebitos(); recalcular(); $('#dlgImport').close(); toast(`${sel.length} lançamento(s) importado(s) de ${imp.origem}.`);
    });
    $('#iConf').addEventListener('input', (e) => {
      const tr = e.target.closest('tr[data-i]'); if (!tr) return;
      const c = imp.cand[+tr.dataset.i], f = e.target.dataset.f;
      if (f === 'ok') c.ok = e.target.checked; else if (f === 'valor') c.valor = parseNum(e.target.value); else c[f] = e.target.value;
      c.editado = true; resumoConf();
    });
    $('#iConf').addEventListener('change', (e) => { if (e.target.dataset.f === 'todos') { imp.cand.forEach((c) => { c.ok = e.target.checked; }); renderConf(true); } });
    // Abrir
    $('#btAbrir').addEventListener('click', () => $('#fArquivoAbrir').click());
    $('#fArquivoAbrir').addEventListener('change', async (e) => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      const pdf = /\.pdf$/i.test(f.name);
      try { toast(pdf ? 'Lendo o PDF…' : 'Lendo a planilha…', 3000); abrir.res = await Relatorios.lerCalculo(f); abrir.nome = f.name; mostrarAbrir(); }
      catch (err) { console.error(err); toast(`Não consegui ler ${pdf ? 'o PDF' : 'a planilha'}: ${err.message}`, 7000); }
    });
    $('#aAplicar').addEventListener('click', aplicarAbrir);
    // Índices
    $('#btIndices').addEventListener('click', () => { renderIndices(); $('#dlgIndices').showModal(); });
    $('#xAtualizar').addEventListener('click', buscarIndices);
    $('#xLimpar').addEventListener('click', () => { ls.del(CHAVE_EXTRA); montarBase(); montarSelects(); preencherForm(); renderIndices(); recalcular(); toast('Voltou à base oficial do programa.'); });
    // Botões gerais
    $('#btAddDeb').addEventListener('click', () => addDebito());
    $('#btLimparDeb').addEventListener('click', () => { if (st.debitos.length && confirm(`Excluir os ${st.debitos.length} débitos lançados?`)) { st.debitos = []; renderDebitos(); recalcular(); } });
    $('#btAddCred').addEventListener('click', () => { st.creditos.push({ id: novoId('c'), descricao: '', valor: 0, data: '', criterio: 'debitos', juros: { ativo: false, taxa: 1, inicio: '', confirmado: false } }); renderCreditos(); recalcular(); $(`#tCred tr[data-i="${st.creditos.length - 1}"] input[data-f="descricao"]`)?.focus(); });
    $('#btNovo').addEventListener('click', () => {
      if ((st.debitos.length || st.processo.autor) && !confirm('Começar um cálculo novo? O cálculo atual sai da tela (salve antes em Excel se for precisar).')) return;
      st = Motor.novoEstado(); if (naPrest()) irPara('calc'); preencherForm(); renderDebitos(); renderCreditos(); recalcular();
    });
  }
  function listaParcelas(ini, fim) {
    const [y0, m0, d0] = ini.split('-').map(Number); const out = [];
    for (let k = 0; k < 1200; k++) {
      const t = m0 - 1 + k, y = y0 + Math.floor(t / 12), m = (t % 12) + 1;
      const dd = Math.min(d0, new Date(Date.UTC(y, m, 0)).getUTCDate());
      const s = `${y}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
      if (s > fim) break; out.push(s);
    }
    return out;
  }

  // Leitura de demonstrativo: conferência
  const imp = { linhas: [], cand: [], origem: '', arquivo: null, modo: 'local', pendenteClaude: false };
  async function lerLocal() {
    if (!imp.arquivo) return;
    $('#iConf').innerHTML = '<div class="vazio">Lendo o PDF…</div>';
    try { imp.linhas = await Relatorios.lerTextoPdf(imp.arquivo); imp.origem = imp.arquivo.name; imp.modo = 'local'; renderConf(); }
    catch (err) { console.error(err); $('#iConf').innerHTML = `<div class="erro">Não consegui ler o PDF: ${esc(err.message)}</div>`; }
  }
  function abrirCfgClaude() { $('#cKey').value = ls.get(CHAVE_CLAUDE) || ''; $('#dlgClaude').showModal(); }
  async function lerClaude() {
    if (!imp.arquivo) return;
    const key = ls.get(CHAVE_CLAUDE);
    if (!key) { imp.pendenteClaude = true; abrirCfgClaude(); return; }
    const bt = $('#iLerClaude'); bt.disabled = true;
    $('#iConf').innerHTML = '<div class="vazio">O Claude está lendo o demonstrativo. Pode levar até um minuto…</div>';
    try {
      const res = await Relatorios.lerComClaude(imp.arquivo, key);
      const refPadrao = $('#iRefPadrao').value.trim();
      imp.cand = res.parcelas.map((p) => ({ ref: refPadrao || p.referencia || 'Parcela', refOriginal: p.referencia || 'Parcela', valor: p.valor_original, venc: /^\d{4}-\d{2}-\d{2}$/.test(p.vencimento) ? p.vencimento : '', texto: [p.competencia ? `competência ${p.competencia}` : '', p.observacao].filter(Boolean).join(' · '), ok: p.valor_original > 0 && /^\d{4}-\d{2}-\d{2}$/.test(p.vencimento) }));
      imp.avisos = res.avisos || [];
      imp.origem = `${imp.arquivo.name} (lido pelo Claude)`; imp.modo = 'claude'; imp.linhas = ['claude'];
      renderConf(true);
    } catch (err) { console.error(err); $('#iConf').innerHTML = `<div class="erro">O Claude não conseguiu ler: ${esc(err.message)}</div>`; }
    bt.disabled = false;
  }
  function renderConf(manterEdicao) {
    if (!manterEdicao) {
      imp.avisos = [];
      const cv = $('#iColValor').value;
      imp.cand = Relatorios.extrairLancamentos(imp.linhas, { colValor: cv === 'auto' ? 'auto' : +cv, colData: +$('#iColData').value, refPadrao: $('#iRefPadrao').value.trim() });
    }
    $('#iOpcoes').querySelectorAll('select').forEach((s) => { s.disabled = imp.modo === 'claude'; });
    const el = $('#iConf');
    if (!imp.linhas.length) { el.innerHTML = ''; resumoConf(); return; }
    if (!imp.cand.length) { el.innerHTML = `<div class="pend">Nenhuma parcela com data e valor foi encontrada${imp.modo === 'local' ? ` (${imp.linhas.length} linhas de texto lidas). Se o PDF for escaneado ou tiver formato incomum, use “Ler com o Claude (IA)”.` : '.'}</div>`; resumoConf(); return; }
    const avisos = (imp.avisos || []).length ? `<div class="pend" style="margin-bottom:8px"><b>Observações do Claude:</b><ul>${imp.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : '';
    el.innerHTML = `${avisos}<div class="tabela-wrap" style="max-height:420px"><table class="ed"><thead><tr><th><input type="checkbox" data-f="todos" checked title="Marcar todos"></th><th>Referência</th><th class="n">Valor originário</th><th>Vencimento</th><th>${imp.modo === 'claude' ? 'Observação' : 'Linha lida'}</th></tr></thead><tbody>${imp.cand.map((c, i) => `
      <tr data-i="${i}"><td><input type="checkbox" data-f="ok" ${c.ok ? 'checked' : ''}></td>
      <td><input type="text" data-f="ref" list="refs" value="${esc(c.ref)}"></td>
      <td><input type="text" data-f="valor" style="text-align:right" value="${c.valor ? fmtNum(c.valor, 2) : ''}"></td>
      <td><input type="date" data-f="venc" value="${c.venc || ''}" class="${c.venc ? '' : 'falta'}"></td>
      <td style="font-size:12px;color:var(--text-2);max-width:360px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(c.texto)}">${esc(c.texto)}</td></tr>`).join('')}</tbody></table></div>`;
    resumoConf();
  }
  function resumoConf() {
    const sel = (imp.cand || []).filter((c) => c.ok && c.valor > 0 && c.venc);
    const soma = sel.reduce((s, c) => s + c.valor, 0);
    $('#iResumo').textContent = imp.cand && imp.cand.length ? `${sel.length} de ${imp.cand.length} lançamento(s) marcados · ${fmtBRL(soma)}` : '';
    $('#iAdicionar').disabled = !sel.length;
  }

  // Abrir cálculo salvo
  const abrir = { res: null, nome: '' };
  function mostrarAbrir() {
    const r = abrir.res, e = r.estado;
    const deb = e.debitos.filter((d) => !Motor.ehCustas(d.ref)), cus = e.debitos.filter((d) => Motor.ehCustas(d.ref));
    const descr = {
      programa: `${r.origem === 'pdf' ? 'PDF' : 'Excel'} gerado por este programa: dados, critérios e créditos recuperados por inteiro.`,
      legado: 'planilha no formato da planilha-modelo: confira o que foi reconhecido.',
      pdf: 'PDF gerado antes de o programa gravar os dados no arquivo: as informações foram lidas do texto. Confira tudo antes de gerar.',
    };
    let h = `<p><b>${esc(abrir.nome)}</b> · ${descr[r.tipo]}</p>`;
    if (r.tipo === 'pdf') h += `<p class="nota" style="margin-top:0">${esc(e.processo.autor || '(autor não lido)')} × ${esc(e.processo.reu || '(réu não lido)')} · ${esc(e.processo.numero || '(número não lido)')}</p>`;
    h += `<ul><li>${deb.length} débito(s), total original ${fmtBRL(deb.reduce((s, d) => s + d.valor, 0))}</li><li>${cus.length} lançamento(s) de custas, total ${fmtBRL(cus.reduce((s, d) => s + d.valor, 0))}</li><li>${e.creditos.length} crédito(s) (depósitos e penhoras)</li></ul>`;
    if (r.tipo === 'legado' || r.tipo === 'pdf') {
      h += `<div class="bloco"><h3>${r.tipo === 'pdf' ? 'O que foi reconhecido no PDF' : 'Critérios reconhecidos na planilha'}</h3><ul style="margin:0;padding-left:18px">${r.detalhes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
      if (r.temMeses) h += `<label class="opcoes"><input type="checkbox" id="aUsarMeses"> Manter a contagem de meses de juros da planilha como ajuste manual em cada linha</label><p class="nota">Sem esta opção, o programa recalcula os meses pelas datas. Marque só para reproduzir exatamente uma planilha antiga.</p>`;
    }
    h += '<p class="nota">Depois de abrir: confirme a nova data final, acrescente parcelas ou outros valores se precisar e gere o cálculo atualizado.</p>';
    $('#aCorpo').innerHTML = h;
    $('#dlgAbrir').showModal();
  }
  function aplicarAbrir() {
    const r = abrir.res; if (!r) return;
    const e = JSON.parse(JSON.stringify(r.estado));
    if (r.tipo === 'legado' && !$('#aUsarMeses')?.checked) e.debitos.forEach((d) => { d.mesesManual = null; });
    st = normalizar(e);
    preencherForm(); renderDebitos(); renderCreditos(); recalcular();
    $('#dlgAbrir').close();
    if (st.processo.tipoData === 'atualizacao') propostaHoje();
    else toast('Cálculo carregado. Confira a data final antes de gerar.');
  }

  // Base de índices
  function renderIndices() {
    const linhas = Object.values(base.mensais).map((s) => `<tr><td><b>${s.nome}</b></td><td>${esc(s.fonte)}</td><td>${fmtComp(s.inicio)}</td><td>${fmtComp(s.ultima)}${s.provisorios.length ? ` <span class="tag warn" title="Meses calculados pela variação mensal publicada no BCB. O número-índice oficial do IBGE pode diferir em centésimos.">${s.provisorios.length} mês(es) do BCB</span>` : ''}</td></tr>`).join('');
    $('#xCorpo').innerHTML = `<p class="nota" style="margin-top:0">Base oficial gerada em ${esc(base.geradoEm)} pelo script <code>atualizar-indices.ps1</code>.${base.extraEm ? ` Este computador também buscou meses novos no Banco Central em ${esc(base.extraEm)}.` : ''}</p>
      <div class="tabela-wrap"><table><thead><tr><th>Índice</th><th>Fonte</th><th>Desde</th><th>Última competência</th></tr></thead><tbody>${linhas}
      <tr><td><b>Selic</b></td><td>${esc(base.selic.fonte)}</td><td>${fmtData(base.selic.primeiro)}</td><td>${fmtData(base.selic.ultimo)}</td></tr></tbody></table></div>
      <p class="nota">Correção, forma do escritório: valor ÷ número-índice do mês do vencimento × número-índice do mês final. Forma da Calculadora do Cidadão (BCB): produto das variações mensais do mês inicial ao final, inclusive. IGP-M e INCC: a FGV não publica o número-índice gratuitamente; o programa encadeia a variação mensal oficial (IGP-M pela série 28655, a mesma da Calculadora do Cidadão). Selic: produto das taxas diárias, contando o dia inicial e não o dia final. Detalhes em METODOLOGIA.md.</p>
      <p class="nota">“Buscar meses novos” consulta só as séries públicas do Banco Central (nenhum dado do cálculo sai do computador) e vale só neste computador. A base de todos é atualizada sozinha, todo dia, na versão publicada do programa.</p>`;
    $('#xStatus').textContent = '';
  }
  async function buscarIndices() {
    const bt = $('#xAtualizar'); bt.disabled = true; $('#xStatus').textContent = 'Consultando o Banco Central…';
    try {
      const extra = await Relatorios.buscarIndicesBCB(window.INDICES);
      extra.em = new Date().toLocaleString('pt-BR');
      ls.set(CHAVE_EXTRA, JSON.stringify(extra));
      montarBase(); montarSelects(); preencherForm(); renderIndices(); recalcular();
      const novos = Object.values(extra.mensais).reduce((s, a) => s + a.length, 0);
      $('#xStatus').textContent = `Pronto: ${novos} competência(s) e ${extra.selic.length} dia(s) de Selic além da base oficial.`;
    } catch (e) { console.error(e); $('#xStatus').textContent = 'Falha na consulta: ' + e.message; }
    bt.disabled = false;
  }

  // ---------- utilidades ----------
  function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  let tToast;
  function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(tToast); tToast = setTimeout(() => t.classList.remove('on'), ms); }

  // Botões repetidos embaixo da tabela: repassam o clique ao botão de cima e copiam o estado dele.
  function ligarEspelhos() {
    for (const b of document.querySelectorAll('[data-espelho]')) {
      const o = $('#' + b.dataset.espelho);
      const copiar = () => { b.disabled = o.disabled; b.textContent = o.textContent; b.title = o.title; };
      copiar(); new MutationObserver(copiar).observe(o, { attributes: true, childList: true, characterData: true, subtree: true });
      b.addEventListener('click', () => o.click());
    }
  }

  // ---------- início ----------
  if (window.MARCA) { const lg = $('#logoTopo'); lg.src = window.MARCA.compacto; lg.hidden = false; }
  montarBase();
  montarSelects();
  st = carregarRascunho();
  ligarForm(); ligarDebitos(); ligarCreditos(); ligarDialogos(); ligarEspelhos(); ligarPrest();
  preencherForm(); renderDebitos(); renderCreditos(); calcularAgora();
  window.__app = { get st() { return st; }, set st(v) { st = normalizar(v); preencherForm(); renderDebitos(); renderCreditos(); calcularAgora(); }, get base() { return base; }, calcular: () => Motor.calcular(st, base) };
})();
