/**
 * Registro de eventos do servidor (painel → Logs).
 * Um canal só; cada tipo liga/desliga separado.
 */

const { AuditLogEvent } = require('discord.js');
const { peek } = require('./guild-settings');
const { createEmbed } = require('./theme');

const COLORS = {
  del: 0xc6463d,
  edit: 0xf7c767,
  join: 0x57b36a,
  leave: 0x95a5a6,
  ban: 0x8b1e1e,
  info: 0xc46b5a
};

const cut = (s, n = 1000) => {
  const t = String(s ?? '');
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

async function logChannel(guild, data, flag) {
  const cfg = peek(data, guild.id, 'logs');
  if (!cfg.channelId || !cfg[flag]) return null;
  const ch = guild.channels.cache.get(cfg.channelId) || (await guild.channels.fetch(cfg.channelId).catch(() => null));
  return ch?.isTextBased() ? ch : null;
}

async function post(guild, data, flag, embedOpts) {
  const ch = await logChannel(guild, data, flag);
  if (!ch) return;
  await ch
    .send({ embeds: [createEmbed(embedOpts.description, { ...embedOpts, footer: { text: embedOpts.footer || 'registro' } })], allowedMentions: { parse: [] } })
    .catch(() => {});
}

function userLine(user) {
  return user ? `${user} · \`${user.tag ?? user.username ?? user.id}\` · \`${user.id}\`` : 'desconhecido';
}

async function onMessageDelete(message, data) {
  if (!message.guild || message.author?.bot) return;
  const cfg = peek(data, message.guild.id, 'logs');
  if (message.channel?.id === cfg.channelId) return;
  const content = message.partial ? '*(mensagem antiga — conteúdo não guardado)*' : cut(message.content || '*(sem texto)*');
  const files = message.attachments?.size ? `\n📎 ${message.attachments.map((a) => a.name).join(', ')}` : '';
  await post(message.guild, data, 'messageDelete', {
    title: '🗑️ Mensagem apagada',
    color: COLORS.del,
    description: `${content}${files}`,
    fields: [
      { name: 'Autor', value: userLine(message.author), inline: false },
      { name: 'Canal', value: `${message.channel}`, inline: true }
    ]
  });
}

async function onMessageUpdate(before, after, data) {
  if (!after.guild || after.author?.bot) return;
  if (before.partial || before.content === after.content) return; // embeds carregando etc.
  const cfg = peek(data, after.guild.id, 'logs');
  if (after.channel?.id === cfg.channelId) return;
  await post(after.guild, data, 'messageEdit', {
    title: '✏️ Mensagem editada',
    color: COLORS.edit,
    url: after.url,
    fields: [
      { name: 'Antes', value: cut(before.content || '*(vazio)*', 1000), inline: false },
      { name: 'Depois', value: cut(after.content || '*(vazio)*', 1000), inline: false },
      { name: 'Autor', value: userLine(after.author), inline: false },
      { name: 'Canal', value: `${after.channel} · [ir pra mensagem](${after.url})`, inline: false }
    ]
  });
}

async function onMemberJoin(member, data) {
  const created = Math.floor(member.user.createdTimestamp / 1000);
  const fresh = Date.now() - member.user.createdTimestamp < 7 * 864e5;
  await post(member.guild, data, 'memberJoin', {
    title: '📥 Entrou',
    color: COLORS.join,
    thumbnail: member.user.displayAvatarURL({ size: 128 }),
    description: userLine(member.user),
    fields: [
      { name: 'Conta criada', value: `<t:${created}:R>${fresh ? ' ⚠️ conta nova' : ''}`, inline: true },
      { name: 'Membros', value: String(member.guild.memberCount), inline: true }
    ]
  });
}

async function onMemberLeave(member, data) {
  const roles = member.roles?.cache?.filter((r) => r.id !== member.guild.id).map((r) => `${r}`) || [];
  await post(member.guild, data, 'memberLeave', {
    title: '📤 Saiu',
    color: COLORS.leave,
    thumbnail: member.user?.displayAvatarURL?.({ size: 128 }),
    description: userLine(member.user),
    fields: [
      { name: 'Entrou', value: member.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : '—', inline: true },
      { name: 'Cargos', value: cut(roles.join(' ') || '—', 1000), inline: false }
    ]
  });
}

async function onMemberUpdate(before, after, data) {
  if (before.partial) return;
  if (before.nickname !== after.nickname) {
    await post(after.guild, data, 'nicknames', {
      title: '🏷️ Apelido mudou',
      color: COLORS.info,
      description: userLine(after.user),
      fields: [
        { name: 'Antes', value: cut(before.nickname || '*(nenhum)*', 200), inline: true },
        { name: 'Depois', value: cut(after.nickname || '*(nenhum)*', 200), inline: true }
      ]
    });
  }
  const added = after.roles.cache.filter((r) => !before.roles.cache.has(r.id));
  const removed = before.roles.cache.filter((r) => !after.roles.cache.has(r.id));
  if (added.size || removed.size) {
    const fields = [];
    if (added.size) fields.push({ name: 'Ganhou', value: cut(added.map((r) => `${r}`).join(' '), 1000), inline: false });
    if (removed.size) fields.push({ name: 'Perdeu', value: cut(removed.map((r) => `${r}`).join(' '), 1000), inline: false });
    await post(after.guild, data, 'roles', { title: '🎭 Cargos mudaram', color: COLORS.info, description: userLine(after.user), fields });
  }
}

async function onBan(ban, data, added) {
  let reason = ban.reason || null;
  if (added && !reason) {
    const logs = await ban.guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 3 }).catch(() => null);
    reason = logs?.entries.find((e) => e.target?.id === ban.user.id)?.reason || null;
  }
  await post(ban.guild, data, 'bans', {
    title: added ? '🔨 Banido' : '🕊️ Desbanido',
    color: added ? COLORS.ban : COLORS.join,
    description: userLine(ban.user),
    fields: reason ? [{ name: 'Motivo', value: cut(reason, 1000), inline: false }] : []
  });
}

async function onVoice(before, after, data) {
  const member = after.member || before.member;
  if (!member || member.user.bot || before.channelId === after.channelId) return;
  let text;
  if (!before.channelId) text = `entrou em ${after.channel}`;
  else if (!after.channelId) text = `saiu de ${before.channel}`;
  else text = `mudou de ${before.channel} → ${after.channel}`;
  await post(after.guild || before.guild, data, 'voice', {
    title: '🔊 Voz',
    color: COLORS.info,
    description: `${userLine(member.user)}\n${text}`,
    timestamp: true
  });
}

/** Avisos da moderação automática caem no mesmo canal (sempre, se houver canal). */
async function automodNotice(guild, data, opts) {
  const cfg = peek(data, guild.id, 'logs');
  if (!cfg.channelId) return;
  const ch = guild.channels.cache.get(cfg.channelId);
  if (!ch?.isTextBased()) return;
  await ch
    .send({ embeds: [createEmbed(opts.description, { title: opts.title, color: COLORS.del, fields: opts.fields, footer: { text: 'moderação automática' } })], allowedMentions: { parse: [] } })
    .catch(() => {});
}

module.exports = {
  onMessageDelete,
  onMessageUpdate,
  onMemberJoin,
  onMemberLeave,
  onMemberUpdate,
  onBan,
  onVoice,
  automodNotice
};
