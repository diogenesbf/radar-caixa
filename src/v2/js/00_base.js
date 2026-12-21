// Utilidades, armazenamento, comparáveis de mercado e roteador.
// Os arquivos de src/v2/js são concatenados em ordem alfabética dentro do index.html.

const $ = id => document.getElementById(id);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const n0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const n1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const fmtR = v => v ? brl.format(v) : '–';
const pct = (v, casas = 1) => v == null || !isFinite(v) ? '–' : (v * 100).toFixed(casas).replace('.', ',') + '%';
const compacto = v => {
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 1e6) return `${s}R$ ${(a / 1e6).toFixed(1).replace('.', ',')} mi`;
  if (a >= 1e3) return `${s}R$ ${Math.round(a / 1e3)} mil`;
  return `${s}R$ ${Math.round(a)}`;
};
const norm = s => (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const esc = s => (s ?? '').toString().replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const titulo = s => (s || '').toLowerCase().replace(/(^|\s|\/|-|\()(\S)/g, (m, a, b) => a + b.toUpperCase());
const mediana = arr => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const soma = a => a.reduce((x, y) => x + y, 0);
const cidKey = d => d.uf + '|' + d.cid;
const linkImovel = d => d.link || '';
const PREC = { endereco: 'Endereço (rua)', bairro: 'Bairro (aprox.)', cidade: 'Cidade (centro)', '': 'Sem coordenada' };
const idImovel = d => String(d.id);
const nomeCurto = d => `${d.tipo} · ${titulo(d.bai) || titulo(d.cid)}`;

function debounce(fn, ms = 250) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// ------------------------------------------------------------------ localStorage (preferências)
const store = {
  get(k, def) { try { const v = localStorage.getItem('radarCaixa2.' + k); return v ? JSON.parse(v) : def; } catch { return def; } },
  set(k, v) { try { localStorage.setItem('radarCaixa2.' + k, JSON.stringify(v)); } catch {} },
};
const favoritos = new Set(store.get('favoritos', []));
function alternarFavorito(id) {
  id = String(id);
  favoritos.has(id) ? favoritos.delete(id) : favoritos.add(id);
  store.set('favoritos', [...favoritos]);
  return favoritos.has(id);
}

// ------------------------------------------------------------------ IndexedDB (textos de matrícula/edital)
const idb = (() => {
  let dbp;
  const abrir = () => dbp || (dbp = new Promise((ok, erro) => {
    const r = indexedDB.open('radarCaixa', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('docs');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  }));
  const tx = async (modo, fn) => {
    const db = await abrir();
    return new Promise((ok, erro) => {
      const t = db.transaction('docs', modo), req = fn(t.objectStore('docs'));
      t.oncomplete = () => ok(req && req.result); t.onerror = () => erro(t.error);
    });
  };
  return {
    get: k => tx('readonly', s => s.get(k)).catch(() => null),
    set: (k, v) => tx('readwrite', s => s.put(v, k)),
    del: k => tx('readwrite', s => s.delete(k)),
    keys: () => tx('readonly', s => s.getAllKeys()).catch(() => []),
  };
})();

// ------------------------------------------------------------------ preparação dos dados
DADOS.forEach((d, i) => {
  d._i = i;
  d._busca = norm([d.cid, d.bai, d.end, d.id, d.tipo].join(' '));
  d.bai = d.bai || '';
});
const porId = new Map(DADOS.map(d => [idImovel(d), d]));

// Comparáveis: mediana do R$/m² entre imóveis Caixa parecidos (mesmo grupo de tipo),
// primeiro no bairro (≥ 3 imóveis), senão na cidade (≥ 3). Não é preço de mercado real,
// mas mostra se o preço está fora da curva dentro da própria lista.
const grupoTipo = t => /apartamento/i.test(t) ? 'apto' : /casa|sobrado/i.test(t) ? 'casa' : /terreno|gleba|rural/i.test(t) ? 'terreno' : 'outros';
const COMPS = (() => {
  const bairro = new Map(), cidade = new Map();
  const add = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  DADOS.forEach(d => {
    if (!d.m2 || !d.apriv || d.apriv < 15 || d.m2 < 300 || d.m2 > 60000) return;
    const g = grupoTipo(d.tipo);
    add(bairro, `${d.uf}|${d.cid}|${d.bai}|${g}`, d.m2);
    add(cidade, `${d.uf}|${d.cid}|${g}`, d.m2);
  });
  const resumo = m => new Map([...m].filter(([, v]) => v.length >= 3).map(([k, v]) => [k, { med: mediana(v), n: v.length }]));
  return { bairro: resumo(bairro), cidade: resumo(cidade) };
})();
DADOS.forEach(d => {
  const g = grupoTipo(d.tipo);
  const b = COMPS.bairro.get(`${d.uf}|${d.cid}|${d.bai}|${g}`), c = COMPS.cidade.get(`${d.uf}|${d.cid}|${g}`);
  d.ref = b ? { ...b, nivel: 'bairro' } : c ? { ...c, nivel: 'cidade' } : null;
  d.refCidade = c || null;
  d.vs = d.ref && d.m2 ? d.m2 / d.ref.med - 1 : null; // negativo = mais barato que a mediana
});

// ------------------------------------------------------------------ roteador (#/rota/param/sub)
const Rotas = {};
let rotaAtual = { view: '', parts: [] };
function ir(hash) { if (location.hash === hash) rotear(); else location.hash = hash; }
function rotear() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const view = Rotas[parts[0]] ? parts[0] : 'radar';
  const mudouView = view !== rotaAtual.view;
  rotaAtual = { view, parts };
  $$('[data-view]').forEach(s => s.hidden = s.dataset.view !== view);
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === view));
  Rotas[view](parts.slice(1), mudouView);
  if (mudouView) window.scrollTo(0, 0);
}
window.addEventListener('hashchange', rotear);

// Score: número + 4 segmentos (desconto, retorno, mercado, segurança), cada um com largura = peso máximo
function anel(d, tam = '') {
  const obj = typeof d === 'object' && d;
  const v = Math.round(obj ? d.score : d || 0);
  const comps = obj && typeof componentesScore === 'function' ? componentesScore(d) : [{ k: 'Score', v, max: 100 }];
  const cls = v >= 70 ? 'alto' : v >= 50 ? 'medio' : 'baixo';
  const tip = `Score ${v}/100 · ` + comps.map(c => `${c.k} ${Math.round(c.v)}/${c.max}`).join(' · ');
  return `<div class="score ${tam} ${cls}" title="${esc(tip)}"><b>${v}</b><span class="seg">${comps.map(c =>
    `<i style="flex:${c.max};--f:${(c.v / c.max * 100).toFixed(0)}%"></i>`).join('')}</span></div>`;
}
