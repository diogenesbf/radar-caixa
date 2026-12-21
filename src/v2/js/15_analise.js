// Score de oportunidade (0–100) e sinais de atenção, calculados só com os dados da planilha.
// Tudo aqui é heurística para TRIAGEM: o objetivo é decidir o que estudar primeiro.

const RISCO_NOME = { baixo: 'Baixo', medio: 'Médio', alto: 'Alto' };
const MOD_PONTOS = { 'Venda Direta Online': 10, 'Venda Online': 8, 'Licitação Aberta': 6, 'Leilão SFI - Edital Único': 3 };
const clamp01 = x => Math.max(0, Math.min(1, x));

function componentesScore(d) {
  const g = Calc.gerais;
  const desconto = clamp01((d.desc || 0) / 50) * 25;
  const lo = g.taxa_comparacao_pct / 100, hi = 2 * g.tir_alvo_pct / 100;
  const retorno = d.vTir == null ? 0 : clamp01((d.vTir - lo) / (hi - lo)) * 25;
  const mercado = d.vs == null ? 8 : clamp01((0.10 - d.vs) / 0.50) * 20;
  const tipoPts = { apto: 7, casa: 5 }[grupoTipo(d.tipo)] ?? 2;
  const seguranca = (MOD_PONTOS[d.mod] ?? 4) + (d.fin ? 8 : 0) + tipoPts + (d.apriv >= 15 ? 5 : 0);
  return [
    { k: 'Desconto', v: desconto, max: 25, txt: d.desc ? `${n1.format(d.desc)}% abaixo da avaliação (50% ou mais = nota máxima)` : 'Sem desconto informado' },
    { k: 'Retorno na revenda', v: retorno, max: 25, txt: d.vTir == null ? 'Sem retorno positivo com as premissas atuais' : `TIR estimada ${pct(d.vTir, 0)} a.a. (nota máxima em ${2 * g.tir_alvo_pct}% a.a.)` },
    { k: 'Preço vs. comparáveis', v: mercado, max: 20, txt: d.vs == null ? 'Poucos imóveis parecidos para comparar (nota neutra)' : `R$/m² ${pct(Math.abs(d.vs), 0)} ${d.vs < 0 ? 'abaixo' : 'acima'} da mediana ${d.ref.nivel === "cidade" ? "da cidade" : "do bairro"} (${d.ref.n} imóveis Caixa)` },
    { k: 'Segurança e liquidez', v: seguranca, max: 30, txt: `${d.mod}${d.fin ? ', aceita financiamento' : ', só à vista'}, ${d.tipo.toLowerCase()}${d.apriv >= 15 ? '' : ', área não informada'}` },
  ];
}

