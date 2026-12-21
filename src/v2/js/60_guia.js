// Guia do leilão: passo a passo do início ao fim + material de apoio.
// Conteúdo educativo e genérico: regras mudam por edital, modalidade e município.
const Guia = (() => {
  const ETAPAS = [
    { id: 'estrategia', t: 'Defina estratégia e orçamento', obj: 'Saber o que você quer (revenda, aluguel ou moradia) e quanto pode gastar de verdade.',
      fazer: ['Escolha a estratégia: revenda rápida, renda de aluguel ou uso próprio. Isso muda o imóvel ideal.',
        'Calcule o capital total: preço + 10% a 25% para ITBI, cartório, reforma, desocupação e meses de condomínio/IPTU.',
        'Se pretende financiar ou usar FGTS, faça a simulação/pré-aprovação antes.',
        'Ajuste seus critérios (cidades, faixa de preço, desconto mínimo) no mandates.py.'],
      armadilhas: ['Contar só com o preço do anúncio e ficar sem caixa para os custos extras.', 'Entrar em disputa sem saber o próprio limite.'],
      tool: ['#/explorar', 'Abrir o Explorar com o padrão do mandate'] },
    { id: 'encontrar', t: 'Encontre oportunidades', obj: 'Reduzir milhares de imóveis a uma lista curta que vale estudar.',
      fazer: ['Baixe as listas da Caixa (CSV por estado) e gere o Radar.', 'Filtre por cidade, tipo, preço e desconto. Depois ordene pelo score.',
        'Prefira imóveis com risco baixo/médio e preço abaixo dos comparáveis.', 'Favorite (★) os candidatos para acompanhar.'],
      armadilhas: ['Escolher só pelo maior desconto: os maiores descontos costumam esconder os maiores problemas.'],
      tool: ['#/radar', 'Ver as melhores oportunidades'] },
    { id: 'analisar', t: 'Analise a viabilidade', obj: 'Saber quanto você ganha, em quanto tempo, e qual o lance máximo que ainda compensa.',
      fazer: ['Pesquise o preço de venda/aluguel em portais (mesma rua ou condomínio) e use esse valor, não só a avaliação da Caixa.',
        'Orce a reforma de forma conservadora.', 'Compare a TIR com o que o dinheiro renderia em uma aplicação segura.',
        'Anote o "lance máximo p/ meta": é o seu teto.'],
      armadilhas: ['Usar a avaliação como preço de venda garantido.', 'Esquecer o tempo: 6 meses a mais de obra e venda derrubam a TIR.'],
      tool: null },
    { id: 'matricula', t: 'Leia a matrícula', obj: 'Confirmar quem é o dono, a área e se existe algum ônus que impeça ou encareça a compra.',
      fazer: ['Peça a matrícula atualizada no Cartório de Registro de Imóveis (também é possível online, pela plataforma do ONR / registradores).',
        'Leia do primeiro ao último ato. O último costuma mostrar a situação atual.',
        'Procure penhora, indisponibilidade, usufruto, ação judicial e hipoteca não cancelada.',
        'Em imóveis retomados, espere ver a alienação fiduciária, a consolidação da propriedade e os leilões negativos.'],
      armadilhas: ['Ler só a primeira página.', 'Ignorar um ônus achando que a venda "limpa tudo" sem confirmar no edital.'],
      tool: ['docs', 'Enviar a matrícula de um imóvel para análise'] },
    { id: 'edital', t: 'Leia o edital (condições de venda)', obj: 'Entender as regras do jogo antes de entrar nele.',
      fazer: ['Datas e prazos: proposta/lance, pagamento, assinatura e registro.', 'Formas de pagamento: à vista, financiamento, FGTS, sinal/caução.',
        'Quem paga IPTU e condomínio atrasados, e até qual valor.', 'Ocupação: se pode estar ocupado e de quem é a responsabilidade pela desocupação.',
        'Comissão do leiloeiro, penalidades por desistência e venda "no estado em que se encontra".'],
      armadilhas: ['Descobrir depois da compra que as dívidas de condomínio eram suas.', 'Desistir e perder o sinal/caução.'],
      tool: ['docs', 'Enviar o edital de um imóvel para análise'] },
    { id: 'vistoria', t: 'Verifique o imóvel e a ocupação', obj: 'Reduzir as surpresas físicas e de posse.',
      fazer: ['Veja a rua e a fachada no Street View e, se possível, vá até lá.', 'Converse com porteiro, síndico ou vizinhos: está ocupado? há quanto tempo? em que estado?',
        'Se estiver ocupado, estime prazo e custo da saída (acordo amigável ou ação judicial).'],
      armadilhas: ['Assumir que está vazio.', 'Subestimar a reforma porque as fotos são antigas.'],
      tool: null },
    { id: 'debitos', t: 'Levante as dívidas do imóvel', obj: 'Saber exatamente quanto de IPTU e condomínio está em aberto e quem paga.',
      fazer: ['IPTU: certidão de débitos na prefeitura (muitas emitem online pelo número do contribuinte).',
        'Condomínio: declaração da administradora ou do síndico.', 'Compare com o que o edital diz sobre quem assume cada débito.'],
      armadilhas: ['Esquecer que a dívida de condomínio acompanha o imóvel (obrigação propter rem).'],
      tool: null },
    { id: 'lance', t: 'Faça a proposta ou o lance', obj: 'Comprar pelo preço certo, sem se empolgar.',
      fazer: ['Faça o cadastro/habilitação no site de venda da Caixa ou do leiloeiro indicado no edital, com antecedência.',
        'Venda direta: proposta pelo valor anunciado. Venda online/licitação/leilão: lances ou propostas até a data marcada.',
        'Nunca passe do seu lance máximo. Sempre haverá outro imóvel.'],
      armadilhas: ['Dar lance por impulso no fim da disputa.', 'Perder o prazo de pagamento depois de vencer.'],
      tool: null },
    { id: 'pagamento', t: 'Pague, assine e registre', obj: 'Transformar a arrematação em propriedade registrada no seu nome.',
      fazer: ['Pague dentro do prazo (à vista, financiamento ou FGTS, conforme permitido).', 'Assine o contrato ou a escritura.',
        'Pague o ITBI na prefeitura e registre no Cartório de Registro de Imóveis. Só então o imóvel é seu na matrícula.'],
      armadilhas: ['Deixar o registro para depois: até registrar, o imóvel não está no seu nome.'],
      tool: null },
    { id: 'posse', t: 'Assuma a posse', obj: 'Entrar no imóvel.',
      fazer: ['Desocupado: troque fechaduras, transfira contas e atualize IPTU e condomínio.',
        'Ocupado: tente um acordo de saída (às vezes uma ajuda de mudança custa menos que o processo).',
        'Sem acordo: ação de imissão ou reintegração de posse com advogado. Para imóveis retomados pela Lei 9.514, a lei prevê liminar para desocupação em 60 dias, mas na prática pode levar meses.'],
      armadilhas: ['Entrar no imóvel ocupado sem ordem judicial.', 'Não incluir prazo e custo da desocupação na viabilidade.'],
      tool: null },
    { id: 'saida', t: 'Reforme e venda (ou alugue)', obj: 'Realizar o retorno planejado.',
      fazer: ['Siga o orçamento e o prazo da reforma: cada mês custa condomínio, IPTU e o custo do capital.',
        'Anuncie pelo preço pesquisado. Imóvel com matrícula regular e que aceita financiamento vende mais rápido.',
        'Na venda, calcule o IR sobre o ganho de capital. Existem isenções (por exemplo, único imóvel de até R$ 440 mil, ou reinvestimento em outro residencial em até 180 dias).'],
      armadilhas: ['Precificar acima do mercado e ficar meses parado.'],
      tool: null },
  ];

  const MODALIDADES = [
    ['Venda Direta Online', 'Compra pelo preço anunciado, por proposta no site da Caixa.', 'Em geral, imóvel que já passou por leilões sem vencedor.', 'Normalmente não há leiloeiro.', 'Processo mais simples; leia as condições de venda (débitos, ocupação).'],
    ['Venda Online', 'Disputa online por lances, com período definido; o preço anunciado é o lance mínimo.', 'Concorrência por lances.', 'Confira no edital.', 'Disciplina no lance; prazos curtos de pagamento.'],
    ['Licitação Aberta', 'Propostas até uma data do edital; vence a maior acima do mínimo.', 'Concorrência por propostas.', 'Confira no edital.', 'Caução, prazos e documentação exigida.'],
    ['Leilão SFI (Lei 9.514/97)', 'Leilão de imóvel retomado de financiamento, conduzido por leiloeiro, em 1º e 2º leilão.', 'Concorrência por lances; o ex-devedor tem preferência até o 2º leilão.', 'Normalmente ~5% para o leiloeiro, pago pelo comprador.', 'Ocupação frequente; leia com atenção quem paga as dívidas.'],
  ];
  const CUSTOS = [
    ['ITBI', '2% a 3% do valor (varia por município)', 'Imposto municipal de transmissão, pago antes do registro.'],
    ['Registro / escritura', '~1% a 2%', 'Cartório de Registro de Imóveis (e de Notas, quando há escritura).'],
    ['Comissão do leiloeiro', '~5% nos leilões', 'Quando há leiloeiro; veja no edital.'],
    ['Dívidas de IPTU e condomínio', 'Conforme o edital', 'Podem ser da Caixa ou suas: o edital define.'],
    ['Desocupação', 'Acordo ou advogado', 'Imóvel ocupado: prazo e custo extras.'],
    ['Reforma', 'Conforme estado', 'Em geral não dá para vistoriar por dentro antes.'],
    ['Condomínio e IPTU durante a obra/venda', 'Mensal', 'Correm até você vender ou alugar.'],
    ['Corretagem na revenda', '~5% a 6%', 'Se usar imobiliária.'],
    ['IR sobre ganho de capital', '15% a 22,5% do lucro (PF)', 'Há isenções em casos específicos.'],
  ];
  const ALERTAS = [
    'Desconto muito acima da média da região sem motivo aparente.', 'Não aceita financiamento (pode indicar pendência documental ou ocupação).',
    'Matrícula com penhora, indisponibilidade, usufruto ou ação judicial sem cancelamento.', 'Área da matrícula diferente da anunciada, ou construção não averbada.',
    'Edital que transfere ao comprador dívidas altas de condomínio/IPTU.', 'Imóvel ocupado sem estimativa de prazo e custo de saída.',
    'Terreno de marinha/aforamento (laudêmio) não considerado nos custos.', 'Viabilidade que só fecha com o preço de venda no topo do mercado.',
  ];
  const GLOSSARIO = [
    ['Avaliação', 'Valor atribuído ao imóvel pela Caixa. O desconto anunciado é sobre ele, mas não é garantia de preço de revenda.'],
    ['Matrícula', 'O "RG" do imóvel no Cartório de Registro de Imóveis: descrição, donos e todos os atos registrados.'],
    ['Registro (R)', 'Ato na matrícula que transfere ou onera a propriedade: venda, alienação fiduciária, penhora…'],
    ['Averbação (AV)', 'Ato que altera ou complementa a matrícula: construção, casamento, cancelamento de ônus…'],
    ['Ônus', 'Qualquer restrição ou garantia sobre o imóvel (hipoteca, penhora, usufruto…).'],
    ['Penhora', 'Bloqueio judicial do imóvel para garantir o pagamento de uma dívida.'],
    ['Indisponibilidade (CNIB)', 'Ordem judicial ou administrativa que impede a venda. Consta na Central Nacional de Indisponibilidade de Bens.'],
    ['Alienação fiduciária', 'Garantia do financiamento: o imóvel fica em nome do banco até a quitação (Lei 9.514/97).'],
    ['Consolidação da propriedade', 'Quando o devedor não paga, a propriedade passa definitivamente ao credor, que então leiloa.'],
    ['1º e 2º leilão', 'Na Lei 9.514, o credor oferece o imóvel em dois leilões com valores mínimos definidos em lei. Se ninguém arrematar, pode vender diretamente.'],
    ['Leilão negativo', 'Leilão sem arrematante. É averbado na matrícula e abre caminho para a venda direta.'],
    ['Direito de preferência', 'O ex-devedor pode recomprar o imóvel até a data do 2º leilão, pagando a dívida e as despesas.'],
    ['Imissão / reintegração na posse', 'Ação judicial para entrar no imóvel quando ele está ocupado.'],
    ['Propter rem', 'Dívida que acompanha o imóvel, como a de condomínio: quem compra pode ter de pagar.'],
    ['ITBI', 'Imposto municipal sobre a transmissão de bens imóveis, pago na compra.'],
    ['Laudêmio / foro', 'Taxas devidas à União em terrenos de marinha ou aforados.'],
    ['Edital', 'Documento com as regras da venda: datas, pagamento, responsabilidades e penalidades.'],
    ['Caução', 'Valor depositado para participar ou garantir a proposta, devolvido ou abatido conforme as regras.'],
    ['"No estado em que se encontra" / ad corpus', 'Você compra o imóvel como ele está, sem poder reclamar de defeitos ou pequenas diferenças de área.'],
    ['Arrematante', 'Quem vence o leilão.'],
    ['TIR', 'Taxa interna de retorno: o rendimento anual equivalente do investimento, considerando quando cada real entra e sai.'],
    ['Payback', 'Tempo para o dinheiro investido voltar (aqui, só com aluguéis).'],
    ['Rentabilidade bruta / líquida', 'Aluguel anual ÷ custo total, antes e depois de vacância, administração e custos do proprietário.'],
  ];

  function render(sec) {
    $('vGuia').innerHTML = `
      <div class="guia">
        <aside class="guia-idx">
          <h4>Passo a passo</h4>
          ${ETAPAS.map((e, i) => `<a href="#/guia/${e.id}"><span class="n">${i + 1}</span>${e.t}</a>`).join('')}
          <h4>Apoio</h4>
          <a href="#/guia/modalidades"><span class="n">◆</span>Modalidades de venda</a>
          <a href="#/guia/custos"><span class="n">$</span>Custos além do preço</a>
          <a href="#/guia/alertas"><span class="n">!</span>Sinais de alerta</a>
          <a href="#/guia/glossario"><span class="n">A</span>Glossário</a>
        </aside>
        <div>
          <div class="guia-intro">
            <span class="eyebrow">Guia do leilão · 11 etapas</span>
            <h2>Do radar à chave na mão</h2>
            <p class="sub" style="margin-top:8px">Comprar imóvel da Caixa pode render muito, mas o desconto existe porque há riscos: ocupação, dívidas, documentação e o estado do imóvel. Este guia mostra o caminho completo e onde cada ferramenta do Radar ajuda.</p>
            <div class="callout warning" style="margin-top:10px">Material educativo e genérico. As regras mudam por edital, modalidade e município. Para casos com ônus, ações judiciais ou ocupação, consulte um advogado especializado.</div>
          </div>
          ${ETAPAS.map((e, i) => `
            <section class="etapa" id="g-${e.id}"><div class="n">${i + 1}</div>
              <div class="card"><h3>${e.t}</h3><p class="obj">${e.obj}</p>
                <div class="cols"><div><h4>O que fazer</h4><ul>${e.fazer.map(x => `<li>${x}</li>`).join('')}</ul></div>
                  <div><h4>Armadilhas comuns</h4><ul class="armadilha">${e.armadilhas.map(x => `<li>${x}</li>`).join('')}</ul></div></div>
                ${e.tool ? `<div class="tool"><a class="btn sm prim" href="${e.tool[0] === 'docs' ? '#/imovel/' + (store.get('ultimoImovel', null) || (DADOS.find(d => d.int) || DADOS[0]).id) + '/documentos' : e.tool[0]}">${e.tool[1]} →</a></div>` : ''}
              </div></section>`).join('')}
          <section class="card" id="g-modalidades" style="margin-top:8px">
            <h2>Modalidades de venda da Caixa</h2><p class="sub" style="margin:6px 0 12px">Resumo geral. O edital de cada imóvel prevalece.</p>
            <div class="scroll"><table class="t"><tr><th>Modalidade</th><th>Como funciona</th><th>Concorrência</th><th>Comissão</th><th>Atenção</th></tr>
              ${MODALIDADES.map(m => `<tr>${m.map((c, i) => `<td style="white-space:normal;${i ? '' : 'font-weight:700'}">${c}</td>`).join('')}</tr>`).join('')}</table></div>
          </section>
          <section class="card" id="g-custos">
            <h2>Custos além do preço</h2><p class="sub" style="margin:6px 0 12px">Percentuais típicos; confirme no seu município e no edital.</p>
            <div class="scroll"><table class="t"><tr><th>Custo</th><th>Quanto</th><th>Observação</th></tr>
              ${CUSTOS.map(c => `<tr><td style="font-weight:700">${c[0]}</td><td>${c[1]}</td><td style="white-space:normal">${c[2]}</td></tr>`).join('')}</table></div>
          </section>
          <section class="card" id="g-alertas">
            <h2>Sinais de alerta</h2>
            <div class="sinais" style="margin-top:12px">${ALERTAS.map(a => `<div class="sinal medio"><span class="ic">!</span><div><b style="font-weight:500">${a}</b></div></div>`).join('')}</div>
          </section>
          <section class="card" id="g-glossario">
            <div class="card-h"><h2>Glossário</h2><input type="search" id="gBusca" placeholder="Buscar termo" style="max-width:260px"></div>
            <div class="glossario" id="gLista">${GLOSSARIO.map(([k, v]) => `<div data-b="${esc(norm(k + ' ' + v))}"><b>${k}</b>${v}</div>`).join('')}</div>
          </section>
        </div>
      </div>`;
    $('gBusca').oninput = e => { const q = norm(e.target.value); $$('#gLista > div').forEach(x => x.hidden = q && !x.dataset.b.includes(q)); };
    const alvo = sec && $('g-' + sec);
    if (alvo) setTimeout(() => alvo.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); else window.scrollTo(0, 0);
  }

  return { render };
})();

Rotas.guia = parts => Guia.render(parts[0]);
