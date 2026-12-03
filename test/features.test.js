const test = require('node:test');
const assert = require('node:assert/strict');
const { tempDataDir } = require('./helpers');

tempDataDir('morgana-feat-');
const gw = require('../src/systems/giveaways');
const rr = require('../src/systems/reaction-roles');
const { buildPayload } = require('../src/systems/live-announce');

test('sorteio: duração', () => {
  assert.equal(gw.parseDuration('1h30m'), 5_400_000);
  assert.equal(gw.parseDuration('30s'), null, 'menos de 1 min');
  assert.equal(gw.parseDuration('31d'), null, 'mais de 30 dias');
  assert.equal(gw.parseDuration('amanhã'), null);
});

test('sorteio: vencedores sem repetir e nunca mais que os participantes', () => {
  for (let i = 0; i < 50; i++) {
    const w = gw.pickWinners(['a', 'b', 'c', 'd', 'e'], 3);
    assert.equal(new Set(w).size, 3);
  }
  assert.deepEqual(gw.pickWinners([], 2), []);
  assert.equal(gw.pickWinners(['x'], 5).length, 1);
});

const ROLE_OK = '200000000000000004';
const ROLE_HIGH = '200000000000000001';
const guild = {
  members: { me: { roles: { highest: { position: 8 } } } },
  roles: {
    cache: new Map([
      [ROLE_OK, { id: ROLE_OK, name: 'Viajante', position: 3, managed: false }],
      [ROLE_HIGH, { id: ROLE_HIGH, name: 'Admin', position: 10, managed: false }]
    ])
  },
  emojis: { cache: new Map([['123456789012345678', { id: '123456789012345678', name: 'hk', animated: false }]]) }
};

test('cargos por reação: emojis comuns, bandeiras, números e personalizados', () => {
  assert.equal(rr.parseEmoji('🎮').key, '🎮');
  assert.equal(rr.parseEmoji('❤️').key, '❤', 'ignora o seletor de variação');
  assert.equal(rr.parseEmoji('1️⃣').react, '1️⃣');
  assert.equal(rr.parseEmoji('<:hk:123456789012345678>', guild).key, '123456789012345678');
  assert.throws(() => rr.parseEmoji('abc'), /emoji inválido/);
  assert.throws(() => rr.parseEmoji('<:outro:999999999999999999>', guild), /não é deste servidor/);
});

test('cargos por reação: valida pares, repetidos e cargos acima da bot', () => {
  const ch = '100000000000000006';
  const ok = rr.clean({ channelId: ch, title: 'Cargos', pairs: [{ emoji: '🎮', roleId: ROLE_OK }] }, guild);
  assert.equal(ok.pairs[0].roleId, ROLE_OK);
  assert.throws(() => rr.clean({ channelId: ch, pairs: [] }, guild), /pelo menos um/);
  assert.throws(() => rr.clean({ channelId: ch, pairs: [{ emoji: '🎮', roleId: ROLE_OK }, { emoji: '🎮', roleId: ROLE_OK }] }, guild), /repetido/);
  assert.throws(() => rr.clean({ channelId: ch, pairs: [{ emoji: '🎮', roleId: ROLE_HIGH }] }, guild), /acima/);
  assert.throws(() => rr.clean({ pairs: [{ emoji: '🎮', roleId: ROLE_OK }] }, guild), /canal/);
});

test('aviso de live: variáveis, menção só do cargo escolhido, thumbnail', () => {
  const p = buildPayload(
    { message: '{role} {canal} ao vivo: {titulo} ({jogo}) {link}', roleId: ROLE_OK },
    { login: 'srviego', name: 'SrViego', title: 'Boss', game: 'HK', thumbnail: 'https://static-cdn.jtvnw.net/x-{width}x{height}.jpg' }
  );
  assert.equal(p.content, `<@&${ROLE_OK}> SrViego ao vivo: Boss (HK) https://twitch.tv/srviego`);
  assert.deepEqual(p.allowedMentions.roles, [ROLE_OK]);
  assert.match(p.embeds[0].data.image.url, /x-1280x720\.jpg\?t=\d+/);
  const semCargo = buildPayload({ message: '{role}{canal}', roleId: null }, { login: 'a' });
  assert.equal(semCargo.content, 'a');
  assert.deepEqual(semCargo.allowedMentions.roles, []);
});
