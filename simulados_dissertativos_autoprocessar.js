/* SEC — OMR presencial. Independente do iframe e dos demais módulos. */
(() => {
  'use strict';
  if (window.__secDissertativosAtivo) return;
  const user = window.usuario || {};
  if (String(user.nivel || '').trim().toLowerCase() !== 'admin' ||
      String(user.cod_und || '').trim().padStart(4, '0') !== '1501') return;
  window.__secDissertativosAtivo = true;
  const endpoint = 'https://apisec.secauxiliar.com.br/sec/simulados_dissertativos_worker.php';
  let stopped = false, timer = null, running = false, controller = null;
  function stop() {
    stopped = true;
    clearTimeout(timer);
    if (controller) controller.abort();
  }
  function schedule(ms) {
    if (!stopped) timer = setTimeout(tick, ms);
  }
  async function tick() {
    if (stopped || running) return;
    running = true;
    let delay = 30000;
    controller = new AbortController();
    const timeout = setTimeout(() => controller?.abort(), 150000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST', credentials: 'include', cache: 'no-store',
        body: new URLSearchParams({ acao: 'processar' }), signal: controller.signal
      });
      if (response.status === 401 || response.status === 403) { stop(); return; }
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Falha no worker');
      if (data.estado === 'processado') delay = 1000;
      else if (data.estado === 'ocupado') delay = 10000;
      else if (data.estado === 'falha') delay = 30000;
    } catch (error) {
      if (!stopped) console.warn('Dissertativos: tentativa será retomada.', error);
    } finally {
      clearTimeout(timeout);
      controller = null;
      running = false;
      schedule(delay);
    }
  }
  document.getElementById('logout')?.addEventListener('click', stop, {capture:true, once:true});
  window.addEventListener('pagehide', stop, {once:true});
  // Se o navegador restaurar a página do cache, retoma a fila.
  window.addEventListener('pageshow', event => {
    if (event.persisted && stopped) { stopped = false; schedule(1000); }
  });
  schedule(1000);
})();
