const test = require('node:test');
const assert = require('node:assert/strict');

const ENV_POKE = '111111111111111111';
const ENV_BAKERY = '222222222222222222';
process.env.POKEMON_CHANNEL_ID = ENV_POKE;
process.env.BAKERY_CHANNEL_ID = ENV_BAKERY;

const gc = require('../src/systems/guild-channels');

const guild = (id, channels = []) => ({ id, channels: { cache: new Set(channels) } });
const meu = guild('900000000000000001', [ENV_POKE, ENV_BAKERY]);
const outro = guild('900000000000000002', ['333333333333333333']);

test('sem config: usa o .env só no servidor dono do canal', () => {
  gc.bindData({ guildConfigs: {} });
  assert.equal(gc.channelId(meu, 'pokemon'), ENV_POKE);
  assert.equal(gc.channelId(outro, 'pokemon'), null, 'outro servidor não herda canal alheio');
  assert.equal(gc.channelId(meu, 'welcome'), null, 'sem WELCOME_CHANNEL_ID');
});

test('config do servidor ganha do .env; false desliga', () => {
  gc.bindData({
    guildConfigs: {
      [meu.id]: { pokemonChannelId: false, bakeryChannelId: '444444444444444444' },
      [outro.id]: { pokemonChannelId: '333333333333333333' }
    }
  });
  assert.equal(gc.channelId(meu, 'pokemon'), null);
  assert.equal(gc.channelId(meu, 'bakery'), '444444444444444444');
  assert.equal(gc.channelId(outro, 'pokemon'), '333333333333333333');
});

test('isIn confere canal de mensagens e interações', () => {
  gc.bindData({ guildConfigs: { [outro.id]: { pokemonChannelId: '333333333333333333' } } });
  assert.equal(gc.isIn({ guild: outro, channel: { id: '333333333333333333' } }, 'pokemon'), true);
  assert.equal(gc.isIn({ guild: outro, channelId: '333333333333333333' }, 'pokemon'), true);
  assert.equal(gc.isIn({ guild: outro, channelId: '555555555555555555' }, 'pokemon'), false);
  assert.equal(gc.isIn({ guild: null, channelId: '333333333333333333' }, 'pokemon'), false, 'DM');
});

test('describe mostra a origem', () => {
  gc.bindData({ guildConfigs: { [meu.id]: { bakeryChannelId: false } } });
  assert.match(gc.describe(meu, 'pokemon'), /do \.env/);
  assert.match(gc.describe(meu, 'bakery'), /desligado/);
  assert.match(gc.describe(outro, 'pokemon'), /não definido/);
});
