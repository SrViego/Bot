/**
 * Moderação automática (painel → Moderação).
 * Staff (Gerenciar Mensagens), cargos e canais isentos passam direto.
 */

const { PermissionsBitField } = require('discord.js');
const { peek } = require('./guild-settings');
const { automodNotice } = require('./server-logs');

const INVITE = /(?:discord(?:app)?\.com\/invite|discord\.gg|dsc\.gg)\/[\w-]+/i;
const URL = /\bhttps?:\/\/([^\s/<>]+)/gi;

/** normaliza pra pegar "p.a.l.a.v.r.a" e acentos */
const norm = (s) =>
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');

function hostAllowed(host, allowed) {
  const h = host.toLowerCase().replace(/^www\./, '');
  return allowed.some((d) => h === d || h.endsWith(`.${d}`));
}

/** @returns {string|null} motivo, ou null se a mensagem está ok */
function violation(message, cfg) {
  const text = message.content || '';
  if (cfg.invites && INVITE.test(text)) return 'convite de outro servidor';
  if (cfg.links) {
    for (const m of text.matchAll(URL)) {
      if (!hostAllowed(m[1], cfg.allowedDomains)) return `link não permitido (${m[1]})`;
    }
  }
  if (cfg.maxMentions > 0) {
    const n = message.mentions.users.size + message.mentions.roles.size + (message.mentions.everyone ? 1 : 0);
    if (n > cfg.maxMentions) return `menções demais (${n})`;
  }
  if (cfg.badWords.length) {
    const t = norm(text);
    const words = new Set(t.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
    for (const w of cfg.badWords) {
      const nw = norm(w);
      if (nw.includes(' ') ? t.includes(nw) : words.has(nw)) return 'palavra bloqueada';
    }
  }
  return null;
}

/**
 * @returns {Promise<boolean>} true se a mensagem foi removida (parar o processamento)
 */
async function checkMessage(message, data) {
  if (!message.guild || message.author.bot) return false;
  const cfg = peek(data, message.guild.id, 'automod');
  if (!cfg.enabled) return false;
  if (cfg.exemptChannels.includes(message.channel.id)) return false;
  if (message.channel.parentId && cfg.exemptChannels.includes(message.channel.parentId)) return false;
  const member = message.member;
  if (member?.permissions?.has(PermissionsBitField.Flags.ManageMessages)) return false;
  if (cfg.exemptRoles.length && member?.roles?.cache?.some((r) => cfg.exemptRoles.includes(r.id))) return false;

  const reason = violation(message, cfg);
  if (!reason) return false;

  const deleted = await message.delete().then(() => true).catch(() => false);
  if (!deleted) return false; // sem permissão: não faz mais nada

  if (cfg.warnUser) {
    const warn = await message.channel
      .send({ content: `${message.author}, sua mensagem foi removida: ${reason}.`, allowedMentions: { users: [message.author.id] } })
      .catch(() => null);
    if (warn) setTimeout(() => warn.delete().catch(() => {}), 8000);
  }
  if (cfg.timeoutMin > 0 && member?.moderatable) {
    await member.timeout(cfg.timeoutMin * 60_000, `Moderação automática: ${reason}`).catch(() => {});
  }
  await automodNotice(message.guild, data, {
    title: '🛡️ Mensagem removida',
    description: (message.content || '').slice(0, 1000) || '*(sem texto)*',
    fields: [
      { name: 'Autor', value: `${message.author} · \`${message.author.id}\``, inline: false },
      { name: 'Canal', value: `${message.channel}`, inline: true },
      { name: 'Motivo', value: reason + (cfg.timeoutMin > 0 ? ` · timeout ${cfg.timeoutMin} min` : ''), inline: true }
    ]
  });
  return true;
}

module.exports = { checkMessage, violation };
