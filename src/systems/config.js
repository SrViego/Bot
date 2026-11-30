const { ChannelType, PermissionsBitField } = require('discord.js');
const { getGuildData, saveData } = require('./database');
const guildChannels = require('./guild-channels');

function handleConfigCommand(message, data) {
  const args = message.content.trim().split(/\s+/);
  const command = args[0].toLowerCase();

  if (command !== '!config' && command !== '!painel') return false;

  if (!hasManageGuild(message)) return true;

  const subcommand = args[1]?.toLowerCase();

  if (!subcommand) {
    showConfigPanel(message, data);
    return true;
  }

  if (subcommand === 'logs') {
    setLogChannel(message, args, data);
    return true;
  }

  if (subcommand === 'autorole') {
    setAutoRole(message, args, data);
    return true;
  }

  if (subcommand === 'welcome' || subcommand === 'boasvindas') {
    if (['on', 'off'].includes(args[2]?.toLowerCase())) toggleConfig(message, args, data, 'welcomeEnabled', 'boas-vindas');
    else setGuildChannel(message, args, data, 'welcome');
    return true;
  }

  if (subcommand === 'goodbye' || subcommand === 'despedida') {
    if (['on', 'off'].includes(args[2]?.toLowerCase())) toggleConfig(message, args, data, 'goodbyeEnabled', 'despedidas');
    else setGuildChannel(message, args, data, 'goodbye');
    return true;
  }

  if (subcommand === 'pokemon' || subcommand === 'poke') {
    setGuildChannel(message, args, data, 'pokemon');
    return true;
  }

  if (subcommand === 'padaria' || subcommand === 'bakery') {
    setGuildChannel(message, args, data, 'bakery');
    return true;
  }

  if (subcommand === 'ticket') {
    setTicketEnabled(message, args, data);
    return true;
  }

  if (subcommand === 'ticketcategoria' || subcommand === 'ticketcat') {
    setTicketCategory(message, args, data);
    return true;
  }

  if (subcommand === 'ticketcargo' || subcommand === 'ticketrole') {
    setTicketStaffRole(message, args, data);
    return true;
  }

  if (subcommand === 'ranking' || subcommand === 'rank' || subcommand === 'ranks') {
    setRankingChannel(message, args, data);
    return true;
  }

  if (subcommand === 'alerta' || subcommand === 'alert' || subcommand === 'alerts') {
    setStaffAlertChannel(message, args, data);
    return true;
  }

  message.reply({
    title: '⚙️ Uso do !config',
    description: [
      '`!config` — painel',
      '`!config logs #canal | off`',
      '`!config autorole @cargo | off`',
      '`!config welcome #canal | on | off` · `!config goodbye #canal | on | off`',
      '`!config pokemon #canal | off | padrao` · `!config padaria #canal | off | padrao`',
      '`!config ticket on|off`',
      '`!config ticketcategoria #categoria | off`',
      '`!config ticketcargo @cargo | off`',
      '`!config ranking #canal | off` — ranking semanal automático',
      '`!config alerta #canal | off` — alertas Lavalink/bot'
    ].join('\n')
  });
  return true;
}

