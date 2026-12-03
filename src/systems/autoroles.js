const { getGuildData } = require('./database');
const { settingsFor } = require('./guild-settings');

/** Dá os cargos automáticos (painel → Cargos; até 10). Ignora os que o bot não alcança. */
async function applyAutoRole(member, data) {
  getGuildData(data, member.guild.id);
  const ids = settingsFor(data, member.guild.id).autoRoleIds;
  if (!ids.length) return;

  const me = member.guild.members.me;
  const roles = ids
    .map((id) => member.guild.roles.cache.get(id))
    .filter((r) => r && !r.managed && (!me || r.position < me.roles.highest.position));
  if (!roles.length) return;

  await member.roles.add(roles, 'Cargo automático').catch(() => null);
}

module.exports = {
  applyAutoRole
};
