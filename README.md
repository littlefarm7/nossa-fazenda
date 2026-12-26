# 🌻 Nossa Fazenda 💛 — Planejador de Stardew Valley

> **Para a minha Momolada <3 — Myrella.**
> Um cantinho só nosso pra planejar a fazenda dos nossos sonhos no Stardew Valley, juntinhos, em tempo real.

**Link:** **https://littlefarm7.github.io/nossa-fazenda/**

---

## O que dá pra fazer

- 🗺️ **Mapas oficiais e da comunidade** — Padrão, Praia, Quatro Cantos, Ilha Gengibre, Estufa, Celeiro, Galinheiro, Barracão e vários mapas de mods.
- 🏡 **Tudo do planner clássico** — construções, aspersores, espantalhos, colmeias, cabanas Junimo, árvores, animais de estimação do pomar, cultivos de todas as estações, pisos, cercas, decoração, camadas de restrição, contagem de objetos e destaque de alcance.
- 💌 **Plano compartilhado ao vivo** — toque em **Compartilhar** e crie um link mágico (com QR Code e botão pro WhatsApp). Quem abrir o link entra na mesma fazenda e edita junto, em tempo real.
- 💛 **Nosso cantinho** — nomes do casal, metas do jogo (checklist) e recadinhos, tudo salvo e sincronizado junto com o plano.
- 💬 **Chat estilo Stardew Valley** — aperte `T` (ou `Enter`) para abrir, `Enter` envia e `Esc` fecha. Fonte pixelada VT323, caixa de pergaminho com moldura de madeira, histórico escuro com nomes coloridos, mensagens antigas que aparecem e somem sozinhas (como no jogo), `PageUp`/`PageDown` para rolar, `/emote coração` (e mais 15 emoticons: feliz, riso, triste, raiva, surpresa, beijo, oi, girassol…), `/ajuda`, `/limpar`, botão `☺` com painel de emotes, balões de emote, somzinho de mensagem nova e botão 💬 para abrir no celular. O histórico fica salvo junto com o plano (últimas 60 mensagens) e aparece para quem entrar depois.
- 🏡 **Construções completas** — todos os sprites de construções foram corrigidos: celeiro, galinheiro, silo, moinho, estábulo, lago de peixes, obeliscos, cabanas, caixa de envio, junimo hut e outros agora aparecem inteiros (com telhado e torre), com ordenação de profundidade correta.
- 🆕 **Novas construções** — Galinheiro grande, Galinheiro de luxo, Celeiro de luxo, Barracão grande, Comedouro de pets, Comedouro de feno, Comedouro de pedra, Cabana da praia, Cabana do vizinho, Cabana rústica e Trailer.
- ⚙️ **Configurações** — inspirado no painel *Settings* do stardewplanner.com: Fazenda (todos os mapas), Estufa (Quebrada/Consertada), **Estação do ano** (Primavera, Verão, Outono e Inverno mudam o cenário do mapa Padrão), Colisão (ligada/desligada), Efeitos (destacar Aspersores, Espantalhos, Colmeias e Junimo), Grade, Sons do chat, **Zoom de 50% a 150%** e "Restaurar padrões". Tudo do plano é salvo e sincronizado com o amor; zoom e som são só do aparelho.
- 💾 **Salvos (4 espaços)** — inspirado no painel *Saves*: salve até 4 versões do plano neste aparelho, carregue (substitui o plano atual, com confirmação) ou apague; além de Salvar imagem (PNG), Exportar plano (.json) e Importar plano.
- 🧹 **Zerar cache** — botão no menu de download e no "Nosso cantinho" que limpa os dados locais do app (rascunho, planos em cache, nomes, slots, preferências), sai da sala atual e recarrega a página do zero (o plano da sala compartilhada não é apagado).
- 🌷 **Coração de flores** — um botão que carimba um coração de flores no mapa.
- 👋 **Oi e beijinho** — quando o amor está online, aparece um botãozinho pra mandar um oi (ou um beijinho) que chega na hora com direito a chuva de corações.
- ↩️ **Desfazer e refazer** (Ctrl+Z / Ctrl+Y), salvamento automático no aparelho e backup em `.json`.
- 🖼️ **Salvar o mapa como imagem (PNG)**.
- 📱 Funciona no computador, no tablet e no celular. Sem anúncios, sem cadastro, sem rastreamento.
- 💛 **Uma declaração de amor** para a Momolada <3 toda vez que o app abre.

## Como usar o link compartilhado

1. Abra o app e monte (ou comece) o plano de vocês.
2. Toque em **Compartilhar** → **Criar nosso link compartilhado**.
3. Mande o link (ou o QR Code) para o amor. Quem abrir o link entra na mesma sala e os dois passam a editar o mesmo mapa.
4. As mudanças aparecem no aparelho do outro em poucos segundos. Se os dois editarem ao mesmo tempo, as mudanças são **juntadas** (merge de 3 vias) em vez de uma apagar a outra.
5. O plano fica salvo automaticamente no aparelho de cada um. Se a internet cair, cada um continua editando e tudo se acerta quando a conexão voltar.

> 🤫 Guardem o link só entre vocês: qualquer pessoa com o link consegue ver e editar o plano (não há cadastro nem senha). O código da sala é aleatório e longo, então não dá pra adivinhar.

