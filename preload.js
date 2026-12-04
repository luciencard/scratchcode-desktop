// Tells the web app it runs in the desktop version and passes .sb3 files opened with the app.
// Adds the « Assistants IA » button: connects Claude Code, Codex (ChatGPT), Antigravity or Gemini CLI
// to ScratchCode through its MCP server.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('scDesktop', true);
contextBridge.exposeInMainWorld('scDesktopAPI', {
  onOpenFile: cb => {
    ipcRenderer.on('open-file', (e, file) => cb(file));
    ipcRenderer.invoke('app-ready');
  }
});

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CSS = `
#scAiBtn svg { width: 18px; height: 18px; }
.sc-ai-back { position: fixed; inset: 0; background: rgba(15, 20, 40, .45); z-index: 10000; display: flex; align-items: center; justify-content: center; }
.sc-ai { background: #fff; color: #23263a; width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 48px); overflow: auto; border-radius: 12px; box-shadow: 0 18px 50px rgba(0,0,0,.3); font: 14px/1.5 system-ui, sans-serif; }
.sc-ai h2 { margin: 0; padding: 14px 18px; font-size: 16px; background: #855cd6; color: #fff; border-radius: 12px 12px 0 0; display: flex; align-items: center; }
.sc-ai h2 button { margin-left: auto; background: none; border: 0; color: #fff; font-size: 20px; cursor: pointer; line-height: 1; }
.sc-ai .body { padding: 6px 18px 16px; }
.sc-ai .grp { margin: 14px 0 6px; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #6b6f86; }
.sc-ai .row { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border: 1px solid #e3e5ef; border-radius: 8px; margin-bottom: 6px; }
.sc-ai .row b { display: block; font-size: 13.5px; }
.sc-ai .row span { font-size: 12px; color: #6b6f86; }
.sc-ai .row button { margin-left: auto; padding: 6px 12px; border-radius: 6px; border: 1px solid #855cd6; background: #855cd6; color: #fff; cursor: pointer; font: inherit; font-size: 12.5px; }
.sc-ai .row button.off { background: #fff; color: #855cd6; }
.sc-ai .note { font-size: 12.5px; color: #6b6f86; margin: 12px 0 0; }
.sc-ai .msg { font-size: 13px; margin: 10px 0 0; padding: 8px 10px; border-radius: 6px; background: #eef8f0; color: #1f6b33; }
.sc-ai .msg.err { background: #fdeeee; color: #9b2222; }
`;

async function openDialog (message, isError) {
  document.querySelector('.sc-ai-back')?.remove();
  const list = await ipcRenderer.invoke('ai:list');
  const groups = [...new Set(list.map(a => a.group))];
  const back = document.createElement('div');
  back.className = 'sc-ai-back';
  back.innerHTML = `<div class="sc-ai" role="dialog" aria-label="Assistants IA">
    <h2>Assistants IA (serveur MCP)<button type="button" data-close aria-label="Fermer">×</button></h2>
    <div class="body">
      <p class="note">Connecte un assistant à ScratchCode : il pourra lire et écrire le code de tes sprites, lancer le projet et voir la scène.</p>
      ${message ? `<p class="msg${isError ? ' err' : ''}">${esc(message)}</p>` : ''}
      ${groups.map(g => `<div class="grp">${esc(g)}</div>${list.filter(a => a.group === g).map(a => `<div class="row"><div><b>${esc(a.label)}</b><span>${!a.installed ? 'Pas installé sur cet ordinateur' : a.connected ? 'Connecté à ScratchCode' : 'Installé, pas encore connecté'}</span></div>
        ${a.installed ? `<button type="button" class="${a.connected ? 'off' : ''}" data-id="${esc(a.id)}" data-on="${a.connected ? '0' : '1'}">${a.connected ? 'Déconnecter' : 'Connecter'}</button>` : ''}</div>`).join('')}`).join('')}
      <p class="note">Claude Code (application et CLI) partagent le même réglage, Codex (application et CLI) aussi. Après « Connecter », ouvre une nouvelle session de l'assistant et demande-lui par exemple : « Dans ScratchCode, fais un jeu où le chat attrape des pommes ». ScratchCode doit rester ouvert.</p>
    </div></div>`;
  back.addEventListener('click', async e => {
    if (e.target === back || e.target.closest('[data-close]')) return back.remove();
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    b.disabled = true;
    try {
      if (b.dataset.on === '1') { const r = await ipcRenderer.invoke('ai:connect', b.dataset.id); openDialog(`${r.label} est connecté. ${r.note}`); }
      else { await ipcRenderer.invoke('ai:disconnect', b.dataset.id); openDialog('Assistant déconnecté.'); }
    } catch (err) { openDialog(String(err && err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), true); }
  });
  document.body.appendChild(back);
}

window.addEventListener('DOMContentLoaded', () => {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const help = document.querySelector('.menubar [data-act="help"]');
  if (!help) return;
  const btn = document.createElement('button');
  btn.className = 'menu-btn hide-sm';
  btn.id = 'scAiBtn';
  btn.type = 'button';
  btn.title = 'Connecter Claude Code, Codex (ChatGPT), Antigravity ou Gemini CLI';
  btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0z"/><path d="M12 18v4"/></svg><span>Assistants IA</span>';
  btn.addEventListener('click', e => { e.stopPropagation(); openDialog(); });
  help.after(btn);
});
