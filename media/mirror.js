/* Only in a copy of the panel, on MasterControlProgram's desk, and before every
   other script: stands in for VS Code. The page around this frame passes the
   messages on. */
(function () {
  const api = {
    postMessage: (m) => parent.postMessage(m, '*'),
    getState: () => undefined,
    setState: () => undefined
  };
  window.acquireVsCodeApi = () => api;

  // only the page around it may say what to show
  window.addEventListener('message', (e) => {
    if (e.source !== parent) e.stopImmediatePropagation();
  });

  // Things that happen in a session move the focus: to a new prompt's "allow"
  // key, for one. From in here that would take it away from whatever you are
  // typing in elsewhere, so it only moves while you are working in this copy.
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (options) {
    if (document.hasFocus()) focus.call(this, options);
  };

  // a file dropped outside a drop zone would open in place of the panel
  for (const name of ['dragover', 'drop']) window.addEventListener(name, (e) => e.preventDefault());
})();
