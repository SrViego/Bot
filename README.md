# Hornet (Morgana) — bot de Discord

Bot de Discord em **Node.js** (`discord.js`) para a comunidade Hallownest · Hallownest Bots.  
Tema visual dos embeds: **vermelho coral** (`#E7644D` / `#F79F5B`).  
O nome nos textos vem de `BOT_NAME` (padrão aqui: **Hornet**); a pasta/repo continuam `Morgana`/`Bot`.

> **Configurar por servidor:** pelo **Painel Hallownest** → Hornet → **Servidores** (boas-vindas, XP, comandos,
> moderação, cargos por reação, sorteios, aviso de live…). Vale na hora, sem reiniciar.

### O que tem

| Sistema | Descrição |
|---------|-----------|
| 💰 Economia | Pontos, daily, loja de Dirtmouth, inventário, efeitos |
| ⭐ XP / perfil | Níveis, conquistas, reputação, casamento, minigames |
| 🛡️ Moderação | Ban, kick, timeout, warns, clear, logs · **DM pra quem foi punido** |
| 🤖 Moderação automática | Convites, links (com sites permitidos), excesso de menções, palavras proibidas · timeout opcional |
| 📜 Registro de eventos | Mensagens apagadas/editadas, entradas, saídas, bans, apelidos, cargos, voz |
| 🎭 Cargos | Cargos automáticos (até 10) · **cargos por reação** (montados no painel) · cargos por nível |
| 🎉 Sorteios | `!sorteio 1h 2 prêmio` ou pelo painel · encerrar antes · sortear de novo |
| 🔴 Live na Twitch | Avisa no canal escolhido quando a live começa (o painel detecta) |
| ⌨️ Comandos | Liga/desliga por servidor · canais ignorados · **comandos próprios** (`!regras`…) |
| 🧹 Limpeza | `!limpeza` — canal, msgs da bot, efeitos expirados |
| 🎫 Tickets | Pedir ajuda → canal privado com a staff |
| 🥖 Padaria | Idle assar → servir (estilo bake.gg, arte própria) + **pixel-art** |
| 🔥 Welcome | Boas-vindas e despedida (cartão padrão ou **mensagem própria** com variáveis) + DM opcional |
| 📕 Pokémon | Pokédex (~1025 spp.), captura, loja 🪙, time e **PvP** (canal exclusivo) |

| 📋 Quests | Diárias/semanais com recompensas mistas |
| 💱 Câmbio | Pontos ↔ padaria ↔ poke (taxa 45%) |
| ✨ Cosméticos | Títulos, molduras e badges no perfil |
| 🎪 Eventos | Happy Hour, festival padaria, raid, chefe |
| ⭐ Starboard | Destaques por reação |
| 📜 Lore | Citações Hallownest |


