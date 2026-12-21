// Checklist de verificação por imóvel (salvo no navegador). Cada item explica o porquê.
const Checklist = (() => {
  const GRUPOS = [
    ['Análise financeira', [
      ['viab', 'Simulei a viabilidade com premissas realistas', 'Use preço de revenda pesquisado em portais (não só a avaliação da Caixa) e orçamento de reforma.'],
      ['teto', 'Defini meu lance máximo com margem de segurança', 'O "lance máximo p/ meta" da aba Viabilidade é o teto. Na disputa, não passe dele.'],
      ['reserva', 'Separei reserva para custos além do preço', 'ITBI, cartório, reforma, desocupação, condomínio/IPTU durante a obra: some de 10% a 25% do preço.'],
    ]],
    ['Documentos', [
      ['matricula', 'Li a matrícula atualizada', 'Proprietário atual, área, e se há penhora, indisponibilidade, usufruto ou ação. Use a aba "Matrícula e edital".'],
      ['edital', 'Li o edital / condições de venda inteiro', 'Prazos, forma de pagamento, quem paga dívidas, ocupação, comissão e penalidades por desistência.'],
      ['area', 'A área e a descrição batem com a matrícula', 'Diferenças de área ou construção não averbada viram custo de regularização.'],
    ]],
    ['Imóvel e entorno', [
      ['visita', 'Vi a região e a fachada (Street View e, se possível, presencialmente)', 'Rua, vizinhança, comércio e transporte definem liquidez e preço de revenda.'],
      ['ocupacao', 'Descobri se está ocupado', 'Porteiro, síndico e vizinhos ajudam. Ocupado = custo e prazo extras (acordo ou ação de imissão na posse).'],
      ['estado', 'Estimei o estado de conservação e a reforma', 'Na maioria das vendas não dá para visitar por dentro: considere o pior cenário razoável.'],
      ['liquidez', 'Pesquisei preços de venda/aluguel de imóveis parecidos', 'Anúncios na mesma rua ou condomínio são a melhor referência para a revenda.'],
    ]],
    ['Dívidas do imóvel', [
      ['iptu', 'Consultei débitos de IPTU na prefeitura', 'Muitas prefeituras emitem a certidão online pelo número de contribuinte (inscrição imobiliária).'],
      ['condominio', 'Consultei débitos de condomínio', 'Peça à administradora ou ao síndico. Dívida de condomínio acompanha o imóvel (propter rem).'],
      ['quem_paga', 'Confirmei no edital quem paga cada dívida e até quanto', 'Em algumas modalidades a Caixa paga, em outras o comprador assume. O edital manda.'],
    ]],
    ['Proposta e compra', [
      ['cadastro', 'Fiz o cadastro/habilitação para participar', 'No site de venda da Caixa ou no site do leiloeiro indicado no edital.'],
      ['pagamento', 'Tenho o pagamento pronto', 'Recursos à vista, crédito aprovado ou FGTS (quando o edital permite e você se enquadra).'],
      ['prazos', 'Anotei as datas: proposta/lance, pagamento e assinatura', 'Perder prazo pode significar perder o imóvel e valores pagos.'],
    ]],
    ['Depois da compra', [
      ['itbi', 'Paguei o ITBI e registrei o contrato/escritura no cartório', 'O imóvel só é seu de fato depois do registro na matrícula.'],
      ['posse', 'Assumi a posse (ou iniciei a desocupação)', 'Troque fechaduras e transfira água, luz e gás. Se ocupado, negocie ou acione um advogado.'],
      ['cadastros', 'Atualizei IPTU e condomínio para o meu nome', 'Evita cobranças em nome do antigo dono e multas.'],
    ]],
  ];
  const TOTAL = GRUPOS.reduce((s, g) => s + g[1].length, 0);
  const estado = id => store.get('check.' + id, {});

  function progresso(d) { const e = estado(d.id); return { feitos: Object.values(e).filter(Boolean).length, total: TOTAL }; }

  function render(el, d) {
    const e = estado(d.id), p = progresso(d);
    el.innerHTML = `
      <div class="ficha-cols">
        <div class="card">
          <div class="card-h"><h3>Checklist antes do lance</h3><span class="sub tnum">${p.feitos} de ${p.total} concluídos</span></div>
          <div class="progress" style="margin-bottom:18px"><div style="width:${(p.feitos / p.total * 100).toFixed(0)}%;background:var(--good)"></div></div>
          ${GRUPOS.map(([nome, itens]) => `<div class="ck-grupo"><h4>${nome} <small class="muted">${itens.filter(i => e[i[0]]).length}/${itens.length}</small></h4>
            ${itens.map(([k, t, porque]) => `<label class="ck-item ${e[k] ? 'feito' : ''}"><input type="checkbox" data-k="${k}" ${e[k] ? 'checked' : ''}>
              <div><b>${t}</b><p>${porque}</p></div></label>`).join('')}</div>`).join('')}
        </div>
        <div>
          <div class="card">
            <h3>Por que um checklist?</h3>
            <p class="sub" style="margin-top:6px">Em imóveis de leilão, o desconto paga o risco. Cada item reduz uma incerteza que costuma virar prejuízo: ocupação, dívida, documentação ou preço de revenda superestimado.</p>
            <p class="sub">Itens marcados ficam salvos neste navegador, por imóvel.</p>
            <a class="btn sm" href="#/guia">Ver o passo a passo completo →</a>
          </div>
          <div class="card">
            <h3>Atalhos</h3>
            <div class="proximos" style="margin-top:10px">
              <a href="#/imovel/${d.id}/viabilidade"><span class="n">→</span><b>Simular viabilidade</b></a>
              <a href="#/imovel/${d.id}/documentos"><span class="n">→</span><b>Analisar matrícula e edital</b></a>
              ${d.lat ? `<a target="_blank" rel="noopener" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${d.lat},${d.lng}"><span class="n">↗</span><b>Street View da região</b></a>` : ''}
            </div>
          </div>
        </div>
      </div>`;
    el.querySelectorAll('input[data-k]').forEach(inp => inp.onchange = () => {
      const s = estado(d.id); s[inp.dataset.k] = inp.checked; store.set('check.' + d.id, s);
      render(el, d);
      const cnt = document.querySelector('#fichaTabs a[href$="/checklist"] .cnt'); if (cnt) { const q = progresso(d); cnt.textContent = `${q.feitos}/${q.total}`; }
    });
  }

  return { render, progresso, GRUPOS };
})();
