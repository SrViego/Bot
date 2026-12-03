/**
 * Aviso de live da Twitch no Discord (painel → Hornet → Servidores → Live na Twitch).
 * Quem detecta a live é o Painel; ele chama a API interna (/announce-live).
 */

const { createEmbed } = require('./theme');
const { settingsFor } = require('./guild-settings');

/**
 * @param {{ login: string, name?: string, title?: string, game?: string, url?: string, thumbnail?: string }} stream
 */
function buildPayload(cfg, stream) {
  const url = stream.url || `https://twitch.tv/${stream.login}`;
  const name = stream.name || stream.login;
  const role = cfg.roleId ? `<@&${cfg.roleId}>` : '';
  const content = String(cfg.message || '')
    .replace(/\{role\}|\{cargo\}/gi, role)
    .replace(/\{canal\}|\{channel\}/gi, name)
    .replace(/\{titulo\}|\{title\}/gi, stream.title || '')
    .replace(/\{jogo\}|\{game\}/gi, stream.game || '')
    .replace(/\{link\}|\{url\}/gi, url)
    .trim()
    .slice(0, 2000);
  const embed = createEmbed(null, {
    title: (stream.title || `${name} está ao vivo`).slice(0, 256),
    url,
    author: { name: `🔴 ${name} está ao vivo na Twitch`, url },
    color: 0x9146ff,
    fields: stream.game ? [{ name: 'Jogando', value: stream.game, inline: true }] : [],
    image: stream.thumbnail
      ? `${stream.thumbnail.replace('{width}', '1280').replace('{height}', '720')}?t=${Date.now()}`
      : undefined,
    footer: { text: 'Hallownest · live' }
  });
  return {
    content: content || undefined,
    embeds: [embed],
    allowedMentions: { roles: cfg.roleId ? [cfg.roleId] : [], users: [], parse: [] }
  };
}

/** Manda em todos os servidores com o aviso ligado. Devolve [{ guild, ok, error? }]. */
async function announceLive(client, data, stream, { onlyGuild } = {}) {
  const out = [];
  for (const g of client.guilds.cache.values()) {
    if (onlyGuild && g.id !== onlyGuild) continue;
    const cfg = settingsFor(data, g.id).liveAnnounce;
    if (!onlyGuild && (!cfg.enabled || !cfg.channelId)) continue;
    if (!cfg.channelId) {
      out.push({ guild: g.name, ok: false, error: 'escolha um canal' });
      continue;
    }
    try {
      const ch = await g.channels.fetch(cfg.channelId).catch(() => null);
      if (!ch?.isTextBased()) throw new Error('canal não encontrado ou sem acesso');
      await ch.send(buildPayload(cfg, stream));
      out.push({ guild: g.name, ok: true, channel: ch.name });
    } catch (err) {
      out.push({ guild: g.name, ok: false, error: err.message });
    }
  }
  return out;
}

module.exports = { buildPayload, announceLive };
