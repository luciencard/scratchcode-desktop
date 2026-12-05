#!/usr/bin/env node
// Serveur MCP de ScratchCode (application pour ordinateur) : connecte Claude Code, Codex (ChatGPT),
// Antigravity ou Gemini CLI au projet ouvert dans ScratchCode.
// Lancé par l'assistant avec ScratchCode.exe en mode Node (ELECTRON_RUN_AS_NODE=1), sur l'entrée/sortie standard.
// Tout passe par ScratchCode ouvert (pont local 127.0.0.1, protégé par un jeton).
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const readline = require('node:readline');
const { GUIDE } = require('./mcp-guide.js');

const BRIDGE = process.env.SC_BRIDGE || '';
const VERSION = (() => { try { return require('./package.json').version; } catch { return '2'; } })();
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

function bridge (method, params = {}, timeout = 30000) {
  let b = null;
  try { b = JSON.parse(fs.readFileSync(BRIDGE, 'utf8')); } catch {}
  const closed = "ScratchCode n'est pas ouvert. Ouvre l'application ScratchCode, puis réessaie.";
  if (!b) return Promise.reject(new Error(closed));
  const body = JSON.stringify({ token: b.token, method, params });
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: b.port, path: '/mcp', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }, timeout }, res => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => {
        try { const r = JSON.parse(data); r.error ? reject(new Error(r.error)) : resolve(r.result); } catch { reject(new Error('Réponse illisible de ScratchCode.')); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('ScratchCode ne répond pas.')));
    req.on('error', () => reject(new Error(closed)));
    req.end(body);
  });
}

const S = (props = {}, req = []) => ({ type: 'object', properties: props, required: req, additionalProperties: false });
const SPRITE = { type: 'string', description: 'Nom du sprite, ou « Scène » pour l\'arrière-plan' };
const TOOLS = [
  { name: 'get_guide', title: 'Guide ScratchCode', ro: true, description: 'Guide de la syntaxe ScratchCode (chaque bloc Scratch 3 en une ligne de texte) et règles de contenu. À lire avant d\'écrire du code.', schema: S() },
  { name: 'project_status', title: 'Projet ouvert', ro: true, description: 'Projet ouvert dans ScratchCode : titre, sprites, sprite en cours d\'édition, variables de la Scène, jeu lancé ou non.', schema: S() },
  { name: 'get_code', title: 'Lire le code', ro: true, description: 'Code ScratchCode (texte) d\'un sprite ou de la Scène.', schema: S({ sprite: SPRITE }, ['sprite']) },
  { name: 'set_code', title: 'Écrire le code', description: 'Remplace le code d\'un sprite ou de la Scène. Le code est compilé en blocs ; s\'il y a des erreurs, rien n\'est appliqué et elles sont renvoyées avec leur ligne.', schema: S({ sprite: SPRITE, code: { type: 'string', description: 'Code ScratchCode complet du sprite' } }, ['sprite', 'code']) },
  { name: 'run_project', title: 'Drapeau vert', description: 'Clique sur le drapeau vert.', schema: S() },
  { name: 'stop_project', title: 'Arrêter', description: 'Arrête le projet (bouton stop).', schema: S() },
  { name: 'screenshot', title: 'Capture de la scène', ro: true, description: 'Capture de la scène (ce que voit le joueur).', schema: S() }
];

async function callTool (name, a) {
  switch (name) {
    case 'get_guide': return { text: GUIDE + '\n\n# Outils de l\'application\nproject_status, get_code et set_code travaillent sur le projet ouvert dans ScratchCode. Après set_code, lance run_project puis screenshot pour vérifier.' };
    case 'screenshot': { const r = await bridge('screenshot'); return { image: { data: r.png, mimeType: 'image/png' } }; }
    case 'project_status': case 'get_code': case 'set_code': case 'run_project': case 'stop_project': {
      const r = await bridge(name, a);
      return { text: typeof r === 'string' ? r : JSON.stringify(r, null, 2) };
    }
    default: throw new Error(`Outil inconnu : ${name}`);
  }
}

const send = m => process.stdout.write(JSON.stringify(m) + '\n');
const ok = (id, result) => send({ jsonrpc: '2.0', id, result });
async function handle (msg) {
  const { id, method, params } = msg || {};
  if (id === undefined || id === null) return;
  try {
    switch (method) {
      case 'initialize': {
        const asked = params && params.protocolVersion;
        return ok(id, {
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'scratchcode-app', title: 'ScratchCode (application)', version: VERSION, websiteUrl: 'https://scratchcode.web.app/telecharger/', icons: [{ src: 'https://scratchcode.web.app/scratchcode/favicon.svg', mimeType: 'image/svg+xml' }] },
          instructions: 'ScratchCode est un éditeur Scratch 3 où chaque bloc s\'écrit en texte. Lis get_guide, puis project_status. Écris le code avec set_code (il est vérifié), lance run_project et regarde le résultat avec screenshot.'
        });
      }
      case 'ping': return ok(id, {});
      case 'tools/list': return ok(id, { tools: TOOLS.map(t => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.schema, annotations: { title: t.title, readOnlyHint: !!t.ro, openWorldHint: false } })) });
      case 'tools/call': {
        try {
          const r = await callTool(params.name, params.arguments || {});
          const content = [];
          if (r.image) content.push({ type: 'image', data: r.image.data, mimeType: r.image.mimeType });
          if (r.text) content.push({ type: 'text', text: r.text });
          return ok(id, { content });
        } catch (e) { return ok(id, { isError: true, content: [{ type: 'text', text: e.message || String(e) }] }); }
      }
      case 'resources/list': return ok(id, { resources: [] });
      case 'resources/templates/list': return ok(id, { resourceTemplates: [] });
      case 'prompts/list': return ok(id, { prompts: [] });
      default: return send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Méthode inconnue : ${method}` } });
    }
  } catch (e) { send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message || String(e) } }); }
}
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON invalide' } }); }
  if (Array.isArray(msg)) msg.forEach(handle); else handle(msg);
});
rl.on('close', () => process.exit(0));
