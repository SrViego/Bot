/**
 * Configurações por servidor editáveis pelo painel (estilo dashboard).
 *
 * Tudo fica em data.guildConfigs[guildId] (gravado como JSON no SQLite),
 * ao lado dos campos antigos do !config. Este módulo:
 *   - define os padrões das seções novas (welcome, goodbye, xp, commands, logs, automod, punish)
 *   - valida um "patch" vindo do painel (nada entra sem passar por aqui)
 *   - renderiza textos com variáveis ({user}, {server}, {level}…)
 */

const { getGuildData } = require('./database');

const DEFAULTS = {
  welcome: {
    custom: false,
    content: '{user}',
    title: '🌿 Bem-vindo(a), {user.name}!',
    description: 'Fique à vontade em **{server}**. Você é o membro **#{members}**.',
    color: '#e7644d',
    image: '',
    showAvatar: true,
    dmEnabled: false,
    dmText: 'Oi {user.name}! Que bom ter você em **{server}**.'
  },
  goodbye: {
    custom: false,
    content: '',
    title: '🍂 Até logo!',
    description: '**{user.tag}** saiu de **{server}**. Agora somos {members}.',
    color: '#95a5a6',
    image: '',
    showAvatar: true
  },
  autoRoleIds: [],
  xp: {
    enabled: true,
    min: 8,
    max: 15,
    cooldownSec: 60,
    noXpChannels: [],
    noXpRoles: [],
    levelUpMode: 'same', // same | channel | dm | off
    levelUpChannelId: null,
    levelUpMessage: '',
    rewards: [], // [{ level, roleId }]
    removeOldRewards: false
  },
  commands: {
    disabled: [],
    ignoredChannels: [],
    custom: [] // [{ name, aliases, response, embed, title, color, deleteTrigger }]
  },
  logs: {
    channelId: null,
    messageDelete: true,
    messageEdit: true,
    memberJoin: true,
    memberLeave: true,
    bans: true,
    nicknames: true,
    roles: true,
    voice: false
  },
  automod: {
    enabled: false,
    invites: true,
    links: false,
    allowedDomains: ['youtube.com', 'youtu.be', 'twitch.tv', 'tenor.com', 'giphy.com'],
    maxMentions: 0,
    badWords: [],
    exemptRoles: [],
    exemptChannels: [],
    warnUser: true,
    timeoutMin: 0
  },
  liveAnnounce: {
    enabled: false,
    channelId: null,
    roleId: null,
    message: '{role} 🔴 **{canal}** está ao vivo! {jogo}\n{link}'
  },
  reactionRoles: [], // [{ id, channelId, messageId, title, text, color, pairs: [{ emoji, roleId }] }]
  punish: {
    dm: false,
    dmText: 'Você recebeu **{action}** em **{server}**.\nMotivo: {reason}'
  }
};

const SNOWFLAKE = /^\d{17,20}$/;
const HEX = /^#[0-9a-f]{6}$/i;
const CMD_NAME = /^[a-z0-9à-ú_-]{1,32}$/i;

/* ─────────────────────────── tipos ─────────────────────────── */