function showConfigPanel(message, data) {
  const guildData = getGuildData(data, message.guild.id);
  const config = guildData.config;

  message.reply({
    title: '⚙️ Painel de configurações',
    description: `Servidor: **${message.guild.name}**`,
    fields: [
      {
        name: '📋 Logs',
        value: config.logChannelId ? `<#${config.logChannelId}>` : '*desativado*',
        inline: true
      },
      {
        name: '🎭 Auto cargo',
        value: config.autoRoleId ? `<@&${config.autoRoleId}>` : '*desativado*',
        inline: true
      },
      {
        name: '🌿 Boas-vindas',
        value: config.welcomeEnabled ? guildChannels.describe(message.guild, 'welcome') : '❌ off',
        inline: true
      },
      {
        name: '🍂 Despedidas',
        value: config.goodbyeEnabled ? guildChannels.describe(message.guild, 'goodbye') : '❌ off',
        inline: true
      },
      {
        name: '📕 Pokémon',
        value: guildChannels.describe(message.guild, 'pokemon'),
        inline: true
      },
      {
        name: '🥖 Padaria',
        value: guildChannels.describe(message.guild, 'bakery'),
        inline: true
      },
      {
        name: '🎫 Tickets',
        value: config.ticketEnabled === false ? '❌ off' : '✅ on',
        inline: true
      },
      {
        name: '📁 Categoria tickets',
        value: config.ticketCategoryId ? `<#${config.ticketCategoryId}>` : '*nenhuma*',
        inline: true
      },
      {
        name: '🛡️ Cargo staff tickets',
        value: config.ticketStaffRoleId ? `<@&${config.ticketStaffRoleId}>` : '*nenhum*',
        inline: true
      },
      {
        name: '🏆 Ranking semanal',
        value: config.rankingChannelId ? `<#${config.rankingChannelId}>` : '*desativado*',
        inline: true
      },
      {
        name: '🚨 Alerta staff',
        value: config.staffAlertChannelId ? `<#${config.staffAlertChannelId}>` : '*desativado*',
        inline: true
      },
      {
        name: '🛠️ Comandos',
        value: [
          '`!config logs #canal | off`',
          '`!config autorole @cargo | off`',
          '`!config welcome #canal | on | off`',
          '`!config goodbye #canal | on | off`',
          '`!config pokemon #canal | off | padrao`',
          '`!config padaria #canal | off | padrao`',
          '`!config ticket on|off`',
          '`!config ticketcategoria #categoria | off`',
          '`!config ticketcargo @cargo | off`',
          '`!config ranking #canal | off`',
          '`!config alerta #canal | off`'
        ].join('\n'),
        inline: false
      }
    ]
  });
}

/** !config welcome|goodbye|pokemon|padaria #canal | off | padrao */
function setGuildChannel(message, args, data, kind) {
  const { field, label } = guildChannels.KINDS[kind];
  const guildData = getGuildData(data, message.guild.id);
  const sub = args[1].toLowerCase();
  const opt = args[2]?.toLowerCase();

  if (opt === 'off') {
    guildData.config[field] = false;
    saveData(data);
    message.reply(`Canal de ${label} desligado neste servidor.`);
    return;
  }
  if (opt === 'padrao' || opt === 'padrão' || opt === 'reset') {
    guildData.config[field] = null;
    saveData(data);
    const now = guildChannels.mention(message.guild, kind);
    message.reply(`Canal de ${label} voltou ao padrão${now ? ` (${now}, do .env)` : ' (nenhum)'}.`);
    return;
  }

  const channel = message.mentions.channels.first();
  if (!channel || !channel.isTextBased() || channel.guildId !== message.guild.id) {
    message.reply(`Use: \`!config ${sub} #canal\` · \`off\` · \`padrao\``);
    return;
  }
  guildData.config[field] = channel.id;
  if (kind === 'welcome') guildData.config.welcomeEnabled = true;
  if (kind === 'goodbye') guildData.config.goodbyeEnabled = true;
  saveData(data);
  message.reply(`Canal de ${label}: ${channel}.`);
}

function setRankingChannel(message, args, data) {
  const guildData = getGuildData(data, message.guild.id);

  if (args[2]?.toLowerCase() === 'off') {
    guildData.config.rankingChannelId = null;
    saveData(data);
    message.reply('Ranking semanal automático desativado.');
    return;
  }

  const channel = message.mentions.channels.first();
  if (!channel || !channel.isTextBased()) {
    message.reply('Use: `!config ranking #canal` ou `!config ranking off`');
    return;
  }

  guildData.config.rankingChannelId = channel.id;
  // permite postar nesta semana se ainda não postou
  saveData(data);
  message.reply(
    `Ranking semanal em ${channel}. Posta ao virar a semana ISO · manual: \`!ranking\`.`
  );
}

function setStaffAlertChannel(message, args, data) {
  const guildData = getGuildData(data, message.guild.id);

  if (args[2]?.toLowerCase() === 'off') {
    guildData.config.staffAlertChannelId = null;
    saveData(data);
    message.reply('Canal de alerta staff desativado.');
    return;
  }

  const channel = message.mentions.channels.first();
  if (!channel || !channel.isTextBased()) {
    message.reply('Use: `!config alerta #canal` ou `!config alerta off`');
    return;
  }

  guildData.config.staffAlertChannelId = channel.id;
  saveData(data);
  message.reply(
    `Alertas de staff (Lavalink etc.) em ${channel}.`
  );
}

