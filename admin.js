'use strict';

const { createDb } = require('../database/db');

const WARNING_MS = 30 * 24 * 60 * 60 * 1000; // advertências duram 30 dias
let db;
const database = () => (db ??= createDb());
const chatOf = (message) => message.groupId ?? 'global';

// Aceita +351912345678 ou 351912345678 (sem espaços)
function parseNumber(value = '') {
  const digits = value.replace(/^[+@]/, '');
  return /^\d{8,15}$/.test(digits) ? digits : null;
}

module.exports = [
  {
    name: 'advertir',
    category: 'Administração',
    description: 'Adverte um utilizador: .advertir número motivo',
    ownerOnly: true,
    run({ args, message, prefix }) {
      const target = parseNumber(args[0]);
      if (!target) return `Uso: ${prefix}advertir 351912345678 motivo`;
      if (target === message.from) return '🙃 Não te podes advertir a ti próprio.';
      const reason = args.slice(1).join(' ') || 'Sem motivo indicado';
      const total = database().warn(target, reason, message.from, WARNING_MS);
      return `⚠️ Advertência registada para ${target}\nMotivo: ${reason}\nAtivas: ${total}`;
    },
  },
  {
    name: 'advertencias',
    aliases: ['advertências'],
    category: 'Administração',
    description: 'Lista as advertências ativas de um número',
    ownerOnly: true,
    run({ args, prefix }) {
      const target = parseNumber(args[0]);
      if (!target) return `Uso: ${prefix}advertencias 351912345678`;
      const list = database().warnings(target);
      if (!list.length) return '✅ Sem advertências ativas.';
      const lines = list.map((w, i) => `${i + 1}. ${w.reason} (${new Date(w.created_at).toLocaleDateString('pt-PT')})`);
      return `⚠️ Advertências de ${target}:\n${lines.join('\n')}`;
    },
  },
  {
    name: 'definirregras',
    category: 'Administração',
    description: 'Guarda as regras: .definirregras texto',
    ownerOnly: true,
    run({ message, prefix }) {
      const rules = message.text.replace(/^\S+\s*/, '').trim(); // mantém as linhas
      if (!rules) return `Uso: ${prefix}definirregras texto das regras`;
      database().setSetting(chatOf(message), 'rules', rules);
      return '✅ Regras guardadas.';
    },
  },
  {
    name: 'regras',
    category: 'Administração',
    description: 'Mostra as regras',
    run({ message }) {
      const rules = database().getSetting(chatOf(message), 'rules');
      return rules ? `📜 *Regras*\n${rules}` : '📜 Ainda não há regras definidas.';
    },
  },
];