const T = {
  bool: () => (v) => {
    if (typeof v !== 'boolean') throw new Error('esperava sim/não');
    return v;
  },
  int: (min, max) => (v) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) throw new Error(`número entre ${min} e ${max}`);
    return n;
  },
  str: (max) => (v) => {
    if (typeof v !== 'string') throw new Error('esperava texto');
    if (v.length > max) throw new Error(`máximo ${max} caracteres`);
    return v;
  },
  color: () => (v) => {
    if (typeof v !== 'string' || !HEX.test(v)) throw new Error('cor inválida (#rrggbb)');
    return v.toLowerCase();
  },
  url: () => (v) => {
    if (v === '' || v == null) return '';
    if (typeof v !== 'string' || v.length > 500 || !/^https?:\/\/\S+$/i.test(v)) throw new Error('link inválido');
    return v;
  },
  enum: (...opts) => (v) => {
    if (!opts.includes(v)) throw new Error(`opção inválida (${opts.join('/')})`);
    return v;
  },
  /** id | null (padrão) | false (desligado, se allowOff) */
  id: ({ allowOff = false } = {}) => (v) => {
    if (v === null || v === '') return null;
    if (v === false && allowOff) return false;
    if (typeof v === 'string' && SNOWFLAKE.test(v)) return v;
    throw new Error('ID inválido');
  },
  ids: (max) => (v) => {
    if (!Array.isArray(v)) throw new Error('esperava lista');
    if (v.length > max) throw new Error(`máximo ${max} itens`);
    for (const x of v) if (typeof x !== 'string' || !SNOWFLAKE.test(x)) throw new Error('ID inválido na lista');
    return [...new Set(v)];
  },
  words: (max, itemMax) => (v) => {
    if (!Array.isArray(v)) throw new Error('esperava lista');
    const out = [...new Set(v.map((x) => String(x).trim().toLowerCase()).filter(Boolean))];
    if (out.length > max) throw new Error(`máximo ${max} itens`);
    if (out.some((x) => x.length > itemMax)) throw new Error(`cada item: máximo ${itemMax} caracteres`);
    return out;
  }
};

const rewardsType = (v) => {
  if (!Array.isArray(v)) throw new Error('esperava lista');
  if (v.length > 50) throw new Error('máximo 50 recompensas');
  const out = v.map((r) => ({ level: T.int(1, 1000)(r?.level), roleId: T.id()(r?.roleId) }));
  if (out.some((r) => !r.roleId)) throw new Error('recompensa sem cargo');
  return out.sort((a, b) => a.level - b.level);
};

const customCmdsType = (v) => {
  if (!Array.isArray(v)) throw new Error('esperava lista');
  if (v.length > 100) throw new Error('máximo 100 comandos');
  const seen = new Set();
  return v.map((c, i) => {
    const where = `comando #${i + 1}`;
    const name = String(c?.name || '').trim().toLowerCase().replace(/^!/, '');
    if (!CMD_NAME.test(name)) throw new Error(`${where}: nome inválido (letras, números, - e _)`);
    const aliases = T.words(10, 32)(c.aliases || []).map((a) => a.replace(/^!/, ''));
    for (const n of [name, ...aliases]) {
      if (!CMD_NAME.test(n)) throw new Error(`${where}: apelido inválido "${n}"`);
      if (seen.has(n)) throw new Error(`"!${n}" repetido`);
      seen.add(n);
    }
    const response = T.str(2000)(String(c.response || ''));
    if (!response.trim()) throw new Error(`!${name}: resposta vazia`);
    return {
      name,
      aliases,
      response,
      embed: Boolean(c.embed),
      title: T.str(256)(String(c.title || '')),
      color: c.color ? T.color()(c.color) : '',
      deleteTrigger: Boolean(c.deleteTrigger)
    };
  });
};

