const test = require('node:test');
const assert = require('node:assert/strict');
const { tempDataDir } = require('./helpers');

tempDataDir('morgana-gs-');
const gs = require('../src/systems/guild-settings');
const { violation } = require('../src/systems/automod');
const gate = require('../src/systems/command-gate');

const G = '900000000000000001';
const ROLE = '123456789012345678';
const CH = '223456789012345678';
const fresh = () => ({ users: {}, marriages: {}, proposals: {}, warnings: {}, guildConfigs: {}, moderationLogs: {}, tickets: {} });

test('settingsFor preenche padrões e migra o cargo automático antigo', () => {
  const data = fresh();
  data.guildConfigs[G] = { autoRoleId: ROLE, xp: { min: 3 } };
  const cfg = gs.settingsFor(data, G);
  assert.deepEqual(cfg.autoRoleIds, [ROLE]);
  assert.equal(cfg.xp.min, 3, 'mantém o que já existia');
  assert.equal(cfg.xp.max, gs.DEFAULTS.xp.max, 'completa o que falta');
  assert.equal(cfg.welcome.custom, false);
});

test('applyPatch aceita chaves com ponto e objetos aninhados', () => {
  const data = fresh();
  const { changed } = gs.applyPatch(data, G, { 'xp.min': 1, welcome: { custom: true, color: '#ABCDEF' }, autoRoleIds: [ROLE, ROLE] });
  const cfg = gs.settingsFor(data, G);
  assert.equal(cfg.xp.min, 1);
  assert.equal(cfg.welcome.custom, true);
  assert.equal(cfg.welcome.color, '#abcdef');
  assert.deepEqual(cfg.autoRoleIds, [ROLE], 'sem repetidos');
  assert.equal(cfg.autoRoleId, ROLE, 'campo antigo acompanha');
  assert.equal(changed.length, 4);
});

test('applyPatch recusa campos desconhecidos e valores ruins sem mudar nada', () => {
  const data = fresh();
  assert.throws(() => gs.applyPatch(data, G, { hacker: 1 }), /campo desconhecido/);
  assert.throws(() => gs.applyPatch(data, G, { 'xp.min': 50, 'xp.max': 10 }), /mínimo maior/);
  assert.throws(() => gs.applyPatch(data, G, { 'welcome.image': 'javascript:alert(1)' }), /link inválido/);
  assert.throws(() => gs.applyPatch(data, G, { 'logs.channelId': 'abc' }), /ID inválido/);
  assert.throws(() => gs.applyPatch(data, G, { 'xp.levelUpMode': 'grito' }), /opção inválida/);
  assert.equal(gs.settingsFor(data, G).xp.min, gs.DEFAULTS.xp.min);
});

test('canais: null = padrão do .env, false = desligado (só onde faz sentido)', () => {
  const data = fresh();
  gs.applyPatch(data, G, { welcomeChannelId: false, goodbyeChannelId: CH });
  const cfg = gs.settingsFor(data, G);
  assert.equal(cfg.welcomeChannelId, false);
  assert.equal(cfg.goodbyeChannelId, CH);
  assert.throws(() => gs.applyPatch(data, G, { logChannelId: false }), /ID inválido/);
});

test('comandos personalizados: valida nome, repetidos e resposta', () => {
  const data = fresh();
  gs.applyPatch(data, G, { 'commands.custom': [{ name: '!Regras', aliases: ['r'], response: 'Leia {server}', embed: true }] });
  const c = gs.settingsFor(data, G).commands.custom[0];
  assert.equal(c.name, 'regras');
  assert.deepEqual(c.aliases, ['r']);
  assert.throws(() => gs.applyPatch(data, G, { 'commands.custom': [{ name: 'a b', response: 'x' }] }), /nome inválido/);
  assert.throws(() => gs.applyPatch(data, G, { 'commands.custom': [{ name: 'x', response: 'y' }, { name: 'z', aliases: ['x'], response: 'y' }] }), /repetido/);
  assert.throws(() => gs.applyPatch(data, G, { 'commands.custom': [{ name: 'x', response: '  ' }] }), /resposta vazia/);
});

test('recompensas de nível ficam ordenadas', () => {
  const data = fresh();
  gs.applyPatch(data, G, { 'xp.rewards': [{ level: 10, roleId: ROLE }, { level: '5', roleId: ROLE }] });
  assert.deepEqual(gs.settingsFor(data, G).xp.rewards.map((r) => r.level), [5, 10]);
});

test('render troca variáveis (en + pt) e deixa as desconhecidas', () => {
  const vars = { mention: '<@1>', name: 'Ana', server: 'Hall', members: 42, level: 7 };
  assert.equal(gs.render('{user} {nome} em {servidor} (#{members}) nv {nivel} {xyz}', vars), '<@1> Ana em Hall (#42) nv 7 {xyz}');
});

test('peek não cria config e devolve padrões', () => {
  const data = fresh();
  assert.equal(gs.peek(data, G, 'automod').enabled, false);
  assert.equal(data.guildConfigs[G], undefined);
});

test('automod: convites, links fora da lista, menções e palavras', () => {
  const base = { ...gs.DEFAULTS.automod, enabled: true };
  const msg = (content, mentions = 0) => ({
    content,
    mentions: { users: { size: mentions }, roles: { size: 0 }, everyone: false }
  });
  assert.match(violation(msg('vem pro discord.gg/abc'), base), /convite/);
  assert.equal(violation(msg('https://youtu.be/x'), { ...base, links: true }), null);
  assert.match(violation(msg('https://evil.example/x'), { ...base, links: true }), /link/);
  assert.equal(violation(msg('https://www.twitch.tv/x'), { ...base, links: true }), null, 'subdomínio www permitido');
  assert.match(violation(msg('oi', 6), { ...base, maxMentions: 5 }), /menções/);
  assert.match(violation(msg('que CHATÔ isso'), { ...base, badWords: ['chato'] }), /palavra/);
  assert.equal(violation(msg('chatonildo'), { ...base, badWords: ['chato'] }), null, 'palavra inteira, não pedaço');
});

test('command-gate: canônico, desligado, canal ignorado e staff', () => {
  const data = fresh();
  assert.equal(gate.canonical('daily'), 'pontos');
  assert.equal(gate.canonical('assar'), 'padaria');
  gs.applyPatch(data, G, { 'commands.disabled': ['pontos', 'config'], 'commands.ignoredChannels': [CH] });
  const user = { permissions: { has: () => false } };
  const staff = { permissions: { has: () => true } };
  assert.equal(gate.check(data, G, 'outro', user, 'daily'), 'disabled', 'apelido desliga junto');
  assert.equal(gate.check(data, G, 'outro', user, 'config'), 'ok', 'config nunca desliga');
  assert.equal(gate.check(data, G, CH, user, 'perfil'), 'ignored');
  assert.equal(gate.check(data, G, CH, staff, 'perfil'), 'ok', 'staff passa no canal ignorado');
  assert.ok(gate.builtinWords().has('loja'));
  assert.ok(gate.catalog().some((c) => c.name === 'ban' && c.category === 'moderation'));
});
