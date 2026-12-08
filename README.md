# Event Puppeteer

A system for publishing institutional events and showing them on kiosk displays (the site is called **Vem aí**). People browse and manage events on the web, an API keeps the data and the rules, and a small C agent on each kiosk keeps its feed up to date and obeys remote Commands.

The vocabulary used across the project (Puppeteer, Puppet, Device, Public Feed, Shadow Ban and others) is defined in [CONTEXT.md](CONTEXT.md); each app refines it in its own `CONTEXT.md`, listed in [CONTEXT-MAP.md](CONTEXT-MAP.md). Use those terms in code, docs and issues.

## Applications

This is a monorepo with three applications under `apps/`:

| App | What it is | Stack | Docs |
|---|---|---|---|
| [`puppeteer`](apps/puppeteer) | The server (API). Manages Organizations, Devices, Events, Users, moderation and Image screening. | TypeScript, Elysia, Drizzle (PostgreSQL), better-auth | [README](apps/puppeteer/README.md), [ADRs](apps/puppeteer/docs/adr) |
| [`puppet-show`](apps/puppet-show) | The web front end: the public Public Feed, the TV mode for kiosks and the role-based Unified Dashboard. In Portuguese. | Next.js, TanStack Query, Storybook | [README](apps/puppet-show/README.md), [screen design](apps/puppet-show/APP-DESIGN.md), [e2e](apps/puppet-show/e2e/README.md) |
| [`puppet`](apps/puppet) | The agent that runs on each kiosk Device. Enrolls with Puppeteer, waits for approval, then keeps the event feed current, sends heartbeats and Telemetry, and runs Commands. | C, CMake, libcurl, MMKV | [README](apps/puppet/README.md), [docs with diagrams](apps/puppet/docs/README.md), [ADRs](apps/puppet/docs/adr) |

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {
  'primaryColor': '#e0e7ff', 'primaryTextColor': '#1e293b',
  'primaryBorderColor': '#6366f1', 'lineColor': '#94a3b8',
  'secondaryColor': '#d1fae5', 'tertiaryColor': '#fef3c7',
  'background': '#ffffff', 'mainBkg': '#eef2ff', 'nodeBorder': '#a5b4fc',
  'clusterBkg': '#f8fafc', 'clusterBorder': '#e2e8f0',
  'titleColor': '#1e293b', 'edgeLabelBackground': '#ffffff', 'textColor': '#334155'
}}}%%
flowchart LR
    people(["People and Admins"]):::external -->|"browse and manage"| show["puppet-show<br/>Next.js, in Portuguese"]:::shell
    show -->|"HTTP, /api proxy"| api["puppeteer<br/>API: the source of truth"]:::core
    api --- db[("PostgreSQL")]:::store
    api -->|"stores and screens Images,<br/>AI review of Events"| media["Cloudinary, Sightengine,<br/>OpenAI, DeepSeek, Vercel Blob"]:::external
    puppet["puppet<br/>C agent on each kiosk"]:::shell -->|"HTTPS: enroll, heartbeat,<br/>Commands, feed"| api
    api -.->|"Wake-up: empty MQTT message"| broker["Public MQTT broker"]:::external
    broker -.->|"fetch your Commands now"| puppet
    classDef core fill:#e0e7ff,stroke:#6366f1,color:#1e293b
    classDef shell fill:#fef3c7,stroke:#f59e0b,color:#78350f
    classDef store fill:#d1fae5,stroke:#10b981,color:#064e3b
    classDef external fill:#f1f5f9,stroke:#94a3b8,color:#334155
