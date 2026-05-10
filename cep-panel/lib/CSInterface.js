/* Minimal CEP CSInterface wrapper for this extension. */
function CSInterface() {}

CSInterface.prototype.evalScript = function (script, callback) {
  if (!window.__adobe_cep__) {
    if (callback) callback(JSON.stringify({ ok: false, error: "CEP host bridge is unavailable." }));
    return;
  }
  window.__adobe_cep__.evalScript(script, callback || function () {});
};

CSInterface.prototype.getSystemPath = function (pathType) {
  if (!window.__adobe_cep__) return "";
  return window.__adobe_cep__.getSystemPath(pathType);
};

CSInterface.prototype.getHostEnvironment = function () {
  if (!window.__adobe_cep__) return {};
  try {
    return JSON.parse(window.__adobe_cep__.getHostEnvironment());
  } catch (error) {
    return {};
  }
};

var SystemPath = {
  EXTENSION: "extension"
};

