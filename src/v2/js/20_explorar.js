// Tela "Explorar": filtros, mapa e tabela.
const M = META.mandate || {};
let filtrados = [], visiveis = [], pagina = 0;
let ordem = store.get('ordem', { campo: 'score', dir: -1 });
let map = null, cluster = null;
const marcadores = new Map();

function corDesc(v) {
  if (v >= 50) return '#166534'; if (v >= 40) return '#16a34a'; if (v >= 30) return '#0e7490'; if (v > 0) return '#2563eb'; return '#94a3b8';
}

// ------------------------------------------------------------------ controles
const contar = f => DADOS.reduce((m, d) => (m[f(d)] = (m[f(d)] || 0) + 1, m), {});
const cidCount = contar(cidKey);
const cidades = Object.keys(cidCount).sort((a, b) => a.split('|')[1].localeCompare(b.split('|')[1]));

function montarControles() {
  const ufs = Object.keys(contar(d => d.uf)).sort();
  $('fUF').innerHTML = `<label><input type="radio" name="uf" value=""><span>Todos</span></label>` +
    ufs.map(u => `<label><input type="radio" name="uf" value="${u}"><span>${u}</span></label>`).join('');
  $('fCidades').innerHTML = cidades.map(k => {
    const [uf, c] = k.split('|');
    return `<label class="chk" data-uf="${uf}" data-busca="${esc(norm(c))}"><input type="checkbox" value="${esc(k)}"> ${esc(titulo(c))} <span class="uf">${uf}</span><small>${cidCount[k]}</small></label>`;
  }).join('');
  const lista = (id, cont) => $(id).innerHTML = Object.keys(cont).sort((a, b) => cont[b] - cont[a])
    .map(t => `<label class="chk"><input type="checkbox" value="${esc(t)}"> ${esc(t)}<small>${cont[t]}</small></label>`).join('');
  lista('fTipos', contar(d => d.tipo));
  lista('fMods', contar(d => d.mod));
  const pc = contar(d => d.prec || '');
  $('fPrec').innerHTML = Object.keys(PREC).filter(p => pc[p])
    .map(p => `<label class="chk"><input type="checkbox" value="${p}" checked> ${PREC[p]}<small>${pc[p]}</small></label>`).join('');
}

const checados = id => [...$(id).querySelectorAll('input:checked')].map(i => i.value);
const marcar = (id, vals) => $(id).querySelectorAll('input').forEach(i => i.checked = vals.has(i.value));
const num = id => { const v = parseFloat($(id).value); return isNaN(v) ? null : v; };
const NUMS = ['fPrecoMin', 'fPrecoMax', 'fDescMin', 'fM2Max', 'fQtoMin', 'fVagMin', 'fAreaMin', 'fAreaMax', 'fScoreMin', 'fTirMin', 'fVsMin'];

function lerFiltros() {
  const f = {
    busca: $('fBusca').value, fav: $('fFav').checked, bounds: $('fBounds').checked,
    uf: (document.querySelector('input[name=uf]:checked') || {}).value || '',
    fin: (document.querySelector('input[name=fin]:checked') || {}).value || '',
    cidades: checados('fCidades'), bairros: [...bairrosSel], tipos: checados('fTipos'), mods: checados('fMods'), prec: checados('fPrec'), risco: checados('fRisco'),
  };
  NUMS.forEach(id => f[id] = num(id));
  return f;
}

function aplicarFiltros(f) {
  $('fBusca').value = f.busca || ''; $('fFav').checked = !!f.fav; $('fBounds').checked = !!f.bounds;
  $$('input[name=uf]').forEach(i => i.checked = i.value === (f.uf || ''));
  $$('input[name=fin]').forEach(i => i.checked = i.value === (f.fin || ''));
  marcar('fCidades', new Set(f.cidades || [])); marcar('fTipos', new Set(f.tipos || []));
  bairrosSel = new Set(f.bairros || []); $('fBairroBusca').value = '';
  marcar('fMods', new Set(f.mods || [])); marcar('fPrec', new Set(f.prec || Object.keys(PREC))); marcar('fRisco', new Set(f.risco || []));
  NUMS.forEach(id => $(id).value = f[id] ?? '');
  filtrarListaCidades();
  renderBairros();
}

