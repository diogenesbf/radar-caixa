// Ficha do imóvel: #/imovel/<id>/<aba>  (abas: resumo, viabilidade, documentos, checklist)
let fichaAtual = null, minimapa = null;
const docsComArquivo = new Set(); // "id|tipo" de documentos salvos (preenchido no init)

const ABAS_FICHA = [['resumo', 'Visão geral'], ['viabilidade', 'Viabilidade'], ['documentos', 'Matrícula e edital'], ['checklist', 'Checklist']];

function contDocs(d) { return ['matricula', 'edital'].filter(t => docsComArquivo.has(`${d.id}|${t}`)).length; }

function renderFicha(id, aba) {
  garantirAnalise();
  const d = porId.get(String(id));
  if (!d) { $('vImovel').innerHTML = `<div class="card empty">Imóvel ${esc(id)} não encontrado nas listas atuais. <a href="#/explorar">Voltar ao Explorar</a></div>`; return; }
  const mudouImovel = fichaAtual !== d;
  fichaAtual = d;
  store.set('ultimoImovel', d.id);
  $('navImovel').hidden = false; $('navImovel').href = '#/imovel/' + d.id; $('navImovelNome').textContent = nomeCurto(d);

  const pos = visiveis.findIndex(x => x === d);
  const ck = Checklist.progresso(d);
  if (mudouImovel || !$('fichaCorpo')) {
    $('vImovel').innerHTML = `
      <div class="ficha-nav">
        <a class="btn sm ghost" href="#/explorar">← Explorar</a>
        ${pos >= 0 ? `<button class="btn sm" id="fAnt" ${pos === 0 ? 'disabled' : ''} title="Imóvel anterior da lista filtrada">◀</button>
          <span class="sub">${pos + 1} de ${n0.format(visiveis.length)} na lista filtrada</span>
          <button class="btn sm" id="fProx" ${pos >= visiveis.length - 1 ? 'disabled' : ''} title="Próximo imóvel">▶</button>` : '<span class="muted">fora da lista filtrada</span>'}
      </div>
      <div class="ficha-head">
        ${anel(d, 'lg')}
        <div class="t">
          <span class="eyebrow">Imóvel nº ${d.id} · ${esc(d.mod)}</span>
          <h1>${esc(d.tipo)} em ${esc(titulo(d.bai) || titulo(d.cid))}</h1>
          <div class="end">${esc(d.end)} · ${esc(titulo(d.cid))}/${d.uf}</div>
          <div class="tags">
            ${riscoHTML(d.risco).replace('class="risco', 'class="tag risco')}
            <span class="tag brand">${esc(d.mod)}</span>
            ${d.fin ? '<span class="tag good">aceita financiamento</span>' : '<span class="tag">só à vista</span>'}
            ${d.int ? '<span class="tag accent">no seu mandate</span>' : ''}
          </div>
        </div>
        <div class="preco">
          <b>${fmtR(d.preco)}</b>
          ${d.desc ? `<span class="d">-${n1.format(d.desc)}%</span> <span class="sub">de ${fmtR(d.aval)}</span>` : `<span class="sub">avaliação ${fmtR(d.aval)}</span>`}
          <div style="margin-top:10px;display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap">
            <button class="btn sm" id="fFav">${favoritos.has(idImovel(d)) ? '★ Favorito' : '☆ Favoritar'}</button>
            ${linkImovel(d) ? `<a class="btn sm" href="${esc(linkImovel(d))}" target="_blank" rel="noopener" title="Link que veio na planilha da Caixa">Anúncio ↗</a>` : ''}
          </div>
        </div>
      </div>
      <nav class="tabs" id="fichaTabs"></nav>
      <div id="fichaCorpo"></div>`;
    $('fFav').onclick = () => { const on = alternarFavorito(d.id); $('fFav').textContent = on ? '★ Favorito' : '☆ Favoritar'; };
    if ($('fAnt')) $('fAnt').onclick = () => ir(`#/imovel/${visiveis[pos - 1].id}/${aba}`);
    if ($('fProx')) $('fProx').onclick = () => ir(`#/imovel/${visiveis[pos + 1].id}/${aba}`);
  }
  $('fichaTabs').innerHTML = ABAS_FICHA.map(([k, t]) => {
    const cnt = k === 'documentos' ? `<span class="cnt">${contDocs(d)}/2</span>` : k === 'checklist' ? `<span class="cnt">${ck.feitos}/${ck.total}</span>` : '';
    return `<a href="#/imovel/${d.id}/${k}" class="${k === aba ? 'on' : ''}">${t}${cnt}</a>`;
  }).join('');

  const corpo = $('fichaCorpo');
  if (minimapa) { minimapa.remove(); minimapa = null; }
  if (aba === 'viabilidade') ViabUI.render(corpo, d);
  else if (aba === 'documentos') Docs.render(corpo, d);
  else if (aba === 'checklist') Checklist.render(corpo, d);
  else renderResumo(corpo, d);
}

