// Resumo estruturado de matrícula e edital (regras, sem IA). Usado pela aba "Matrícula e edital".
// A ideia é responder às perguntas que um investidor faz, citando o ato/trecho de onde veio cada resposta.
const Resumo = (() => {
  const normPos = s => s.split('').map(c => (c.normalize('NFD')[0] || c).toLowerCase()).join('');
  const limpa = s => s.replace(/\s+/g, ' ').trim();
  const corta = (s, n) => s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s;
  const idAto = s => s.toUpperCase().replace(/[\s.\-]+/g, '.').replace(/\.$/, '');

  // ================================================================== MATRÍCULA
  const TIPOS_ATO = [
    ['cancelamento', /cancelament|cancelad|\bbaixa d|levantamento d/],
    ['consolidacao', /consolida/],
    ['leilao', /leil(ao|oes)[^.]{0,80}(negativ|sem licitantes|sem arrematantes|nao houve)|leiloes negativos|nao houve licitantes/],
    ['indisponibilidade', /indisponib/],
    ['penhora', /penhor/],
    ['arresto', /\barrest|sequestr/],
    ['usufruto', /usufrut/],
    ['clausula', /inalienab|impenhorab|incomunicab/],
    ['acao', /citacao|existencia de acao|ajuizamento|distribuicao de acao|acao (reivindicatoria|anulatoria|de usucapiao|pauliana)/],
    ['alienacao', /alienacao fiduciaria|alienad[oa] fiduciariamente/],
    ['hipoteca', /hipotec/],
    ['transmissao', /compra e venda|vendid[oa]|vendeu|\bvenda\b|transmitid|adquirid|adquiriu|doacao|doad[oa]|partilha|adjudica|arrematad|permuta|dacao em pagamento/],
    ['construcao', /construca|habite|edificac|averba-se a obra/],
    ['cadastro', /casamento|divorcio|separacao|alteracao de nome|cpf|inscricao (municipal|imobiliaria)|numeracao|logradouro/],
  ];
  const NOME_TIPO = {
    cancelamento: 'Cancelamento', consolidacao: 'Consolidação da propriedade', leilao: 'Leilões negativos', indisponibilidade: 'Indisponibilidade',
    penhora: 'Penhora', arresto: 'Arresto/sequestro', usufruto: 'Usufruto', clausula: 'Cláusula restritiva', acao: 'Ação judicial',
    alienacao: 'Alienação fiduciária', hipoteca: 'Hipoteca', transmissao: 'Transmissão (venda/doação…)', construcao: 'Construção/obra',
    cadastro: 'Atualização cadastral', outro: 'Outro ato',
  };
  const ONUS = ['indisponibilidade', 'penhora', 'arresto', 'usufruto', 'clausula', 'acao', 'hipoteca', 'alienacao'];
  const ONUS_GRAVE = ['indisponibilidade', 'penhora', 'arresto', 'usufruto', 'clausula', 'acao'];

  // "vendido a JOÃO DA SILVA pelo valor" -> JOÃO DA SILVA (nomes em maiúsculas, como nas matrículas)
  const RE_PESSOA = /(?:\b(?:a|à|ao|aos|às|para|em favor d[aeo]s?|em nome d[aeo]s?|adquirente[s]?|comprador(?:a|es)?|outorgad[oa]s?|credor(?:a)?|donatári[oa]s?|proprietári[oa]s?)\s*:?\s+)((?:[A-ZÁÉÍÓÚÂÊÔÃÕÇÜ][A-ZÁÉÍÓÚÂÊÔÃÕÇÜ.'&\/-]*\s?){2,10})/;
  const pessoa = corpo => { const m = corpo.match(RE_PESSOA); return m ? limpa(m[1]).replace(/\s+(E|DE|DA|DO|DOS|DAS)$/, '') : null; };

  function atosDaMatricula(texto) {
    const re = /(?:^|\n|\s{2,}|\.\s)((?:R|AV)[\s.\-]*\d{1,3})(?=[\s/.\-–:])/g;
    const ms = [...texto.matchAll(re)], atos = [];
    ms.forEach((m, i) => {
      const ini = m.index + m[0].indexOf(m[1]), fim = i + 1 < ms.length ? ms[i + 1].index : texto.length;
      const corpo = limpa(texto.slice(ini + m[1].length, fim).replace(/^[\s/\d.\-–:]+/, ''));
      if (corpo.length < 15) return;
      const n = normPos(corpo);
      const tipo = (TIPOS_ATO.find(([, r]) => r.test(n)) || ['outro'])[0];
      atos.push({
        id: idAto(m[1]), tipo, corpo, n,
        data: (corpo.match(/\b\d{2}\/\d{2}\/\d{4}\b/) || [])[0] || '',
        valor: (corpo.match(/R\$\s*[\d.]+,\d{2}/) || [])[0] || '',
        pessoa: pessoa(corpo),
        refs: tipo === 'cancelamento' ? [...corpo.matchAll(/\b(R|AV)[\s.\-]*(\d{1,3})\b/gi)].map(x => idAto(x[1] + '.' + x[2])) : [],
        status: null, canceladoPor: null,
      });
    });
    return atos;
  }

  function resumoMatricula(texto) {
    const n = normPos(texto), atos = atosDaMatricula(texto), porId = new Map(atos.map(a => [a.id, a]));
    // liga cancelamentos aos atos citados; sem citação explícita, cancela o último ônus do mesmo tipo mencionado
    atos.forEach((a, i) => {
      if (a.tipo !== 'cancelamento') return;
      let alvos = a.refs.map(r => porId.get(r)).filter(x => x && x !== a);
      if (!alvos.length) {
        const tipoCit = ONUS.find(t => (TIPOS_ATO.find(x => x[0] === t)[1]).test(a.n));
        const ult = atos.slice(0, i).reverse().find(x => x.tipo === tipoCit && !x.canceladoPor);
        if (ult) { alvos = [ult]; ult.provavel = true; }
      }
      alvos.forEach(x => { x.canceladoPor = a.id; });
    });
    const consol = atos.filter(a => a.tipo === 'consolidacao').pop();
    const leiloes = atos.filter(a => a.tipo === 'leilao');
    atos.forEach((a, i) => {
      if (!ONUS.includes(a.tipo)) return;
      if (a.canceladoPor) a.status = 'cancelado';
      else if (a.tipo === 'alienacao' && consol && atos.indexOf(consol) > i) a.status = 'extinto';
      else a.status = 'ativo';
    });
    const donos = atos.filter(a => ['transmissao', 'consolidacao'].includes(a.tipo) && a.pessoa);
    const atual = donos[donos.length - 1] || null;
    const onus = atos.filter(a => ONUS.includes(a.tipo));
    const ativos = onus.filter(a => a.status === 'ativo');
    const graves = ativos.filter(a => ONUS_GRAVE.includes(a.tipo));

    // descrição do imóvel: o que vem antes do 1º ato
    const ini1 = atos.length ? texto.indexOf(atos[0].corpo.slice(0, 20)) : -1;
    const cab = limpa((ini1 > 0 ? texto.slice(0, ini1) : texto.slice(0, 900)).replace(/— página —/g, ' '));
    const mDesc = cab.match(/(IM[ÓO]VEL\s*:?|UNIDADE|APARTAMENTO|CASA|TERRENO|LOTE|PR[ÉE]DIO)[\s\S]{20,}/i);
    const descricao = corta((mDesc ? mDesc[0] : cab).split(/\s(?:R|AV)[\s.\-]*\d{1,3}\s*\//)[0].trim(), 420);
    const numero = (n.match(/matricula\s*(n[o°º.]*\s*)?:?\s*([\d.]{3,})/) || [])[2] || '';
    const cart = (texto.match(/(\d+\s*[ºo°]?\s*)?(Oficial|Cart[óo]rio|Servi[çc]o)[^\n]{0,15}Registro de Im[óo]veis[^\n]{0,60}/i) || [''])[0].trim();
    const areas = [...n.matchAll(/area (privativa|total|construida|do terreno|util|comum)[^\d\n]{0,40}([\d.]+,\d+|\d+)\s*(m2|m²|metros)/g)].slice(0, 4)
      .map(m => `${{ construida: 'construída', util: 'útil' }[m[1]] || m[1]} ${texto.substr(m.index + m[0].indexOf(m[2]), m[2].length)} m²`);

    // conclusão em linguagem simples
    let nivel, conclusao;
    const ref = a => `${NOME_TIPO[a.tipo].toLowerCase()} (${a.id})`;
    if (graves.length) {
      nivel = 'critical';
      conclusao = `Há ${graves.length === 1 ? 'um ônus grave' : graves.length + ' ônus graves'} sem cancelamento identificado: ${graves.map(ref).join(', ')}. ` +
        'Antes de ofertar, confirme no edital se a Caixa se responsabiliza pelo cancelamento ou consulte um advogado.';
    } else if (ativos.filter(a => a.tipo !== 'alienacao').length) {
      nivel = 'warning';
      conclusao = `Não há penhora, indisponibilidade ou ação ativas, mas há ${ativos.map(ref).join(', ')} sem cancelamento identificado. Confirme a baixa com o cartório ou a Caixa.`;
    } else {
      nivel = 'good';
      conclusao = 'Não identificamos ônus ativos: tudo o que foi registrado aparece cancelado ou extinto.';
    }
    if (consol) conclusao += ` A propriedade foi consolidada${consol.pessoa ? ' em nome de ' + consol.pessoa : ''} (${consol.id})` +
      (leiloes.length ? ` e os leilões terminaram sem arrematante (${leiloes.map(a => a.id).join(', ')}), situação típica de imóvel retomado à venda pela Caixa.` : '.');
    if (!atos.length) { nivel = 'warning'; conclusao = 'Não consegui separar os atos (R./AV.) deste documento. O texto pode estar com formatação diferente ou o OCR pode ter falhado. Leia o texto completo.'; }

    return { tipo: 'matricula', nivel, conclusao, numero, cart, areas, descricao, atual, donos, onus, atos, consol, leiloes };
  }

  // ================================================================== EDITAL
  const CAMPOS_EDITAL = [
    ['datas', 'Datas e prazos', /\b\d{2}\/\d{2}\/\d{4}\b|prazo|ate o dia|dias (uteis|corridos)|horario|sessao/],
    ['preco', 'Preço / valor mínimo', /valor minimo|lance minimo|preco minimo|valor de venda|preco de venda|lance inicial/],
    ['pagamento', 'Pagamento', /a vista|financiamento|fgts|parcel|recursos proprios|carta de credito|boleto|deposito/],
    ['caucao', 'Caução / sinal', /caucao|\bsinal\b/],
    ['comissao', 'Comissão', /comissao|leiloeir/],
    ['dividas', 'Dívidas (condomínio, IPTU)', /condominio|iptu|tribut|debito|despesa/],
    ['ocupacao', 'Ocupação e posse', /ocupad|desocupa|imissao|reintegracao|\bposse\b/],
    ['estado', 'Estado do imóvel', /estado em que se encontra|ad corpus|vicio|benfeitoria|area divergente|diferenca de area/],
    ['penalidade', 'Desistência e penalidades', /desistencia|desistir|multa|penalidade|perda d/],
    ['preferencia', 'Direito de preferência', /preferencia/],
    ['registro', 'Registro e documentação', /registro|escritura|itbi|regulariza|averbac|cartorio/],
  ];
  const frases = texto => texto.replace(/— página —/g, '\n').split(/(?<=[.;!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔ0-9"(])|\n{1,}/)
    .map(limpa).filter(f => f.length > 12 && !/^#+\s*$/.test(f)).map(f => f.replace(/^#+\s*/, ''));

  const negado = (nf, termo) => new RegExp(`(nao|vedad[oa]|exceto|sem)\\b[^.]{0,40}${termo}|${termo}[^.]{0,30}\\b(nao (e|sera) (permitid|aceit)|vedad)`).test(nf);

  function resumoEdital(texto) {
    const fs = frases(texto).map(f => ({ f, n: normPos(f) }));
    const pontos = {};
    CAMPOS_EDITAL.forEach(([k, rot, re]) => {
      const achadas = fs.filter(x => re.test(x.n));
      if (achadas.length) pontos[k] = { rot, frases: achadas.slice(0, k === 'datas' ? 4 : 2).map(x => x.f), n: achadas.map(x => x.n).join(' ') };
    });
    // leituras: interpretação curta de cada ponto
    const leitura = {};
    const all = normPos(texto);
    const datas = [...new Set(texto.match(/\b\d{2}\/\d{2}\/\d{4}\b/g) || [])];
    if (datas.length) leitura.datas = datas.slice(0, 6).join(' · ');
    const preco = texto.match(/(valor|pre[çc]o|lance) m[íi]nimo[^R\n]{0,40}(R\$\s*[\d.,]+)/i); if (preco) leitura.preco = preco[2];
    if (pontos.pagamento) {
      const p = pontos.pagamento.n, itens = [];
      if (/a vista|recursos proprios/.test(p)) itens.push('à vista');
      if (/financiamento/.test(p)) itens.push(negado(p, 'financiamento') ? 'financiamento NÃO aceito' : 'financiamento');
      if (/fgts/.test(p)) itens.push(negado(p, 'fgts') ? 'FGTS NÃO aceito' : 'FGTS');
      if (/parcel/.test(p)) itens.push('parcelamento');
      if (itens.length) leitura.pagamento = itens.join(', ');
    }
    const com = all.match(/comissao[^.%]{0,80}?(\d+(,\d+)?)\s*%/); if (com) leitura.comissao = com[1] + '% sobre o valor';
    if (pontos.dividas) {
      const t = pontos.dividas.n;
      const comprador = /(adquirente|comprador|arrematante|proponente)/.test(t) && /(responsabilidade|por conta|cargo|arcar|pagar|pago)/.test(t);
      const caixa = /(caixa|vendedor|vendedora)[^.]{0,120}(arcara|responsabiliza|pagara|quitara|por conta)/.test(t);
      const lim = t.match(/(ate|limite)[^.%]{0,40}?(\d+(,\d+)?)\s*%/);
      leitura.dividas = (caixa && !comprador ? 'por conta da Caixa' : comprador ? 'por conta do comprador' : 'veja o trecho') + (lim ? ` (limite de ${lim[2]}%${/avaliacao/.test(t) ? ' da avaliação' : ''})` : '');
    }
    if (pontos.ocupacao) {
      const t = pontos.ocupacao.n;
      const ocup = /pode(ra)? estar ocupad|encontra(-se)? ocupad|\bocupad[oa]\b/.test(t.replace(/desocupad/g, ''));
      const quem = /(adquirente|comprador|arrematante)/.test(t) ? ', desocupação por conta do comprador' : /(caixa|vendedor)/.test(t) ? ', desocupação pela Caixa' : '';
      leitura.ocupacao = (ocup ? 'pode estar ocupado' : /desocupad/.test(t) ? 'informado como desocupado' : 'veja o trecho') + quem;
    }
    if (pontos.estado && /estado em que se encontra|ad corpus/.test(pontos.estado.n)) leitura.estado = 'vendido no estado em que se encontra (sem garantia de condições)';
    if (pontos.penalidade) {
      const t = pontos.penalidade.n, m = t.match(/multa[^.%]{0,40}?(\d+(,\d+)?)\s*%/), itens = [];
      if (m) itens.push(`multa de ${m[1]}%`);
      if (/perda d/.test(t)) itens.push('perda de valores pagos');
      leitura.penalidade = itens.join(' e ') || 'há penalidades: veja o trecho';
    }
    if (pontos.caucao) {
      // o % só vale se nada como "multa" ou "comissão" aparecer entre a palavra e o número
      const m = pontos.caucao.n.match(/(caucao|sinal)([^.%]{0,30}?)(\d+(,\d+)?)\s*%/);
      leitura.caucao = m && !/multa|comissao|juros/.test(m[2]) ? `${m[3]}%` : 'mencionada (veja o trecho)';
    }
    if (pontos.preferencia) leitura.preferencia = 'o antigo devedor tem preferência (veja até quando)';

    // nível geral: o que mais pesa para o investidor
    const ruins = [leitura.dividas?.startsWith('por conta do comprador'), leitura.ocupacao?.startsWith('pode estar ocupado'), /NÃO/.test(leitura.pagamento || '')].filter(Boolean).length;
    const nivel = ruins ? 'warning' : 'good';
    const partes = [];
    if (leitura.datas) partes.push(`datas: ${leitura.datas.split(' · ').slice(0, 2).join(' e ')}`);
    if (leitura.preco) partes.push(`valor mínimo ${leitura.preco}`);
    if (leitura.pagamento) partes.push(`pagamento: ${leitura.pagamento}`);
    if (leitura.comissao) partes.push(`comissão de ${leitura.comissao.split(' ')[0]}`);
    if (leitura.dividas) partes.push(`dívidas de condomínio/IPTU ${leitura.dividas}`);
    if (leitura.ocupacao) partes.push(leitura.ocupacao);
    if (leitura.estado) partes.push('vendido no estado em que se encontra');
    if (leitura.penalidade) partes.push(`desistência: ${leitura.penalidade}`);
    const conclusao = partes.length ? partes.join('; ').replace(/^./, c => c.toUpperCase()) + '.' : 'Não encontrei os pontos principais. Confira se o arquivo é mesmo o edital ou as condições de venda.';
    return { tipo: 'edital', nivel, conclusao, pontos, leitura };
  }

  // ================================================================== prompt para IA
  function prompt(tipo, texto, d) {
    const imovel = `${d.tipo} em ${titulo(d.bai)}, ${titulo(d.cid)}/${d.uf} (nº ${d.id}), ${d.mod}, preço ${fmtR(d.preco)}, avaliação ${fmtR(d.aval)}.`;
    const pedido = tipo === 'matricula'
      ? `Analise a MATRÍCULA abaixo como um advogado especialista em imóveis de leilão da Caixa. Responda em tópicos curtos:
1. Descrição do imóvel e área (confira com o anúncio: ${imovel})
2. Proprietário atual e cadeia de transmissões (cite os atos R./AV.)
3. Ônus: liste cada um como ATIVO ou CANCELADO, citando o ato que registrou e o que cancelou
4. Riscos para quem comprar e o que eles podem custar
5. O que verificar antes de dar o lance
6. Conclusão: seguro comprar? (sim / com ressalvas / não) e por quê`
      : `Analise o EDITAL / CONDIÇÕES DE VENDA abaixo como um especialista em leilões de imóveis da Caixa. Imóvel: ${imovel}
Responda em tópicos curtos:
1. Datas e prazos (proposta/lance, pagamento, assinatura, registro)
2. Valor mínimo e formas de pagamento (à vista, financiamento, FGTS, caução)
3. Comissão do leiloeiro e outros custos
4. Quem paga dívidas de condomínio e IPTU, e com qual limite
5. Ocupação: quem é responsável pela desocupação
6. Penalidades por desistência
7. Pegadinhas ou cláusulas incomuns
8. Conclusão: o que muda no meu lance máximo?`;
    return `${pedido}\n\n--- INÍCIO DO DOCUMENTO ---\n${texto}\n--- FIM DO DOCUMENTO ---`;
  }

  return { matricula: resumoMatricula, edital: resumoEdital, prompt, NOME_TIPO };
})();
