// =====================================================================================
// Aba "Viabilidade": motor de cálculo (revenda e aluguel) + interface.
// Embutido no index.html pelo gerar_dashboard.py. Usa globais do script principal:
// DADOS, META, $, brl, n0, fmtR, esc, titulo, store, linkImovel, filtrar, visiveis.
// =====================================================================================
const Viab = (() => {
  const PADRAO = Object.assign({
    itbi_pct: 3, registro_pct: 1.5, comissao_pct: { 'Leilão SFI - Edital Único': 5 },
    reforma_m2: 300, area_padrao_m2: 50, condominio_mensal: { Apartamento: 400 }, iptu_anual_pct: 0.3,
    meses_revenda: 8, desconto_venda_pct: 10, corretagem_pct: 6, ir_ganho_pct: 15, isento_ir: false,
    aluguel_mensal_pct: 0.5, vacancia_pct: 8, administracao_pct: 10, ir_aluguel_pct: 15, meses_preparo: 3,
    valorizacao_anual_pct: 4, reajuste_aluguel_pct: 4, horizonte_anos: 10,
    taxa_comparacao_pct: 10, tir_alvo_pct: 25,
    financiar: false, entrada_pct: 20, juros_aa_pct: 11.5, prazo_meses: 360, sistema: 'SAC', tarifas_financiamento: 3000,
  }, (META.mandate || {}).viabilidade || {});

  let gerais = Object.assign({}, PADRAO, store.get('premissas', {}));
  const overrides = store.get('overrides', {});
  let atual = null;          // registro em análise
  let listaDesatualizada = false;

  // ----------------------------------------------------------------- utilidades
  const soma = a => a.reduce((x, y) => x + y, 0);
  const pct = (v, casas = 1) => v == null || !isFinite(v) ? '–' : (v * 100).toFixed(casas).replace('.', ',') + '%';
  const compacto = v => {
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e6) return `${s}R$ ${(a / 1e6).toFixed(1).replace('.', ',')} mi`;
    if (a >= 1e3) return `${s}R$ ${Math.round(a / 1e3)} mil`;
    return `${s}R$ ${Math.round(a)}`;
  };
  const mensalDe = aa => Math.pow(1 + aa / 100, 1 / 12) - 1;

  // TIR mensal por bisseção (fluxos mensais). null se não houver troca de sinal.
  function tir(fluxos) {
    const vpl = r => fluxos.reduce((s, f, t) => s + f / Math.pow(1 + r, t), 0);
    let lo = -0.99, hi = 1, vlo = vpl(lo), vhi = vpl(hi);
    if (!isFinite(vlo) || vlo * vhi > 0) return null;
    for (let k = 0; k < 100; k++) {
      const mid = (lo + hi) / 2, v = vpl(mid);
      if (v * vlo > 0) { lo = mid; vlo = v; } else hi = mid;
    }
    return (lo + hi) / 2;
  }
  const anual = m => m == null ? null : Math.pow(1 + m, 12) - 1;

  // Tabela de financiamento até `meses` (SAC ou PRICE)
  function financiamento(F, g, meses) {
    const i = mensalDe(g.juros_aa_pct), n = Math.max(1, g.prazo_meses);
    const pmt = F * i / (1 - Math.pow(1 + i, -n));
    const parcelas = [0], saldos = [F];
    let saldo = F;
    for (let k = 1; k <= Math.min(meses, n); k++) {
      const juros = saldo * i, amort = g.sistema === 'PRICE' ? pmt - juros : F / n;
      parcelas.push(amort + juros); saldo = Math.max(0, saldo - amort); saldos.push(saldo);
    }
    return { parcela: k => parcelas[k] || 0, saldo: k => saldos[Math.min(k, saldos.length - 1)], primeira: parcelas[1] || 0 };
  }

  // ----------------------------------------------------------------- entradas
  const SEM_CONSTRUCAO = /^(Terreno|Gleba|Imóvel rural)/i; // sem reforma estimada

  function padroesImovel(d, g) {
    const aval = d.aval || d.preco;
    return {
      preco: d.preco,
      venda: Math.round(aval * (1 - g.desconto_venda_pct / 100)),
      aluguel: Math.round(aval * g.aluguel_mensal_pct / 100),
      reforma: SEM_CONSTRUCAO.test(d.tipo || '') ? 0 : Math.round((d.apriv || g.area_padrao_m2) * g.reforma_m2),
      condominio: (g.condominio_mensal || {})[d.tipo] ?? 0,
      comissao_pct: (g.comissao_pct || {})[d.mod] ?? 0,
      debitos: 0, desocupacao: 0,
    };
  }

  function entradas(d, g, extra = {}) {
    const e = Object.assign(padroesImovel(d, g), overrides[d.id] || {}, extra);
    e.aval = d.aval || d.preco;
    e.financiar = !!(g.financiar && d.fin);
    e.iptuMensal = e.aval * g.iptu_anual_pct / 100 / 12;
    const fin = e.financiar ? e.preco * (1 - g.entrada_pct / 100) : 0;
    e.fin = fin;
    e.comissao = e.preco * e.comissao_pct / 100;
    e.itbi = e.preco * g.itbi_pct / 100;
    e.registro = e.preco * g.registro_pct / 100;
    e.tarifas = e.financiar ? g.tarifas_financiamento : 0;
    e.aquisicao = (e.preco - fin) + e.comissao + e.itbi + e.registro + e.tarifas + e.debitos + e.desocupacao;
    e.custoFiscal = e.preco + e.comissao + e.itbi + e.registro + e.reforma; // base do ganho de capital
    e.custoTotal = e.preco + e.comissao + e.itbi + e.registro + e.tarifas + e.debitos + e.desocupacao + e.reforma;
    return e;
  }

  function irGanho(valorVenda, corretagem, e, g) {
    if (g.isento_ir) return 0;
    return Math.max(0, valorVenda - corretagem - e.custoFiscal) * g.ir_ganho_pct / 100;
  }

  // ----------------------------------------------------------------- revenda
  function revenda(d, g = gerais, extra = {}) {
    const e = entradas(d, g, extra);
    const N = Math.max(1, Math.round(extra.meses ?? g.meses_revenda));
    const tf = e.fin ? financiamento(e.fin, g, N) : null;
    const fl = new Array(N + 1).fill(0);
    fl[0] = -e.aquisicao;
    fl[1] -= e.reforma;
    let manut = 0, parcelas = 0;
    for (let m = 1; m <= N; m++) {
      const c = e.condominio + e.iptuMensal, p = tf ? tf.parcela(m) : 0;
      fl[m] -= c + p; manut += c; parcelas += p;
    }
    const corretagem = e.venda * g.corretagem_pct / 100;
    const ir = irGanho(e.venda, corretagem, e, g);
    const quitacao = tf ? tf.saldo(N) : 0;
    fl[N] += e.venda - corretagem - ir - quitacao;
    let acc = 0, exposicao = 0;
    fl.forEach(f => { acc += f; exposicao = Math.min(exposicao, acc); });
    const lucro = soma(fl), capital = -exposicao;
    return {
      e, N, fluxos: fl, manut, parcelas, corretagem, ir, quitacao, lucro, capital,
      roi: capital > 0 ? lucro / capital : null, tirA: anual(tir(fl)),
    };
  }

  // Maior preço que ainda entrega a TIR alvo (bisseção; a TIR cai conforme o preço sobe)
  function precoMaximo(d, g = gerais) {
    const alvo = g.tir_alvo_pct / 100, base = d.aval || d.preco;
    const ok = p => { const t = revenda(d, g, { preco: p }).tirA; return t != null && t >= alvo; };
    let lo = base * 0.01, hi = base * 1.5;
    if (!ok(lo)) return null;
    if (ok(hi)) return hi;
    for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; ok(mid) ? lo = mid : hi = mid; }
    return Math.floor(lo / 100) * 100;
  }

  // ----------------------------------------------------------------- aluguel
  function aluguel(d, g = gerais) {
    const e = entradas(d, g);
    const H = Math.max(1, Math.round(g.horizonte_anos)), M = H * 12;
    const tf = e.fin ? financiamento(e.fin, g, M) : null;
    const vac = g.vacancia_pct / 100, ic = mensalDe(g.taxa_comparacao_pct);
    const fl = new Array(M + 1).fill(0);
    fl[0] = -e.aquisicao;
    fl[1] -= e.reforma;
    const custoFixo = e.condominio + e.iptuMensal;
    let mesTipico = null;
    for (let m = 1; m <= M; m++) {
      const ano = Math.floor((m - 1) / 12), preparo = m <= g.meses_preparo;
      const bruto = preparo ? 0 : e.aluguel * Math.pow(1 + g.reajuste_aluguel_pct / 100, ano);
      const receita = bruto * (1 - vac);
      const adm = receita * g.administracao_pct / 100;
      const ir = (receita - adm) * g.ir_aluguel_pct / 100;
      const proprietario = preparo ? custoFixo : custoFixo * vac; // condomínio/IPTU nos meses vagos
      const parcela = tf ? tf.parcela(m) : 0;
      fl[m] += receita - adm - ir - proprietario - parcela;
      if (!preparo && mesTipico == null) mesTipico = { bruto, receita, adm, ir, proprietario, parcela, liquido: receita - adm - ir - proprietario - parcela };
    }
    // Venda no fim do horizonte
    const valorFinal = e.aval * Math.pow(1 + g.valorizacao_anual_pct / 100, H);
    const corrFinal = valorFinal * g.corretagem_pct / 100;
    const irFinal = irGanho(valorFinal, corrFinal, e, g);
    const quitacao = tf ? tf.saldo(M) : 0;
    const vendaLiquida = valorFinal - corrFinal - irFinal - quitacao;
    const comVenda = fl.slice(); comVenda[M] += vendaLiquida;

    // Payback (sem a venda) e capital próprio (exposição máxima)
    let acc = 0, exposicao = 0, payback = null;
    fl.forEach((f, m) => { acc += f; exposicao = Math.min(exposicao, acc); if (payback == null && m > 0 && acc >= 0) payback = m / 12; });
    const capital = -exposicao;

    // Patrimônio ano a ano: imóvel x mesma grana aplicada na alternativa
    const serie = [];
    let caixa = 0, aplicacao = 0;
    for (let m = 0; m <= M; m++) {
      if (m > 0) { caixa *= 1 + ic; aplicacao *= 1 + ic; }
      caixa += Math.max(0, fl[m]);           // sobras do aluguel, reaplicadas
      aplicacao += Math.max(0, -fl[m]);      // cada aporte no imóvel iria para a aplicação
      if (m % 12 === 0) {
        const v = e.aval * Math.pow(1 + g.valorizacao_anual_pct / 100, m / 12), corr = v * g.corretagem_pct / 100;
        const imovel = v - corr - irGanho(v, corr, e, g) - (tf ? tf.saldo(m) : 0) + caixa;
        serie.push({ ano: m / 12, imovel, aplicacao });
      }
    }
    const anoCheio = e.aluguel * 12;
    const noi = anoCheio * (1 - vac) * (1 - g.administracao_pct / 100) - custoFixo * 12 * vac;
    return {
      e, H, fluxos: fl, mesTipico: mesTipico || {}, payback, capital, valorFinal, corrFinal, irFinal, quitacao, vendaLiquida, serie,
      yieldBruto: anoCheio / e.custoTotal, capRate: noi / e.custoTotal, tirA: anual(tir(comVenda)),
      parcela1: tf ? tf.primeira : 0,
    };
  }

  // ----------------------------------------------------------------- lista
  function calcularLista() {
    DADOS.forEach(d => {
      if (!d.preco) { d.vLucro = d.vTir = null; return; }
      const r = revenda(d);
      d.vLucro = Math.round(r.lucro); d.vTir = r.tirA;
    });
    listaDesatualizada = false;
  }

  function veredito(t, g = gerais) {
    if (t == null) return { cls: 'critical', ic: '✕', txt: 'Sem retorno' };
    if (t * 100 >= g.tir_alvo_pct) return { cls: 'good', ic: '✓', txt: 'Atrativo' };
    if (t * 100 >= g.taxa_comparacao_pct) return { cls: 'warning', ic: '!', txt: 'Marginal' };
    return { cls: 'critical', ic: '✕', txt: 'Não compensa' };
  }

  // ----------------------------------------------------------------- interface
  const GRUPOS = [
    ['Aquisição', [['itbi_pct', 'ITBI (%)'], ['registro_pct', 'Registro/cartório (%)'], ['reforma_m2', 'Reforma (R$/m²)'], ['iptu_anual_pct', 'IPTU (% avaliação/ano)']]],
    ['Revenda', [['meses_revenda', 'Meses até receber a venda'], ['desconto_venda_pct', 'Vender abaixo da avaliação (%)'], ['corretagem_pct', 'Corretagem (%)'], ['ir_ganho_pct', 'IR ganho de capital (%)'], ['isento_ir', 'Isento de IR (único imóvel ≤ R$ 440 mil ou reinvestimento em 180 dias)', 'chk']]],
    ['Aluguel', [['aluguel_mensal_pct', 'Aluguel (% avaliação/mês)'], ['vacancia_pct', 'Vacância (%)'], ['administracao_pct', 'Administração (%)'], ['ir_aluguel_pct', 'IR sobre aluguel (%)'], ['meses_preparo', 'Meses até o 1º aluguel'], ['valorizacao_anual_pct', 'Valorização (% a.a.)'], ['reajuste_aluguel_pct', 'Reajuste do aluguel (% a.a.)'], ['horizonte_anos', 'Horizonte (anos)']]],
    ['Financiamento', [['financiar', 'Financiar (quando o imóvel aceita)', 'chk'], ['entrada_pct', 'Entrada (%)'], ['juros_aa_pct', 'Juros (% a.a.)'], ['prazo_meses', 'Prazo (meses)'], ['sistema', 'Sistema', 'sel', ['SAC', 'PRICE']], ['tarifas_financiamento', 'Tarifas e registro (R$)']]],
    ['Comparação', [['taxa_comparacao_pct', 'Alternativa: rendimento líquido (% a.a.)'], ['tir_alvo_pct', 'TIR que considero atrativa (% a.a.)']]],
  ];
  const CAMPOS_IMOVEL = [
    ['preco', 'Preço pago / lance (R$)'], ['venda', 'Valor de revenda (R$)'], ['aluguel', 'Aluguel mensal (R$)'],
    ['reforma', 'Reforma (R$)'], ['condominio', 'Condomínio (R$/mês)'], ['comissao_pct', 'Comissão leiloeiro (%)'],
    ['debitos', 'Débitos assumidos: IPTU/condomínio (R$)'], ['desocupacao', 'Desocupação/advogado (R$)'],
  ];

  function montar() {
    $('abaViab').innerHTML = `
      <div class="v-topo">
        <div class="v-nav">
          <button class="mini" id="vAnt" title="Imóvel anterior da lista filtrada">◀</button>
          <input type="text" id="vBusca" placeholder="Nº do imóvel" style="width:170px">
          <button class="mini" id="vProx" title="Próximo imóvel da lista filtrada">▶</button>
          <span id="vPos" class="prec"></span>
        </div>
        <div id="vResumo" class="v-resumo"></div>
      </div>
      <div class="v-grid">
        <div class="v-card v-premissas">
          <h3>Premissas deste imóvel</h3>
          <p class="prec">Em branco = valor estimado (mostrado em cinza).</p>
          <div id="vImovel" class="v-form"></div>
          <button class="mini" id="vLimparImovel">Usar estimativas</button>
          <h3 style="margin-top:16px">Premissas gerais <small class="prec">(valem para todos)</small></h3>
          <div id="vGerais"></div>
          <button class="mini" id="vPadrao">Restaurar padrão do mandates.py</button>
        </div>
        <div>
          <div class="v-dupla">
            <div class="v-card" id="vRevenda"></div>
            <div class="v-card" id="vAluguel"></div>
          </div>
          <div class="v-card">
            <h3>Aluguel: patrimônio ao longo do tempo vs. aplicar o mesmo dinheiro</h3>
            <p class="prec" id="vGraficoSub"></p>
            <div id="vGrafico" class="v-grafico"></div>
            <details><summary class="prec">Ver em tabela</summary><div id="vTabelaSerie" class="scroll"></div></details>
          </div>
          <div class="v-card">
            <h3>Sensibilidade da revenda: TIR a.a.</h3>
            <p class="prec">Linhas: quanto abaixo da avaliação você vende. Colunas: meses até receber.</p>
            <div id="vSens" class="scroll"></div>
          </div>
          <p class="prec v-aviso">Estimativas para triagem, não recomendação. Antes de dar lance, confira o edital (comissão, quem paga
            IPTU/condomínio atrasados, se o imóvel está ocupado), a matrícula e o valor venal do ITBI no município.</p>
        </div>
      </div>`;

    $('vGerais').innerHTML = GRUPOS.map(([nome, campos]) => `
      <details class="grp" ${nome === 'Financiamento' || nome === 'Aluguel' ? '' : 'open'}><summary>${nome}</summary><div class="grp-body v-form">
        ${campos.map(([k, rot, tipo, ops]) => tipo === 'chk'
          ? `<label class="chk"><input type="checkbox" data-g="${k}"> ${rot}</label>`
          : tipo === 'sel'
            ? `<div><label class="lbl">${rot}</label><select data-g="${k}">${ops.map(o => `<option>${o}</option>`).join('')}</select></div>`
            : `<div><label class="lbl">${rot}</label><input type="number" step="any" data-g="${k}"></div>`).join('')}
      </div></details>`).join('');
    preencherGerais();

    $('vImovel').innerHTML = CAMPOS_IMOVEL.map(([k, rot]) =>
      `<div><label class="lbl">${rot}</label><input type="number" step="any" data-o="${k}"></div>`).join('');

    $('vGerais').addEventListener('input', e => {
      const k = e.target.dataset.g; if (!k) return;
      const v = e.target.type === 'checkbox' ? e.target.checked : e.target.tagName === 'SELECT' ? e.target.value : parseFloat(e.target.value);
      if (typeof v === 'number' && isNaN(v)) return;
      gerais[k] = v; salvarGerais(); calcular();
    });
    $('vImovel').addEventListener('input', e => {
      const k = e.target.dataset.o; if (!k || !atual) return;
      const v = parseFloat(e.target.value), o = overrides[atual.id] = overrides[atual.id] || {};
      if (isNaN(v)) delete o[k]; else o[k] = v;
      if (!Object.keys(o).length) delete overrides[atual.id];
      store.set('overrides', overrides); listaDesatualizada = true; calcular();
    });
    $('vLimparImovel').onclick = () => { if (!atual) return; delete overrides[atual.id]; store.set('overrides', overrides); listaDesatualizada = true; abrir(atual._i); };
    $('vPadrao').onclick = () => { gerais = Object.assign({}, PADRAO); salvarGerais(); preencherGerais(); calcular(); };
    $('vBusca').addEventListener('change', e => {
      const q = e.target.value.replace(/\D/g, '');
      const d = DADOS.find(x => String(x.id) === q);
      if (d) abrir(d._i); else e.target.value = atual ? atual.id : '';
    });
    $('vAnt').onclick = () => navegar(-1);
    $('vProx').onclick = () => navegar(1);
  }

  function preencherGerais() {
    document.querySelectorAll('[data-g]').forEach(el => {
      const v = gerais[el.dataset.g];
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? '';
    });
  }
  function salvarGerais() {
    const dif = {};
    Object.keys(gerais).forEach(k => { if (JSON.stringify(gerais[k]) !== JSON.stringify(PADRAO[k])) dif[k] = gerais[k]; });
    store.set('premissas', dif); listaDesatualizada = true;
  }

  function navegar(passo) {
    if (!visiveis.length) return;
    let i = atual ? visiveis.findIndex(d => d._i === atual._i) : -1;
    i = i < 0 ? 0 : (i + passo + visiveis.length) % visiveis.length;
    abrir(visiveis[i]._i);
  }

  function abrir(i) {
    if (!$('vResumo')) montar();
    atual = DADOS[i];
    store.set('viabAtual', atual.id);
    const pad = padroesImovel(atual, gerais), o = overrides[atual.id] || {};
    document.querySelectorAll('[data-o]').forEach(el => {
      const k = el.dataset.o;
      el.value = o[k] ?? '';
      el.placeholder = k === 'comissao_pct' ? String(pad[k]) : n0.format(pad[k]);
    });
    $('vBusca').value = atual.id;
    const pos = visiveis.findIndex(d => d._i === atual._i);
    $('vPos').textContent = pos >= 0 ? `${pos + 1} de ${visiveis.length} na lista filtrada` : 'fora da lista filtrada';
    $('vResumo').innerHTML = `
      <b>${esc(atual.tipo)} · ${esc(titulo(atual.bai))}, ${esc(titulo(atual.cid))}/${atual.uf}</b>
      <span class="prec">${esc(atual.end)}</span><br>
      <span>Preço <b>${fmtR(atual.preco)}</b> · Avaliação ${fmtR(atual.aval)} · ${atual.desc ? '-' + atual.desc.toFixed(1) + '%' : 'sem desconto'}
      · ${atual.apriv ? n0.format(atual.apriv) + ' m²' : 'área n/d'} · ${esc(atual.mod)} · ${atual.fin ? 'aceita financiamento' : 'à vista'}</span>
      <a class="ver" href="${esc(linkImovel(atual))}" target="_blank" rel="noopener">Abrir na Caixa ↗</a>`;
    calcular();
  }

  // ----------------------------------------------------------------- resultados
  const kpi = (rot, val, sub = '') => `<div class="v-kpi"><span>${rot}</span><b>${val}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const badge = v => `<span class="status ${v.cls}"><i>${v.ic}</i>${v.txt}</span>`;
  const linha = (rot, v, forte = false) => `<tr class="${forte ? 'forte' : ''}"><td>${rot}</td><td class="num ${v < 0 ? 'neg' : ''}">${v < 0 ? '− ' : ''}${brl.format(Math.abs(Math.round(v)))}</td></tr>`;

  function calcular() {
    if (!atual) return;
    const g = gerais, d = atual;
    if (!d.preco) { $('vRevenda').innerHTML = '<p>Imóvel sem preço na lista.</p>'; return; }
    const r = revenda(d), a = aluguel(d), e = r.e;
    const pmax = precoMaximo(d);
    const avisoFin = g.financiar && !d.fin ? '<p class="prec">⚠ Este imóvel não aceita financiamento; calculado à vista.</p>' : '';

    $('vRevenda').innerHTML = `
      <div class="v-cab"><h3>Revenda (flip)</h3>${badge(veredito(r.tirA))}</div>${avisoFin}
      <div class="v-kpis">
        ${kpi('Lucro líquido', brl.format(Math.round(r.lucro)))}
        ${kpi('TIR', pct(r.tirA) + ' a.a.', `alvo ${g.tir_alvo_pct}% · alternativa ${g.taxa_comparacao_pct}%`)}
        ${kpi('Retorno no período', pct(r.roi), `${r.N} meses sobre o capital`)}
        ${kpi('Capital necessário', brl.format(Math.round(r.capital)), 'pico de dinheiro do seu bolso')}
        ${kpi('Preço máx. p/ TIR alvo', pmax == null ? 'inviável' : brl.format(pmax), pmax == null ? '' : (pmax >= e.preco ? `folga de ${brl.format(pmax - e.preco)}` : `${brl.format(e.preco - pmax)} acima do alvo`))}
      </div>
      <table class="v-tab">
        ${linha('Venda estimada', e.venda)}
        ${linha(`Corretagem (${g.corretagem_pct}%)`, -r.corretagem)}
        ${linha(g.isento_ir ? 'IR ganho de capital (isento)' : `IR ganho de capital (${g.ir_ganho_pct}%)`, -r.ir)}
        ${e.fin ? linha('Quitação do saldo do financiamento', -r.quitacao) : ''}
        ${linha(e.fin ? `Entrada (${g.entrada_pct}%)` : 'Preço pago', -(e.preco - e.fin))}
        ${e.comissao ? linha(`Comissão do leiloeiro (${e.comissao_pct}%)`, -e.comissao) : ''}
        ${linha(`ITBI (${g.itbi_pct}%)`, -e.itbi)}
        ${linha(`Registro/cartório (${g.registro_pct}%)`, -e.registro)}
        ${e.tarifas ? linha('Tarifas do financiamento', -e.tarifas) : ''}
        ${e.debitos ? linha('Débitos assumidos', -e.debitos) : ''}
        ${e.desocupacao ? linha('Desocupação', -e.desocupacao) : ''}
        ${linha('Reforma', -e.reforma)}
        ${linha(`Condomínio + IPTU (${r.N} meses)`, -r.manut)}
        ${e.fin ? linha(`Parcelas pagas (${r.N} meses)`, -r.parcelas) : ''}
        ${linha('Lucro líquido', r.lucro, true)}
      </table>`;

    const mt = a.mesTipico;
    $('vAluguel').innerHTML = `
      <div class="v-cab"><h3>Aluguel (${a.H} anos)</h3>${badge(veredito(a.tirA))}</div>${avisoFin}
      <div class="v-kpis">
        ${kpi('Aluguel estimado', brl.format(e.aluguel) + '/mês')}
        ${kpi('Sobra mensal (1º ano)', brl.format(Math.round(mt.liquido || 0)), e.fin ? `já descontada a parcela de ${brl.format(Math.round(a.parcela1))}` : 'após vacância, administração e IR')}
        ${kpi('Rentabilidade bruta', pct(a.yieldBruto) + ' a.a.', 'aluguel anual ÷ custo total')}
        ${kpi('Rentabilidade líquida', pct(a.capRate) + ' a.a.', 'antes do IR')}
        ${kpi('Payback', a.payback == null ? `> ${a.H} anos` : a.payback.toFixed(1).replace('.', ',') + ' anos', 'só com aluguéis')}
        ${kpi('TIR com venda no fim', pct(a.tirA) + ' a.a.')}
      </div>
      <table class="v-tab">
        ${linha('Custo total de aquisição + reforma', -e.custoTotal)}
        ${linha('Aluguel bruto (1º mês alugado)', mt.bruto || 0)}
        ${linha(`Vacância (${g.vacancia_pct}%)`, -((mt.bruto || 0) - (mt.receita || 0)))}
        ${linha(`Administração (${g.administracao_pct}%)`, -(mt.adm || 0))}
        ${linha(`IR sobre aluguel (${g.ir_aluguel_pct}%)`, -(mt.ir || 0))}
        ${linha('Condomínio/IPTU nos meses vagos', -(mt.proprietario || 0))}
        ${e.fin ? linha('Parcela do financiamento', -(mt.parcela || 0)) : ''}
        ${linha('Sobra no mês', mt.liquido || 0, true)}
        ${linha(`Venda no ano ${a.H} (valorização ${g.valorizacao_anual_pct}% a.a.)`, a.valorFinal)}
        ${linha('Corretagem + IR na venda final', -(a.corrFinal + a.irFinal))}
        ${e.fin ? linha('Quitação do saldo', -a.quitacao) : ''}
      </table>`;

    grafico(a);
    sensibilidade(d);
  }

  // ----------------------------------------------------------------- gráfico (SVG)
  function grafico(a) {
    const s = a.serie, W = 720, H = 280, m = { t: 16, r: 120, b: 30, l: 70 };
    const ult = s[s.length - 1];
    $('vGraficoSub').textContent =
      `Imóvel: valor de venda líquido (menos corretagem, IR e saldo devedor) + sobras do aluguel reaplicadas. ` +
      `Aplicação: cada real colocado no imóvel aplicado a ${gerais.taxa_comparacao_pct}% a.a. ` +
      `No ano ${a.H}: imóvel ${compacto(ult.imovel)} vs aplicação ${compacto(ult.aplicacao)}.`;
    const vals = s.flatMap(p => [p.imovel, p.aplicacao]);
    let max = Math.max(...vals), min = Math.min(0, ...vals);
    const passo = (() => { const bruto = (max - min) / 4, mag = Math.pow(10, Math.floor(Math.log10(bruto || 1))); return [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= bruto); })();
    max = Math.ceil(max / passo) * passo; min = Math.floor(min / passo) * passo;
    const x = i => m.l + i * (W - m.l - m.r) / (s.length - 1);
    const y = v => m.t + (max - v) * (H - m.t - m.b) / (max - min || 1);
    const ticks = []; for (let v = min; v <= max + 1e-6; v += passo) ticks.push(v);
    const series = [
      { k: 'imovel', nome: 'Imóvel alugado', cor: 'var(--serie-1)' },
      { k: 'aplicacao', nome: `Aplicação ${gerais.taxa_comparacao_pct}% a.a.`, cor: 'var(--serie-2)' },
    ];
    const caminho = k => s.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join('');
    // rótulos diretos no fim das linhas, afastados se colidirem
    const ys = series.map(se => y(ult[se.k]));
    if (Math.abs(ys[0] - ys[1]) < 14) { const mid = (ys[0] + ys[1]) / 2, sgn = ys[0] <= ys[1] ? -1 : 1; ys[0] = mid + sgn * 7; ys[1] = mid - sgn * 7; }

    $('vGrafico').innerHTML = `
      <div class="v-legenda">${series.map(se => `<span><i style="background:${se.cor}"></i>${se.nome}</span>`).join('')}</div>
      <div style="position:relative">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Patrimônio do imóvel alugado versus aplicação financeira, ano a ano">
        ${ticks.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="grade ${v === 0 ? 'zero' : ''}"/>
          <text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end" class="eixo">${compacto(v)}</text>`).join('')}
        ${s.map((p, i) => (s.length <= 12 || i % 2 === 0) ? `<text x="${x(i)}" y="${H - 10}" text-anchor="middle" class="eixo">${p.ano === 0 ? 'hoje' : 'ano ' + p.ano}</text>` : '').join('')}
        ${series.map(se => `<path d="${caminho(se.k)}" fill="none" stroke="${se.cor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`).join('')}
        ${series.map((se, j) => `<circle cx="${x(s.length - 1)}" cy="${y(ult[se.k])}" r="4" fill="${se.cor}" stroke="var(--card)" stroke-width="2"/>
          <text x="${x(s.length - 1) + 10}" y="${ys[j] + 4}" class="rotulo">${se.nome.split(' ')[0]} ${compacto(ult[se.k])}</text>`).join('')}
        <g id="vCursor" style="display:none"><line y1="${m.t}" y2="${H - m.b}" class="cursor"/>
          ${series.map(se => `<circle r="5" fill="${se.cor}" stroke="var(--card)" stroke-width="2" data-k="${se.k}"/>`).join('')}</g>
        <rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent" id="vHit"/>
      </svg>
      <div class="v-tip" id="vTip" hidden></div></div>`;

    const svg = $('vGrafico').querySelector('svg'), cur = $('vCursor'), tip = $('vTip');
    $('vHit').addEventListener('mousemove', ev => {
      const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      const i = Math.max(0, Math.min(s.length - 1, Math.round((p.x - m.l) / ((W - m.l - m.r) / (s.length - 1)))));
      cur.style.display = ''; cur.querySelector('line').setAttribute('x1', x(i)); cur.querySelector('line').setAttribute('x2', x(i));
      cur.querySelectorAll('circle').forEach(c => { c.setAttribute('cx', x(i)); c.setAttribute('cy', y(s[i][c.dataset.k])); });
      tip.hidden = false;
      tip.innerHTML = `<b>${s[i].ano === 0 ? 'Hoje' : 'Ano ' + s[i].ano}</b>` + series.map(se =>
        `<div><i style="background:${se.cor}"></i>${se.nome}<b>${brl.format(Math.round(s[i][se.k]))}</b></div>`).join('') +
        `<div class="prec">Diferença: ${brl.format(Math.round(s[i].imovel - s[i].aplicacao))}</div>`;
      const box = svg.getBoundingClientRect(), px = x(i) / W * box.width;
      tip.style.left = Math.min(px + 12, box.width - 230) + 'px'; tip.style.top = '30px';
    });
    $('vHit').addEventListener('mouseleave', () => { cur.style.display = 'none'; tip.hidden = true; });

    $('vTabelaSerie').innerHTML = `<table class="v-tab"><tr><th>Ano</th><th class="num">Imóvel</th><th class="num">Aplicação</th><th class="num">Diferença</th></tr>
      ${s.map(p => `<tr><td>${p.ano}</td><td class="num">${brl.format(Math.round(p.imovel))}</td><td class="num">${brl.format(Math.round(p.aplicacao))}</td><td class="num">${brl.format(Math.round(p.imovel - p.aplicacao))}</td></tr>`).join('')}</table>`;
  }

  // ----------------------------------------------------------------- sensibilidade
  function sensibilidade(d) {
    const descontos = [0, 5, 10, 15, 20, 25], meses = [4, 6, 8, 12, 18];
    const aval = d.aval || d.preco;
    $('vSens').innerHTML = `<table class="v-tab v-sens"><tr><th>Venda</th>${meses.map(m => `<th class="num">${m} meses</th>`).join('')}</tr>
      ${descontos.map(dc => `<tr><td>${dc ? `-${dc}%` : 'avaliação'} <span class="prec">${compacto(aval * (1 - dc / 100))}</span></td>${meses.map(m => {
        const r = revenda(d, gerais, { venda: aval * (1 - dc / 100), meses: m }), v = veredito(r.tirA);
        const atualCel = Math.abs(dc - gerais.desconto_venda_pct) < 0.01 && m === Math.round(gerais.meses_revenda) && !(overrides[d.id] || {}).venda;
        return `<td class="num s-${v.cls} ${atualCel ? 'atual' : ''}" title="${v.txt}">${pct(r.tirA, 0)}</td>`;
      }).join('')}</tr>`).join('')}</table>`;
  }

  return {
    calcularLista, abrir, montar,
    atualId: () => store.get('viabAtual', null),
    precisaRecalcularLista: () => listaDesatualizada,
  };
})();
