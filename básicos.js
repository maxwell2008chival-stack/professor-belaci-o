'use strict';

const { createDb } = require('../database/db');

let db; // só abre a base quando for precisa
const database = () => (db ??= createDb());

const unique = (commands) => [...new Set(commands.values())];
const visible = (commands, isOwner) => unique(commands).filter((c) => isOwner || !c.ownerOnly);
const botName = () => process.env.BOT_NAME || 'TÓKIO';

module.exports = [
  {
    name: 'menu',
    aliases: ['comandos'],
    category: 'Básicos',
    description: 'Lista os comandos',
    run({ commands, prefix, isOwner }) {
      const groups = new Map();
      for (const c of visible(commands, isOwner)) {
        const category = c.category || 'Geral';
        if (!groups.has(category)) groups.set(category, []);
        groups.get(category).push(prefix + c.name);
      }
      const sections = [...groups].map(([category, names]) => `*${category}*\n${names.join('\n')}`);
      return `🤖 *${botName()}*\n\n${sections.join('\n\n')}\n\nAjuda: ${prefix}ajuda [comando]`;
    },
  },
  {
    name: 'ajuda',
    aliases: ['help'],
    category: 'Básicos',
    description: 'Explica um comando',
    run({ args, commands, prefix, isOwner }) {
      if (!args[0]) return `Escreve ${prefix}ajuda [comando]. Ver todos: ${prefix}menu`;
      const key = args[0].toLowerCase().replace(prefix, '');
      const c = commands.get(key);
      if (!c || (c.ownerOnly && !isOwner)) return '❓ Não conheço esse comando.';
      const aliases = c.aliases?.length ? `\nTambém: ${c.aliases.map((a) => prefix + a).join(', ')}` : '';
      return `*${prefix}${c.name}*\n${c.description || 'Sem descrição.'}${aliases}`;
    },
  },
  {
    name: 'perfil',
    category: 'Básicos',
    description: 'Mostra o teu nível, pontos e moedas',
    run({ message }) {
      const user = database().getUser(message.from, message.name);
      const warnings = database().warnings(message.from).length;
      return [
        `👤 *${user.name || 'Sem nome'}*`,
        `Nível: ${user.level}`,
        `XP: ${user.xp}`,
        `Pontos: ${user.points}`,
        `Moedas: ${user.coins}`,
        `Advertências: ${warnings}`,
      ].join('\n');
    },
  },
  {
    name: 'dono',
    category: 'Básicos',
    description: 'Mostra o contacto do dono',
    run() {
      const owner = process.env.OWNER_NUMBER;
      return owner ? `👑 Dono do ${botName()}: https://wa.me/${owner}` : '👑 O dono ainda não foi configurado.';
    },
  },
];
