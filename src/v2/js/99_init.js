// Inicialização
(async function iniciar() {
  const ls = META.listas || {};
  $('infoListas').textContent = `Listas Caixa: ${Object.entries(ls).map(([u, d]) => `${u} ${d}`).join(' · ')} · gerado ${META.geradoEm || ''}`;
  montarControles();
  ligarEventosExplorar();
  garantirAnalise();
  aplicarFiltros(store.get('filtros', null) || filtrosMandate());
  filtrar();
  try { (await idb.keys()).forEach(k => docsComArquivo.add(String(k))); } catch {}
  rotear();
})();
