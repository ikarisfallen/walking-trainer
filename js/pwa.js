// Registers the service worker (sw.js) that lets the app be installed and opened without a connection.
// Only works over https or on localhost; anywhere else this does nothing.
(function () {
  if (!('serviceWorker' in navigator)) return;
  const had = !!navigator.serviceWorker.controller;
  let reloaded = false;
  // When a new service worker takes over an already-open page, load the page once more so it is not left running
  // old scripts. On a first install there is nothing to reload.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had || reloaded) return;
    reloaded = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {});
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
      })
      .catch(() => {});
  });
})();
