// Tela inicial "Radar": resumo, jornada e melhores oportunidades.
let radarFonte = store.get('radarFonte', 'mandate');

function cartaoOportunidade(d) {
  const vs = d.vs == null ? '<b class="muted">–</b>' : `<b class="${d.vs < 0 ? 'vs-neg' : 'vs-pos'}">${d.vs < 0 ? '−' : '+'}${pct(Math.abs(d.vs), 0)}</b>`;
  return `<a class="op" href="#/imovel/${d.id}">
    <div class="op-top">${anel(d)}
      <div class="t"><span class="eyebrow">Nº ${d.id}</span><b>${esc(nomeCurto(d))}</b><small class="muted">${esc(titulo(d.cid))}/${d.uf} · ${esc(d.end)}</small></div>
      ${favoritos.has(idImovel(d)) ? '<span style="color:var(--warning)" title="Favorito">★</span>' : ''}</div>
    <div class="op-preco"><b>${fmtR(d.preco)}</b>${d.desc ? `<span class="tag good">-${n1.format(d.desc)}%</span><s>${fmtR(d.aval)}</s>` : ''}</div>
    <div class="op-metrics">
      <div><span>TIR revenda</span><b>${pct(d.vTir, 0)}</b></div>
      <div><span>vs. mercado</span>${vs}</div>
      <div><span>Risco</span>${riscoHTML(d.risco)}</div>
    </div>
    <div class="op-tags"><span class="tag">${esc(d.mod)}</span>${d.fin ? '<span class="tag good">aceita financiamento</span>' : '<span class="tag">só à vista</span>'}
      ${d.apriv ? `<span class="tag">${n0.format(d.apriv)} m²${d.qto ? ' · ' + d.qto + ' qto' : ''}</span>` : ''}</div>
  </a>`;
}