Repo: [SrViego/Bot](https://github.com/SrViego/Bot)

Arquitetura / SQLite / segurança / registry / métricas:  
→ [`docs/REVIEW-ARQUITETURA.md`](docs/REVIEW-ARQUITETURA.md)  
Roadmap (3 sprints): [`docs/ROADMAP.md`](docs/ROADMAP.md)  
Segurança: [`docs/SECURITY-CHECKLIST.md`](docs/SECURITY-CHECKLIST.md) · `./scripts/security-check.sh`  
Métricas (staff): `!metrics` · `!metrics errors` — zeram a cada start (`METRICS_RESET_ON_START=0` mantém o histórico)  
Painel: API interna em `127.0.0.1:7790` (`PANEL_API_TOKEN`, gerado pelo painel; no Docker só publicada em 127.0.0.1)  
DB: SQLite (`data/morgana.db`, WAL) · `database.json` antigo é migrado sozinho no 1º start · backup: `node scripts/backup-db.js`  
Chegada: `!inicio` / `/inicio` — trilho da 1ª semana  
Vários servidores: cada um escolhe os canais com `!config pokemon #canal` · `!config padaria #canal` · `!config welcome #canal` · `!config goodbye #canal` (`off` desliga, `padrao` volta ao `.env`). O `.env` vale só pro servidor onde aqueles canais estão.  
Economia: `!economia` · `!ofrenda` · `!ranking` · `!config ranking #canal`  
Slash agrupados: `/padaria` `/poke` `/loja` `/mod` `/staff`… (prefixo `!` igual)  
Staff: painel → Hornet → **Servidores** · testes: `npm test` · backup: [`docs/BACKUP-RESTORE.md`](docs/BACKUP-RESTORE.md)  


Comandos (registry): `src/commands/` — `!ping` `!lore` `!ajuda`…  
SQLite: `saveUser` / `mutateUser` / `saveDataSoon` (semana 4)

---

## Começar do zero (recomendado: Docker)

Não precisa instalar Node no sistema.

### 1. Clonar

```sh
git clone https://github.com/SrViego/Bot.git
cd Bot
```

### 2. Arquivo `.env`

```sh
cp .env.example .env
```

Edite o `.env` (obrigatório o token):

```env
DISCORD_TOKEN=cole_o_token_do_bot_aqui

# Opcional — canais de boas-vindas / despedida
WELCOME_CHANNEL_ID=
GOODBYE_CHANNEL_ID=
# WELCOME_GIF_URL=https://...
# GOODBYE_GIF_URL=https://...

# Canal onde os comandos Pokémon funcionam
POKEMON_CHANNEL_ID=1529584865249464390
```

### 3. Discord Developer Portal

1. Abra [Discord Applications](https://discord.com/developers/applications)
2. Seu app → **Bot**
3. Ative:
   - **Message Content Intent**
   - **Server Members Intent**
4. Copie o token para o `.env`
5. Convide o bot com permissões de:
   - Enviar mensagens / embeds / anexos (padaria pixel-art)
   - Moderação (ban/kick/etc.)
   - **Gerenciar canais** (tickets de ajuda)
   - **Gerenciar mensagens** (`!limpeza` / `!clear` / moderação automática)
   - **Gerenciar cargos** (cargos automáticos, por nível e por reação — o cargo da bot fica acima deles)
   - **Ver registro de auditoria** (motivo dos bans no registro de eventos)
   - **Adicionar reações** (cargos por reação e sorteios)

   O painel (Hornet → Ecos → **Convite**) já gera o link com essas permissões.

### 4. Subir com Docker

```sh
./scripts/docker-up.sh
# ou:
docker compose up -d --build
```

Sobe um container: `morgana-bot`.

### 5. Logs e parar

```sh
docker compose logs -f bot

./scripts/docker-down.sh
# ou: docker compose down
```

### 6. Depois de mudar o código

```sh
docker compose up -d --build
```

---

## Alternativa: Node no PC (sem Docker do bot)

### Requisitos

- **Node.js >= 22.14.0** (exigido pelo `better-sqlite3` 13) e npm  

> **NixOS:** use o dev shell do repositório (`nix develop`, veja [NixOS](#nixos)) ou o Node do sistema. A pasta `nodejs/` portátil que às vezes vem no PC não roda no NixOS e não deve ser commitada.

```sh
nix develop      # Node 22 + python3/gcc/make para compilar o better-sqlite3
npm ci
cp .env.example .env
# preencha DISCORD_TOKEN
npm start
```

```sh
npm install
cp .env.example .env
# preencha DISCORD_TOKEN

./scripts/start-bot.sh
# ou: npm start
```

---

## O que fica no PC e o que vai pro GitHub

| Item | No teu PC | No GitHub |
|------|-----------|-----------|
| Código (`src/`) | ✅ | ✅ |
| `assets/bakery/` (pixel-art) | ✅ | ✅ |
| `Dockerfile` / `docker-compose.yml` | ✅ | ✅ |
| `data/pokemon-data.json` (Pokédex) | ✅ | ✅ |
| `.env` (token) | ✅ | ❌ |
| `data/morgana.db` (progresso dos players) | ✅ | ❌ |
| `nodejs/`, `java/` | ✅ (se existirem) | ❌ |
| `node_modules/` | ✅ após `npm install` | ❌ |

**Resumo:** coisas grandes e segredos **continuam no seu computador**; só não sobem no Git (limite de 100 MB e segurança).

---

## Estrutura do projeto

```txt
Morgana/
  src/
    index.js
    systems/              # módulos do bot
      bakery.js           # padaria idle
      bakery-render.js    # pixel-art PNG
      tickets.js          # canais de ajuda
      cleanup.js          # limpeza
      theme.js            # embeds (vermelho)
      guild-settings.js   # config por servidor (padrões + validação)
      panel-api.js        # API interna pro painel
      command-gate.js     # comandos desligados / próprios
      automod.js · server-logs.js
      reaction-roles.js · giveaways.js · live-announce.js
      ...
  assets/
    bakery/               # sprites PNG da padaria
      bg.png, oven_*.png, items/, README.md
  data/
    morgana.db            # runtime SQLite (local, fora do git)
    backups/              # backups automáticos
    pokemon-data.json     # Pokédex (no Git)
  scripts/
  Dockerfile
  docker-compose.yml
  .env.example
  .env                    # local
  README.md
```

---

## Comandos

### Ajuda (paginada)

```txt
!ajuda
!help
!ajuda 3
!ajuda padaria
```

**5 páginas** com botões **Anterior / Próxima** (Geral, Economia, Padaria, Eventos & staff, Pokémon).

---

### Utilidade e social

| Comando | Função |
|---------|--------|
| `!ping` | Latência |
| `!perfil [@user]` | Perfil (XP, pontos, título, inventário) |
| `!conquistas [@user]` | Conquistas |
| `!rep @user` | Dar reputação |
| `!rankrep` | Ranking de rep |
| `!casar @user` / `!casamento` | Sistema de casamento |
| `!avatar` `!userinfo` `!serverinfo` | Infos |
| `!say texto` | Fala como o bot (apaga o comando) |

---

### Economia (pontos do servidor)

| Comando | Função |
|---------|--------|
| `!daily` | Pontos diários (+ streak) |
| `!pontos [@user]` | Saldo |
| `!rankpontos` | Ranking |
| `!loja [categoria]` | Loja de Dirtmouth |
| `!item id` | Detalhe do item |
| `!comprar id [qtd]` / `!vender id [qtd]` | Compra / venda |
| `!inventario` `!usar id` | Inventário e uso |
| `!presentear @user id` | Presente |
| `!efeitos` | Buffs ativos (XP, daily…) |

#### Minigames

| Comando | Função |
|---------|--------|
| `!coinflip cara\|coroa <aposta>` | Cara ou coroa (odds 1:1) |
| `!coinflip <aposta> cara` | Ordem flexível |
| `!coinflip h 50` / `all` | Aliases `h/t`, `heads/tails`, aposta `all`/`tudo` |
| `!guess 1-5 <aposta>` | Adivinhe (prêmio 4×) |
| `!minigames [@user]` | Placar de vitórias/derrotas |

Categorias da loja: `consumivel`, `colecionavel`, `raro`, `utilidade`, `titulo`.

---

### 🥖 Padaria (idle + pixel-art)

Moeda **separada** das 🪙 pokécoins e dos pontos do servidor.

Loop: **assar → esperar → servir → XP/nível → mais fornos**.

| Comando | Função |
|---------|--------|
| `!padaria` | Status + **imagem pixel-art** (só no canal da padaria) |
| `!assar [receita]` | Usa um forno livre (`pao`, `croissant`…) |
| `!servir` | Vende o que ficou pronto |
| `!receitas` | Lista desbloqueadas / bloqueadas |
| `!forno` | Compra forno extra (moedas da padaria) |
| `!upgrade` | Loja de melhorias (gasta 🪙 da padaria) |
| `!upgrade <id>` | Compra: `speed` `profit` `mastery` `luck` `charm` |
| `!rankpadaria` | Ranking do servidor |
| `!padariahelp` / `!ajuda padaria` | Guia rápido |

**Canal:** só `BAKERY_CHANNEL_ID` (padrão `1530334104334237939`).

**Upgrades da padaria** (permanentes, com moedas da padaria):

| id | Efeito |
|----|--------|
| `speed` | −4% tempo de forno por nível (máx 8 → −32%) |
| `profit` | +4% moedas ao servir (máx 8 → +32%) |
| `mastery` | +4% XP da padaria (máx 8 → +32%) |
| `luck` | +3% chance de 2× moedas (máx 5 → 15%) |
| `charm` | +2 🪙 fixos por item servido (máx 5 → +10) |

Sprites em `assets/bakery/` (já vem um pack no tema Morgana).  
Troque os PNGs e reinicie o bot — ver `assets/bakery/README.md`.

---

### 🎫 Tickets (canal de ajuda)

Membro pede ajuda → bot cria canal privado com a staff.

| Comando | Quem | Função |
|---------|------|--------|
| `!ticket [motivo]` | Qualquer um | Abre canal de ajuda |
| `!suporte` / `!pedirajuda` | Qualquer um | Idem |
| `!fechar [motivo]` | Autor ou staff | Fecha e apaga o canal (~10s) |
| Botão **Fechar ticket** | Autor ou staff | Idem |
| `!addticket @user` | Staff / dono | Adiciona alguém no canal |
| `!tickets` | Staff | Lista tickets abertos |

#### Config (Gerenciar Servidor)

```txt
!config ticket on|off
!config ticketcategoria #categoria   (ou ID)
!config ticketcargo @cargo           (staff que vê todos os tickets)
```

**Permissão do bot:** Gerenciar Canais.

---

### 🧹 Limpeza

| Comando | Função |
|---------|--------|
| `!limpeza` | Ajuda |
| `!limpeza <1-100>` | Apaga N mensagens do canal |
| `!limpeza bot [50]` | Só mensagens da Morgana |
| `!limpeza efeitos` | Remove buffs expirados da database |

Precisa de **Gerenciar Mensagens** (canal) ou **Gerenciar Servidor** (efeitos).  
Aliases: `!cleanup`, `!clean`.

---

### Config e moderação (staff)

| Comando | Função |
|---------|--------|
| `!config` / `!painel` | Painel (logs, autorole, welcome, tickets…) |
| `!config logs #canal \| off` | Canal de logs |
| `!config autorole @cargo \| off` | Auto cargo |
| `!config welcome on\|off` | Boas-vindas |
| `!config goodbye on\|off` | Despedidas |
| `!ban` `!kick` `!timeout` `!warn` | Moderação |
| `!clear` `!lock` `!unlock` `!modlogs` | Utilitários staff |
| `!sorteio 1h 2 prêmio` | Sorteio com 🎉 (duração · vencedores · prêmio) — `30m` `2h` `1d` `1h30m` |
| `!sorteio lista` · `fim <id>` · `refazer <id>` | Ver · encerrar agora · sortear de novo |

Todo o resto (mensagens, XP, cargos por reação, automod, registro, aviso de live, comandos desligados…)
fica no painel → **Servidores**. O `!config` continua funcionando e nunca pode ser desligado.

---

### Pokémon (só no canal do `POKEMON_CHANNEL_ID`)

Moeda **separada**: 🪙 **pokécoins** (não usa a loja de pontos).

| Comando | Função |
|---------|--------|
| `!phelp` | Ajuda Pokémon |
| `!pstart [id]` | Escolher inicial |
| `!pwild` | Encontro selvagem |
| `!pcatch [ball]` | Capturar (`pokeball`, `greatball`…) |
| `!pdex nome\|número` | Pokédex (~1025 espécies) |
| `!pteam` | Ver time (⭐ = principal) |
| `!pmain N` / `!plider N` | **Trocar o Pokémon principal** (líder) |
| `!pmon` | Detalhes do principal (stats + golpes) |
| `!pbox [página]` | Caixa |
| `!padd #` / `!premove #` | Caixa ↔ time |
| `!pswap A B` | Trocar posições no time |
| `!ploja` / `!pbuy id` | Loja Pokémon |
| `!pbag` / `!puse id` | Mochila / usar item |
| `!pdaily` | Daily de coins + balls |
| `!pstatus` | Resumo (coins, capturas, PvP) |
| `!pbattle @user` | Desafiar PvP |
| `!paccept` / `!pdeny` | Aceitar / recusar |
| `!pmove 1-4` | Atacar no duelo |
| `!pforfeit` | Desistir |

#### Pokémon principal (líder)

O **slot 1 (⭐)** é o principal: luta no PvP, recebe XP de captura e usa itens de cura/boost.

```txt
!pteam              # ver o time
!pmain 2            # torna o #2 o principal
!plider 3           # igual
!pmon               # ficha do líder
```

---

## Git (contribuir / enviar mudanças)

```sh
git status
# NÃO deve aparecer: .env, data/database.json, nodejs/, java/, *.jar

git add -A
git commit -m "descreva a mudança"
git push origin main
```

Login no GitHub: `gh auth login` (ou SSH / Personal Access Token).

**Não commite** pastas `nodejs/` ou `java/` — o GitHub rejeita arquivos &gt; 100 MB.

---

## NixOS

O repositório tem um `flake.nix` com um dev shell (Node 22, mais `python3`, `gcc`, `gnumake` e `pkg-config`
para compilar o `better-sqlite3`). O nixpkgs vem de `github:NixOS/nixpkgs/nixos-unstable`, o mesmo canal do sistema,
então funciona em qualquer máquina com flakes — não depende de um caminho do `/nix/store` local.

```sh
nix develop        # entra no shell com Node 22 (>= 22.14)
node --version
npm ci
npm test
```

Em produção, o **Docker** também funciona no NixOS. Detalhes extras: [NIXOS.md](./NIXOS.md).

---

## Desenvolvimento, testes e CI

| Comando | O que faz |
|---------|-----------|
| `npm start` | Liga a bot |
| `npm run dev` | Liga com `node --watch` (reinicia ao salvar) |
| `npm test` | Smoke test (`scripts/smoke-test.js`) + testes `node --test` em `test/` (config por servidor, canais, migração SQLite, escritas atômicas…) |
| `npm run lint` | ESLint |
| `npm run smoke` | Só o smoke test |
| `node scripts/backup-db.js manual` | Backup online do SQLite (pode rodar com a bot ligada) |
| `./scripts/security-check.sh` | Checagem automática de segurança |

O **CI** (GitHub Actions, `.github/workflows/ci.yml`) roda em todo push na `main` e em pull requests:
`npm ci` → `npm run lint` → `node --check` em `src/` e `scripts/` → `npm test`, com Node 22.

### Dados (SQLite)

- Banco único: `data/morgana.db` (modo WAL). Um `data/database.json` antigo é importado **automaticamente**
  no primeiro start, com cópia em `data/backups/database-premigration-*.json` (o original não é apagado).
- Backups automáticos (online, `.backup()` do SQLite): no start e diário, em `data/backups/morgana-*.db`;
  retenção `DATA_BACKUP_KEEP` (padrão 14). Backup manual: `node scripts/backup-db.js manual`.
- Scripts: `scripts/migrate-json-to-sqlite.js` (migração manual, idempotente) e
  `scripts/export-sqlite-to-json.js` (exporta de volta para JSON).
- Detalhes e restore: [docs/BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md).

### Painel Hallownest

A Hornet abre uma **API interna** em `127.0.0.1:7790` (`PANEL_API_PORT`), protegida por `PANEL_API_TOKEN`
(mínimo 32 caracteres; o painel gera e grava no `.env`). Sem token válido a API nem liga.
No Docker a porta só é publicada em `127.0.0.1` do host. É por ela que o painel configura cada servidor
(aba **Servidores**) e aplica as mudanças na hora.

### Música

A música (Lavalink) foi **removida** — a bot não toca mais nada em canais de voz.

---

## Problemas comuns

| Problema | Solução |
|----------|---------|
| `TokenInvalid` | Token inválido → reset no Portal → atualize `.env` → `docker compose up -d --force-recreate bot` |
| `Used disallowed intents` | Portal → Bot → ligue **Server Members** e **Message Content** |
| Painel: "Hornet dormindo" na aba Servidores | Desperte (ou renasça) a Hornet — a API interna só existe com ela ligada |
| Cargo não é dado (automático/nível/reação) | O cargo precisa estar **abaixo** do cargo da Hornet e ela precisa de **Gerenciar cargos** |
| Pokémon não responde | Só no canal do `POKEMON_CHANNEL_ID` |
| Ticket não abre | Bot precisa de **Gerenciar Canais**; configure categoria/cargo com `!config ticket*` |
| `!padaria` sem imagem | Reinicie o bot; confira `assets/bakery/` no container (`Dockerfile` copia `assets/`) |
| Push com “Large files” | Remova `nodejs/`, `java/`, jars do commit (já no `.gitignore`) |

---

## Créditos

- Hallownest Bots · **Hornet** (Morgana)  
- Sprites Pokémon via [PokeAPI](https://pokeapi.co/)  
- Pixel-art da padaria: pack original tema Morgana (`assets/bakery/`)  
- Padaria idle inspirada no *loop* de jogos tipo bake.gg (conteúdo e arte próprios)
