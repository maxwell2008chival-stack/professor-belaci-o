'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const MAX_SEEN = 1000;
const seen = new Set();

function validSignature(rawBody, header, secret) {
  if (!rawBody || !header || !secret) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function extractMessages(body, phoneNumberId) {
  const out = [];
  for (const entry of body?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (phoneNumberId && value?.metadata?.phone_number_id !== phoneNumberId) continue;
      for (const msg of value?.messages ?? []) {
        if (msg.type !== 'text') continue;
        out.push({
          id: msg.id,
          from: msg.from,
          groupId: msg.group_id ?? null,
          name: value.contacts?.[0]?.profile?.name ?? '',
          text: msg.text?.body?.trim() ?? '',
        });
      }
    }
  }
  return out;
}

// A Meta pode reenviar o mesmo webhook: ignora repetidos
function isDuplicate(id) {
  if (seen.has(id)) return true;
  seen.add(id);
  if (seen.size > MAX_SEEN) seen.delete(seen.values().next().value);
  return false;
}

async function sendText(message, text) {
  const { WHATSAPP_API_VERSION: version, WHATSAPP_PHONE_NUMBER_ID: phone, WHATSAPP_ACCESS_TOKEN: token } = process.env;
  if (!version || !phone || !token) throw new Error('Faltam dados no .env para enviar mensagens');

  const res = await fetch(`https://graph.facebook.com/${version}/${phone}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: message.groupId ? 'group' : 'individual',
      to: message.groupId ?? message.from,
      type: 'text',
      text: { body: text.slice(0, 4096) },
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Envio falhou (${res.status}): ${await res.text()}`);
}

function loadRouter() {
  const file = path.join(__dirname, 'core', 'router.js');
  if (fs.existsSync(file)) return require(file).handleMessage;
  // Resposta provisória até existir o router
  return async ({ text }) => {
    const prefix = process.env.BOT_PREFIX || '.';
    return text.toLowerCase() === `${prefix}ping` ? 'pong 🏓' : null;
  };
}

function createApp(handleMessage = loadRouter()) {
  const express = require('express');
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = buf; } }));

  app.get('/', (_req, res) => res.send('TÓKIO online'));

  app.get('/webhook', (req, res) => {
    const token = process.env.WHATSAPP_VERIFY_TOKEN;
    if (req.query['hub.mode'] === 'subscribe' && token && req.query['hub.verify_token'] === token) {
      return res.type('text/plain').send(String(req.query['hub.challenge'] ?? ''));
    }
    return res.sendStatus(403);
  });

  app.post('/webhook', (req, res) => {
    if (!validSignature(req.rawBody, req.get('x-hub-signature-256'), process.env.WHATSAPP_APP_SECRET)) {
      return res.sendStatus(401);
    }
    res.sendStatus(200); // responde já; processa depois

    for (const message of extractMessages(req.body, process.env.WHATSAPP_PHONE_NUMBER_ID)) {
      if (isDuplicate(message.id)) continue;
      Promise.resolve()
        .then(() => handleMessage(message))
        .then((reply) => (reply ? sendText(message, reply) : null))
        .catch((err) => console.error('[mensagem]', err.message));
    }
  });

  return app;
}

if (require.main === module) {
  const missing = ['WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_APP_SECRET'].filter((k) => !process.env[k]);
  if (missing.length) {
    console.error(`Preenche no .env: ${missing.join(', ')}`);
    process.exit(1);
  }
  const port = Number(process.env.PORT) || 3000;
  createApp().listen(port, (err) => {
    if (err) throw err;
    console.log(`TÓKIO a ouvir na porta ${port}`);
  });
}

module.exports = { createApp, validSignature, extractMessages, isDuplicate, sendText };
