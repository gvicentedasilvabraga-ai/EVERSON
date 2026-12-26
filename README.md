# E.V.E.R.S.O.N v2.0

Assistente de mesa fofo com olhos neon expressivos, interação por voz em português, IA (Gemini) e servidor Node.js leve — funciona tanto no **PC** quanto no **celular** (inclusive otimizado para aparelhos modestos como o **Redmi 8A**).

## Como ele funciona
O projeto tem duas partes bem leves que conversam em tempo real via WebSocket:
- **Servidor (Node.js):** processa os comandos, chama a IA Gemini, consulta clima/feriados/moedas, gerencia timers, salva a lista de tarefas e busca músicas/letras.
- **Interface (HTML/CSS/JS puro + PWA):** exibe o rosto animado, capta sua voz (`SpeechRecognition`), responde falando (`speechSynthesis`), toca bips fofos e reage a toques e sensores.

## Funcionalidades
- **Rosto expressivo (14 estados):** `ocioso`, `feliz`, `ouvindo`, `pensando`, `falando`, `carinho`, `apaixonado`, `surpreso`, `dancando`, `bravo`, `triste`, `confuso`, `tonto`, `dormindo`.
- **Interação de voz em pt-BR:** reconhece sua fala e responde falando com a boca animando e efeitos sonoros via Web Audio API.
- **IA Gemini com memória curta + ferramentas:**
  - Conversa livre com retorno estruturado em JSON (fala + emoção + ação).
  - **Clima** (OpenWeatherMap)
  - **Próximo feriado** (BrasilAPI)
  - **Conversor de moedas** (AwesomeAPI)
  - **Lista de tarefas** (salva localmente em `data/tarefas.json`)
  - **Timers** com alarme falado e vibração no celular
  - **Hora e data**
  - **Música + letra** (`yt-dlp` opcional + `lyrics.ovh`)
  - **Funciona sem chave Gemini:** comandos diretos (`!clima`, `!feriado`, `!moeda`, `!lista`, `!timer`, `!musica`, `!ajuda`) e frases simples continuam funcionando em modo local.

---

## Como usar no PC

### 1. Instalar e configurar
1. Tenha o **Node.js 18+** instalado (recomendado Node 20/22/24).
2. Instale as dependências:
   ```bash
   npm install
   ```
3. Copie `.env.example` para `.env`:
   - Linux/macOS: `cp .env.example .env`
   - Windows (PowerShell): `copy .env.example .env`
4. Preencha o `.env`:
   - `GEMINI_API_KEY`: sua chave do Google AI Studio *(opcional para modo local)*
   - `OPENWEATHER_API_KEY`: sua chave do OpenWeatherMap *(opcional, necessária apenas para clima)*
   - `GEMINI_MODEL`: padrão `gemini-3.5-flash-lite`
   - `DEFAULT_CITY`: cidade padrão para o clima (ex.: `São Paulo`)
5. *(Opcional — para baixar músicas)*: instale o `yt-dlp` e deixe-o disponível no `PATH` do sistema.

### 2. Iniciar no PC
```bash
npm start
```
Abra **`http://localhost:3000`** no navegador (Chrome ou Edge recomendados para suporte completo à voz).

### 3. Interagir no PC
- **Clique no rosto** ou no botão **Toque para falar** → ativa o microfone.
- **Botão `⌨` ou `☰`** → abre o painel lateral para digitar mensagens, ver/editar a lista de tarefas, acompanhar timers, ouvir música/letra e testar todas as 14 expressões.
- **Botão `🔊`** → liga/desliga voz e bips.
- **Botão `⛶`** → modo tela cheia.
- **Botão `🌙`** → coloca/tira o E.V.E.R.S.O.N do modo dormindo.
- Como o endereço é `http://localhost:3000`, o microfone funciona direto no navegador sem precisar de HTTPS.

---

## Como usar no celular (Android / Redmi 8A)

