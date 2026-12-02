const { contextBridge, ipcRenderer } = require('electron');

function dispatch(name, details) {
  window.dispatchEvent(new CustomEvent(name, { detail: JSON.stringify(details) }));
}
function get(id, address, path, image) {
  ipcRenderer.invoke('show:read', address, path, image)
    .then(([code, body]) => dispatch('lifeshow-response', [id, code, body]))
    .catch(() => dispatch('lifeshow-response', [id, 0, 'ProPresenter request unavailable.']));
}
contextBridge.exposeInMainWorld('LifeShowNative', {
  get: (id, address, path) => get(id, address, path, false),
  getImage: (id, address, path) => get(id, address, path, true),
  clearToLogo: (...args) => ipcRenderer.send('show:logo', ...args),
  cancelLogo: () => ipcRenderer.send('show:logo-cancel'),
  startStagePreview: (...args) => ipcRenderer.send('show:stage', ...args),
  closeStagePreview: () => ipcRenderer.send('show:stage-close')
});
ipcRenderer.on('show:response', (_event, ...args) => dispatch('lifeshow-response', args));
ipcRenderer.on('show:stage-frame', (_event, ...args) => dispatch('lifeshow-stage', args));
ipcRenderer.on('show:pause', () => dispatch('lifeshow-pause', []));
