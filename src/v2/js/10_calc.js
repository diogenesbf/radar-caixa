// Motor de viabilidade (revenda e aluguel). Sem interface: só cálculo.
const Calc = (() => {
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
  const SEM_CONSTRUCAO = /^(Terreno|Gleba|Imóvel rural)/i;
  const mensalDe = aa => Math.pow(1 + aa / 100, 1 / 12) - 1;
  const anual = m => m == null ? null : Math.pow(1 + m, 12) - 1;

  // TIR mensal por bisseção; null se não houver troca de sinal
  function tir(fl) {
    const vpl = r => fl.reduce((s, f, t) => s + f / Math.pow(1 + r, t), 0);
    let lo = -0.99, hi = 1, vlo = vpl(lo), vhi = vpl(hi);
    if (!isFinite(vlo) || vlo * vhi > 0) return null;
    for (let k = 0; k < 100; k++) { const mid = (lo + hi) / 2, v = vpl(mid); if (v * vlo > 0) { lo = mid; vlo = v; } else hi = mid; }
    return (lo + hi) / 2;
  }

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

  function padroesImovel(d, g = gerais) {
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
    e.fin = e.financiar ? e.preco * (1 - g.entrada_pct / 100) : 0;
    e.comissao = e.preco * e.comissao_pct / 100;
    e.itbi = e.preco * g.itbi_pct / 100;
    e.registro = e.preco * g.registro_pct / 100;
    e.tarifas = e.financiar ? g.tarifas_financiamento : 0;
    e.aquisicao = (e.preco - e.fin) + e.comissao + e.itbi + e.registro + e.tarifas + e.debitos + e.desocupacao;
    e.custoFiscal = e.preco + e.comissao + e.itbi + e.registro + e.reforma;
    e.custoTotal = e.preco + e.comissao + e.itbi + e.registro + e.tarifas + e.debitos + e.desocupacao + e.reforma;
    return e;
  }

  const irGanho = (venda, corretagem, e, g) => g.isento_ir ? 0 : Math.max(0, venda - corretagem - e.custoFiscal) * g.ir_ganho_pct / 100;

  function revenda(d, g = gerais, extra = {}) {
    const e = entradas(d, g, extra);
    const N = Math.max(1, Math.round(extra.meses ?? g.meses_revenda));
    const tf = e.fin ? financiamento(e.fin, g, N) : null;
    const fl = new Array(N + 1).fill(0);
    fl[0] = -e.aquisicao; fl[1] -= e.reforma;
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
    return { e, N, fluxos: fl, manut, parcelas, corretagem, ir, quitacao, lucro, capital,
      roi: capital > 0 ? lucro / capital : null, tirA: anual(tir(fl)) };
  }

  // Maior preço que ainda entrega a TIR alvo (a TIR cai conforme o preço sobe)
  function precoMaximo(d, g = gerais) {
    const alvo = g.tir_alvo_pct / 100, base = d.aval || d.preco;
    const ok = p => { const t = revenda(d, g, { preco: p }).tirA; return t != null && t >= alvo; };
    let lo = base * 0.01, hi = base * 1.5;
    if (!ok(lo)) return null;
    if (ok(hi)) return hi;
    for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; ok(mid) ? lo = mid : hi = mid; }
    return Math.floor(lo / 100) * 100;
  }

  function aluguel(d, g = gerais) {
    const e = entradas(d, g);
    const H = Math.max(1, Math.round(g.horizonte_anos)), M = H * 12;
    const tf = e.fin ? financiamento(e.fin, g, M) : null;
    const vac = g.vacancia_pct / 100, ic = mensalDe(g.taxa_comparacao_pct);
    const fl = new Array(M + 1).fill(0);
    fl[0] = -e.aquisicao; fl[1] -= e.reforma;
    const custoFixo = e.condominio + e.iptuMensal;
    let mesTipico = null;
    for (let m = 1; m <= M; m++) {
      const ano = Math.floor((m - 1) / 12), preparo = m <= g.meses_preparo;
      const bruto = preparo ? 0 : e.aluguel * Math.pow(1 + g.reajuste_aluguel_pct / 100, ano);
      const receita = bruto * (1 - vac), adm = receita * g.administracao_pct / 100;
      const ir = (receita - adm) * g.ir_aluguel_pct / 100;
      const proprietario = preparo ? custoFixo : custoFixo * vac;
      const parcela = tf ? tf.parcela(m) : 0;
      fl[m] += receita - adm - ir - proprietario - parcela;
      if (!preparo && mesTipico == null) mesTipico = { bruto, receita, adm, ir, proprietario, parcela, liquido: receita - adm - ir - proprietario - parcela };
    }
    const valorFinal = e.aval * Math.pow(1 + g.valorizacao_anual_pct / 100, H);
    const corrFinal = valorFinal * g.corretagem_pct / 100, irFinal = irGanho(valorFinal, corrFinal, e, g);
    const quitacao = tf ? tf.saldo(M) : 0, vendaLiquida = valorFinal - corrFinal - irFinal - quitacao;
    const comVenda = fl.slice(); comVenda[M] += vendaLiquida;
    let acc = 0, exposicao = 0, payback = null;
    fl.forEach((f, m) => { acc += f; exposicao = Math.min(exposicao, acc); if (payback == null && m > 0 && acc >= 0) payback = m / 12; });
    const serie = [];
    let caixa = 0, aplicacao = 0;
    for (let m = 0; m <= M; m++) {
      if (m > 0) { caixa *= 1 + ic; aplicacao *= 1 + ic; }
      caixa += Math.max(0, fl[m]); aplicacao += Math.max(0, -fl[m]);
      if (m % 12 === 0) {
        const v = e.aval * Math.pow(1 + g.valorizacao_anual_pct / 100, m / 12), corr = v * g.corretagem_pct / 100;
        serie.push({ ano: m / 12, imovel: v - corr - irGanho(v, corr, e, g) - (tf ? tf.saldo(m) : 0) + caixa, aplicacao });
      }
    }
    const anoCheio = e.aluguel * 12;
    const noi = anoCheio * (1 - vac) * (1 - g.administracao_pct / 100) - custoFixo * 12 * vac;
    return { e, H, fluxos: fl, mesTipico: mesTipico || {}, payback, capital: -exposicao, valorFinal, corrFinal, irFinal, quitacao,
      vendaLiquida, serie, yieldBruto: anoCheio / e.custoTotal, capRate: noi / e.custoTotal, tirA: anual(tir(comVenda)),
      parcela1: tf ? tf.primeira : 0 };
  }

  function veredito(t, g = gerais) {
    if (t == null) return { cls: 'critical', ic: '✕', txt: 'Sem retorno' };
    if (t * 100 >= g.tir_alvo_pct) return { cls: 'good', ic: '✓', txt: 'Atrativo' };
    if (t * 100 >= g.taxa_comparacao_pct) return { cls: 'warning', ic: '!', txt: 'Marginal' };
    return { cls: 'critical', ic: '✕', txt: 'Não compensa' };
  }

  function salvarGerais() {
    const dif = {};
    Object.keys(gerais).forEach(k => { if (JSON.stringify(gerais[k]) !== JSON.stringify(PADRAO[k])) dif[k] = gerais[k]; });
    store.set('premissas', dif);
  }

  return {
    PADRAO, overrides, revenda, aluguel, precoMaximo, padroesImovel, veredito,
    get gerais() { return gerais; },
    set(k, v) { gerais[k] = v; salvarGerais(); },
    restaurar() { gerais = Object.assign({}, PADRAO); salvarGerais(); },
    setOverride(id, k, v) {
      const o = overrides[id] = overrides[id] || {};
      if (v == null || isNaN(v)) delete o[k]; else o[k] = v;
      if (!Object.keys(o).length) delete overrides[id];
      store.set('overrides', overrides);
    },
    limparOverride(id) { delete overrides[id]; store.set('overrides', overrides); },
  };
})();
