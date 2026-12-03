/**
 * Canais por servidor (boas-vindas, despedida, Pokémon, padaria).
 *
 * Ordem de decisão, por servidor:
 *   1. !config <tipo> #canal   → guildConfigs[guild].<campo> = id
 *   2. !config <tipo> off      → guildConfigs[guild].<campo> = false (desligado, ignora o .env)
 *   3. sem config              → canal do .env, MAS só se esse canal for deste servidor
 *
 * O passo 3 mantém o comportamento antigo (1 servidor só, tudo no .env) e evita que,
 * com a bot em vários servidores, um servidor aponte pra um canal de outro.
 */

const KINDS = {
  welcome: { field: 'welcomeChannelId', env: 'WELCOME_CHANNEL_ID', label: 'boas-vindas' },
  goodbye: { field: 'goodbyeChannelId', env: 'GOODBYE_CHANNEL_ID', label: 'despedidas' },
  pokemon: { field: 'pokemonChannelId', env: 'POKEMON_CHANNEL_ID', label: 'Pokémon' },
  bakery: { field: 'bakeryChannelId', env: 'BAKERY_CHANNEL_ID', label: 'padaria' }
};

/** referência ao objeto `data` carregado no index.js */
let dataRef = null;
function bindData(data) {
  dataRef = data;
}

function envId(kind) {
  const v = (process.env[KINDS[kind].env] || '').trim();
  return /^\d{17,20}$/.test(v) ? v : null;
}

/**
 * @param {import('discord.js').Guild | null | undefined} guild
 * @param {'welcome'|'goodbye'|'pokemon'|'bakery'} kind
 * @returns {string|null} id do canal ou null (desligado / não configurado)
 */
function channelId(guild, kind) {
  if (!guild || !KINDS[kind]) return null;
  const cfg = dataRef?.guildConfigs?.[guild.id];
  const v = cfg?.[KINDS[kind].field];
  if (v === false) return null;
  if (typeof v === 'string' && v) return v;
  const fromEnv = envId(kind);
  if (fromEnv && guild.channels?.cache?.has(fromEnv)) return fromEnv;
  return null;
}

/** mensagem ou interação está no canal certo? */
function isIn(ctx, kind) {
  const id = channelId(ctx?.guild, kind);
  if (!id) return false;
  return (ctx.channelId ?? ctx.channel?.id) === id;
}

/** "<#id>" ou null */
function mention(guild, kind) {
  const id = channelId(guild, kind);
  return id ? `<#${id}>` : null;
}

/** dica de configuração quando o canal não existe neste servidor */
function setupHint(kind) {
  const cmd = kind === 'bakery' ? 'padaria' : kind === 'welcome' ? 'welcome' : kind === 'goodbye' ? 'goodbye' : 'pokemon';
  return `Staff: \`!config ${cmd} #canal\``;
}

/** origem da configuração (pro painel !config) */
function describe(guild, kind) {
  const cfg = dataRef?.guildConfigs?.[guild?.id];
  const v = cfg?.[KINDS[kind].field];
  if (v === false) return '❌ desligado';
  const id = channelId(guild, kind);
  if (!id) return '*não definido*';
  return typeof v === 'string' && v ? `<#${id}>` : `<#${id}> *(do .env)*`;
}

module.exports = { KINDS, bindData, channelId, isIn, mention, setupHint, describe };
