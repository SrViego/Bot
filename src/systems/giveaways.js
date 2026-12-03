/**
 * Sorteios (🎉).
 *
 *   !sorteio 1h 2 Jogo X        cria (duração · nº de vencedores · prêmio) — staff (Gerenciar servidor)
 *   !sorteio lista              ativos + últimos encerrados
 *   !sorteio fim <id>           encerra agora
 *   !sorteio refazer <id>       sorteia de novo (mesmos participantes)
 *
 * Também pelo painel (Servidores → Sorteios). Fica em guildConfigs[guild].giveaways,
 * então sobrevive a reinícios; um verificador a cada 20 s encerra os que venceram.
 */

const crypto = require('node:crypto');
const { PermissionsBitField } = require('discord.js');
const { createEmbed } = require('./theme');
const { getGuildData, saveData } = require('./database');

const EMOJI = '🎉';
const MAX_ACTIVE = 10;
const KEEP_ENDED = 15;
const COLOR = 0xf1c40f;

function list(data, guildId) {
  const cfg = getGuildData(data, guildId).config;
  if (!Array.isArray(cfg.giveaways)) cfg.giveaways = [];
  return cfg.giveaways;
}

/** "30m" · "2h" · "1d" · "1h30m" → ms (1 min a 30 dias) */
function parseDuration(s) {
  const str = String(s || '').toLowerCase().trim();
  if (!/^(\d+\s*[smhd]\s*)+$/.test(str)) return null;
  let ms = 0;
  for (const [, n, u] of str.matchAll(/(\d+)\s*([smhd])/g)) {
    ms += Number(n) * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[u];
  }
  return ms >= 6e4 && ms <= 30 * 864e5 ? ms : null;
}