function renderResumo(el, d) {
  const comps = componentesScore(d), g = Calc.gerais;
  const ck = Checklist.progresso(d), nd = contDocs(d);
  const v = Calc.veredito(d.vTir);
  const fatos = [
    ['Preço', fmtR(d.preco)], ['Avaliação', fmtR(d.aval)], ['Desconto', d.desc ? n1.format(d.desc) + '%' : '–'],
    ['Área privativa', d.apriv ? n0.format(d.apriv) + ' m²' : '–'], ['Área do terreno', d.aterr ? n0.format(d.aterr) + ' m²' : '–'],
    ['Quartos', d.qto || '–'], ['Vagas', d.vag || '–'], ['R$/m²', d.m2 ? n0.format(d.m2) : '–'],
    ['Financiamento', d.fin ? 'Aceita' : 'Só à vista'], ['Localização no mapa', PREC[d.prec || '']],
  ];
  // comparativo de R$/m² (barras horizontais, uma série)
  const linhasCmp = [['Este imóvel', d.m2, '', 'este']];
  const gb = COMPS.bairro.get(`${d.uf}|${d.cid}|${d.bai}|${grupoTipo(d.tipo)}`);
  if (gb) linhasCmp.push([`Mediana do bairro`, gb.med, `${gb.n} imóveis`]);
  if (d.refCidade) linhasCmp.push([`Mediana de ${titulo(d.cid)}`, d.refCidade.med, `${d.refCidade.n} imóveis`]);
  const maxCmp = Math.max(...linhasCmp.map(l => l[1] || 0), 1);
  const ordemSinal = { alto: 0, medio: 1, info: 2, bom: 3 };
  const ic = { alto: '!', medio: '!', info: 'i', bom: '✓' };

  el.innerHTML = `
    <div class="ficha-cols">
      <div>
        <div class="card">
          <div class="card-h"><h3>Dados do imóvel</h3><small>da planilha da Caixa</small></div>
          <div class="facts">${fatos.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>
          <p class="sub" style="margin-top:12px"><b>Descrição:</b> ${esc(d.descr)}</p>
        </div>
        <div class="card">
          <div class="card-h"><h3>Preço por m² comparado</h3><small>entre imóveis Caixa do mesmo tipo</small></div>
          ${d.m2 && linhasCmp.length > 1 ? `<div class="cmp">${linhasCmp.map(([k, val, sub, cls]) => `
            <div class="l ${cls || ''}"><span>${k}${sub ? `<br><small>${sub}</small>` : ''}</span>
              <div class="bar-in"><div style="width:${(val / maxCmp * 100).toFixed(0)}%"></div></div>
              <b class="tnum" style="text-align:right">${n0.format(val)} R$/m²</b></div>`).join('')}</div>
            <p class="sub" style="margin-top:10px">${d.vs < 0 ? `Este imóvel está <b class="vs-neg">${pct(-d.vs, 0)} abaixo</b>` : `Este imóvel está <b class="vs-pos">${pct(d.vs, 0)} acima</b>`} da mediana usada no score. Para decidir o preço de revenda, confirme com anúncios de portais na mesma rua/condomínio.</p>`
          : `<p class="sub">Não há imóveis parecidos suficientes na lista para comparar${d.m2 ? '' : ' (ou a área não foi informada)'}. Pesquise anúncios de imóveis semelhantes nos portais.</p>`}
        </div>
        <div class="card">
          <div class="card-h"><h3>Sinais de atenção</h3><small>gerados a partir dos dados</small></div>
          <div class="sinais">${d.sinais.slice().sort((a, b) => ordemSinal[a.nivel] - ordemSinal[b.nivel]).map(s => `
            <div class="sinal ${s.nivel}"><span class="ic">${ic[s.nivel]}</span><div><b>${esc(s.titulo)}</b><p>${esc(s.texto)}</p>${s.acao ? `<div class="acao">→ ${esc(s.acao)}</div>` : ''}</div></div>`).join('')}</div>
        </div>
      </div>
      <div>
        <div class="card">
          <div class="card-h"><h3>Score de oportunidade</h3>${riscoHTML(d.risco)}</div>
          <div style="display:flex;gap:16px;align-items:center;margin-bottom:14px">${anel(d, 'lg')}
            <p class="sub" style="margin:0">${d.score >= 70 ? 'Vale estudar com prioridade.' : d.score >= 50 ? 'Pode valer, mas tem pontos fracos.' : 'Pouco atrativo com os dados atuais.'} O score resume os 4 critérios abaixo.</p></div>
          <div class="score-break">${comps.map(c => `
            <div class="it"><b>${c.k}</b><span class="tnum">${n1.format(c.v)} / ${c.max}</span>
              <div class="progress"><div style="width:${(c.v / c.max * 100).toFixed(0)}%;background:${c.v / c.max >= .6 ? 'var(--good)' : c.v / c.max >= .3 ? 'var(--warning)' : 'var(--critical)'}"></div></div>
              <small>${esc(c.txt)}</small></div>`).join('')}</div>
        </div>
        <div class="card">
          <h3 style="margin-bottom:10px">Próximos passos</h3>
          <div class="proximos">
            <a href="#/imovel/${d.id}/viabilidade"><span class="n">1</span><div><b>Viabilidade</b><br><small>TIR revenda ${pct(d.vTir, 0)} · lucro ${d.vLucro == null ? '–' : compacto(d.vLucro)}</small></div><span class="st status ${v.cls}"><i>${v.ic}</i>${v.txt}</span></a>
            <a href="#/imovel/${d.id}/documentos"><span class="n">2</span><div><b>Matrícula e edital</b><br><small>Envie os PDFs para a análise automática</small></div><span class="st ${nd === 2 ? 'status good' : 'tag'}">${nd === 2 ? '<i>✓</i>' : ''}${nd}/2 enviados</span></a>
            <a href="#/imovel/${d.id}/checklist"><span class="n">3</span><div><b>Checklist de verificação</b><br><small>O que conferir antes do lance</small></div><span class="st tag">${ck.feitos}/${ck.total}</span></a>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><h3>Localização</h3><small>${PREC[d.prec || '']}</small></div>
          ${d.lat ? `<div class="minimap" id="minimapa"></div>
            <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap">
              <a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${d.end}, ${d.bai}, ${d.cid} - ${d.uf}`)}">Google Maps ↗</a>
              <a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${d.lat},${d.lng}">Street View ↗</a>
            </div>
            ${d.prec !== 'endereco' ? '<p class="muted" style="margin-top:8px">O ponto é aproximado; o link do Google Maps busca pelo endereço completo.</p>' : ''}`
          : '<p class="sub">Sem coordenadas para este imóvel.</p>'}
        </div>
      </div>
    </div>`;

  if (d.lat) {
    minimapa = L.map('minimapa', { zoomControl: true, attributionControl: false, scrollWheelZoom: false })
      .setView([d.lat, d.lng], d.prec === 'endereco' ? 16 : d.prec === 'bairro' ? 14 : 12);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 }).addTo(minimapa);
    (d.prec === 'endereco' ? L.marker([d.lat, d.lng]) : L.circle([d.lat, d.lng], { radius: d.prec === 'bairro' ? 600 : 2500, color: '#005ca9' })).addTo(minimapa);
  }
}

Rotas.imovel = parts => {
  const id = parts[0] || store.get('ultimoImovel', null) || (visiveis[0] || DADOS[0]).id;
  const aba = ABAS_FICHA.some(a => a[0] === parts[1]) ? parts[1] : 'resumo';
  renderFicha(id, aba);
};
