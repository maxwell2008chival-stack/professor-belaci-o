'use strict';

const fs = require('node:fs');
const path = require('node:path');

const COMMANDS_DIR = path.join(__dirname, '..', 'commands');
const LIMIT = 8; // comandos por utilizador...
const WINDOW_MS = 10000; // ...a cada 10 segundos

function createRouter({ prefix = process.env.BOT_PREFIX || '.', owner = process.env.OWNER_NUMBER, now = Date.now } = {}) {
  const commands = new Map(); // nome ou alias -> comando
  const usage = new Map(); // utilizador -> instantes recentes

  function register(command) {
    const { name, aliases = [], run } = command ?? {};
    if (!name || typeof run !== 'function') throw new Error('Comando sem name ou run');
    const keys = [name, ...aliases].map((k) => k.toLowerCase());
    const taken = keys.find((k) => commands.has(k));
    if (taken) throw new Error(`Comando repetido: ${taken}`);
    for (const key of keys) commands.set(key, command);
  }

  // Cada ficheiro em src/commands exporta um comando ou uma lista
  function loadPlugins(dir = COMMANDS_DIR) {
    if (!fs.existsSync(dir)) return;
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) {
      try {
        [require(path.join(dir, file))].flat().forEach(register);
      } catch (err) {
        console.error(`[plugin ${file}]`, err.message);
      }
    }
  }

  function flooding(user) {
    const time = now();
    const recent = (usage.get(user) ?? []).filter((t) => time - t < WINDOW_MS);
    const blocked = recent.length >= LIMIT;
    if (!blocked) recent.push(time);
    usage.set(user, recent);
    return blocked;
  }

  async function handleMessage(message) {
    const text = message.text?.trim() ?? '';
    if (!text.startsWith(prefix)) return null;

    const [word, ...args] = text.slice(prefix.length).trim().split(/\s+/);
    if (!word) return null;
    if (flooding(message.from)) return '⏳ Calma! Espera uns segundos.';

    const command = commands.get(word.toLowerCase());
    if (!command) return `❓ Comando desconhecido: ${prefix}${word}`;

    const isOwner = Boolean(owner) && message.from === owner;
    if (command.ownerOnly && !isOwner) return '🔒 Só o dono pode usar este comando.';

    try {
      return (await command.run({ message, args, prefix, isOwner, commands })) ?? null;
    } catch (err) {
      console.error(`[comando ${command.name}]`, err);
      return '⚠️ O comando falhou. Tenta novamente.';
    }
  }

  return { register, loadPlugins, handleMessage, commands };
}

const router = createRouter();
router.register({ name: 'ping', description: 'Verifica se o bot responde', run: () => 'pong 🏓' });
router.loadPlugins();

module.exports = { createRouter, handleMessage: router.handleMessage };