function cidadesMandate() {
  const out = [];
  Object.entries(M.cidades_interesse || {}).forEach(([uf, lista]) => {
    if (!lista || !lista.length) cidades.filter(k => k.startsWith(uf + '|')).forEach(k => out.push(k));
    else lista.forEach(c => { const k = uf + '|' + c; if (cidCount[k]) out.push(k); });
  });
  return out;
}
const filtrosMandate = () => ({
  cidades: cidadesMandate(), mods: M.modalidades || [], fPrecoMin: M.preco_min, fPrecoMax: M.preco_max,
  fDescMin: M.desconto_min, fin: M.somente_financiamento ? 'sim' : '',
});

// ------------------------------------------------------------------ bairros
// Chave "UF|CIDADE|BAIRRO". A seleção fica num Set (a lista na tela é só uma janela sobre ela).
const baiKey = d => `${d.uf}|${d.cid}|${d.bai}`;
const baiCount = contar(d => d.bai ? baiKey(d) : '');
delete baiCount[''];
let bairrosSel = new Set();
const LIMITE_BAIRROS = 300;

function cidadesMarcadas() { return new Set(checados('fCidades')); }

// Mantém só bairros de cidades marcadas (quando há cidade marcada) e do estado escolhido
function podarBairros() {
  const cids = cidadesMarcadas(), uf = (document.querySelector('input[name=uf]:checked') || {}).value || '';
  bairrosSel = new Set([...bairrosSel].filter(k => {
    const [u, c] = k.split('|');
    return (!uf || u === uf) && (!cids.size || cids.has(u + '|' + c));
  }));
}

function renderBairros() {
  const cids = cidadesMarcadas(), uf = (document.querySelector('input[name=uf]:checked') || {}).value || '';
  const q = norm($('fBairroBusca').value);
  let cand = Object.keys(baiCount).filter(k => {
    const [u, c, b] = k.split('|');
    return (!uf || u === uf) && (!cids.size || cids.has(u + '|' + c)) && (!q || norm(b).includes(q));
  });
  cand.sort((a, b) => (bairrosSel.has(b) - bairrosSel.has(a)) || baiCount[b] - baiCount[a] || a.localeCompare(b));
  const total = cand.length, varias = cids.size !== 1;
  cand = cand.slice(0, LIMITE_BAIRROS);
  $('fBairros').innerHTML = cand.length ? cand.map(k => {
    const [u, c, b] = k.split('|');
    return `<label class="chk"><input type="checkbox" value="${esc(k)}" ${bairrosSel.has(k) ? 'checked' : ''}> ${esc(titulo(b))}${varias ? ` <span class="uf">${esc(titulo(c))}</span>` : ''}<small>${baiCount[k]}</small></label>`;
  }).join('') + (total > cand.length ? `<p class="muted" style="font-size:12px;margin:6px 0">Mostrando ${cand.length} de ${total}. Marque uma cidade ou busque pelo nome.</p>` : '')
    : '<p class="muted" style="font-size:12px;margin:6px 0">Nenhum bairro encontrado.</p>';
  $('cntBairros').textContent = bairrosSel.size ? `(${bairrosSel.size} marcado${bairrosSel.size > 1 ? 's' : ''})` : '';
}

function filtrarListaCidades() {
  const q = norm($('fCidadeBusca').value), uf = (document.querySelector('input[name=uf]:checked') || {}).value || '';
  const labels = $$('#fCidades label');
  labels.filter(l => l.querySelector('input').checked).concat(labels.filter(l => !l.querySelector('input').checked)).forEach(l => $('fCidades').appendChild(l));
  labels.forEach(l => l.hidden = (uf && l.dataset.uf !== uf) || (q && !l.dataset.busca.includes(q)));
}

