// Aba "Matrícula e edital": você envia PDF/Markdown/TXT, a página extrai o texto (com OCR
// para PDFs escaneados), guarda no navegador (IndexedDB) e destaca o que importa.
// Nada é enviado para servidor nenhum: as bibliotecas (pdf.js e tesseract.js) rodam aqui.
const Docs = (() => {
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  const TIPOS = {
    matricula: { nome: 'Matrícula', desc: 'Certidão de matrícula do Cartório de Registro de Imóveis: quem é o dono, a área e todos os ônus e atos já registrados.' },
    edital: { nome: 'Edital / condições de venda', desc: 'As regras da venda: datas, forma de pagamento, quem paga as dívidas, ocupação, comissão e penalidades.' },
  };

  // ------------------------------------------------------------------ carregamento de bibliotecas
  const scripts = {};
  const carregar = src => scripts[src] || (scripts[src] = new Promise((ok, erro) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => erro(new Error('Falha ao carregar ' + src));
    document.head.appendChild(s);
  }));
  async function pdfjs() {
    await carregar(PDFJS);
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      // worker de outra origem não roda em página file://, então vira um blob local
      const codigo = await (await fetch(PDFJS_WORKER)).text();
      pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([codigo], { type: 'text/javascript' }));
    }
    return pdfjsLib;
  }

  // ------------------------------------------------------------------ extração
  async function textoDoPDF(buf, progresso) {
    const lib = await pdfjs();
    const pdf = await lib.getDocument({ data: buf.slice(0) }).promise; // cópia: o worker "consome" o buffer
    const paginas = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      progresso(`Lendo página ${p} de ${pdf.numPages}…`);
      const tc = await (await pdf.getPage(p)).getTextContent();
      paginas.push(tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+/g, ' '));
    }
    return { texto: paginas.join('\n\n— página —\n\n'), paginas: pdf.numPages, pdf };
  }

  async function ocrDoPDF(pdf, progresso) {
    await carregar(TESSERACT);
    progresso('Preparando OCR (baixa o modelo de português na 1ª vez, ~10 MB)…');
    const worker = await Tesseract.createWorker('por');
    const paginas = [];
    try {
      for (let p = 1; p <= pdf.numPages; p++) {
        progresso(`OCR: página ${p} de ${pdf.numPages}… (pode levar ~15 s por página)`);
        const page = await pdf.getPage(p), vp = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas'); canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        paginas.push((await worker.recognize(canvas)).data.text);
      }
    } finally { await worker.terminate(); }
    return paginas.join('\n\n— página —\n\n');
  }

  // ------------------------------------------------------------------ análise (regras)
  // nivel: crit (pode impedir/encarecer a compra), att (exige verificação), inf (contexto), ok (sinal positivo)
  const REGRAS = {
    matricula: [
      ['crit', 'Penhora', /penhor/g, 'Dívida judicial vinculada ao imóvel. Veja se há averbação posterior de cancelamento; se não houver, consulte um advogado.'],
      ['crit', 'Indisponibilidade de bens', /indisponib/g, 'Ordem judicial que impede a venda (CNIB). Precisa estar cancelada antes da transferência.'],
      ['crit', 'Arresto ou sequestro', /\barrest|sequestr/g, 'Medida judicial sobre o imóvel. Confirme o cancelamento.'],
      ['crit', 'Ação judicial', /citacao|existencia de acao|ajuizamento|acao (reivindicatoria|anulatoria|de usucapiao|pauliana|revisional)|distribuicao de acao/g, 'Há referência a processo envolvendo o imóvel. Pesquise o processo antes do lance.'],
      ['crit', 'Usufruto', /usufrut/g, 'Alguém pode ter direito de usar o imóvel. Confirme se foi extinto ou cancelado.'],
      ['crit', 'Cláusulas restritivas', /inalienab|impenhorab|incomunicab/g, 'Inalienabilidade/impenhorabilidade podem impedir a venda.'],
      ['att', 'Hipoteca', /hipotec/g, 'Confirme se a hipoteca foi cancelada (procure "cancelamento" em averbação posterior).'],
      ['att', 'Aforamento / terreno de marinha', /enfiteu|forei|laudemi|terreno de marinha|aforamento|ocupacao (da uniao|spu)/g, 'Pode haver laudêmio na transferência e foro anual (SPU/União).'],
      ['att', 'Servidão ou restrição de uso', /servidao|non aedificandi|faixa de dominio|preservacao permanente|tombamento|tombad/g, 'Restringe o uso ou a construção. Veja se afeta o seu plano.'],
      ['att', 'Locação / ocupação registrada', /contrato de locacao|locatari|locacao|ocupad/g, 'Indício de ocupação ou locação: desocupação pode demandar tempo e custo.'],
      ['att', 'Construção / averbação de obra', /habite-?se|averbacao de construcao|construcao averbada|edificacao/g, 'Confira se a área construída real bate com a averbada; diferença exige regularização.'],
      ['inf', 'Alienação fiduciária', /alienacao fiduciaria|alienada fiduciariamente/g, 'Esperado em imóvel que foi financiado: o banco era o credor fiduciário.'],
      ['ok', 'Propriedade consolidada', /consolidacao da propriedade|consolidada a propriedade|consolidou a propriedade|consolidacao da plena propriedade/g, 'A propriedade passou para o credor (em geral a Caixa): base para a venda.'],
      ['ok', 'Leilões negativos averbados', /leilo(es|ao) negativ|leiloes publicos.{0,60}(negativ|sem licitantes|sem arrematantes)|nao houve licitantes/g, 'Os leilões da Lei 9.514 terminaram sem arrematante, por isso a Caixa vende o imóvel.'],
      ['inf', 'Cancelamentos', /cancelad|cancelamento/g, 'Há averbações de cancelamento. Confira quais ônus elas cancelam.'],
      ['inf', 'Caixa Econômica Federal', /caixa economica federal/g, 'A Caixa aparece na matrícula (credora ou proprietária).'],
    ],
    edital: [
      ['att', 'Quem paga dívidas (IPTU/condomínio)', /(condominio|iptu|tributo|debito|despesa)[^.]{0,160}(responsabilidade|por conta|cargo|arcar|pago|pagar|quitad)/g, 'Leia com atenção: define se as dívidas atrasadas são suas ou da Caixa, e até qual valor.'],
      ['att', 'Ocupação e desocupação', /ocupad|desocupa|imissao na posse|reintegracao de posse/g, 'Define se o imóvel pode estar ocupado e de quem é o custo e a responsabilidade da desocupação.'],
      ['att', 'Estado do imóvel', /estado (fisico )?em que se encontra|ad corpus|vicios (ocultos|redibitorios)|nao (cabe|cabera) (reclamacao|indenizacao)/g, 'Compra "no estado em que se encontra": sem garantia sobre defeitos ou diferenças de área.'],
      ['att', 'Penalidades e desistência', /desistencia|multa|penalidade|perda (do|dos) (valor|valores|sinal|caucao)/g, 'Desistir costuma custar caro (multa ou perda de valores pagos). Só oferte com tudo verificado.'],
      ['att', 'Regularização por conta do comprador', /regulariza[^.]{0,120}(adquirente|comprador|arrematante|proponente)|(adquirente|comprador|arrematante)[^.]{0,120}regulariza/g, 'Custos de regularização (averbação, documentação) podem ser seus.'],
      ['inf', 'Comissão do leiloeiro', /comissao|leiloeir/g, 'Valor geralmente em % sobre o lance, pago pelo comprador.'],
      ['inf', 'Pagamento', /a vista|financiamento|fgts|parcelad|sinal|caucao|boleto|deposito|carta de credito/g, 'Formas e prazos de pagamento aceitos.'],
      ['inf', 'Direito de preferência', /direito de preferencia|preferencia (do|ao) (ex-?)?(mutuario|devedor|fiduciante)/g, 'O antigo devedor pode ter preferência na compra até certo momento.'],
      ['inf', 'Prazos', /prazo|ate o dia|no prazo de|dias (uteis|corridos)/g, 'Prazos para proposta, pagamento, assinatura e registro.'],
      ['ok', 'Débitos pagos pela Caixa', /(caixa|vendedor|vendedora)[^.]{0,120}(arcara|responsabiliza|pagara|quitara)[^.]{0,80}(condominio|iptu|debito|tribut)/g, 'Bom sinal: há previsão de a Caixa arcar com débitos (confira limites e condições).'],
    ],
  };

  // normaliza mantendo as posições (1 caractere -> 1 caractere) para recortar trechos do original
  const normPos = s => s.split('').map(c => (c.normalize('NFD')[0] || c).toLowerCase()).join('');

  function trecho(texto, ini, fim) {
    let a = Math.max(0, ini - 140), b = Math.min(texto.length, fim + 160);
    // fronteira de frase = ". " ou quebra de linha (o ponto de "123.456" não conta)
    const antes = Math.max(texto.lastIndexOf('. ', ini), texto.lastIndexOf('\n', ini)); if (antes >= a) a = antes + 1;
    const fims = [texto.indexOf('. ', fim), texto.indexOf('\n', fim)].filter(x => x > 0);
    const depois = fims.length ? Math.min(...fims) : -1; if (depois > 0 && depois < b) b = depois + 1;
    return (a > 0 ? '…' : '') + esc(texto.slice(a, ini).trimStart()) + '<mark>' + esc(texto.slice(ini, fim)) + '</mark>' + esc(texto.slice(fim, b).trimEnd()) + (b < texto.length ? '…' : '');
  }

  function analisar(tipo, texto) {
    const n = normPos(texto);
    const achados = REGRAS[tipo].map(([nivel, titulo, re, dica]) => {
      const ocorr = [...n.matchAll(new RegExp(re.source, 'g'))];
      // não repete trechos da mesma frase (ocorrências a menos de 200 caracteres)
      const distintas = ocorr.filter((m, i) => i === 0 || m.index - ocorr[i - 1].index > 200);
      return ocorr.length ? { nivel, titulo, dica, n: ocorr.length, trechos: distintas.slice(0, 3).map(m => trecho(texto, m.index, m.index + m[0].length)) } : null;
    }).filter(Boolean);
    const fatos = [];
    if (tipo === 'matricula') {
      const mat = n.match(/matricula\s*(n[o°º.]*\s*)?:?\s*([\d.]{3,})/); if (mat) fatos.push(['Nº da matrícula', mat[2]]);
      const cart = texto.match(/(\d+\s*[ºo°]?\s*)?(Oficial|Cart[óo]rio|Servi[çc]o)[^\n]{0,15}Registro de Im[óo]veis[^\n]{0,60}/i); if (cart) fatos.push(['Cartório', cart[0].trim()]);
      [...n.matchAll(/area (privativa|total|construida|do terreno|util)[^\d\n]{0,40}([\d.]+,\d+|\d+)\s*(m2|m²|metros)/g)].slice(0, 4)
        .forEach(m => fatos.push([`Área ${m[1]}`, texto.substr(m.index + m[0].indexOf(m[2]), m[2].length) + ' m²']));
    } else {
      const datas = [...new Set((texto.match(/\b\d{2}\/\d{2}\/\d{4}\b/g) || []))].slice(0, 8); if (datas.length) fatos.push(['Datas citadas', datas.join(' · ')]);
      const com = n.match(/comissao[^.%]{0,80}?(\d+(,\d+)?)\s*%/); if (com) fatos.push(['Comissão', com[1] + '%']);
      const minimo = texto.match(/(valor|pre[çc]o|lance) m[íi]nimo[^R\n]{0,40}R\$\s*[\d.,]+/i); if (minimo) fatos.push(['Valor mínimo', minimo[0]]);
    }
    // atos da matrícula (R.1, AV.2 …) em ordem
    const atos = [];
    if (tipo === 'matricula') {
      const re = /(?:^|\n|\s{2,}|\.\s)((?:R|AV)[\s.\-]*\d{1,3})(?=[\s/.\-–:])/g;
      const ms = [...texto.matchAll(re)];
      ms.forEach((m, i) => {
        const ini = m.index + m[0].indexOf(m[1]), fim = i + 1 < ms.length ? ms[i + 1].index : texto.length;
        const corpo = texto.slice(ini + m[1].length, fim).replace(/^[\s/\d.\-–:]+/, '').replace(/\s+/g, ' ').trim();
        if (corpo.length > 15) atos.push([m[1].replace(/[\s.\-]+/g, '.').toUpperCase(), corpo.slice(0, 220) + (corpo.length > 220 ? '…' : '')]);
      });
    }
    return { achados, fatos, atos };
  }

  // ------------------------------------------------------------------ interface
  const CAMPOS_FALTANDO = { dividas: 'Dívidas (condomínio, IPTU)', ocupacao: 'Ocupação e posse', pagamento: 'Pagamento', penalidade: 'Desistência e penalidades' };
  const corta = (s, n) => s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s;
  let d = null;
  const chave = (t) => `${d.id}|${t}`;

  async function render(el, imovel) {
    d = imovel;
    el.innerHTML = `
      <div class="callout info" style="margin-bottom:16px"><b>Como funciona:</b> envie a matrícula e o edital deste imóvel em PDF, Markdown (.md) ou texto.
        O texto é extraído e analisado <b>aqui no seu navegador</b> e fica salvo só neste computador. PDFs escaneados passam por OCR.
        A análise destaca trechos para você ler com atenção. Ela <b>não substitui</b> a leitura completa nem a orientação de um advogado.</div>
      <div class="docs-lista">${Object.keys(TIPOS).map(t => `<div class="card" id="doc-${t}"></div>`).join('')}</div>`;
    for (const t of Object.keys(TIPOS)) await renderTipo(t);
  }

  async function renderTipo(t) {
    const box = $('doc-' + t), info = TIPOS[t], doc = await idb.get(chave(t));
    if (!doc) {
      box.innerHTML = `
        <div class="card-h"><h3>${info.nome}</h3><span class="tag">não enviado</span></div>
        <p class="sub" style="font-size:13px">${info.desc}</p>
        <div class="drop" id="drop-${t}">
          <b>Arraste o arquivo aqui</b><small>PDF, .md ou .txt</small>
          <div class="acts">
            <label class="btn prim sm">Escolher arquivo<input type="file" accept=".pdf,.md,.markdown,.txt,application/pdf,text/plain,text/markdown" hidden id="file-${t}"></label>
            <button class="btn sm" id="colar-${t}">Colar texto</button>
          </div>
        </div>
        <div id="colarBox-${t}" hidden style="margin-top:10px">
          <textarea rows="8" id="colarTxt-${t}" placeholder="Cole aqui o texto da ${info.nome.toLowerCase()} (por exemplo, convertido em Markdown)"></textarea>
          <button class="btn sm prim" id="colarOk-${t}" style="margin-top:6px">Analisar texto</button>
        </div>
        <div id="status-${t}" class="sub" style="margin-top:10px"></div>`;
      const drop = $('drop-' + t);
      ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
      drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) receber(t, f); });
      $('file-' + t).onchange = e => { const f = e.target.files[0]; if (f) receber(t, f); };
      $('colar-' + t).onclick = () => { $('colarBox-' + t).hidden = false; $('colarTxt-' + t).focus(); };
      $('colarOk-' + t).onclick = () => { const txt = $('colarTxt-' + t).value.trim(); if (txt) salvar(t, { nome: 'texto colado', formato: 'texto', texto: txt, paginas: null, ocr: false }); };
      return;
    }
    const an = analisar(t, doc.texto), ordemN = { crit: 0, att: 1, ok: 2, inf: 3 };
    const R = t === 'matricula' ? Resumo.matricula(doc.texto) : Resumo.edital(doc.texto);
    const pouco = doc.texto.replace(/\s|— página —/g, '').length < 200 * (doc.paginas || 1);
    const rot = { crit: ['critical', '!', 'Crítico'], att: ['warning', '!', 'Atenção'], inf: ['info', 'i', 'Contexto'], ok: ['good', '✓', 'Positivo'] };
    const selo = { critical: ['critical', '!', 'Ônus grave ativo'], warning: ['warning', '!', 'Pontos a verificar'], good: ['good', '✓', t === 'matricula' ? 'Sem ônus ativos' : 'Sem alertas fortes'] }[R.nivel];
    const linhaPonto = (k, v) => `<div class="ponto"><dt>${k}</dt><dd>${v}</dd></div>`;
    const stOnus = { ativo: '<span class="status critical"><i>!</i>ativo</span>', cancelado: '<span class="status good"><i>✓</i>cancelado</span>', extinto: '<span class="status good"><i>✓</i>extinto</span>' };

    let corpoResumo = '';
    if (t === 'matricula') {
      corpoResumo = `
        <dl class="pontos">
          ${R.descricao ? linhaPonto('Imóvel', esc(R.descricao)) : ''}
          ${R.numero || R.cart ? linhaPonto('Matrícula', `${R.numero ? 'nº ' + esc(R.numero) : ''}${R.cart ? ' · ' + esc(R.cart) : ''}`) : ''}
          ${R.areas.length ? linhaPonto('Área', esc(R.areas.join(' · '))) + `<div class="ponto"><dt>Área no anúncio</dt><dd class="muted">Anúncio: ${d.apriv ? n1.format(d.apriv) + ' m² privativos' : 'área não informada'}. Diferenças grandes merecem atenção.</dd></div>` : ''}
          ${linhaPonto('Proprietário atual', R.atual ? `<b>${esc(R.atual.pessoa)}</b> <span class="muted">(${R.atual.id}${R.atual.data ? ', ' + R.atual.data : ''})</span>` : '<span class="muted">não identificado automaticamente</span>')}
        </dl>
        ${R.donos.length ? `<h4 class="sec">Cadeia de proprietários</h4><ol class="cadeia">${R.donos.map(a => `<li><b>${esc(a.pessoa)}</b><span>${a.id}${a.data ? ' · ' + a.data : ''}${a.valor ? ' · ' + a.valor : ''} · ${a.tipo === 'consolidacao' ? 'consolidação' : 'transmissão'}</span></li>`).join('')}</ol>` : ''}
        <h4 class="sec">Ônus e garantias</h4>
        ${R.onus.length ? `<table class="v-tab onus"><tr><th>Ato</th><th>Tipo</th><th>Situação</th><th>Detalhe</th></tr>
          ${R.onus.map(a => `<tr><td><b>${a.id}</b></td><td>${Resumo.NOME_TIPO[a.tipo]}</td><td>${stOnus[a.status]}</td>
            <td class="det">${a.status === 'cancelado' ? `cancelado por ${a.canceladoPor}${a.provavel ? ' (provável: o cancelamento não cita o ato)' : ''}` : a.status === 'extinto' ? `extinta pela consolidação (${R.consol.id})` : esc(corta(a.corpo, 110))}</td></tr>`).join('')}</table>`
        : '<p class="sub">Nenhum ônus ou garantia encontrado nos atos.</p>'}`;
    } else {
      const L = R.leitura;
      const ordem = ['datas', 'preco', 'pagamento', 'caucao', 'comissao', 'dividas', 'ocupacao', 'estado', 'penalidade', 'preferencia', 'registro'];
      corpoResumo = `<dl class="pontos">${ordem.filter(k => R.pontos[k]).map(k => linhaPonto(R.pontos[k].rot,
        `${L[k] ? `<b>${esc(L[k])}</b>` : ''}<details class="fonte"><summary>${L[k] ? 'ver trecho' : esc(corta(R.pontos[k].frases[0], 120))}</summary>${R.pontos[k].frases.map(f => `<q>${esc(f)}</q>`).join('')}</details>`)).join('')}
        ${ordem.filter(k => !R.pontos[k] && ['dividas', 'ocupacao', 'pagamento', 'penalidade'].includes(k)).map(k => linhaPonto(CAMPOS_FALTANDO[k], '<span class="muted">não encontrado no texto: confira manualmente</span>')).join('')}</dl>`;
    }

    box.innerHTML = `
      <div class="card-h"><h3>${info.nome}</h3><span class="status ${selo[0]}"><i>${selo[1]}</i>${selo[2]}</span></div>
      <p class="muted" style="font-size:12px">${esc(doc.nome)} · ${doc.paginas ? doc.paginas + ' pág. · ' : ''}${doc.ocr ? 'texto por OCR · ' : ''}${n0.format(doc.texto.length)} caracteres · enviado em ${new Date(doc.data).toLocaleDateString('pt-BR')}</p>
      ${pouco && doc.formato === 'pdf' && !doc.ocr ? `<div class="callout warning" style="margin:8px 0">Este PDF tem pouco ou nenhum texto: provavelmente é <b>escaneado</b>. Rode o OCR para extrair o texto da imagem.
        <div style="margin-top:8px"><button class="btn sm prim" id="ocr-${t}">Rodar OCR agora</button> <span id="status-${t}" class="sub"></span></div></div>` : `<div id="status-${t}" class="sub"></div>`}
      <div class="resumo-doc">
        <div class="conclusao ${R.nivel}"><b>Em resumo</b><p>${esc(R.conclusao)}</p></div>
        ${corpoResumo}
      </div>
      <div class="doc-cols">
        <div>
          <h4 class="sec">Trechos para conferir <small class="muted">(${an.achados.length})</small></h4>
          <div class="achados">${an.achados.length ? an.achados.sort((a, b) => ordemN[a.nivel] - ordemN[b.nivel]).map(a => `
            <details class="achado ${a.nivel}"><summary class="h" style="cursor:pointer;list-style:none">
              <span class="status ${rot[a.nivel][0]}"><i>${rot[a.nivel][1]}</i>${rot[a.nivel][2]}</span><b>${a.titulo}</b><small>${a.n}×</small></summary>
              <p class="sub" style="font-size:12.5px;margin:6px 0 0">${a.dica}</p>${a.trechos.map(tr => `<q>${tr}</q>`).join('')}</details>`).join('')
            : '<p class="sub">Nenhum dos termos monitorados apareceu.</p>'}</div>
        </div>
        <div>
          ${t === 'matricula' && R.atos.length ? `<h4 class="sec">Todos os atos (${R.atos.length})</h4>
            <p class="muted" style="font-size:12px;margin:0 0 6px">R = registro (venda, garantia, penhora…). AV = averbação (alterações e cancelamentos).</p>
            <div class="atos">${R.atos.map(a => `<div class="${a.canceladoPor || a.status === 'extinto' ? 'riscado' : ''}"><b>${a.id}</b><span><span class="tag">${Resumo.NOME_TIPO[a.tipo]}</span> ${esc(corta(a.corpo, 200))}</span></div>`).join('')}</div>` : ''}
          <details style="margin-top:12px"><summary style="cursor:pointer;font-weight:700;font-size:13px">Texto completo</summary>
            <input type="search" id="busca-${t}" placeholder="Buscar no texto" style="margin:8px 0">
            <div class="texto-doc" id="texto-${t}"></div></details>
        </div>
      </div>
      <div style="display:flex;gap:6px;margin-top:16px;flex-wrap:wrap;align-items:center">
        <button class="btn sm prim" id="ia-${t}" title="Copia um pedido de análise + o texto do documento para colar no Claude, Gemini ou outro assistente">Copiar para análise com IA</button>
        <label class="btn sm">Substituir arquivo<input type="file" accept=".pdf,.md,.markdown,.txt" hidden id="file-${t}"></label>
        <button class="btn sm ghost" id="del-${t}">Remover</button>
        <span class="muted" id="iaMsg-${t}" style="font-size:12px"></span>
      </div>`;
    $('ia-' + t).onclick = async () => {
      const txt = Resumo.prompt(t, doc.texto, d);
      let ok = false;
      try { await navigator.clipboard.writeText(txt); ok = true; } catch {
        const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select();
        try { ok = document.execCommand('copy'); } catch {} ta.remove();
      }
      $('iaMsg-' + t).textContent = ok ? 'Copiado! Cole no assistente de IA de sua preferência. O documento só sai daqui se você colar.' : 'Não consegui copiar automaticamente.';
    };
    const pintar = () => {
      const q = norm($('busca-' + t).value.trim());
      let html = esc(doc.texto);
      if (q.length >= 3) {
        const n = normPos(doc.texto), partes = []; let pos = 0, i;
        while ((i = n.indexOf(q, pos)) >= 0) { partes.push(esc(doc.texto.slice(pos, i)), '<mark>', esc(doc.texto.slice(i, i + q.length)), '</mark>'); pos = i + q.length; }
        partes.push(esc(doc.texto.slice(pos))); html = partes.join('');
      }
      $('texto-' + t).innerHTML = html;
    };
    pintar();
    $('busca-' + t).oninput = debounce(pintar, 200);
    $('file-' + t).onchange = e => { const f = e.target.files[0]; if (f) receber(t, f); };
    $('del-' + t).onclick = async () => { await idb.del(chave(t)); docsComArquivo.delete(chave(t)); atualizarAbas(); renderTipo(t); };
    if ($('ocr-' + t)) $('ocr-' + t).onclick = () => rodarOCR(t, doc);
  }

  const status = (t, msg) => { const s = $('status-' + t); if (s) s.innerHTML = msg; };

  async function receber(t, arquivo) {
    try {
      if (/\.pdf$/i.test(arquivo.name) || arquivo.type === 'application/pdf') {
        status(t, '<span class="spinner"></span> Abrindo PDF…');
        const buf = await arquivo.arrayBuffer();
        const r = await textoDoPDF(buf, m => status(t, `<span class="spinner"></span> ${m}`));
        const doc = { nome: arquivo.name, formato: 'pdf', texto: r.texto, paginas: r.paginas, ocr: false, pdf: buf };
        const pouco = r.texto.replace(/\s|— página —/g, '').length < 200 * r.paginas;
        if (pouco) {
          await salvar(t, doc, false);
          status(t, '<span class="spinner"></span> PDF escaneado: iniciando OCR…');
          await rodarOCR(t, doc, r.pdf);
        } else await salvar(t, doc);
      } else {
        await salvar(t, { nome: arquivo.name, formato: /\.md|markdown$/i.test(arquivo.name) ? 'markdown' : 'texto', texto: await arquivo.text(), paginas: null, ocr: false });
      }
    } catch (e) {
      status(t, `<span style="color:var(--critical-ink)">Não consegui ler o arquivo: ${esc(e.message)}. Se o PDF estiver protegido, exporte como texto/Markdown e use "Colar texto".</span>`);
    }
  }

  async function rodarOCR(t, doc, pdf) {
    try {
      if (!pdf) {
        if (!doc.pdf) { status(t, 'O PDF original não está salvo; envie o arquivo de novo.'); return; }
        pdf = await (await pdfjs()).getDocument({ data: doc.pdf.slice(0) }).promise;
      }
      const texto = await ocrDoPDF(pdf, m => status(t, `<span class="spinner"></span> ${m}`));
      await salvar(t, Object.assign({}, doc, { texto, ocr: true }));
    } catch (e) {
      status(t, `<span style="color:var(--critical-ink)">O OCR falhou: ${esc(e.message)}. Verifique a conexão (as bibliotecas vêm da internet na 1ª vez).</span>`);
    }
  }

  async function salvar(t, doc, redesenhar = true) {
    doc.data = Date.now();
    await idb.set(chave(t), doc);
    docsComArquivo.add(chave(t));
    atualizarAbas();
    if (redesenhar) renderTipo(t);
  }

  function atualizarAbas() {
    const a = document.querySelector(`#fichaTabs a[href$="/documentos"] .cnt`);
    if (a) a.textContent = `${contDocs(d)}/2`;
  }

  return { render, analisar };
})();
