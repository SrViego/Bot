/**
 * Cargos por reação (painel → Hornet → Servidores → Cargos por reação).
 *
 * O painel monta a mensagem (canal, título, texto, pares emoji → cargo); a Hornet publica,
 * reage com cada emoji e, quando alguém reage/tira a reação, dá/tira o cargo.
 * Guardado em guildConfigs[guild].reactionRoles.
 */

const crypto = require('node:crypto');
const { createEmbed } = require('./theme');
const { settingsFor, hexToInt } = require('./guild-settings');
const { saveData } = require('./database');

const MAX_PANELS = 25;
const MAX_PAIRS = 20;
const CUSTOM = /^<?a?:?([\w~]{2,32}):(\d{17,20})>?$/; // <:nome:id> · <a:nome:id> · nome:id
const UNICODE = new RegExp(`^(?:\\p{Extended_Pictographic}|\\p{Regional_Indicator}|[#*0-9]${String.fromCharCode(0xfe0f)}?${String.fromCharCode(0x20e3)})`, 'u');

const VS16 = new RegExp(String.fromCharCode(0xfe0f), 'g');
/** chave estável: o Discord às vezes manda ❤ com e às vezes sem o seletor de variação */
const keyOf = (s) => String(s).replace(VS16, '');

/** Normaliza um emoji vindo do painel → { key, react, label } ou lança erro. */
function parseEmoji(raw, guild) {
  const s = String(raw || '').trim();
  const m = s.match(CUSTOM);
  if (m) {
    const e = guild?.emojis?.cache?.get(m[2]);
    if (guild && !e) throw new Error(`emoji personalizado ${m[1]} não é deste servidor`);
    return { key: m[2], react: m[2], label: `<${e?.animated ? 'a' : ''}:${e?.name || m[1]}:${m[2]}>` };
  }
  if (!s || s.length > 16 || !UNICODE.test(s)) throw new Error(`emoji inválido: "${s}"`);
  return { key: keyOf(s), react: s, label: s };
}

/** Chave de uma reação recebida (id do emoji personalizado ou o próprio caractere). */
const reactionKey = (emoji) => emoji.id || keyOf(emoji.name);

function render(panel) {
  const lines = panel.pairs.map((p) => `${p.label}  →  <@&${p.roleId}>`);
  const text = [panel.text?.trim(), lines.join('\n')].filter(Boolean).join('\n\n');
  return {
    embeds: [createEmbed(text.slice(0, 4096), { title: (panel.title || 'Escolha seus cargos').slice(0, 256), color: hexToInt(panel.color, undefined), footer: { text: 'reaja pra ganhar · tire a reação pra perder' } })],
    allowedMentions: { parse: [] }
  };
}

/** Valida o que veio do painel. */
function clean(input, guild) {
  const me = guild.members.me;
  const top = me?.roles.highest.position ?? 0;
  if (!/^\d{17,20}$/.test(String(input.channelId || ''))) throw new Error('escolha um canal');
  const pairs = (Array.isArray(input.pairs) ? input.pairs : []).filter((p) => p && (p.emoji || p.roleId));
  if (!pairs.length) throw new Error('adicione pelo menos um par emoji → cargo');
  if (pairs.length > MAX_PAIRS) throw new Error(`máximo ${MAX_PAIRS} pares`);
  const seen = new Set();
  const out = pairs.map((p, i) => {
    const e = parseEmoji(p.emoji, guild);
    if (seen.has(e.key)) throw new Error(`emoji repetido: ${e.label}`);
    seen.add(e.key);
    const role = guild.roles.cache.get(String(p.roleId || ''));
    if (!role) throw new Error(`par ${i + 1}: escolha um cargo`);
    if (role.managed || role.position >= top) throw new Error(`@${role.name} está acima do cargo da Hornet (ou é de integração)`);
    return { emoji: e.key, react: e.react, label: e.label, roleId: role.id };
  });
  const color = /^#[0-9a-f]{6}$/i.test(input.color || '') ? input.color.toLowerCase() : '';
  return {
    channelId: input.channelId,
    title: String(input.title || '').slice(0, 256),
    text: String(input.text || '').slice(0, 2000),
    color,
    pairs: out
  };
}

/** Publica (ou atualiza, se já existe) um painel de cargos. */
async function publish(guild, data, input) {
  const cfg = settingsFor(data, guild.id);
  const list = cfg.reactionRoles;
  const existing = input.id ? list.find((p) => p.id === input.id) : null;
  if (!existing && list.length >= MAX_PANELS) throw new Error(`máximo ${MAX_PANELS} mensagens de cargos`);
  const panel = { ...clean(input, guild), id: existing?.id || crypto.randomBytes(4).toString('hex') };

  const channel = await guild.channels.fetch(panel.channelId).catch(() => null);
  if (!channel?.isTextBased()) throw new Error('canal não encontrado ou sem acesso');

  let message = null;
  if (existing?.messageId && existing.channelId === panel.channelId) {
    message = await channel.messages.fetch(existing.messageId).catch(() => null);
  }
  if (message) await message.edit(render(panel));
  else {
    if (existing?.messageId) {
      // mudou de canal: apaga a antiga
      const old = await guild.channels.fetch(existing.channelId).catch(() => null);
      await old?.messages?.fetch(existing.messageId).then((m) => m.delete()).catch(() => {});
    }
    message = await channel.send(render(panel));
  }
  panel.messageId = message.id;

  // reações: tira as que saíram, põe as que faltam
  const want = new Set(panel.pairs.map((p) => p.emoji));
  for (const r of message.reactions.cache.values()) {
    if (!want.has(reactionKey(r.emoji))) await r.users.remove(guild.client.user.id).catch(() => {});
  }
  for (const p of panel.pairs) await message.react(p.react || p.emoji).catch(() => {});

  if (existing) Object.assign(existing, panel);
  else list.push(panel);
  saveData(data);
  return panel;
}

async function remove(guild, data, id) {
  const cfg = settingsFor(data, guild.id);
  const i = cfg.reactionRoles.findIndex((p) => p.id === id);
  if (i < 0) throw new Error('não encontrei essa mensagem de cargos');
  const [panel] = cfg.reactionRoles.splice(i, 1);
  saveData(data);
  const ch = await guild.channels.fetch(panel.channelId).catch(() => null);
  await ch?.messages?.fetch(panel.messageId).then((m) => m.delete()).catch(() => {});
}

/** Evento de reação (add = true dá o cargo; false tira). */
async function handleReaction(reaction, user, data, add) {
  if (user.bot) return;
  if (reaction.partial) await reaction.fetch().catch(() => null);
  const guild = reaction.message?.guild;
  if (!guild) return;
  const panels = data.guildConfigs?.[guild.id]?.reactionRoles;
  if (!Array.isArray(panels) || !panels.length) return;
  const panel = panels.find((p) => p.messageId === reaction.message.id);
  if (!panel) return;
  const pair = panel.pairs.find((p) => p.emoji === reactionKey(reaction.emoji));
  if (!pair) return;
  const member = await guild.members.fetch(user.id).catch(() => null);
  if (!member) return;
  if (add) await member.roles.add(pair.roleId, 'Cargo por reação').catch(() => {});
  else await member.roles.remove(pair.roleId, 'Cargo por reação (tirou a reação)').catch(() => {});
}

module.exports = { parseEmoji, clean, render, publish, remove, handleReaction, MAX_PAIRS };