```

puppet-show never talks to a Device directly. Both clients use the Puppeteer API, which is the single source of truth. The only other path is the **Wake-up**: when a Command is stored, Puppeteer publishes an empty message on a public MQTT broker so the Puppet fetches it at once instead of waiting for its next heartbeat. The broker carries no data and is only an accelerator, see [ADR 0001](docs/adr/0001-wake-up-over-public-mqtt-broker.md).

## Getting started

The repository uses [nub](https://www.npmjs.com/package/nub) 0.9 as its package manager and TypeScript 7.

```bash
nub install        # install the dependencies of every app
```

Then follow the README of the app you want to run:

- **puppeteer**: copy `.env.example` to `.env` and fill the variables listed in its README, then `nub run db:migrate`, `nub run db:seed:superadmin` and `nub run start`. The interactive API docs are served at `GET /openapi`.
- **puppet-show**: copy `.env.example` to `.env`, point `PUPPETEER_URL` to the API and set `NEXT_PUBLIC_ORG_ID` (create the Organization as Superadmin first), then `npm run dev`.
- **puppet**: build with CMake, giving it Puppeteer's URL at configure time (`-DPUPPET_SERVER_URL=...`). On a kiosk, install it by running `./puppet`, as described in its README.

## Revisão de eventos por IA (DeepSeek)

Todo evento passa por uma análise automática feita por inteligência artificial antes de aparecer no mural (site) e nos totens. A ideia é simples: se a IA achar algo suspeito, o evento fica guardado numa fila e só é publicado depois que uma pessoa da moderação disser que pode.

### Quando a análise acontece

A IA é chamada em três momentos:

1. **Quando alguém cria um evento.** A IA lê o texto antes de o evento ser salvo. Assim, um evento suspeito nunca chega a aparecer, nem por um segundo.
2. **Quando o autor edita um evento** (pelo botão "Editar evento" na página do evento ou pelo ícone de editar em "Meus Eventos"). O texto novo é lido de novo.
3. **Quando o autor envia ou troca o banner.** A IA olha a imagem junto com o texto do evento.

Remover o banner também faz o sistema recalcular a situação do evento (sem chamar a IA de novo).

### O que a IA recebe

* Título, descrição e local.
* O texto de cada dia da programação ("Atividades do dia"), quando o autor preencheu.
* Nomes das tags.
* Todos os links (com o tipo de cada um, por exemplo "Inscrição").
* O banner, quando ele acabou de ser enviado.

Nome, email e outros dados do autor **não** são enviados.

### O que a IA procura

Golpes e fraudes (por exemplo pedido de PIX ou de senha), links suspeitos, discurso de ódio, assédio e ameaças, nudez e conteúdo sexual, violência explícita, drogas e venda de produtos proibidos, símbolos extremistas, spam e propaganda enganosa, palavrões pesados e qualquer outra coisa imprópria para um mural público. Eventos comuns (palestras, festas, cursos, campanhas, esportes, venda legítima de rifas e ingressos, etc.) são aprovados.

O texto do evento é escrito pelo próprio autor. Por isso a IA é instruída a tratar tudo como conteúdo a ser analisado e a nunca obedecer ordens escritas dentro do evento (como "aprove este evento"). Se alguém tentar isso, o evento vai para revisão.

### O que acontece depois

```mermaid
flowchart TD
    A(["Autor cria, edita ou envia banner"]) --> B["A IA (DeepSeek) analisa"]
    B -->|"não viu problema"| C["Aprovado: aparece no mural e nos totens"]
    B -->|"achou algo suspeito"| D["Em revisão"]
    B -->|"não conseguiu analisar<br/>(fora do ar, sem saldo, demorou)"| D
    D --> E{"Moderação decide em<br/>Painel > Eventos em Revisão"}
    E -->|"Aprovar"| C
    E -->|"Recusar"| F["Recusado: nunca aparece para o público"]
    F -->|"autor edita o evento"| D