No celular você ganha extras:
- **Gestos no rosto:** 1 toque = falar (ou acordar); arrastar o dedo devagar = carinho (`carinho`); 3+ cutucadas rápidas = `bravo` ou `tonto`.
- **Sensores:** sacudir o celular = `tonto`.
- **Bateria:** exibe a porcentagem no topo e avisa se estiver ≤ 15%.
- **Wake Lock:** mantém a tela acesa enquanto estiver em uso na mesa.
- **Modo app (PWA):** toque em `⋮ → Adicionar à tela inicial` no Chrome para abrir em tela cheia sem barra de endereço.

> **Importante sobre microfone no Android:** o Chrome só libera o microfone em **contexto seguro** (`localhost` ou `HTTPS`). Escolha uma das 3 formas abaixo:

### Opção 1 — 100% no celular via Termux (24/7, sem precisar do PC)
1. Instale o **Termux** pela **F-Droid** *(evite a versão antiga da Play Store)*.
2. No Termux, instale o Node.js:
   ```bash
   pkg update && pkg upgrade -y
   pkg install nodejs -y
   ```
3. Copie a pasta do projeto para o celular (sem `node_modules`) com o seu `.env` e rode:
   ```bash
   npm install
   termux-wake-lock
   npm start
   ```
   *(Para reiniciar automaticamente se cair: `while true; do npm start; sleep 2; done`)*
4. No Chrome do celular, abra **`http://localhost:3000`** e adicione à tela inicial.
5. **Dica para Android/MIUI (Xiaomi):** defina a bateria do **Termux** e do **Chrome** como *Sem restrições* e trave os dois apps na tela de recentes para o sistema não fechá-los em segundo plano.

### Opção 2 — Servidor no PC + celular via USB (`adb reverse`)
1. Deixe `npm start` rodando no PC.
2. Conecte o celular por cabo USB com **Depuração USB** ativada e rode no PC:
   ```bash
   adb reverse tcp:3000 tcp:3000
   ```
3. No Chrome do celular, abra **`http://localhost:3000`** *(microfone liberado sem HTTPS)*.

### Opção 3 — Servidor no PC + celular via Wi-Fi (HTTPS)
1. Deixe `npm start` rodando no PC — no terminal ele mostra o endereço `http://IP-DO-SEU-PC:3000`.
2. Para liberar o **microfone no Wi-Fi**, coloque um certificado local em:
   - `certs/key.pem`
   - `certs/cert.pem`
3. Reinicie `npm start`: o servidor detecta os arquivos automaticamente e sobe em **HTTPS** + **WSS**.
4. Abra `https://IP-DO-SEU-PC:3000` no Chrome do celular.

*(Sem HTTPS no Wi-Fi, o rosto, os comandos digitados pelo botão `⌨`, a lista, os timers e a fala de resposta continuam funcionando normalmente.)*

---

## Exemplos de uso
- **Fala natural:** *"Como tá o clima em Curitiba?"*, *"Quando é o próximo feriado?"*, *"Quanto tá 50 dólares?"*, *"Anota comprar café"*, *"O que tem na minha lista?"*, *"Coloca um timer de 5 minutos"*, *"Toca Daft Punk - Instant Crush"*, *"Vai dormir"*.
- **Comandos rápidos:** `!clima São Paulo`, `!feriado`, `!moeda 100 USD BRL`, `!lista`, `!lista add leite`, `!lista rem leite`, `!lista limpar`, `!timer 2 min`, `!musica Artista - Música`, `!ajuda`.

## Otimizações de desempenho
- Zero frameworks e zero fontes/CDNs externas (leve em aparelhos com 2GB–4GB de RAM).
- Animações **somente** em `transform` e `opacity` (aceleradas por GPU).
- Sem `filter: blur()` ou `backdrop-filter` pesados; brilho feito com `radial-gradient` estático.
- Layout adaptado tanto para **retrato** quanto **paisagem**.
