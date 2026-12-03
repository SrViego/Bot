/**
 * Comandos por servidor (painel → Comandos):
 *   - desligar comandos (por nome canônico — desliga todos os apelidos juntos)
 *   - canais onde a Hornet ignora comandos (staff com Gerenciar Servidor passa)
 *   - comandos personalizados (!regras, !ip…) com resposta em texto ou embed
 */

const { PermissionsBitField } = require('discord.js');
const registry = require('../commands/registry');
const { peek, render, memberVars, hexToInt } = require('./guild-settings');
const { createEmbed } = require('./theme');

/** Comandos que não passam pelo registry (handlers próprios no index.js). */
const EXTRA = [
  { name: 'padaria', category: 'padaria', description: 'Padaria inteira (assar, servir, forno, pedidos…)',
    aliases: ['bakery', 'assar', 'prepare', 'repetir', 'reassar', 'denovo', 'historico', 'recentes', 'servir', 'serve', 'receitas', 'recipes', 'forno', 'oven', 'upgrade', 'upgrades', 'melhoria', 'melhorias', 'pedido', 'pedidos', 'order', 'orders', 'fornonotify', 'padarianotify', 'rankpadaria', 'bakeryrank', 'padariahelp'] },
  { name: 'casar', category: 'social', description: 'Casamento (casar, aceitar, divorciar)',
    aliases: ['aceitarcasamento', 'recusarcasamento', 'divorciar', 'casamento'] },
  { name: 'sorteio', category: 'admin', description: 'Sorteios com 🎉', aliases: ['giveaway', 'gw'] },
  { name: 'evento', category: 'admin', description: 'Eventos do servidor (happy hour de XP…)', aliases: ['event', 'eventos'] },
  { name: 'starboard', category: 'admin', description: 'Mural de estrelas', aliases: ['estrelas'] },
  { name: 'ticket', category: 'admin', description: 'Tickets de suporte',
    aliases: ['suporte', 'pedirajuda', 'ajuda-canal', 'fechar', 'closeticket', 'fecharticket', 'addticket', 'ticketadd', 'tickets', 'listatickets'] },
  { name: 'limpeza', category: 'moderation', description: 'Limpeza de canal/dados', aliases: ['cleanup', 'clean'] },
  { name: 'modlogs', category: 'moderation', description: 'Últimos registros de moderação', aliases: [] },
  { name: 'ban', category: 'moderation', description: 'Banir', aliases: ['unban'] },
  { name: 'kick', category: 'moderation', description: 'Expulsar', aliases: [] },
  { name: 'timeout', category: 'moderation', description: 'Silenciar por um tempo', aliases: ['untimeout'] },
  { name: 'warn', category: 'moderation', description: 'Avisos', aliases: ['warnings', 'clearwarns'] },
  { name: 'clear', category: 'moderation', description: 'Apagar mensagens em massa', aliases: [] },
  { name: 'slowmode', category: 'moderation', description: 'Modo lento', aliases: [] },
  { name: 'lock', category: 'moderation', description: 'Trancar/destrancar canal', aliases: ['unlock'] }
];

/** Nunca podem ser desligados (senão a staff perde o acesso). */
const LOCKED = new Set(['config', 'painel']);

const extraAlias = new Map();
for (const e of EXTRA) for (const n of [e.name, ...e.aliases]) extraAlias.set(n, e.name);

/** Garante que os comandos já se registraram (o load.js registra por efeito colateral). */
let loaded = false;
function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  require('../commands/load');
}

/** Nome canônico de uma palavra de comando (sem prefixo). */
function canonical(word) {
  ensureLoaded();
  const w = String(word || '').toLowerCase().replace(/^!/, '');
  return registry.get(w)?.name || extraAlias.get(w) || w;
}

/** Lista de comandos pro painel (agrupar por categoria). */
function catalog() {
  ensureLoaded();
  const out = registry.listCommands().map((c) => ({
    name: c.name,
    aliases: c.aliases || [],
    category: c.category || 'misc',
    description: c.description || ''
  }));
  for (const e of EXTRA) if (!out.some((c) => c.name === e.name)) out.push({ ...e });
  return out.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

/** Todos os nomes/apelidos de comandos nativos (pra impedir personalizados com o mesmo nome). */
function builtinWords() {
  const s = new Set(LOCKED);
  for (const c of catalog()) for (const n of [c.name, ...c.aliases]) s.add(n);
  return s;
}

const isStaff = (member) => Boolean(member?.permissions?.has?.(PermissionsBitField.Flags.ManageGuild));

/**
 * @returns {'ok'|'disabled'|'ignored'}
 */
function check(data, guildId, channelId, member, word) {
  if (!guildId || !word) return 'ok';
  const c = canonical(word);
  if (LOCKED.has(c)) return 'ok';
  const cmds = peek(data, guildId, 'commands');
  if (cmds.ignoredChannels.includes(channelId) && !isStaff(member)) return 'ignored';
  if (cmds.disabled.includes(c)) return 'disabled';
  return 'ok';
}

/** Palavra de comando de uma mensagem (`!loja comprar` → `loja`) ou null. */
function messageWord(content) {
  return registry.parsePrefix(content)?.name || null;
}

/**
 * Mensagem com prefixo: bloqueada? (silencioso — não responde nada)
 * @returns {boolean} true se a mensagem deve ser ignorada
 */
function blocksMessage(message, data) {
  const word = messageWord(message.content);
  if (!word) return false;
  return check(data, message.guild?.id, message.channel?.id, message.member, word) !== 'ok';
}

/** Slash bloqueado? Responde em privado e devolve true. */
async function blocksInteraction(interaction, data) {
  if (!interaction.isChatInputCommand?.() || !interaction.guildId) return false;
  const res = check(data, interaction.guildId, interaction.channelId, interaction.member, interaction.commandName);
  if (res === 'ok') return false;
  const text = res === 'disabled'
    ? '🔒 Este comando está desligado neste servidor.'
    : '🔇 Comandos não são usados neste canal.';
  await interaction.reply({ content: text, ephemeral: true }).catch(() => {});
  return true;
}

/**
 * Comando personalizado? Responde e devolve true.
 */
async function handleCustom(message, data) {
  const word = messageWord(message.content);
  if (!word || !message.guild) return false;
  const cmds = peek(data, message.guild.id, 'commands');
  if (!cmds.custom.length) return false;
  const cmd = cmds.custom.find((c) => c.name === word || c.aliases.includes(word));
  if (!cmd) return false;

  const text = render(cmd.response, memberVars(message.member ?? message.author, { guild: message.guild }));
  const payload = cmd.embed
    ? {
        embeds: [
          createEmbed(text, {
            title: cmd.title ? render(cmd.title, memberVars(message.member ?? message.author, { guild: message.guild })) : undefined,
            color: hexToInt(cmd.color, undefined)
          })
        ]
      }
    : { content: text.slice(0, 2000) };
  // nunca deixa um comando personalizado marcar @everyone / cargos
  payload.allowedMentions = { parse: ['users'] };

  await message.channel.send(payload).catch(() => {});
  if (cmd.deleteTrigger) await message.delete().catch(() => {});
  return true;
}

module.exports = {
  EXTRA,
  LOCKED,
  canonical,
  catalog,
  builtinWords,
  check,
  blocksMessage,
  blocksInteraction,
  handleCustom
};
