// Aba "Viabilidade" da ficha: premissas (gerais e do imóvel) + resultados de revenda e aluguel.
const ViabUI = (() => {
  const GRUPOS = [
    ['Aquisição', [['itbi_pct', 'ITBI (%)'], ['registro_pct', 'Registro/cartório (%)'], ['reforma_m2', 'Reforma (R$/m²)'], ['iptu_anual_pct', 'IPTU (% aval./ano)']]],
    ['Revenda', [['meses_revenda', 'Meses até receber'], ['desconto_venda_pct', 'Vender abaixo da avaliação (%)'], ['corretagem_pct', 'Corretagem (%)'], ['ir_ganho_pct', 'IR ganho de capital (%)'], ['isento_ir', 'Isento de IR (único imóvel ≤ R$ 440 mil ou reinvestimento em 180 dias)', 'chk']]],
    ['Aluguel', [['aluguel_mensal_pct', 'Aluguel (% aval./mês)'], ['vacancia_pct', 'Vacância (%)'], ['administracao_pct', 'Administração (%)'], ['ir_aluguel_pct', 'IR sobre aluguel (%)'], ['meses_preparo', 'Meses até alugar'], ['valorizacao_anual_pct', 'Valorização (% a.a.)'], ['reajuste_aluguel_pct', 'Reajuste aluguel (% a.a.)'], ['horizonte_anos', 'Horizonte (anos)']]],
    ['Financiamento', [['financiar', 'Financiar (quando o imóvel aceita)', 'chk'], ['entrada_pct', 'Entrada (%)'], ['juros_aa_pct', 'Juros (% a.a.)'], ['prazo_meses', 'Prazo (meses)'], ['sistema', 'Sistema', 'sel', ['SAC', 'PRICE']], ['tarifas_financiamento', 'Tarifas e registro (R$)']]],
    ['Metas', [['taxa_comparacao_pct', 'Alternativa líquida (% a.a.)'], ['tir_alvo_pct', 'TIR atrativa (% a.a.)']]],
  ];
  const CAMPOS_IMOVEL = [
    ['preco', 'Preço / lance (R$)'], ['venda', 'Revenda (R$)'], ['aluguel', 'Aluguel (R$/mês)'], ['reforma', 'Reforma (R$)'],
    ['condominio', 'Condomínio (R$/mês)'], ['comissao_pct', 'Comissão leiloeiro (%)'], ['debitos', 'Débitos assumidos (R$)'], ['desocupacao', 'Desocupação (R$)'],
  ];
  let d = null;

  const kpi = (rot, val, sub = '') => `<div class="v-kpi"><span>${rot}</span><b>${val}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`;
  const badge = v => `<span class="status ${v.cls}"><i>${v.ic}</i>${v.txt}</span>`;
  const linha = (rot, v, forte = false) => `<tr class="${forte ? 'forte' : ''}"><td>${rot}</td><td class="num ${v < 0 ? 'neg' : ''}">${v < 0 ? '− ' : ''}${brl.format(Math.abs(Math.round(v)))}</td></tr>`;

  function render(el, imovel) {
    d = imovel;
    el.innerHTML = `
      <div class="v-grid">
        <div class="card v-premissas">
          <h3>Premissas deste imóvel</h3>
          <p class="muted" style="font-size:12px">Em branco = estimativa automática (em cinza). Preencha com o que você apurar: lance, preço de revenda pesquisado, orçamento de reforma.</p>
          <div class="v-form" id="vImovelForm">${CAMPOS_IMOVEL.map(([k, r]) => `<div><label class="lbl">${r}</label><input type="number" step="any" data-o="${k}"></div>`).join('')}</div>
          <button class="btn sm" id="vLimparImovel">Usar estimativas</button>
          <h3 style="margin-top:18px">Premissas gerais <small class="muted">(todos os imóveis)</small></h3>
          <div id="vGerais">${GRUPOS.map(([nome, campos]) => `
            <details class="grp" ${['Aquisição', 'Revenda'].includes(nome) ? 'open' : ''}><summary>${nome}</summary><div class="grp-body v-form">
            ${campos.map(([k, r, tipo, ops]) => tipo === 'chk' ? `<label class="chk"><input type="checkbox" data-g="${k}"> ${r}</label>`
              : tipo === 'sel' ? `<div><label class="lbl">${r}</label><select data-g="${k}">${ops.map(o => `<option>${o}</option>`).join('')}</select></div>`
              : `<div><label class="lbl">${r}</label><input type="number" step="any" data-g="${k}"></div>`).join('')}
            </div></details>`).join('')}</div>
          <button class="btn sm" id="vPadrao">Restaurar padrão do mandates.py</button>
        </div>
        <div>
          <div class="v-dupla"><div class="card" id="vRevenda"></div><div class="card" id="vAluguel"></div></div>
          <div class="card">
            <h3>Aluguel: seu patrimônio vs. aplicar o mesmo dinheiro</h3>
            <p class="sub" id="vGraficoSub" style="font-size:13px"></p>
            <div class="v-grafico" id="vGrafico"></div>
            <details style="margin-top:8px"><summary class="sub" style="cursor:pointer">Ver em tabela</summary><div class="scroll" id="vTabelaSerie"></div></details>
          </div>
          <div class="card">
            <h3>Sensibilidade da revenda (TIR a.a.)</h3>
            <p class="sub" style="font-size:13px">Linhas: por quanto você vende em relação à avaliação. Colunas: meses até receber. A célula com contorno é o seu cenário atual.</p>
            <div class="scroll" id="vSens"></div>
          </div>
          <div class="callout warning">Estimativas para triagem, não recomendação. Confira no edital a comissão, quem paga IPTU/condomínio atrasados e a ocupação. Na matrícula, confira ônus e área. ITBI: confira alíquota e base de cálculo no município.</div>
        </div>
      </div>`;

    const pad = Calc.padroesImovel(d), o = Calc.overrides[d.id] || {};
    $$('[data-o]', el).forEach(inp => { const k = inp.dataset.o; inp.value = o[k] ?? ''; inp.placeholder = k === 'comissao_pct' ? String(pad[k]) : n0.format(pad[k]); });
    preencherGerais(el);
    $('vImovelForm').addEventListener('input', e => { const k = e.target.dataset.o; if (!k) return; Calc.setOverride(d.id, k, parseFloat(e.target.value)); mudou(); });
    $('vGerais').addEventListener('input', e => {
      const k = e.target.dataset.g; if (!k) return;
      const v = e.target.type === 'checkbox' ? e.target.checked : e.target.tagName === 'SELECT' ? e.target.value : parseFloat(e.target.value);
      if (typeof v === 'number' && isNaN(v)) return;
      Calc.set(k, v); mudou();
    });
    $('vLimparImovel').onclick = () => { Calc.limparOverride(d.id); render(el, d); mudou(); };
    $('vPadrao').onclick = () => { Calc.restaurar(); preencherGerais(el); mudou(); };
    calcular();
  }

  function preencherGerais(el) {
    $$('[data-g]', el).forEach(inp => { const v = Calc.gerais[inp.dataset.g]; if (inp.type === 'checkbox') inp.checked = !!v; else inp.value = v ?? ''; });
  }

  const atualizarCabecalho = debounce(() => {
    const r = document.querySelector('.ficha-head .ring'); if (r) r.outerHTML = anel(d.score, 'lg');
  }, 200);
  function mudou() {
    analisarUm(d); marcarAnaliseSuja(); // as outras telas recalculam quando forem abertas
    calcular(); atualizarCabecalho();
  }

  function calcular() {
    const g = Calc.gerais;
    if (!d.preco) { $('vRevenda').innerHTML = '<p>Imóvel sem preço na lista.</p>'; return; }
    const r = Calc.revenda(d), a = Calc.aluguel(d), e = r.e, pmax = Calc.precoMaximo(d);
    const avisoFin = g.financiar && !d.fin ? '<p class="callout warning" style="margin:6px 0">Este imóvel não aceita financiamento: calculado à vista.</p>' : '';
    $('vRevenda').innerHTML = `
      <div class="v-cab"><h3>Revenda (comprar, reformar e vender)</h3>${badge(Calc.veredito(r.tirA))}</div>${avisoFin}
      <div class="v-kpis">
        ${kpi('Lucro líquido', brl.format(Math.round(r.lucro)))}
        ${kpi('TIR', pct(r.tirA) + ' a.a.', `meta ${g.tir_alvo_pct}% · alternativa ${g.taxa_comparacao_pct}%`)}
        ${kpi('Retorno no período', pct(r.roi), `${r.N} meses sobre o capital`)}
        ${kpi('Capital necessário', brl.format(Math.round(r.capital)), 'pico de dinheiro do seu bolso')}
        ${kpi('Lance máximo p/ meta', pmax == null ? 'inviável' : brl.format(pmax), pmax == null ? 'nem de graça atinge a meta' : (pmax >= e.preco ? `folga de ${brl.format(pmax - e.preco)}` : `${brl.format(e.preco - pmax)} acima`))}
      </div>
      <table class="v-tab">
        ${linha('Venda estimada', e.venda)}
        ${linha(`Corretagem (${g.corretagem_pct}%)`, -r.corretagem)}
        ${linha(g.isento_ir ? 'IR ganho de capital (isento)' : `IR ganho de capital (${g.ir_ganho_pct}%)`, -r.ir)}
        ${e.fin ? linha('Quitação do financiamento', -r.quitacao) : ''}
        ${linha(e.fin ? `Entrada (${g.entrada_pct}%)` : 'Preço pago', -(e.preco - e.fin))}
        ${e.comissao ? linha(`Comissão do leiloeiro (${e.comissao_pct}%)`, -e.comissao) : ''}
        ${linha(`ITBI (${g.itbi_pct}%)`, -e.itbi)}
        ${linha(`Registro/cartório (${g.registro_pct}%)`, -e.registro)}
        ${e.tarifas ? linha('Tarifas do financiamento', -e.tarifas) : ''}
        ${e.debitos ? linha('Débitos assumidos', -e.debitos) : ''}
        ${e.desocupacao ? linha('Desocupação', -e.desocupacao) : ''}
        ${linha('Reforma', -e.reforma)}
        ${linha(`Condomínio + IPTU (${r.N} meses)`, -r.manut)}
        ${e.fin ? linha(`Parcelas (${r.N} meses)`, -r.parcelas) : ''}
        ${linha('Lucro líquido', r.lucro, true)}
      </table>`;
    const mt = a.mesTipico;
    $('vAluguel').innerHTML = `
      <div class="v-cab"><h3>Aluguel (${a.H} anos)</h3>${badge(Calc.veredito(a.tirA))}</div>${avisoFin}
      <div class="v-kpis">
        ${kpi('Aluguel estimado', brl.format(e.aluguel) + '/mês')}
        ${kpi('Sobra mensal', brl.format(Math.round(mt.liquido || 0)), e.fin ? `após parcela de ${brl.format(Math.round(a.parcela1))}` : 'após vacância, adm. e IR')}
        ${kpi('Rentab. bruta', pct(a.yieldBruto) + ' a.a.', 'aluguel ÷ custo total')}
        ${kpi('Rentab. líquida', pct(a.capRate) + ' a.a.', 'antes do IR')}
        ${kpi('Payback', a.payback == null ? `> ${a.H} anos` : n1.format(a.payback) + ' anos', 'só com aluguéis')}
        ${kpi('TIR c/ venda no fim', pct(a.tirA) + ' a.a.')}
      </div>
      <table class="v-tab">
        ${linha('Custo total (aquisição + reforma)', -e.custoTotal)}
        ${linha('Aluguel bruto (1º mês alugado)', mt.bruto || 0)}
        ${linha(`Vacância (${g.vacancia_pct}%)`, -((mt.bruto || 0) - (mt.receita || 0)))}
        ${linha(`Administração (${g.administracao_pct}%)`, -(mt.adm || 0))}
        ${linha(`IR sobre aluguel (${g.ir_aluguel_pct}%)`, -(mt.ir || 0))}
        ${linha('Condomínio/IPTU nos meses vagos', -(mt.proprietario || 0))}
        ${e.fin ? linha('Parcela do financiamento', -(mt.parcela || 0)) : ''}
        ${linha('Sobra no mês', mt.liquido || 0, true)}
        ${linha(`Venda no ano ${a.H} (+${g.valorizacao_anual_pct}% a.a.)`, a.valorFinal)}
        ${linha('Corretagem + IR na venda final', -(a.corrFinal + a.irFinal))}
        ${e.fin ? linha('Quitação do saldo', -a.quitacao) : ''}
      </table>`;
    grafico(a); sensibilidade();
  }

  function grafico(a) {
    const s = a.serie, W = 720, H = 280, m = { t: 16, r: 130, b: 30, l: 70 }, ult = s[s.length - 1], g = Calc.gerais;
    $('vGraficoSub').textContent = `Imóvel: valor de venda líquido (menos corretagem, IR e saldo devedor) + sobras do aluguel reaplicadas. ` +
      `Aplicação: cada real colocado no imóvel aplicado a ${g.taxa_comparacao_pct}% a.a. No ano ${a.H}: imóvel ${compacto(ult.imovel)} vs aplicação ${compacto(ult.aplicacao)}.`;
    const vals = s.flatMap(p => [p.imovel, p.aplicacao]);
    let max = Math.max(...vals), min = Math.min(0, ...vals);
    const bruto = (max - min) / 4, mag = Math.pow(10, Math.floor(Math.log10(bruto || 1)));
    const passo = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= bruto);
    max = Math.ceil(max / passo) * passo; min = Math.floor(min / passo) * passo;
    const x = i => m.l + i * (W - m.l - m.r) / (s.length - 1), y = v => m.t + (max - v) * (H - m.t - m.b) / (max - min || 1);
    const ticks = []; for (let v = min; v <= max + 1e-6; v += passo) ticks.push(v);
    const series = [{ k: 'imovel', nome: 'Imóvel alugado', cor: 'var(--serie-1)' }, { k: 'aplicacao', nome: `Aplicação ${g.taxa_comparacao_pct}% a.a.`, cor: 'var(--serie-2)' }];
    const caminho = k => s.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join('');
    const ys = series.map(se => y(ult[se.k]));
    if (Math.abs(ys[0] - ys[1]) < 14) { const mid = (ys[0] + ys[1]) / 2, sg = ys[0] <= ys[1] ? -1 : 1; ys[0] = mid + sg * 7; ys[1] = mid - sg * 7; }
    $('vGrafico').innerHTML = `
      <div class="v-legenda">${series.map(se => `<span><i style="background:${se.cor}"></i>${se.nome}</span>`).join('')}</div>
      <div style="position:relative">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Patrimônio do imóvel alugado versus aplicação, ano a ano">
        ${ticks.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="grade ${v === 0 ? 'zero' : ''}"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end" class="eixo">${compacto(v)}</text>`).join('')}
        ${s.map((p, i) => (s.length <= 12 || i % 2 === 0) ? `<text x="${x(i)}" y="${H - 10}" text-anchor="middle" class="eixo">${p.ano === 0 ? 'hoje' : 'ano ' + p.ano}</text>` : '').join('')}
        ${series.map(se => `<path d="${caminho(se.k)}" fill="none" stroke="${se.cor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`).join('')}
        ${series.map((se, j) => `<circle cx="${x(s.length - 1)}" cy="${y(ult[se.k])}" r="4" fill="${se.cor}" stroke="#fff" stroke-width="2"/><text x="${x(s.length - 1) + 10}" y="${ys[j] + 4}" class="rotulo">${se.nome.split(' ')[0]} ${compacto(ult[se.k])}</text>`).join('')}
        <g id="vCursor" style="display:none"><line y1="${m.t}" y2="${H - m.b}" class="cursor"/>${series.map(se => `<circle r="5" fill="${se.cor}" stroke="#fff" stroke-width="2" data-k="${se.k}"/>`).join('')}</g>
        <rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent" id="vHit"/>
      </svg><div class="v-tip" id="vTip" hidden></div></div>`;
    const svg = $('vGrafico').querySelector('svg'), cur = $('vCursor'), tip = $('vTip');
    $('vHit').addEventListener('mousemove', ev => {
      const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      const i = Math.max(0, Math.min(s.length - 1, Math.round((p.x - m.l) / ((W - m.l - m.r) / (s.length - 1)))));
      cur.style.display = ''; cur.querySelector('line').setAttribute('x1', x(i)); cur.querySelector('line').setAttribute('x2', x(i));
      cur.querySelectorAll('circle').forEach(c => { c.setAttribute('cx', x(i)); c.setAttribute('cy', y(s[i][c.dataset.k])); });
      tip.hidden = false;
      tip.innerHTML = `<b>${s[i].ano === 0 ? 'Hoje' : 'Ano ' + s[i].ano}</b>` + series.map(se => `<div><i style="background:${se.cor}"></i>${se.nome}<b>${brl.format(Math.round(s[i][se.k]))}</b></div>`).join('') +
        `<div class="muted">Diferença: ${brl.format(Math.round(s[i].imovel - s[i].aplicacao))}</div>`;
      const box = svg.getBoundingClientRect(), px = x(i) / W * box.width;
      tip.style.left = Math.min(px + 12, box.width - 240) + 'px'; tip.style.top = '30px';
    });
    $('vHit').addEventListener('mouseleave', () => { cur.style.display = 'none'; tip.hidden = true; });
    $('vTabelaSerie').innerHTML = `<table class="v-tab"><tr><th>Ano</th><th class="num">Imóvel</th><th class="num">Aplicação</th><th class="num">Diferença</th></tr>
      ${s.map(p => `<tr><td>${p.ano}</td><td class="num">${brl.format(Math.round(p.imovel))}</td><td class="num">${brl.format(Math.round(p.aplicacao))}</td><td class="num">${brl.format(Math.round(p.imovel - p.aplicacao))}</td></tr>`).join('')}</table>`;
  }

  function sensibilidade() {
    const g = Calc.gerais, descontos = [0, 5, 10, 15, 20, 25], meses = [4, 6, 8, 12, 18], aval = d.aval || d.preco;
    $('vSens').innerHTML = `<table class="v-tab v-sens"><tr><th>Venda</th>${meses.map(m => `<th class="num">${m} meses</th>`).join('')}</tr>
      ${descontos.map(dc => `<tr><td>${dc ? `-${dc}%` : 'avaliação'} <small class="muted">${compacto(aval * (1 - dc / 100))}</small></td>${meses.map(m => {
        const r = Calc.revenda(d, g, { venda: aval * (1 - dc / 100), meses: m }), v = Calc.veredito(r.tirA);
        const atual = Math.abs(dc - g.desconto_venda_pct) < 0.01 && m === Math.round(g.meses_revenda) && !(Calc.overrides[d.id] || {}).venda;
        return `<td class="num s-${v.cls} ${atual ? 'atual' : ''}" title="${v.txt}">${pct(r.tirA, 0)}</td>`;
      }).join('')}</tr>`).join('')}</table>`;
  }

  return { render };
})();