/** Caminho → validador. Só estes campos podem ser mudados pelo painel. */
const SPEC = {
  // canais/opções antigos (mesmos do !config)
  welcomeEnabled: T.bool(),
  goodbyeEnabled: T.bool(),
  welcomeChannelId: T.id({ allowOff: true }),
  goodbyeChannelId: T.id({ allowOff: true }),
  pokemonChannelId: T.id({ allowOff: true }),
  bakeryChannelId: T.id({ allowOff: true }),
  logChannelId: T.id(),
  rankingChannelId: T.id(),
  ticketEnabled: T.bool(),
  ticketCategoryId: T.id(),
  ticketStaffRoleId: T.id(),
  starboardChannelId: T.id(),
  starboardEmoji: T.str(64),
  starboardMin: T.int(1, 50),
  autoRoleIds: T.ids(10),

  'welcome.custom': T.bool(),
  'welcome.content': T.str(1000),
  'welcome.title': T.str(256),
  'welcome.description': T.str(4000),
  'welcome.color': T.color(),
  'welcome.image': T.url(),
  'welcome.showAvatar': T.bool(),
  'welcome.dmEnabled': T.bool(),
  'welcome.dmText': T.str(2000),

  'goodbye.custom': T.bool(),
  'goodbye.content': T.str(1000),
  'goodbye.title': T.str(256),
  'goodbye.description': T.str(4000),
  'goodbye.color': T.color(),
  'goodbye.image': T.url(),
  'goodbye.showAvatar': T.bool(),

  'xp.enabled': T.bool(),
  'xp.min': T.int(0, 500),
  'xp.max': T.int(0, 500),
  'xp.cooldownSec': T.int(0, 3600),
  'xp.noXpChannels': T.ids(100),
  'xp.noXpRoles': T.ids(50),
  'xp.levelUpMode': T.enum('same', 'channel', 'dm', 'off'),
  'xp.levelUpChannelId': T.id(),
  'xp.levelUpMessage': T.str(1000),
  'xp.rewards': rewardsType,
  'xp.removeOldRewards': T.bool(),

  'commands.disabled': T.words(300, 40),
  'commands.ignoredChannels': T.ids(100),
  'commands.custom': customCmdsType,

  'logs.channelId': T.id(),
  'logs.messageDelete': T.bool(),
  'logs.messageEdit': T.bool(),
  'logs.memberJoin': T.bool(),
  'logs.memberLeave': T.bool(),
  'logs.bans': T.bool(),
  'logs.nicknames': T.bool(),
  'logs.roles': T.bool(),
  'logs.voice': T.bool(),

  'automod.enabled': T.bool(),
  'automod.invites': T.bool(),
  'automod.links': T.bool(),
  'automod.allowedDomains': T.words(100, 100),
  'automod.maxMentions': T.int(0, 50),
  'automod.badWords': T.words(300, 60),
  'automod.exemptRoles': T.ids(50),
  'automod.exemptChannels': T.ids(100),
  'automod.warnUser': T.bool(),
  'automod.timeoutMin': T.int(0, 1440),

  'liveAnnounce.enabled': T.bool(),
  'liveAnnounce.channelId': T.id(),
  'liveAnnounce.roleId': T.id(),
  'liveAnnounce.message': T.str(1500),

  'punish.dm': T.bool(),
  'punish.dmText': T.str(1500)
};

const LABELS = {
  welcomeChannelId: 'canal de boas-vindas',
  goodbyeChannelId: 'canal de despedidas',
  'xp.min': 'XP mínimo',
  'xp.max': 'XP máximo'
};

/* ─────────────────────────── leitura ─────────────────────────── */

const clone = (v) => structuredClone(v);

/** Config completa do servidor, com padrões preenchidos (cria se faltar). */
function settingsFor(data, guildId) {
  const cfg = getGuildData(data, guildId).config;
  for (const [k, def] of Object.entries(DEFAULTS)) {
    if (Array.isArray(def)) {
      if (!Array.isArray(cfg[k])) cfg[k] = clone(def);
    } else if (def && typeof def === 'object') {
      cfg[k] = { ...clone(def), ...(cfg[k] && typeof cfg[k] === 'object' ? cfg[k] : {}) };
    }
  }
  // migra o cargo automático antigo (1 só) pra lista
  if (cfg.autoRoleId && !cfg.autoRoleIds.includes(cfg.autoRoleId)) cfg.autoRoleIds.unshift(cfg.autoRoleId);
  return cfg;
}

/** Leitura sem efeitos colaterais (pra caminhos quentes: cada mensagem). */
function peek(data, guildId, section) {
  const cfg = data?.guildConfigs?.[guildId];
  const def = DEFAULTS[section];
  const v = cfg?.[section];
  if (Array.isArray(def)) return Array.isArray(v) ? v : def;
  return v && typeof v === 'object' ? { ...def, ...v } : def;
}

