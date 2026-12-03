const { getUserData, saveUser, saveDataSoon, hasActiveEffect } = require("./database");
const { grantAchievements, notifyAchievements } = require("./achievements");
const { progressBar } = require("./theme");
const { getXpMultiplier } = require("./guild-events");
const { trackQuest } = require("./quests");
const { peek, render, memberVars } = require("./guild-settings");

function addXpFromMessage(message, data) {
  if (!message.guild || message.author.bot || message.content.startsWith('!')) return;

  const guildId = message.guild.id;
  const userId = message.author.id;
  const cfg = peek(data, guildId, 'xp');
  if (!cfg.enabled) return;
  if (cfg.noXpChannels.includes(message.channel.id)) return;
  // threads herdam a regra do canal pai
  if (message.channel.parentId && cfg.noXpChannels.includes(message.channel.parentId)) return;
  if (cfg.noXpRoles.length && message.member?.roles?.cache?.some((r) => cfg.noXpRoles.includes(r.id))) return;

  const userData = getUserData(data, guildId, userId);
  const now = Date.now();

  if (now - userData.lastXpAt < cfg.cooldownSec * 1000) return;

  userData.stats.messages += 1;
  const unlocked = grantAchievements(userData, ["first_message"]);

  const lo = Math.min(cfg.min, cfg.max);
  let gainedXp = lo + Math.floor(Math.random() * (Math.max(cfg.min, cfg.max) - lo + 1));
  // Buff da loja (lanterna / poção)
  if (hasActiveEffect(userData, "xpBoostUntil")) {
    const mult = Number(userData.effects.xpBoostMult) || 1.5;
    gainedXp = Math.max(1, Math.floor(gainedXp * mult));
  } else if (userData.effects?.xpBoostUntil) {
    // expirou: limpa
    delete userData.effects.xpBoostUntil;
    delete userData.effects.xpBoostMult;
  }
  const hh = getXpMultiplier(data, message.guild.id);
  if (hh > 1) gainedXp = Math.max(1, Math.floor(gainedXp * hh));
  userData.xp += gainedXp;
  userData.lastXpAt = now;
  trackQuest(data, message.guild.id, message.author.id, "messages", 1, false);

  const neededXp = getNeededXp(userData.level);
  if (userData.xp >= neededXp) {
    userData.xp -= neededXp;
    userData.level += 1;
    if (userData.level >= 5) unlocked.push(...grantAchievements(userData, ["level_5"]));
    if (userData.level >= 10) unlocked.push(...grantAchievements(userData, ["level_10"]));
    announceLevelUp(message, userData.level, cfg).catch(() => {});
    applyLevelRewards(message.member, userData.level, cfg).catch(() => {});
  }

  notifyAchievements(message, unlocked);
  // semana 4: grava só o user + debounce do estado (quests no mesmo data)
  saveUser(data, guildId, userId);
  saveDataSoon(data);
}

/** Mensagem de subir de nível (painel → Níveis). */
async function announceLevelUp(message, level, cfg) {
  if (cfg.levelUpMode === 'off') return;
  const vars = memberVars(message.member ?? message.author, { guild: message.guild, level });

  let payload;
  if (cfg.levelUpMessage?.trim()) {
    payload = { content: render(cfg.levelUpMessage, vars).slice(0, 2000), allowedMentions: { users: [message.author.id] } };
  } else {
    let loreLine = '';
    try {
      const { QUOTES } = require('./lore');
      const q = QUOTES[Math.floor(Math.random() * QUOTES.length)];
      loreLine = `\n*“${q.q}”* — ${q.t}`;
    } catch {
      /* ignore */
    }
    payload = {
      title: '🌟 Level up!',
      description: `${message.author} alcançou o **nível ${level}**!${loreLine}`,
      thumbnail: message.author.displayAvatarURL({ size: 128 }),
      color: 0xf1c40f
    };
  }

  if (cfg.levelUpMode === 'dm') {
    const { asThemedPayload } = require('./theme');
    return message.author.send(asThemedPayload(payload));
  }
  if (cfg.levelUpMode === 'channel' && cfg.levelUpChannelId) {
    const ch = await message.guild.channels.fetch(cfg.levelUpChannelId).catch(() => null);
    if (ch?.isTextBased()) {
      const { asThemedPayload } = require('./theme');
      return ch.send(asThemedPayload(payload));
    }
  }
  return message.channel.send(payload);
}

/** Cargos por nível. Com removeOldRewards fica só o maior alcançado. */
async function applyLevelRewards(member, level, cfg) {
  if (!member || !cfg.rewards?.length) return;
  const me = member.guild.members.me;
  const usable = (id) => {
    const r = member.guild.roles.cache.get(id);
    return r && !r.managed && (!me || r.position < me.roles.highest.position) ? r : null;
  };
  const earned = cfg.rewards.filter((r) => r.level <= level);
  if (!earned.length) return;
  const keep = cfg.removeOldRewards ? [earned[earned.length - 1]] : earned;
  const add = keep.map((r) => usable(r.roleId)).filter((r) => r && !member.roles.cache.has(r.id));
  if (add.length) await member.roles.add(add, `Nível ${level}`);
  if (cfg.removeOldRewards) {
    const drop = earned
      .slice(0, -1)
      .map((r) => usable(r.roleId))
      .filter((r) => r && member.roles.cache.has(r.id) && !keep.some((k) => k.roleId === r.id));
    if (drop.length) await member.roles.remove(drop, `Nível ${level}`);
  }
}

function handleXpCommand(message, data) {
  const command = message.content.trim().split(/\s+/)[0].toLowerCase();

  if (command === '!xp' || command === '!level') {
    showXp(message, data);
    return true;
  }

  if (command === '!rankxp') {
    showXpRank(message, data);
    return true;
  }

  return false;
}

function showXp(message, data) {
  const target = message.mentions.users.first() ?? message.author;
  const userData = getUserData(data, message.guild.id, target.id);
  const neededXp = getNeededXp(userData.level);
  const bar = progressBar(userData.xp, neededXp, 12);

  message.reply({
    title: '⭐ Experiência',
    description: `${target}`,
    thumbnail: target.displayAvatarURL({ size: 128 }),
    fields: [
      { name: 'Nível', value: `**${userData.level}**`, inline: true },
      { name: 'XP', value: `**${userData.xp}** / ${neededXp}`, inline: true },
      { name: 'Progresso', value: `\`${bar}\``, inline: false }
    ]
  });
}

function showXpRank(message, data) {
  const guildUsers = data.users[message.guild.id] ?? {};
  const ranking = Object.entries(guildUsers)
    .sort(([, a], [, b]) => {
      if (b.level !== a.level) return b.level - a.level;
      return b.xp - a.xp;
    })
    .slice(0, 10);

  if (ranking.length === 0) {
    message.reply({
      title: '🏆 Ranking de XP',
      description: 'Ainda não há ninguém no ranking.'
    });
    return;
  }

  const medals = ['🥇', '🥈', '🥉'];
  const lines = ranking.map(([userId, userData], index) => {
    const medal = medals[index] ?? `**${index + 1}.**`;
    return `${medal} <@${userId}> — nv **${userData.level}** · ${userData.xp} XP`;
  });

  message.reply({
    title: '🏆 Ranking de XP',
    description: lines.join('\n')
  });
}

function getNeededXp(level) {
  return 100 + (level - 1) * 50;
}

module.exports = {
  addXpFromMessage,
  getNeededXp,
  handleXpCommand
};