// ------------------------------------------------------------------ mapa
function iniciarMapa() {
  if (map) return;
  map = L.map('map', { preferCanvas: true }).setView([-15.5, -45], 5);
  // tile.openstreetmap.org bloqueia (403) páginas via file:// e o CARTO passou a exigir chave: usamos Esri
  // Esri publica os nomes (cidades, bairros, ruas) numa camada separada do fundo claro/satélite:
  // por isso "Claro" e "Satélite" levam a camada de rótulos por cima.
  const esri = (svc, o = {}) => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${svc}/MapServer/tile/{z}/{y}/{x}`,
    Object.assign({ maxZoom: 19, attribution: 'Tiles &copy; Esri' }, o));
  const camadas = {
    'Ruas (com nomes)': esri('World_Street_Map'),
    'Claro': L.layerGroup([esri('Canvas/World_Light_Gray_Base', { maxNativeZoom: 16 }), esri('Canvas/World_Light_Gray_Reference', { maxNativeZoom: 16 })]),
    'Satélite': L.layerGroup([esri('World_Imagery'), esri('Reference/World_Boundaries_and_Places')]),
  };
  camadas['Ruas (com nomes)'].addTo(map);
  L.control.layers(camadas).addTo(map);
  cluster = L.markerClusterGroup({ chunkedLoading: true, maxClusterRadius: 45, showCoverageOnHover: false });
  map.addLayer(cluster);
  const leg = L.control({ position: 'bottomright' });
  leg.onAdd = () => {
    const div = L.DomUtil.create('div', 'legenda');
    div.innerHTML = '<b>Desconto</b><br>' + [[50, '≥ 50%'], [40, '40–50%'], [30, '30–40%'], [1, '< 30%'], [0, 'sem desconto']]
      .map(([v, t]) => `<i style="background:${corDesc(v)}"></i>${t}`).join('<br>') +
      '<hr><i style="background:#555"></i>endereço<br><i style="background:#555;border:2px dashed #fff;box-shadow:0 0 0 1px #555"></i>bairro (aprox.)<br><i style="border:3px solid #555"></i>centro da cidade';
    return div;
  };
  leg.addTo(map);
  map.on('moveend', () => { if ($('fBounds').checked) { pagina = 0; atualizarVisiveis(); } });
}

function marcador(d) {
  if (!d.lat || !d.lng) return null;
  if (marcadores.has(d._i)) return marcadores.get(d._i);
  const cor = corDesc(d.desc), tam = d.prec === 'cidade' ? 16 : 14;
  const icon = L.divIcon({ className: '', iconSize: [tam, tam],
    html: `<div class="pin p-${d.prec}" style="width:${tam}px;height:${tam}px;background:${cor};border-color:${d.prec === 'cidade' ? cor : '#fff'}"></div>` });
  const m = L.marker([d.lat, d.lng], { icon, title: nomeCurto(d) });
  m.bindPopup(() => `<div class="popup" style="min-width:220px">
      <b>${esc(nomeCurto(d))}</b><br><small>${esc(titulo(d.cid))}/${d.uf} · ${esc(d.end)}</small>
      <div style="margin:6px 0;display:flex;gap:8px;align-items:center">${anel(d.score, 'sm')}
        <div><b style="font-size:15px;color:var(--ink)">${fmtR(d.preco)}</b>${d.desc ? ` <span class="tag good">-${n1.format(d.desc)}%</span>` : ''}<br>
        <small>TIR rev. ${pct(d.vTir, 0)} · risco ${RISCO_NOME[d.risco].toLowerCase()}</small></div></div>
      <a class="btn sm prim" href="#/imovel/${d.id}" style="color:#fff">Abrir ficha →</a></div>`, { maxWidth: 300 });
  marcadores.set(d._i, m);
  return m;
}

// ------------------------------------------------------------------ filtragem
function passa(d, f, ctx) {
  if (f.uf && d.uf !== f.uf) return false;
  if (ctx.cidades.size && !ctx.cidades.has(cidKey(d))) return false;
  if (ctx.bairros.size && !ctx.bairros.has(baiKey(d))) return false;
  if (ctx.tipos.size && !ctx.tipos.has(d.tipo)) return false;
  if (ctx.mods.size && !ctx.mods.has(d.mod)) return false;
  if (ctx.risco.size && !ctx.risco.has(d.risco)) return false;
  if (!ctx.prec.has(d.prec || '')) return false;
  if (f.fin === 'sim' && !d.fin) return false;
  if (f.fin === 'nao' && d.fin) return false;
  if (f.fPrecoMin != null && d.preco < f.fPrecoMin) return false;
  if (f.fPrecoMax != null && d.preco > f.fPrecoMax) return false;
  if (f.fDescMin != null && (d.desc || 0) < f.fDescMin) return false;
  if (f.fM2Max != null && (!d.m2 || d.m2 > f.fM2Max)) return false;
  if (f.fQtoMin != null && (d.qto || 0) < f.fQtoMin) return false;
  if (f.fVagMin != null && (d.vag || 0) < f.fVagMin) return false;
  if (f.fAreaMin != null && (!d.apriv || d.apriv < f.fAreaMin)) return false;
  if (f.fAreaMax != null && (!d.apriv || d.apriv > f.fAreaMax)) return false;
  if (f.fScoreMin != null && d.score < f.fScoreMin) return false;
  if (f.fTirMin != null && (d.vTir == null || d.vTir * 100 < f.fTirMin)) return false;
  if (f.fVsMin != null && (d.vs == null || -d.vs * 100 < f.fVsMin)) return false;
  if (f.fav && !favoritos.has(idImovel(d))) return false;
  if (ctx.termos.length && !ctx.termos.every(t => d._busca.includes(t))) return false;
  return true;
}

function filtrar({ ajustarMapa = true } = {}) {
  const f = lerFiltros();
  store.set('filtros', f);
  const ctx = { cidades: new Set(f.cidades), bairros: new Set(f.bairros), tipos: new Set(f.tipos), mods: new Set(f.mods), prec: new Set(f.prec),
    risco: new Set(f.risco), termos: norm(f.busca).split(/\s+/).filter(Boolean) };
  filtrados = DADOS.filter(d => passa(d, f, ctx));
  if (map) {
    cluster.clearLayers();
    const ms = filtrados.map(marcador).filter(Boolean);
    cluster.addLayers(ms);
    if (ajustarMapa && !f.bounds && ms.length) map.fitBounds(L.latLngBounds(ms.map(m => m.getLatLng())), { padding: [30, 30], maxZoom: 13 });
  }
  $('cntLocal').textContent = (f.uf || f.cidades.length || f.bairros.length) ? `${f.uf || ''}${f.cidades.length ? ' · ' + f.cidades.length + ' cid.' : ''}${f.bairros.length ? ' · ' + f.bairros.length + ' bairro' + (f.bairros.length > 1 ? 's' : '') : ''}` : '';
  pagina = 0;
  atualizarVisiveis();
}

function atualizarVisiveis() {
  const b = map && $('fBounds').checked ? map.getBounds() : null;
  visiveis = b ? filtrados.filter(d => d.lat && b.contains([d.lat, d.lng])) : filtrados.slice();
  ordenar(); kpisExplorar(); renderTabela();
}

function ordenar() {
  const { campo, dir } = ordem;
  visiveis.sort((a, b) => {
    const x = a[campo], y = b[campo];
    if (x == null || x === '') return 1;
    if (y == null || y === '') return -1;
    return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir;
  });
  $$('#tabela th[data-ord]').forEach(th => {
    th.classList.toggle('asc', th.dataset.ord === campo && dir === 1);
    th.classList.toggle('desc', th.dataset.ord === campo && dir === -1);
  });
}

function kpisExplorar() {
  const v = visiveis, seg = v.filter(d => d.seguro).length;
  const ds = v.map(d => d.desc).filter(x => x > 0), p = mediana(v.map(d => d.preco).filter(Boolean));
  $('kpisExplorar').innerHTML = `
    <div class="kpi"><span>Imóveis filtrados</span><b>${n0.format(v.length)}</b><small>${n0.format(v.filter(d => d.lat).length)} no mapa</small></div>
    <div class="kpi"><span>Oportunidades sólidas</span><b>${n0.format(seg)}</b><small>score ≥ 65 e risco não alto</small></div>
    <div class="kpi"><span>Desconto médio</span><b>${ds.length ? n1.format(soma(ds) / ds.length) + '%' : '–'}</b><small>sobre a avaliação</small></div>
    <div class="kpi"><span>Preço mediano</span><b>${p ? compacto(p) : '–'}</b><small>&nbsp;</small></div>
    <div class="kpi"><span>Favoritos</span><b>${favoritos.size}</b><small>★ na tabela</small></div>`;
}

function renderTabela() {
  const pp = +$('porPagina').value, total = Math.max(1, Math.ceil(visiveis.length / pp));
  pagina = Math.min(pagina, total - 1);
  const fatia = visiveis.slice(pagina * pp, pagina * pp + pp);
  $('tTitulo').textContent = `${n0.format(visiveis.length)} imóveis`;
  $('tbody').innerHTML = fatia.length ? fatia.map(d => `
    <tr data-id="${d.id}">
      <td><button class="star ${favoritos.has(idImovel(d)) ? 'on' : ''}" data-fav="${d.id}" title="Favoritar" aria-label="Favoritar">★</button></td>
      <td class="num">${anel(d.score, 'sm')}</td>
      <td class="loc"><b>${esc(titulo(d.cid))}</b> <span class="tag">${d.uf}</span> ${d.int ? '<span class="tag accent">mandate</span>' : ''}<br>${esc(titulo(d.bai))}<small class="muted" title="${esc(d.end)}">${esc(d.end)}</small></td>
      <td>${esc(d.tipo)}${d.qto ? `<br><small class="muted">${d.qto} qto${d.vag ? ' · ' + d.vag + ' vaga' : ''}</small>` : ''}</td>
      <td class="num">${d.apriv ? n0.format(d.apriv) + ' m²' : '–'}</td>
      <td class="num"><b>${fmtR(d.preco)}</b><br><small class="muted">aval. ${compacto(d.aval || 0)}</small></td>
      <td class="num disc" style="color:${corDesc(d.desc)}">${d.desc ? '-' + n1.format(d.desc) + '%' : '–'}</td>
      <td class="num">${d.vs == null ? '<small class="muted">sem comp.</small>' : `<span class="${d.vs < 0 ? 'vs-neg' : 'vs-pos'}">${d.vs < 0 ? '−' : '+'}${pct(Math.abs(d.vs), 0)}</span><br><small class="muted">${n0.format(d.m2)} R$/m²</small>`}</td>
      <td class="num"><b>${d.vTir == null ? '–' : pct(d.vTir, 0)}</b><br><small class="muted">${d.vLucro == null ? '' : compacto(d.vLucro)}</small></td>
      <td>${riscoHTML(d.risco)}</td>
      <td><small>${esc(d.mod)}</small>${d.fin ? '<br><span class="tag good">financia</span>' : ''}</td>
      <td><a class="btn sm" href="#/imovel/${d.id}">Ficha →</a></td>
    </tr>`).join('') : `<tr><td colspan="12" class="empty">Nenhum imóvel com esses filtros. Tente afrouxar algum critério ou clique em "Limpar".</td></tr>`;
  $('pag').innerHTML = total > 1 ? `
    <button class="btn sm" data-p="0" ${pagina === 0 ? 'disabled' : ''}>«</button>
    <button class="btn sm" data-p="${pagina - 1}" ${pagina === 0 ? 'disabled' : ''}>‹</button>
    <span class="sub">Página ${pagina + 1} de ${total}</span>
    <button class="btn sm" data-p="${pagina + 1}" ${pagina >= total - 1 ? 'disabled' : ''}>›</button>
    <button class="btn sm" data-p="${total - 1}" ${pagina >= total - 1 ? 'disabled' : ''}>»</button>` : '';
}

function exportarCSV() {
  const cols = [['Nº imóvel', 'id'], ['Score', 'score'], ['Risco', 'risco'], ['UF', 'uf'], ['Cidade', 'cid'], ['Bairro', 'bai'], ['Endereço', 'end'],
    ['Tipo', 'tipo'], ['Quartos', 'qto'], ['Vagas', 'vag'], ['Área privativa', 'apriv'], ['Preço', 'preco'], ['Avaliação', 'aval'],
    ['Desconto %', 'desc'], ['R$/m²', 'm2'], ['vs mediana', 'vs'], ['Lucro revenda (est.)', 'vLucro'], ['TIR revenda a.a. (est.)', 'vTir'],
    ['Modalidade', 'mod'], ['Financiamento', 'fin'], ['Lat', 'lat'], ['Lng', 'lng'], ['Descrição', 'descr'], ['Link', 'link']];
  const cel = v => {
    if (v === true) return 'Sim'; if (v === false) return 'Não';
    if (typeof v === 'number') return String(v).replace('.', ',');
    const s = (v ?? '').toString();
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const linhas = [cols.map(c => c[0]).join(';'), ...visiveis.map(d => cols.map(c => cel(d[c[1]])).join(';'))];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `radar-caixa-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function ligarEventosExplorar() {
  const deb = debounce(() => filtrar());
  $('painel').addEventListener('change', e => {
    if (e.target.id === 'fBounds') { atualizarVisiveis(); store.set('filtros', lerFiltros()); return; }
    if (e.target.closest('#fBairros')) {
      e.target.checked ? bairrosSel.add(e.target.value) : bairrosSel.delete(e.target.value);
      $('cntBairros').textContent = bairrosSel.size ? `(${bairrosSel.size} marcado${bairrosSel.size > 1 ? 's' : ''})` : '';
    }
    if (e.target.name === 'uf') filtrarListaCidades();
    if (e.target.name === 'uf' || e.target.closest('#fCidades')) { podarBairros(); renderBairros(); }
    if (!['fCidadeBusca', 'fBairroBusca'].includes(e.target.id)) filtrar();
  });
  $('painel').addEventListener('input', e => {
    if (e.target.id === 'fCidadeBusca') return filtrarListaCidades();
    if (e.target.id === 'fBairroBusca') return renderBairros();
    if (['text', 'number', 'search'].includes(e.target.type)) deb();
  });
  $('btnMandate').onclick = () => { aplicarFiltros(filtrosMandate()); filtrar(); };
  $('btnLimpar').onclick = () => { aplicarFiltros({}); filtrar(); };
  $('btnCidMandate').onclick = () => { marcar('fCidades', new Set(cidadesMandate())); filtrarListaCidades(); podarBairros(); renderBairros(); filtrar(); };
  $('btnCidTodas').onclick = () => { marcar('fCidades', new Set()); filtrarListaCidades(); renderBairros(); filtrar(); };
  $('btnBaiLimpar').onclick = () => { bairrosSel.clear(); renderBairros(); filtrar(); };
  $('porPagina').onchange = () => { pagina = 0; renderTabela(); };
  $('btnCSV').onclick = exportarCSV;
  $('btnMenu').onclick = () => $('painel').classList.toggle('aberto');
  document.querySelector('#tabela thead').addEventListener('click', e => {
    const th = e.target.closest('th[data-ord]'); if (!th) return;
    const campo = th.dataset.ord;
    ordem = { campo, dir: ordem.campo === campo ? -ordem.dir : (['cid', 'tipo', 'mod', 'preco', 'vs', 'riscoN'].includes(campo) ? 1 : -1) };
    store.set('ordem', ordem);
    pagina = 0; // a ordenação vale para todos os filtrados
    ordenar(); renderTabela();
  });
  $('pag').addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (b) { pagina = +b.dataset.p; renderTabela(); } });
  $('tbody').addEventListener('click', e => {
    const fav = e.target.closest('[data-fav]');
    if (fav) { fav.classList.toggle('on', alternarFavorito(fav.dataset.fav)); kpisExplorar(); return; }
    if (e.target.closest('a')) return;
    const tr = e.target.closest('tr[data-id]');
    if (tr) ir('#/imovel/' + tr.dataset.id);
  });
}

Rotas.explorar = () => {
  iniciarMapa();
  setTimeout(() => map.invalidateSize(), 0);
  if (garantirAnalise()) filtrar({ ajustarMapa: false }); // premissas mudaram: recalcula colunas
  else if (!cluster.getLayers().length && filtrados.length) filtrar();
};