/* ─────────────────────────── escrita ─────────────────────────── */

/**
 * Aplica um patch { "xp.min": 5, welcome: {...} } validado.
 * Aceita tanto chaves com ponto quanto objetos aninhados.
 * @returns {{ changed: string[] }}
 */
function applyPatch(data, guildId, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('patch inválido');
  const flat = {};
  for (const [k, v] of Object.entries(patch)) {
    if (DEFAULTS[k] && !Array.isArray(DEFAULTS[k]) && v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [k2, v2] of Object.entries(v)) flat[`${k}.${k2}`] = v2;
    } else flat[k] = v;
  }

  const errors = [];
  const clean = {};
  for (const [path, v] of Object.entries(flat)) {
    const check = SPEC[path];
    if (!check) {
      errors.push(`campo desconhecido: ${path}`);
      continue;
    }
    try {
      clean[path] = check(v);
    } catch (err) {
      errors.push(`${LABELS[path] || path}: ${err.message}`);
    }
  }

  const cfg = settingsFor(data, guildId);
  const min = clean['xp.min'] ?? cfg.xp.min;
  const max = clean['xp.max'] ?? cfg.xp.max;
  if (min > max) errors.push('XP mínimo maior que o máximo');
  if (errors.length) throw new Error(errors.join(' · '));

  for (const [path, v] of Object.entries(clean)) {
    const [a, b] = path.split('.');
    if (b) cfg[a][b] = v;
    else cfg[a] = v;
  }
  if ('autoRoleIds' in clean) cfg.autoRoleId = clean.autoRoleIds[0] || null;
  return { changed: Object.keys(clean) };
}

/* ─────────────────────────── textos ─────────────────────────── */

/**
 * Variáveis: {user} {user.name} {user.tag} {user.id} {user.avatar}
 *            {server} {server.id} {members} {level} {action} {reason}
 * (aliases em pt: {membro} {nome} {servidor} {membros} {nivel} {acao} {motivo})
 */
function render(text, vars = {}) {
  if (!text) return '';
  const map = {
    user: vars.mention,
    membro: vars.mention,
    'user.name': vars.name,
    nome: vars.name,
    'user.tag': vars.tag,
    'user.id': vars.userId,
    'user.avatar': vars.avatar,
    server: vars.server,
    servidor: vars.server,
    'server.id': vars.serverId,
    members: vars.members,
    membros: vars.members,
    level: vars.level,
    nivel: vars.level,
    action: vars.action,
    acao: vars.action,
    reason: vars.reason,
    motivo: vars.reason
  };
  return String(text).replace(/\{([a-z.]+)\}/gi, (m, k) => {
    const v = map[k.toLowerCase()];
    return v === undefined || v === null ? m : String(v);
  });
}

/** Variáveis a partir de um GuildMember (ou user + guild). */
function memberVars(member, extra = {}) {
  const user = member?.user ?? member;
  const guild = member?.guild ?? extra.guild;
  return {
    mention: user?.id ? `<@${user.id}>` : '',
    name: member?.displayName || user?.globalName || user?.username || 'alguém',
    tag: user?.tag || user?.username || 'alguém',
    userId: user?.id || '',
    avatar: user?.displayAvatarURL?.({ size: 256, extension: 'png' }) || '',
    server: guild?.name || '',
    serverId: guild?.id || '',
    members: guild?.memberCount ?? '',
    ...extra
  };
}

const hexToInt = (hex, fallback) => (HEX.test(hex || '') ? parseInt(hex.slice(1), 16) : fallback);

module.exports = {
  DEFAULTS,
  SPEC,
  settingsFor,
  peek,
  applyPatch,
  render,
  memberVars,
  hexToInt
};