function setLogChannel(message, args, data) {
  const guildData = getGuildData(data, message.guild.id);

  if (args[2]?.toLowerCase() === 'off') {
    guildData.config.logChannelId = null;
    saveData(data);
    message.reply('Canal de logs desativado.');
    return;
  }

  const channel = message.mentions.channels.first();
  if (!channel || !channel.isTextBased()) {
    message.reply('Use: !config logs #canal ou !config logs off');
    return;
  }

  guildData.config.logChannelId = channel.id;
  saveData(data);
  message.reply(`Canal de logs definido para ${channel}.`);
}

function setAutoRole(message, args, data) {
  const guildData = getGuildData(data, message.guild.id);

  if (args[2]?.toLowerCase() === 'off') {
    guildData.config.autoRoleId = null;
    saveData(data);
    message.reply('Auto cargo desativado.');
    return;
  }

  const role = message.mentions.roles.first();
  if (!role) {
    message.reply('Use: !config autorole @cargo ou !config autorole off');
    return;
  }

  guildData.config.autoRoleId = role.id;
  saveData(data);
  message.reply(`Auto cargo definido para ${role}.`);
}

function toggleConfig(message, args, data, field, label) {
  const value = args[2]?.toLowerCase();

  if (value !== 'on' && value !== 'off') {
    message.reply(`Use: !config ${field === 'welcomeEnabled' ? 'welcome' : 'goodbye'} on|off`);
    return;
  }

  const guildData = getGuildData(data, message.guild.id);
  guildData.config[field] = value === 'on';
  saveData(data);
  message.reply(`${label} agora esta ${value}.`);
}

function setTicketEnabled(message, args, data) {
  const value = args[2]?.toLowerCase();
  if (value !== 'on' && value !== 'off') {
    message.reply('Use: `!config ticket on|off`');
    return;
  }
  const guildData = getGuildData(data, message.guild.id);
  guildData.config.ticketEnabled = value === 'on';
  saveData(data);
  message.reply(`Tickets de ajuda agora estão **${value}**.`);
}

function setTicketCategory(message, args, data) {
  const guildData = getGuildData(data, message.guild.id);

  if (args[2]?.toLowerCase() === 'off') {
    guildData.config.ticketCategoryId = null;
    saveData(data);
    message.reply('Categoria de tickets removida (canais ficam na raiz do servidor).');
    return;
  }

  const channel = message.mentions.channels.first();
  // Discord: mencionar categoria às vezes não funciona; aceita ID
  let categoryId = channel?.id;
  if (channel && channel.type !== ChannelType.GuildCategory) {
    message.reply('Mencione uma **categoria** (não um canal de texto), ou use o ID da categoria.');
    return;
  }
  if (!categoryId && args[2] && /^\d{15,22}$/.test(args[2])) {
    categoryId = args[2];
  }
  if (!categoryId) {
    message.reply('Use: `!config ticketcategoria #categoria` ou `!config ticketcategoria ID` ou `off`');
    return;
  }

  guildData.config.ticketCategoryId = categoryId;
  saveData(data);
  message.reply(`Categoria de tickets definida: <#${categoryId}>.`);
}

function setTicketStaffRole(message, args, data) {
  const guildData = getGuildData(data, message.guild.id);

  if (args[2]?.toLowerCase() === 'off') {
    guildData.config.ticketStaffRoleId = null;
    saveData(data);
    message.reply('Cargo de staff dos tickets removido.');
    return;
  }

  const role = message.mentions.roles.first();
  if (!role) {
    message.reply('Use: `!config ticketcargo @cargo` ou `!config ticketcargo off`');
    return;
  }

  guildData.config.ticketStaffRoleId = role.id;
  saveData(data);
  message.reply(`Cargo de staff dos tickets: ${role}. Esse cargo vê todos os canais de ajuda.`);
}

function hasManageGuild(message) {
  if (message.member.permissions.has(PermissionsBitField.Flags.ManageGuild)) return true;
  message.reply('Voce precisa da permissao Gerenciar Servidor para alterar configuracoes.');
  return false;
}

module.exports = {
  handleConfigCommand
};