function renderRadar() {
  garantirAnalise();
  const mand = DADOS.filter(d => d.int);
  const solidas = mand.filter(d => d.seguro);
  const tirs = mand.map(d => d.vTir).filter(x => x != null);
  const listas = META.listas || {};

  const fonte = radarFonte === 'todos' ? DADOS : radarFonte === 'favoritos' ? DADOS.filter(d => favoritos.has(idImovel(d))) : mand;
  const top = fonte.slice().sort((a, b) => b.score - a.score || (b.vTir ?? -9) - (a.vTir ?? -9)).slice(0, 9);

  // Resumo por cidade do mandate
  const porCidade = new Map();
  mand.forEach(d => { const k = cidKey(d); if (!porCidade.has(k)) porCidade.set(k, []); porCidade.get(k).push(d); });
  const linhasCid = [...porCidade.entries()].map(([k, l]) => ({
    k, uf: l[0].uf, cid: l[0].cid, n: l.length, solidas: l.filter(d => d.seguro).length,
    desc: mediana(l.map(d => d.desc).filter(x => x > 0)) || 0, m2: mediana(l.map(d => d.m2).filter(Boolean)),
    melhor: l.reduce((a, b) => (b.score > a.score ? b : a)),
  })).sort((a, b) => b.n - a.n);
  const maxDesc = Math.max(...linhasCid.map(l => l.desc), 1);

  $('vRadar').innerHTML = `
    <section class="abertura">
      <div>
        <span class="eyebrow">Listas da Caixa de ${esc(Object.values(listas)[0] || '–')} · ${Object.keys(listas).join(' + ')}</span>
        <h1>${solidas.length ? `<em>${solidas.length}</em> imóveis sólidos` : 'Nenhum imóvel sólido'} dentro do seu mandate</h1>
        <p>Imóveis que passam nos seus critérios, com score de 65 ou mais e sem risco alto. Comece por eles: simule a viabilidade e leia matrícula e edital antes de dar o lance.</p>
        <div class="acts">
          <a class="btn prim" href="#/explorar">Abrir no mapa</a>
          <a class="btn" href="#/guia">Como funciona um leilão</a>
        </div>
      </div>
      <div class="quadro">
        <div><b>${n0.format(mand.length)}</b><span>no mandate</span></div>
        <div><b>${n0.format(DADOS.length)}</b><span>nas listas</span></div>
        <div><b>${tirs.length ? pct(mediana(tirs), 0) : '–'}</b><span>TIR mediana (revenda)</span></div>
        <div><b>${n1.format(mediana(mand.map(d => d.desc).filter(x => x > 0)) || 0)}%</b><span>desconto mediano</span></div>
      </div>
    </section>

    <nav class="jornada" aria-label="Etapas">
      <a href="#/explorar"><span class="n">Passo 1</span><b>Encontre</b><small>Filtre por cidade, preço, score e risco.</small></a>
      <a href="${top[0] ? '#/imovel/' + top[0].id + '/viabilidade' : '#/explorar'}"><span class="n">Passo 2</span><b>Analise</b><small>Simule revenda e aluguel e defina o lance máximo.</small></a>
      <a href="${top[0] ? '#/imovel/' + top[0].id + '/documentos' : '#/guia'}"><span class="n">Passo 3</span><b>Verifique</b><small>Envie matrícula e edital para o resumo automático.</small></a>
      <a href="#/guia"><span class="n">Passo 4</span><b>Compre</b><small>Siga o passo a passo do leilão até a posse.</small></a>
    </nav>

    <div class="card-h">
      <div><h2>Melhores oportunidades</h2><span class="sub">Ordenadas pelo score de oportunidade.</span></div>
      <div class="seg" id="radarFonte">
        <button data-f="mandate" class="${radarFonte === 'mandate' ? 'on' : ''}">Mandate</button>
        <button data-f="todos" class="${radarFonte === 'todos' ? 'on' : ''}">Todos</button>
        <button data-f="favoritos" class="${radarFonte === 'favoritos' ? 'on' : ''}">Favoritos (${favoritos.size})</button>
      </div>
    </div>
    ${top.length ? `<div class="op-grid">${top.map(cartaoOportunidade).join('')}</div>`
      : `<div class="card empty">${radarFonte === 'favoritos' ? 'Você ainda não favoritou nenhum imóvel. Use a ★ na lista ou na ficha.' : 'Nada por aqui.'}</div>`}

    <div class="grid g2" style="margin-top:24px">
      <div class="card">
        <div class="card-h"><h3>Cidades do mandate</h3><small>clique para ver no mapa</small></div>
        <div class="scroll"><table class="t" id="radarCidades">
          <tr><th>Cidade</th><th class="num">Imóveis</th><th class="num">Sólidas</th><th>Desconto mediano</th><th class="num">R$/m² mediano</th></tr>
          ${linhasCid.map(l => `<tr data-k="${esc(l.k)}" style="cursor:pointer">
            <td><b>${esc(titulo(l.cid))}</b> <span class="tag">${l.uf}</span></td>
            <td class="num">${l.n}</td><td class="num">${l.solidas || '–'}</td>
            <td><div style="display:flex;align-items:center;gap:8px"><div class="bar-in" style="flex:1"><div style="width:${(l.desc / maxDesc * 100).toFixed(0)}%"></div></div><span class="tnum">${n1.format(l.desc)}%</span></div></td>
            <td class="num">${l.m2 ? n0.format(l.m2) : '–'}</td></tr>`).join('')}
        </table></div>
      </div>
      <div class="card">
        <h3>Como ler o score</h3>
        <p class="sub" style="margin-top:6px">O score (0–100) resume quatro perguntas que um investidor de leilão faz antes de estudar um imóvel:</p>
        <div class="score-break" style="margin:12px 0">
          ${[['Desconto', 25, 'Quanto abaixo da avaliação da Caixa?'], ['Retorno na revenda', 25, 'A TIR estimada supera sua meta?'],
             ['Preço vs. comparáveis', 20, 'O R$/m² está abaixo de imóveis parecidos na região?'], ['Segurança e liquidez', 30, 'Modalidade, financiamento, tipo e dados completos.']]
             .map(([k, m, t]) => `<div class="it"><b>${k}</b><span class="tnum muted">até ${m}</span><small>${t}</small></div>`).join('')}
        </div>
        <div class="callout info">Score alto não garante nada: é para <b>decidir o que estudar primeiro</b>. A decisão vem depois da matrícula, do edital e da visita.</div>
      </div>
    </div>`;

  $('radarFonte').onclick = e => {
    const b = e.target.closest('button[data-f]'); if (!b) return;
    radarFonte = b.dataset.f; store.set('radarFonte', radarFonte); renderRadar();
  };
  $('radarCidades').onclick = e => {
    const tr = e.target.closest('tr[data-k]'); if (!tr) return;
    aplicarFiltros(Object.assign(filtrosMandate(), { cidades: [tr.dataset.k] })); filtrar(); ir('#/explorar');
  };
}

Rotas.radar = () => renderRadar();
