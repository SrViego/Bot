/**
 * API interna pro Painel Hallownest (configurar servidores com a bot ligada).
 *
 *   PANEL_API_TOKEN  senha compartilhada (o painel gera e grava no .env) — sem ela a API nem liga
 *   PANEL_API_PORT   porta (padrão 7790)
 *   PANEL_API_HOST   127.0.0.1 (no Docker o compose usa 0.0.0.0 e publica só em 127.0.0.1 do host)
 *
 * Tudo o que muda passa por guild-settings.applyPatch (validação) e é gravado na hora.
 */

const http = require('node:http');
const crypto = require('node:crypto');
const { ChannelType, PermissionsBitField } = require('discord.js');
const { saveData } = require('./database');
const gs = require('./guild-settings');
const gate = require('./command-gate');
const guildChannels = require('./guild-channels');
const { sendWelcome, sendGoodbye } = require('./welcome');
const { PREFIX } = require('../commands/registry');
const { announceLive } = require('./live-announce');
const reactionRoles = require('./reaction-roles');
const giveaways = require('./giveaways');

const MAX_BODY = 256 * 1024;

function tokenOk(req, token) {
  const got = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(got);
  const b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('corpo grande demais'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

const CH_KIND = {
  [ChannelType.GuildText]: 'text',
  [ChannelType.GuildAnnouncement]: 'announce',
  [ChannelType.GuildVoice]: 'voice',
  [ChannelType.GuildStageVoice]: 'voice',
  [ChannelType.GuildCategory]: 'category',
  [ChannelType.GuildForum]: 'forum'
};

/** Só os campos que o painel edita (SPEC), já com padrões. */
function publicSettings(data, guildId) {
  const cfg = gs.settingsFor(data, guildId);
  const out = {};
  for (const path of Object.keys(gs.SPEC)) {
    const [a] = path.split('.');
    if (!(a in out)) out[a] = structuredClone(cfg[a] ?? null);
  }
  return out;
}

function guildSummary(g) {
  return {
    id: g.id,
    name: g.name,
    icon: g.iconURL({ size: 64, extension: 'png' }),
    members: g.memberCount
  };
}

function guildDetail(client, data, g) {
  const me = g.members.me;
  const top = me?.roles.highest.position ?? 0;
  const perm = (f) => Boolean(me?.permissions.has(f));
  const channels = [...g.channels.cache.values()]
    .filter((c) => CH_KIND[c.type])
    .map((c) => ({
      id: c.id,
      name: c.name,
      type: CH_KIND[c.type],
      parentId: c.parentId || null,
      position: c.rawPosition ?? c.position ?? 0,
      canSend: c.isTextBased?.() ? Boolean(c.permissionsFor(me)?.has(PermissionsBitField.Flags.SendMessages)) : null
    }));
  const roles = [...g.roles.cache.values()]
    .filter((r) => r.id !== g.id)
    .sort((a, b) => b.position - a.position)
    .map((r) => ({
      id: r.id,
      name: r.name,
      color: r.color ? `#${r.color.toString(16).padStart(6, '0')}` : null,
      managed: r.managed,
      assignable: !r.managed && r.position < top
    }));
  const env = {};
  for (const kind of Object.keys(guildChannels.KINDS)) {
    const v = (process.env[guildChannels.KINDS[kind].env] || '').trim();
    env[kind] = v && g.channels.cache.has(v) ? v : null;
  }
  return {
    guild: guildSummary(g),
    bot: {
      tag: client.user.tag,
      avatar: client.user.displayAvatarURL({ size: 64, extension: 'png' }),
      perms: {
        manageRoles: perm(PermissionsBitField.Flags.ManageRoles),
        manageMessages: perm(PermissionsBitField.Flags.ManageMessages),
        moderate: perm(PermissionsBitField.Flags.ModerateMembers),
        viewAudit: perm(PermissionsBitField.Flags.ViewAuditLog),
        admin: perm(PermissionsBitField.Flags.Administrator)
      }
    },
    channels,
    roles,
    envChannels: env,
    prefix: PREFIX,
    commands: gate.catalog(),
    locked: [...gate.LOCKED],
    defaults: gs.DEFAULTS,
    settings: publicSettings(data, g.id),
    reactionRoles: gs.settingsFor(data, g.id).reactionRoles,
    giveaways: giveaways.summary(data, g.id),
    emojis: [...g.emojis.cache.values()].map((e) => ({ id: e.id, name: e.name, animated: e.animated, url: e.imageURL({ size: 32 }) }))
  };
}

/** Teste: manda a mensagem configurada usando a própria bot como "membro". */
async function runTest(g, data, kind) {
  const me = g.members.me;
  const cfg = gs.settingsFor(data, g.id);
  const textChannel = async (id) => {
    const ch = id ? await g.channels.fetch(id).catch(() => null) : g.systemChannel;
    if (!ch?.isTextBased()) throw new Error('canal não encontrado ou sem acesso');
    return ch;
  };
  if (kind === 'welcome') {
    const ch = await textChannel(guildChannels.channelId(g, 'welcome'));
    await sendWelcome(ch, me, cfg.welcome);
    return `enviado em #${ch.name}`;
  }
  if (kind === 'goodbye') {
    const ch = await textChannel(guildChannels.channelId(g, 'goodbye'));
    await sendGoodbye(ch, me, cfg.goodbye);
    return `enviado em #${ch.name}`;
  }
  if (kind === 'logs') {
    const ch = await textChannel(cfg.logs.channelId);
    await ch.send({ content: '🧪 Teste do painel: os registros vão aparecer aqui.' });
    return `enviado em #${ch.name}`;
  }
  if (kind === 'live') {
    const res = await announceLive(g.client, data, {
      login: 'srviego',
      name: 'Canal de teste',
      title: '🧪 Teste do painel — é assim que o aviso de live aparece',
      game: 'Hollow Knight'
    }, { onlyGuild: g.id });
    const r = res[0];
    if (!r?.ok) throw new Error(r?.error || 'não enviado');
    return `enviado em #${r.channel}`;
  }
  if (kind === 'dm') {
    // DM de boas-vindas não tem como testar em si mesma; devolve a prévia
    return gs.render(cfg.welcome.dmText, gs.memberVars(me));
  }
  throw new Error('teste desconhecido');
}

function start(client, data) {
  const token = (process.env.PANEL_API_TOKEN || '').trim();
  if (token.length < 32) {
    console.log('[panel-api] desligada (sem PANEL_API_TOKEN — o painel cria um)');
    return null;
  }
  const port = Number(process.env.PANEL_API_PORT || 7790);
  const host = process.env.PANEL_API_HOST || '127.0.0.1';

  const server = http.createServer(async (req, res) => {
    if (!tokenOk(req, token)) return send(res, 401, { error: 'não autorizado' });
    const url = new URL(req.url, 'http://x');
    const parts = url.pathname.split('/').filter(Boolean);
    try {
      if (req.method === 'GET' && url.pathname === '/status') {
        return send(res, 200, {
          ready: client.isReady(),
          tag: client.user?.tag ?? null,
          avatar: client.user?.displayAvatarURL({ size: 64, extension: 'png' }) ?? null,
          guilds: client.guilds.cache.size,
          ping: client.ws.ping,
          uptime: client.uptime
        });
      }
      if (!client.isReady()) return send(res, 503, { error: 'a bot ainda está conectando' });

      if (req.method === 'GET' && url.pathname === '/guilds') {
        return send(res, 200, [...client.guilds.cache.values()].map(guildSummary).sort((a, b) => a.name.localeCompare(b.name)));
      }

      // o painel detectou que a live começou → avisa em todos os servidores com o aviso ligado
      if (req.method === 'POST' && url.pathname === '/announce-live') {
        const body = await readJson(req);
        const s = body.stream || {};
        if (!/^[a-z0-9_]{2,25}$/i.test(String(s.login || ''))) throw new Error('stream inválida');
        const results = await announceLive(client, data, {
          login: String(s.login),
          name: String(s.name || s.login).slice(0, 60),
          title: String(s.title || '').slice(0, 256),
          game: String(s.game || '').slice(0, 100),
          thumbnail: /^https:\/\/static-cdn\.jtvnw\.net\//.test(s.thumbnail || '') ? s.thumbnail : undefined
        });
        console.log(`[panel-api] live: avisado em ${results.filter((r) => r.ok).length}/${results.length} servidor(es)`);
        return send(res, 200, { ok: true, results });
      }

      if (parts[0] === 'guilds' && parts[1]) {
        const g = client.guilds.cache.get(parts[1]);
        if (!g) return send(res, 404, { error: 'a bot não está nesse servidor' });

        if (req.method === 'GET' && parts.length === 2) {
          return send(res, 200, guildDetail(client, data, g));
        }
        if (req.method === 'POST' && parts[2] === 'settings') {
          const body = await readJson(req);
          const patch = body.patch || {};
          const custom = patch['commands.custom'] ?? patch.commands?.custom;
          if (Array.isArray(custom)) {
            const builtin = gate.builtinWords();
            for (const c of custom) {
              for (const n of [c?.name, ...(c?.aliases || [])]) {
                const w = String(n || '').toLowerCase().replace(/^!/, '');
                if (builtin.has(w)) throw new Error(`"!${w}" já é um comando da bot — escolha outro nome`);
              }
            }
          }
          const { changed } = gs.applyPatch(data, g.id, patch);
          saveData(data);
          console.log(`[panel-api] ${g.name}: ${changed.length} ajuste(s) salvos`);
          return send(res, 200, { ok: true, changed, settings: publicSettings(data, g.id) });
        }
        if (req.method === 'POST' && parts[2] === 'reaction-roles') {
          const body = await readJson(req);
          if (body.action === 'publish') {
            const panel = await reactionRoles.publish(g, data, body.panel || {});
            console.log(`[panel-api] ${g.name}: cargos por reação publicados (${panel.pairs.length} pares)`);
          } else if (body.action === 'delete') {
            await reactionRoles.remove(g, data, String(body.id || ''));
          } else throw new Error('ação inválida');
          return send(res, 200, { ok: true, reactionRoles: gs.settingsFor(data, g.id).reactionRoles });
        }
        if (req.method === 'POST' && parts[2] === 'giveaways') {
          const body = await readJson(req);
          let result = null;
          if (body.action === 'create') {
            const ms = giveaways.parseDuration(body.duration);
            if (!ms) throw new Error('duração inválida (ex.: 30m, 2h, 1d, 1h30m)');
            result = await giveaways.create(g, data, { channelId: String(body.channelId || ''), prize: body.prize, durationMs: ms, winners: body.winners });
          } else if (body.action === 'end') result = await giveaways.end(g, data, body.id);
          else if (body.action === 'reroll') result = await giveaways.reroll(g, data, body.id);
          else throw new Error('ação inválida');
          return send(res, 200, { ok: true, result, giveaways: giveaways.summary(data, g.id) });
        }
        if (req.method === 'POST' && parts[2] === 'test') {
          const body = await readJson(req);
          const msg = await runTest(g, data, String(body.kind || ''));
          return send(res, 200, { ok: true, message: msg });
        }
      }
      return send(res, 404, { error: 'rota desconhecida' });
    } catch (err) {
      return send(res, 400, { error: err.message });
    }
  });
  server.on('error', (err) => console.error(`[panel-api] ${err.message}`));
  server.listen(port, host, () => console.log(`[panel-api] ouvindo em ${host}:${port}`));
  return server;
}

module.exports = { start, publicSettings };
