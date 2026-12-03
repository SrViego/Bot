const { botName } = require('./bot-name');
const { pickRandom, theme, buildPayload } = require('./theme');
const { render, memberVars, hexToInt } = require('./guild-settings');

function resolveGif(envKey, fallbackList) {
  const fromEnv = process.env[envKey]?.trim();
  if (fromEnv) return fromEnv;
  return pickRandom(fallbackList);
}

/**
 * Mensagem montada no painel (Boas-vindas / Saída → "mensagem própria").
 * @param {'welcome'|'goodbye'} kind
 */
function customPayload(kind, member, s) {
  const vars = memberVars(member);
  const content = render(s.content, vars).slice(0, 2000);
  const title = render(s.title, vars).slice(0, 256);
  const description = render(s.description, vars).slice(0, 4096);
  const payload = { allowedMentions: { users: vars.userId ? [vars.userId] : [], roles: [], parse: [] } };
  if (content.trim()) payload.content = content;
  if (title.trim() || description.trim() || s.image) {
    payload.embeds = [
      buildPayload({
        title: title || undefined,
        description: description || null,
        color: hexToInt(s.color, kind === 'welcome' ? theme.color : 0x95a5a6),
        thumbnail: s.showAvatar ? vars.avatar || undefined : undefined,
        image: render(s.image, vars) || undefined,
        footer: { text: `${theme.footer} · ${kind === 'welcome' ? 'boas-vindas' : 'despedida'}` }
      }).embeds[0]
    ];
  }
  if (!payload.content && !payload.embeds) payload.content = vars.mention || '👋';
  return payload;
}

/** DM de boas-vindas (se ligada no painel). Falha calada se a pessoa fechou as DMs. */
async function sendWelcomeDm(member, s) {
  if (!s?.dmEnabled || !s.dmText?.trim()) return;
  const text = render(s.dmText, memberVars(member)).slice(0, 2000);
  await member.send({ content: text, allowedMentions: { parse: [] } }).catch(() => {});
}

/**
 * Boas-vindas: marca a pessoa + embed + GIF
 * @param {object} [s] seção `welcome` das configurações do servidor
 */
async function sendWelcome(channel, member, s) {
  if (s?.custom) return channel.send(customPayload('welcome', member, s));
  const guild = member.guild;
  const user = member.user;
  const memberCount = guild.memberCount;
  const gif = resolveGif('WELCOME_GIF_URL', theme.welcomeGifs);

  const payload = buildPayload({
    mentionUserId: user.id,
    content: `✨ ${member} chegou em **${guild.name}**!`,
    title: '🌿 Bem-vindo(a) ao hall!',
    description: [
      `Olá, ${member}! 🍃`,
      '',
      'Fique à vontade, leia as regras e aproveite o hall.',
      '',
      `**Primeiro passo com a ${botName()}:**`,
      '`!inicio` ou `/inicio` — trilho da 1ª semana (daily, padaria, Pokémon…)',
      '`!ajuda` — guia completo de comandos'
    ].join('\n'),
    thumbnail: user.displayAvatarURL({ size: 256, extension: 'png' }),
    image: gif,
    fields: [
      { name: '👤 Membro', value: `${user.tag}`, inline: true },
      { name: '📊 Contagem', value: `Você é o **#${memberCount}**`, inline: true },
      { name: '📅 Conta criada', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:R>`, inline: true },
      {
        name: '🌿 Começar',
        value: '`!inicio` · `/inicio` · `!daily` · `!ajuda`',
        inline: false
      }
    ],
    author: {
      name: guild.name,
      iconURL: guild.iconURL({ size: 64 }) ?? undefined
    },
    color: theme.color,
    footer: { text: `${theme.footer} · boas-vindas` }
  });

  return channel.send(payload);
}

/**
 * Despedida: marca (se possível) + embed + GIF
 */
async function sendGoodbye(channel, member, s) {
  if (s?.custom) return channel.send(customPayload('goodbye', member, s));
  const guild = member.guild;
  const user = member.user;
  const gif = resolveGif('GOODBYE_GIF_URL', theme.goodbyeGifs);
  // member pode ser partial; tag/avatar ainda costumam existir
  const tag = user?.tag ?? 'Usuário';
  const avatar = user?.displayAvatarURL?.({ size: 256, extension: 'png' });

  const payload = buildPayload({
    mentionUserId: user?.id,
    content: user?.id ? `💨 ${member} partiu...` : '💨 Alguém saiu do servidor...',
    title: '🍂 Até logo!',
    description: [
      `**${tag}** saiu de **${guild.name}**.`,
      '',
      'As portas do hall ficam abertas se quiser voltar. 🕯️'
    ].join('\n'),
    thumbnail: avatar,
    image: gif,
    fields: [
      { name: '👥 Membros agora', value: String(guild.memberCount), inline: true },
      {
        name: '⏱️ Esteve aqui',
        value: member.joinedTimestamp
          ? `desde <t:${Math.floor(member.joinedTimestamp / 1000)}:R>`
          : '—',
        inline: true
      }
    ],
    author: {
      name: guild.name,
      iconURL: guild.iconURL({ size: 64 }) ?? undefined
    },
    color: 0x95a5a6,
    footer: { text: `${theme.footer} · despedida` }
  });

  return channel.send(payload);
}

module.exports = {
  sendWelcome,
  sendGoodbye,
  sendWelcomeDm,
  customPayload
};