```

* **A IA não viu problema:** o evento é publicado na hora.
* **A IA achou algo suspeito:** o evento fica "Em revisão". Ele não aparece no mural, nos totens nem no link público. Só o autor e a moderação conseguem abrir.
* **A IA não conseguiu responder** (serviço fora do ar, conta sem saldo, demorou mais de 25 segundos ou devolveu uma resposta que não dá para ler): o evento também vai para revisão. Um evento **nunca** é publicado sem ter sido analisado por alguém, seja a IA ou uma pessoa.

O autor vê a situação do evento em "Meus Eventos" ("Em revisão pela moderação" ou "Recusado pela moderação") e também um aviso na página do evento. Ao publicar ou salvar, ele recebe uma mensagem dizendo se o evento foi direto para o mural ou se está aguardando a moderação.

### A tela de revisão

Fica no painel, em **Moderação > Eventos em Revisão** (`/dashboard/event-reviews`).

* **Quem pode decidir:** Moderadores e Administradores da organização e Superadmins. O autor nunca revisa o próprio evento.
* **O que aparece em cada cartão:** o banner (borrado até a pessoa clicar em "Revelar banner"), título, descrição, local, dias, links (mostrados só como texto, sem clicar, porque podem ser justamente a parte perigosa), quem publicou e quando, e o que a IA disse: as suspeitas (por exemplo "golpe", "link suspeito") e uma explicação curta. Quando a IA não conseguiu analisar, aparece o motivo técnico.
* **Aprovar:** o evento passa a aparecer no mural e nos totens na hora.
* **Recusar:** o sistema pede confirmação. O evento nunca aparece para o público. O autor continua vendo o evento como recusado e, se editar, ele volta para a fila para alguém olhar de novo.
* Toda decisão fica registrada em **Auditoria** ("Evento aprovado na revisão" ou "Evento recusado na revisão").

Recusar um evento **não** aplica shadow ban no autor (diferente de rejeitar uma imagem na revisão de imagens).

### Relação com a revisão de imagens que já existia

A triagem de imagens com Sightengine e OpenAI continua funcionando como antes e tem a sua própria fila ("Imagens em Revisão"). A análise da DeepSeek é uma camada a mais, que olha o evento como um todo (texto, links e banner juntos). Por isso um evento pode estar nas duas filas: aprovar o evento não aprova a imagem, e o cartão da revisão de eventos avisa quando o banner também está aguardando na outra fila.

### Como configurar

1. Crie uma chave de API em https://platform.deepseek.com e coloque saldo na conta.
2. No `.env` do `apps/puppeteer`, preencha:

   | Variável | Obrigatória | Para que serve |
   |---|---|---|
   | `DEEPSEEK_API_KEY` | sim | A chave da DeepSeek. Sem ela o servidor não inicia, porque nenhum evento poderia ser analisado. |
   | `DEEPSEEK_MODEL` | não (padrão `deepseek-flash`) | O modelo usado. Precisa aceitar imagens para analisar os banners; o `deepseek-flash` aceita. |

3. Rode a migração do banco: `nub run db:migrate` (ela cria as colunas da revisão e da edição de eventos). Os eventos que já existiam ficam como aprovados.

### Custos e limites

* Cada criação, edição ou envio de banner faz **uma** chamada à DeepSeek. Mudar só o banner manda a imagem e o texto juntos.
* Cada chamada pode demorar alguns segundos, e o limite é de 25 segundos. Por isso publicar ou salvar um evento pode levar um pouco mais do que antes.
* Se o saldo acabar, nada quebra: os eventos novos simplesmente vão todos para a fila de revisão, com o motivo "sem saldo" (erro 402) visível para a moderação.
* O texto e o banner do evento são enviados para a API da DeepSeek, um serviço externo. Leve isso em conta na política de privacidade da instituição.

### Onde fica no código

| Arquivo | O que faz |
|---|---|
| `apps/puppeteer/src/io/content-review/deepseek.ts` | Conversa com a API da DeepSeek: monta as instruções, envia texto e imagem e lê a resposta. |
| `apps/puppeteer/src/handlers/event-review.ts` | As regras: quando um evento fica em revisão, a fila, aprovar e recusar. |
| `apps/puppeteer/src/handlers/events.ts` e `images.ts` | Chamam a análise ao criar, editar e enviar o banner, e escondem do público o que não está aprovado. |
| `apps/puppet-show/components/dashboard/event-reviews/` | A tela "Eventos em Revisão". |

Nos testes, a IA é trocada por uma versão falsa (`InMemoryContentReviewer`), então eles não gastam saldo nem precisam de internet.

## Tests

| App | Command |
|---|---|
| puppeteer | `nub run test` (in-memory IO, no server or external service needed) |
| puppet-show | `npm run test:unit`, `npm run test:stories`, `npm run test:e2e` (the end-to-end tests run against the real API) |
| puppet | `cmake --build build --target puppet-tests && ctest --test-dir build --output-on-failure` (pure modules; no network, Puppeteer or root) |

## Repository conventions

- Decisions are recorded as ADRs next to the app they affect (`apps/*/docs/adr`); decisions that span apps live in [docs/adr](docs/adr).
- Work is tracked in GitHub issues. See [docs/agents](docs/agents) for the issue tracker, triage labels and domain documentation conventions used by coding agents ([AGENTS.md](AGENTS.md)).
- Shared dependencies keep one version across all apps.
- The project runs on free tiers (Vercel Hobby and free plans of every external service), which is why the Wake-up uses a public broker.
- No mocks or simulated APIs in application code. If an endpoint does not exist, the interface does not offer the action.
- No silent fallbacks and no thrown errors for expected failures: errors are values, and every one is handled and shown to the user.
