/* Website host for the Learning Hub page: stands in for the VS Code webview API. Each hub request
   is POSTed to /api/hub in order; the response's messages are delivered as window "message"
   events, exactly like the extension host's postMessage. */
window.__ISENTINEL_WEB__ = true;
(() => {
  const TOKEN = 'isentinel.token';
  const VIEW_STATE = 'isentinel.viewState';
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { if (v === null || v === undefined) { localStorage.removeItem(k); } else { localStorage.setItem(k, v); } } catch { /* storage blocked */ } };
  const deliver = data => window.dispatchEvent(new MessageEvent('message', { data }));
  const BUSY = {
    login: 'Signing in…', demoLogin: 'Preparing the demo account…', register: 'Creating your profile…', submitQuiz: 'Checking your answers…',
    submitFix: 'Scanning your fix…', assessProject: 'Scanning the app…', exportLearning: 'Preparing the report…',
    submitTest: 'Saving…', submitQuestionnaire: 'Saving…'
  };
  let queue = Promise.resolve();
  const inflight = new Set();
  window.__ISENTINEL_MOCK__ = {
    getState() { try { return JSON.parse(get(VIEW_STATE) || 'null'); } catch { return null; } },
    setState(v) { set(VIEW_STATE, JSON.stringify(v)); },
    postMessage(request) {
      if (request.command === 'openSecurityDashboard' || request.command === 'openSettings') { return; }
      if (BUSY[request.command]) { deliver({ type: 'busy', message: BUSY[request.command] }); }
      // Multiplayer polls skip the ordered queue so they never delay a submission; one at a time each.
      if (request.command === 'presence' || request.command === 'leaderboard') {
        if (inflight.has(request.command)) { return; }
        inflight.add(request.command);
        post(request).finally(() => inflight.delete(request.command));
        return;
      }
      queue = queue.then(() => post(request));
    }
  };
  async function post(request) {
    try {
      const r = await fetch('/api/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: get(TOKEN), request })
      });
      const body = await r.json();
      if (body.token !== undefined) { set(TOKEN, body.token); }
      (body.messages || []).forEach(deliver);
    } catch {
      if (request.command !== 'presence') { deliver({ type: 'error', message: 'Could not reach the iSentinel server. Check your connection and try again.' }); }
    }
  }
})();
