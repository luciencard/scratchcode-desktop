// Connexion des assistants IA au serveur MCP de ScratchCode : Claude Code (application et CLI),
// Codex (application et CLI, ChatGPT), Antigravity et Gemini CLI. Même fonctionnement que MaxyStudio.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const NAME = 'scratchcode-app';   // « scratchcode » est le serveur web (claude.ai, ChatGPT, Gemini)
const OLD = 'scratchcode';

function whichCmd (name) {
  const r = process.platform === 'win32' ? spawnSync('where', [name], { encoding: 'utf8', windowsHide: true }) : spawnSync('which', [name], { encoding: 'utf8' });
  const lines = (r.stdout || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  return lines.find(l => /\.(cmd|exe)$/i.test(l)) || lines[0] || null;
}
function packages (re) {
  try { return fs.readdirSync(path.join(process.env.LOCALAPPDATA || '', 'Packages')).some(n => re.test(n)); } catch { return false; }
}
function claudeAppInstalled () {
  if (process.platform === 'win32') return packages(/^Claude_/i) || fs.existsSync(path.join(process.env.LOCALAPPDATA || '', 'AnthropicClaude'));
  if (process.platform === 'darwin') return fs.existsSync('/Applications/Claude.app');
  return fs.existsSync(path.join(os.homedir(), '.config', 'Claude'));
}
function codexAppInstalled () {
  if (process.platform === 'win32') return packages(/^OpenAI\.Codex_/i);
  return process.platform === 'darwin' && fs.existsSync('/Applications/Codex.app');
}

function targets () {
  const home = os.homedir();
  const claudeCli = whichCmd('claude'), geminiCli = whichCmd('gemini'), codexCli = whichCmd('codex');
  const claudeFile = path.join(home, '.claude.json'), codexFile = path.join(home, '.codex', 'config.toml');
  return [
    { id: 'claude-code', group: 'Claude', label: 'Claude Code (application)', installed: claudeAppInstalled() || fs.existsSync(claudeFile), file: claudeFile, kind: 'claude', cli: claudeCli, note: 'Ouvre une nouvelle session Claude Code : les outils scratchcode y sont.' },
    { id: 'claude-cli', group: 'Claude', label: 'Claude Code CLI', installed: !!claudeCli, file: claudeFile, kind: 'claude', cli: claudeCli, note: 'Relance claude dans ton terminal (/mcp pour vérifier).' },
    { id: 'codex-app', group: 'ChatGPT', label: 'Codex (application)', installed: codexAppInstalled() || fs.existsSync(path.join(home, '.codex')), file: codexFile, kind: 'toml', note: 'Ouvre une nouvelle conversation dans Codex : les outils scratchcode y sont.' },
    { id: 'codex-cli', group: 'ChatGPT', label: 'Codex CLI', installed: !!codexCli, file: codexFile, kind: 'toml', note: 'Relance codex dans ton terminal (/mcp pour vérifier).' },
    { id: 'antigravity', group: 'Gemini', label: 'Antigravity', installed: fs.existsSync(path.join(home, '.gemini', 'antigravity')) || fs.existsSync(path.join(home, '.gemini', 'config')), file: path.join(home, '.gemini', 'config', 'mcp_config.json'), kind: 'json', note: 'Redémarre Antigravity pour voir les outils scratchcode.' },
    { id: 'gemini-cli', group: 'Gemini', label: 'Gemini CLI', installed: !!geminiCli, file: path.join(home, '.gemini', 'settings.json'), kind: 'json', note: 'Relance gemini dans ton terminal (/mcp pour vérifier).' }
  ];
}

function connected (t) {
  if (!fs.existsSync(t.file)) return false;
  try {
    const txt = fs.readFileSync(t.file, 'utf8');
    if (t.kind === 'toml') return new RegExp(`^\\s*\\[mcp_servers\\.("${NAME}"|${NAME})\\]`, 'm').test(txt);
    return !!(JSON.parse(txt).mcpServers || {})[NAME];
  } catch { return false; }
}
function editJson (file, fn) {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  let cfg = {};
  if (old.trim()) { try { cfg = JSON.parse(old); } catch { throw new Error(`Ce fichier de configuration n'est pas un JSON valide, rien n'a été modifié : ${file}`); } }
  if (old) fs.writeFileSync(file + '.avant-scratchcode.bak', old);
  fn(cfg);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
}
function editToml (file, cmd) {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (old) fs.writeFileSync(file + '.avant-scratchcode.bak', old);
  const out = []; let skip = false;
  for (const line of old.split(/\r?\n/)) {
    const h = line.match(/^\s*\[([^\]]+)\]\s*(#.*)?$/);
    if (h) skip = new RegExp(`^mcp_servers\\.("${NAME}"|${NAME})(\\.|$)`).test(h[1].trim());
    if (!skip) out.push(line);
  }
  let txt = out.join('\n').replace(/\s*$/, '');
  if (cmd) {
    const q = v => JSON.stringify(String(v));
    txt += (txt ? '\n\n' : '') + `[mcp_servers.${NAME}]\ncommand = ${q(cmd.command)}\nargs = [${cmd.args.map(q).join(', ')}]\n`;
    const env = Object.entries(cmd.env || {});
    if (env.length) txt += `\n[mcp_servers.${NAME}.env]\n` + env.map(([k, v]) => `${k} = ${q(v)}`).join('\n') + '\n';
  } else txt += '\n';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, txt);
}
function claudeCliRun (cli, args) {
  const q = a => (/[\s"&|<>^]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
  const r = process.platform === 'win32' && /\.cmd$/i.test(cli)
    ? spawnSync(`"${cli}" ${args.map(q).join(' ')}`, { shell: true, encoding: 'utf8', windowsHide: true, timeout: 30000 })
    : spawnSync(cli, args, { encoding: 'utf8', timeout: 30000 });
  return r.status === 0;
}

function list () {
  return targets().map(t => ({ id: t.id, group: t.group, label: t.label, installed: t.installed, connected: connected(t) }));
}
// Ancienne entrée (ScratchCode 2.3.0) : seulement si c'est bien l'application (commande locale), jamais le serveur web.
function removeOld (t) {
  try {
    if (t.kind === 'toml') {
      const txt = fs.readFileSync(t.file, 'utf8');
      const out = [], removed = []; let skip = false;
      for (const line of txt.split(/\r?\n/)) { const h = line.match(/^\s*\[([^\]]+)\]\s*$/); if (h) skip = new RegExp(`^mcp_servers\\.${OLD}(\\.|$)`).test(h[1].trim()); (skip ? removed : out).push(line); }
      if (!removed.some(l => /mcp-server\.js/.test(l))) return;   // pas l'application : on n'y touche pas
      fs.writeFileSync(t.file, out.join('\n'));
      return;
    }
    const cfg = JSON.parse(fs.readFileSync(t.file, 'utf8'));
    const e = cfg.mcpServers && cfg.mcpServers[OLD];
    if (e && Array.isArray(e.args) && e.args.some(a => /mcp-server\.js$/.test(String(a)))) editJson(t.file, c => { delete c.mcpServers[OLD]; });
  } catch { /* rien à retirer */ }
}
function connect (id, cmd) {
  const t = targets().find(x => x.id === id);
  if (!t) throw new Error('Assistant inconnu.');
  if (!t.installed) throw new Error(`${t.label} n'est pas installé sur cet ordinateur.`);
  removeOld(t);
  if (t.kind === 'toml') { editToml(t.file, cmd); return { label: t.label, note: t.note }; }
  if (t.kind === 'claude' && t.cli) {
    claudeCliRun(t.cli, ['mcp', 'remove', '-s', 'user', NAME]);
    const args = ['mcp', 'add', '-s', 'user', ...Object.entries(cmd.env).flatMap(([k, v]) => ['-e', `${k}=${v}`]), NAME, '--', cmd.command, ...cmd.args];
    if (claudeCliRun(t.cli, args) && connected(t)) return { label: t.label, note: t.note };
  }
  editJson(t.file, cfg => {
    cfg.mcpServers = cfg.mcpServers || {};
    cfg.mcpServers[NAME] = t.kind === 'claude' ? { type: 'stdio', command: cmd.command, args: cmd.args, env: cmd.env } : { command: cmd.command, args: cmd.args, env: cmd.env };
  });
  return { label: t.label, note: t.note };
}
function disconnect (id) {
  const t = targets().find(x => x.id === id);
  if (!t || !fs.existsSync(t.file)) return true;
  if (t.kind === 'toml') { editToml(t.file, null); return true; }
  if (t.kind === 'claude' && t.cli && claudeCliRun(t.cli, ['mcp', 'remove', '-s', 'user', NAME]) && !connected(t)) return true;
  editJson(t.file, cfg => { if (cfg.mcpServers) delete cfg.mcpServers[NAME]; });
  return true;
}

module.exports = { list, connect, disconnect };