function fmtLeft(ms) {
  const m = Math.round(ms / 6e4);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h${m % 60 ? ` ${m % 60}min` : ''}`;
  return `${Math.round(h / 24)} dias`;
}

function embedFor(g) {
  const ended = g.ended;
  const lines = [
    `**${g.prize}**`,
    '',
    ended
      ? g.winnerIds?.length
        ? `🏆 ${g.winnerIds.length > 1 ? 'Vencedores' : 'Vencedor(a)'}: ${g.winnerIds.map((id) => `<@${id}>`).join(', ')}`
        : '😶 Ninguém participou.'
      : `Reaja com ${EMOJI} pra participar!\nTermina <t:${Math.floor(g.endsAt / 1000)}:R> · ${g.winners} vencedor${g.winners > 1 ? 'es' : ''}`,
    g.hostId ? `\nCriado por <@${g.hostId}>` : ''
  ];
  return createEmbed(lines.join('\n'), {
    title: ended ? '🎉 Sorteio encerrado' : '🎉 Sorteio!',
    color: ended ? 0x95a5a6 : COLOR,
    footer: { text: `sorteio ${g.id}${ended ? ' · encerrado' : ''}` },
    timestamp: new Date(g.endsAt)
  });
}

async function create(guild, data, { channelId, prize, durationMs, winners, hostId }) {
  const all = list(data, guild.id);
  if (all.filter((g) => !g.ended).length >= MAX_ACTIVE) throw new Error(`máximo ${MAX_ACTIVE} sorteios ativos`);
  const p = String(prize || '').trim().slice(0, 200);
  if (!p) throw new Error('diga o prêmio');
  const w = Math.round(Number(winners));
  if (!(w >= 1 && w <= 20)) throw new Error('vencedores: de 1 a 20');
  if (!(durationMs >= 6e4 && durationMs <= 30 * 864e5)) throw new Error('duração: de 1 minuto a 30 dias');
  const ch = await guild.channels.fetch(channelId).catch(() => null);
  if (!ch?.isTextBased()) throw new Error('canal não encontrado ou sem acesso');
  const g = {
    id: crypto.randomBytes(3).toString('hex'),
    channelId: ch.id,
    messageId: null,
    prize: p,
    winners: w,
    endsAt: Date.now() + durationMs,
    hostId: hostId || null,
    ended: false,
    winnerIds: []
  };
  const msg = await ch.send({ embeds: [embedFor(g)], allowedMentions: { parse: [] } });
  g.messageId = msg.id;
  await msg.react(EMOJI).catch(() => {});
  all.push(g);
  saveData(data);
  return g;
}

/** Participantes = quem reagiu com 🎉 (sem bots). */
async function participants(guild, g) {
  const ch = await guild.channels.fetch(g.channelId).catch(() => null);
  const msg = await ch?.messages?.fetch(g.messageId).catch(() => null);
  if (!msg) return { msg: null, ids: [] };
  let reaction = msg.reactions?.cache?.get(EMOJI);
  if (!reaction && typeof msg.fetch === 'function') reaction = (await msg.fetch().catch(() => msg)).reactions?.cache?.get(EMOJI);
  const ids = new Set();
  if (reaction) {
    let after;
    for (let page = 0; page < 20; page++) {
      const users = await reaction.users.fetch({ limit: 100, after }).catch(() => null);
      if (!users?.size) break;
      for (const u of users.values()) if (!u.bot) ids.add(u.id);
      after = users.lastKey();
      if (users.size < 100) break;
    }
  }
  return { msg, ids: [...ids] };
}

function pickWinners(ids, n) {
  const pool = [...ids];
  const out = [];
  while (pool.length && out.length < n) {
    const i = crypto.randomInt(pool.length);
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

async function finish(guild, data, g, { reroll = false } = {}) {
  const { msg, ids } = await participants(guild, g);
  g.winnerIds = pickWinners(ids, g.winners);
  g.ended = true;
  if (!reroll) g.endsAt = Math.min(g.endsAt, Date.now());
  saveData(data);
  if (msg) {
    await msg.edit({ embeds: [embedFor(g)], allowedMentions: { parse: [] } }).catch(() => {});
    const text = g.winnerIds.length
      ? `🎉 ${reroll ? 'Novo sorteio! ' : ''}Parabéns ${g.winnerIds.map((id) => `<@${id}>`).join(', ')} — ${g.winnerIds.length > 1 ? 'ganharam' : 'ganhou'} **${g.prize}**!`
      : `😶 O sorteio de **${g.prize}** acabou sem participantes.`;
    await msg.reply({ content: text, allowedMentions: { users: g.winnerIds } }).catch(() => {});
  }
  // mantém só os últimos encerrados
  const all = list(data, guild.id);
  const ended = all.filter((x) => x.ended).sort((a, b) => b.endsAt - a.endsAt);
  for (const old of ended.slice(KEEP_ENDED)) all.splice(all.indexOf(old), 1);
  saveData(data);
  return { winners: g.winnerIds, participants: ids.length };
}

function find(data, guildId, id) {
  const g = list(data, guildId).find((x) => x.id === String(id || '').toLowerCase());
  if (!g) throw new Error('sorteio não encontrado (veja o id no rodapé ou em !sorteio lista)');
  return g;
}

async function end(guild, data, id) {
  const g = find(data, guild.id, id);
  if (g.ended) throw new Error('esse sorteio já acabou — use refazer');
  return finish(guild, data, g);
}

async function reroll(guild, data, id) {
  const g = find(data, guild.id, id);
  if (!g.ended) throw new Error('o sorteio ainda não acabou');
  return finish(guild, data, g, { reroll: true });
}

/** Verificador periódico: encerra os que venceram. */
async function tick(client, data) {
  for (const guild of client.guilds.cache.values()) {
    const due = (data.guildConfigs?.[guild.id]?.giveaways || []).filter((g) => !g.ended && g.endsAt <= Date.now());
    for (const g of due) {
      await finish(guild, data, g).catch((err) => console.error(`[sorteio ${g.id}]`, err.message));
    }
  }
}

/** Resumo pro painel. */
function summary(data, guildId) {
  return list(data, guildId)
    .slice()
    .sort((a, b) => Number(a.ended) - Number(b.ended) || b.endsAt - a.endsAt)
    .map((g) => ({ ...g }));
}

async function handleCommand(message, data) {
  const args = message.content.trim().split(/\s+/);
  const cmd = args[0].toLowerCase();
  if (cmd !== '!sorteio' && cmd !== '!giveaway' && cmd !== '!gw') return false;
  if (!message.member?.permissions.has(PermissionsBitField.Flags.ManageGuild)) {
    await message.reply('Só a staff (Gerenciar servidor) cria sorteios.');
    return true;
  }
  const sub = (args[1] || '').toLowerCase();
  try {
    if (!sub || sub === 'ajuda' || sub === 'help') {
      await message.reply({
        title: '🎉 Sorteios',
        description: [
          '`!sorteio 1h 2 Jogo X` — cria (duração · vencedores · prêmio)',
          'Duração: `30m` · `2h` · `1d` · `1h30m`',
          '`!sorteio lista` · `!sorteio fim <id>` · `!sorteio refazer <id>`'
        ].join('\n')
      });
      return true;
    }
    if (sub === 'lista' || sub === 'list') {
      const all = summary(data, message.guild.id);
      await message.reply({
        title: '🎉 Sorteios',
        description: all.length
          ? all
              .slice(0, 15)
              .map((g) => `\`${g.id}\` ${g.ended ? '✓' : '⏳'} **${g.prize}** — ${g.ended ? `${g.winnerIds.length} vencedor(es)` : `termina em ${fmtLeft(g.endsAt - Date.now())}`}`)
              .join('\n')
          : 'Nenhum sorteio ainda.'
      });
      return true;
    }
    if (sub === 'fim' || sub === 'end' || sub === 'encerrar') {
      const r = await end(message.guild, data, args[2]);
      await message.react('✅').catch(() => {});
      if (!r.winners.length) await message.reply('Encerrado — ninguém participou.');
      return true;
    }
    if (sub === 'refazer' || sub === 'reroll') {
      await reroll(message.guild, data, args[2]);
      await message.react('✅').catch(() => {});
      return true;
    }
    const ms = parseDuration(args[1]);
    const winners = Number(args[2]);
    const prize = args.slice(3).join(' ');
    if (!ms || !(winners >= 1) || !prize) {
      await message.reply('Uso: `!sorteio 1h 2 Jogo X` (duração · vencedores · prêmio) · `!sorteio ajuda`');
      return true;
    }
    await create(message.guild, data, { channelId: message.channel.id, prize, durationMs: ms, winners, hostId: message.author.id });
    await message.delete().catch(() => {});
  } catch (err) {
    await message.reply(`⚠️ ${err.message}`);
  }
  return true;
}

module.exports = { parseDuration, pickWinners, create, end, reroll, tick, summary, handleCommand, fmtLeft, EMOJI };
