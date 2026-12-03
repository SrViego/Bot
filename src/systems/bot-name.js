/** Nome do bot (BOT_NAME no .env — muda pelo painel → Ajustes). */
function botName() {
  return (process.env.BOT_NAME || '').trim() || 'Morgana';
}

module.exports = { botName };