## Como funciona por dentro (sem servidor próprio)

O site é 100% estático (GitHub Pages). A colaboração usa o broker público **MQTT da HiveMQ** (`wss://broker.hivemq.com:8884/mqtt`):

- `nossafazenda/v1/<sala>/state` — mensagem **retida** (QoS 1) com o último plano + metas. Quem entra na sala recebe o plano na hora, mesmo que o outro esteja offline.
- `nossafazenda/v1/<sala>/presence` — quem está online agora (heartbeat + testamento MQTT).
- `nossafazenda/v1/<sala>/events` — oi, beijinho e "coração plantado".

Cada aparelho guarda o plano no `localStorage`. Conflitos são resolvidos comparando a última base sincronizada com a versão local e a remota (merge por célula de tile, por construção e por campo das metas).

Limitações conhecidas: por usar um broker público e gratuito, a retenção pode ser perdida se o broker for reiniciado (nesse caso o primeiro aparelho que reconectar reenvia o plano salvo nele). Para guardar uma cópia independente, use **Baixar backup (.json)**.

## Estrutura

```
index.html            página única do planejador (pt-BR)
css/style.css         estilo base do Stardew Planner v2 (Apache-2.0)
css/nossa.css         tema "Nossa Fazenda" + splash de amor + gaveta + modais
js/engine/            board/brush/building do planner (com pequenas adaptações)
js/data/              sprites, layouts e camadas de restrição
js/sync.js            sincronização em tempo real (MQTT + protocolo de merge)
js/app.js             aplicativo: UI, undo/redo, metas, coração, exportação, splash
vendor/               jQuery, Snap.svg, Foundation 5.5.3, Font Awesome 4.7, MQTT.js, qrcode-generator
img/                  sprites e mapas
fonts/                fontes do Font Awesome + VT323 (fonte pixelada do chat, OFL)
```

Rodar localmente:

```bash
python3 -m http.server 8080
# abra http://localhost:8080/
```

## Créditos e licença

Este projeto é uma versão carinhosa e adaptada do **[Stardew Planner v2](https://github.com/hpeinar/stardewplanner)** de **Henrik Peinar** (`hpeinar`), publicado sob a **Licença Apache 2.0** (veja `LICENSE.md` e `NOTICE.md`). O planejador original e seus contribuidores merecem todo o crédito pela base: mapas, sprites, layouts e a engine do tabuleiro.

Obrigado também a `/u/zaxcz` (imagens dos mapas), `/u/Jurk0wski` (tamanhos das construções), `/u/ThisIsMyName777`, **ClairelyClaire** (cultivos), **R3ality**, **upload.farm**, **Pathoschild/SMAPI** e toda a comunidade do Stardew Valley. Os sprites completos das construções (e as construções extras: celeiros/galinheiros grandes e de luxo, barracão grande, comedouros de pets e cabanas extras) e os cenários sazonais do mapa Padrão (Primavera, Verão, Outono e Inverno) foram aproveitados do **[stardewplanner.com](https://stardewplanner.com/)**, que também serviu de inspiração para o conjunto de funcionalidades (Settings com estação/zoom/efeitos, Salvos em 4 espaços, exportar/importar plano e salvar imagem). A fonte pixelada do chat é a **VT323** (SIL Open Font License).

**Stardew Valley** é criação de **ConcernedApe** (concernedape.com). Este é um projeto de fã, sem fins comerciais, sem anúncios e sem vínculo oficial — feito por amor à Momolada <3. 💛

Fontes adicionais: [MQTT.js](https://github.com/mqttjs/MQTT.js) (MIT), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT), [Foundation 5](https://get.foundation/) (MIT), [Font Awesome 4.7](https://fontawesome.com/v4/) (MIT), [jQuery](https://jquery.com/) (MIT), [Snap.svg](http://snapsvg.io/) (Apache-2.0).


---

## 🆕 Nossa Fazenda 2.0 (totalmente novo, inspirado no stardewplanner.com)

**Link:** https://littlefarm7.github.io/nossa-fazenda/novo/

Um planejador **reescrito do zero** (engine própria em Canvas 2D, sem Snap.svg), com o visual e as mecânicas do stardewplanner.com + o nosso cantinho do casal:

- Mapa em tela cheia com **barra lateral de categorias** (Construções, Caminhos e pisos, Cercas e luzes, Máquinas, Aspersores, Cultivos, Árvores e terreno) e painel de itens com miniaturas.
- Colocar construções, pintar tiles arrastando, **retângulo com Shift**, borracha (clique/arraste/botão direito), **mover construções** (✋), Ctrl+Z/Y.
- **Configurações**: mapa da fazenda, **Estação do ano** (Primavera/Verão/Outono/Inverno no mapa Padrão), **mostrar alcance dos aspersores**, grade, colisão e **zoom 50%–150%**.
- **Salvos** em 4 espaços, salvar imagem (PNG), exportar/importar plano (.json) e **zerar cache**.
- **Multiplayer** em tempo real (link + QR + WhatsApp), presença, "oi/beijinho", **chat estilo Stardew Valley** (`T` abre, `Enter` envia, `Esc` fecha, `/emote coração`, painel de emotes, balões, som, histórico compartilhado).
- **Recadinho da Momolada <3** (gaveta 💛) e a **declaração de amor** para Myrella toda vez que o app inicia.