function sinais(d) {
  const g = Calc.gerais, s = [];
  const add = (nivel, titulo, texto, acao = '') => s.push({ nivel, titulo, texto, acao });

  if (d.mod === 'Leilão SFI - Edital Único')
    add('medio', 'Leilão de imóvel retomado (Lei 9.514/97)',
      'Em geral é um imóvel cujo ex-mutuário deixou de pagar e a Caixa consolidou a propriedade. É comum estar ocupado, há comissão de leiloeiro (normalmente 5%) e o antigo devedor tem direito de preferência até o 2º leilão.',
      'Leia o edital: ocupação, quem paga as dívidas e a comissão.');
  else if (d.mod === 'Licitação Aberta')
    add('info', 'Licitação com data marcada', 'As propostas são recebidas até uma data do edital e vence a maior proposta acima do mínimo. Veja prazos, caução e forma de pagamento.', 'Defina seu lance máximo na aba Viabilidade.');
  else if (d.mod === 'Venda Online')
    add('info', 'Disputa online por lances', 'Há um período de disputa no site e o preço anunciado é o lance mínimo. Quem se planeja antes não se empolga no lance.', 'Use o "preço máximo para a TIR alvo" como teto.');
  else if (d.mod === 'Venda Direta Online')
    add('bom', 'Venda direta', 'Em geral, imóvel que já passou por leilão/licitação sem vencedor e está à venda pelo preço anunciado. Costuma ser o processo mais simples.', 'Ainda assim, leia as condições de venda.');

  if (d.fin) add('bom', 'Aceita financiamento', 'Costuma indicar documentação em ordem e permite comprar com menos capital. Também amplia o público na revenda.');
  else add('info', 'Só à vista', 'A maioria dos imóveis da lista não aceita financiamento. Às vezes isso indica pendência documental, ocupação ou condição do imóvel.', 'Leia a matrícula e o edital antes de ofertar.');

  if ((d.desc || 0) >= 65)
    add('medio', 'Desconto muito alto', `Desconto de ${n1.format(d.desc)}%. Descontos assim podem esconder ocupação, imóvel deteriorado, área divergente ou dívidas.`, 'Verifique ocupação e estado (visita externa, vizinhos, síndico).');

  if (d.vs != null) {
    const ref = `mediana de ${d.ref.n} imóveis Caixa parecidos ${d.ref.nivel === "cidade" ? "na cidade" : "no bairro"}`;
    if (d.vs <= -0.35) add('medio', 'Muito abaixo dos comparáveis', `R$/m² ${pct(-d.vs, 0)} abaixo da ${ref}. Pode ser oportunidade real ou sinal de problema.`, 'Entenda o motivo antes de comemorar.');
    else if (d.vs <= -0.10) add('bom', 'Abaixo dos comparáveis', `R$/m² ${pct(-d.vs, 0)} abaixo da ${ref}.`);
    else if (d.vs >= 0.15) add('medio', 'Acima dos comparáveis', `R$/m² ${pct(d.vs, 0)} acima da ${ref}. A margem de revenda tende a ser menor.`);
  }

  if (d.vTir != null && d.vTir * 100 >= g.tir_alvo_pct) add('bom', 'Retorno acima da sua meta', `TIR estimada de ${pct(d.vTir, 0)} a.a. na revenda (meta: ${g.tir_alvo_pct}%).`);
  else if (d.vTir == null || d.vTir * 100 < g.taxa_comparacao_pct)
    add('medio', 'Retorno baixo na revenda', `Com as premissas atuais, rende menos que a alternativa (${g.taxa_comparacao_pct}% a.a.).`, 'Revise as premissas ou o lance.');

  if (!(d.apriv >= 15)) add('info', 'Área não informada', 'O R$/m² e a reforma usam uma área padrão.', 'Confirme a área na matrícula.');
  if (grupoTipo(d.tipo) === 'terreno') add('info', 'Terreno', 'Verifique zoneamento, regularização, IPTU e se há construção não averbada.');
  if (d.prec === 'cidade' || !d.lat) add('info', 'Localização aproximada', 'O ponto no mapa é o centro da cidade.', 'Confira o endereço antes de avaliar a região.');
  return s;
}

function nivelRisco(lista) {
  const medios = lista.filter(x => x.nivel === 'medio').length + 2 * lista.filter(x => x.nivel === 'alto').length;
  return medios >= 3 ? 'alto' : medios >= 1 ? 'medio' : 'baixo';
}

// Recalcula retorno, sinais, risco e score (rápido: < 1 s para ~4 mil imóveis)
function analisarUm(d) {
  if (d.preco) { const r = Calc.revenda(d); d.vLucro = Math.round(r.lucro); d.vTir = r.tirA; }
  else { d.vLucro = d.vTir = null; }
  d.sinais = sinais(d);
  d.risco = nivelRisco(d.sinais);
  d.riscoN = { baixo: 0, medio: 1, alto: 2 }[d.risco];
  d.score = Math.round(soma(componentesScore(d).map(c => c.v)));
  d.seguro = d.score >= 65 && d.risco !== 'alto';
}
function analisarTodos() { DADOS.forEach(analisarUm); }

const riscoHTML = r => `<span class="risco ${r}"><i></i>${RISCO_NOME[r]}</span>`;

// Premissas mudaram -> marca como "sujo"; cada tela recalcula ao ser exibida
let analiseSuja = true;
function marcarAnaliseSuja() { analiseSuja = true; }
function garantirAnalise() { if (!analiseSuja) return false; analisarTodos(); analiseSuja = false; return true; }
