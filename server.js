const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');

const { loadEnv } = require('./lib/env');
loadEnv();

const { askBrain, clearHistory, EMOCOES_VALIDAS } = require('./lib/ai');
const tools = require('./lib/tools');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const CERTS_DIR = path.join(__dirname, 'certs');
const KEY_PATH = path.join(CERTS_DIR, 'key.pem');
const CERT_PATH = path.join(CERTS_DIR, 'cert.pem');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.webm': 'audio/webm',
  '.ogg': 'audio/ogg'
};

let estadoAtual = 'ocioso';
let dormindo = false;
const activeTimers = new Map();

function broadcast(payload) {
  const msg = typeof payload === 'string' ? payload : JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(msg);
    }
  }
}

// API compatível com o projeto original: setRosto('feliz')
function setRosto(estado) {
  if (!EMOCOES_VALIDAS.has(estado) && estado !== 'ouvindo' && estado !== 'falando') {
    return;
  }
  estadoAtual = estado;
  broadcast({ tipo: 'estado', estado });
}

function getTimerList() {
  return Array.from(activeTimers.values()).map((t) => ({
    id: t.id,
    motivo: t.motivo,
    terminaEm: t.terminaEm
  }));
}

function scheduleTimer(segundosRaw, motivoRaw = '') {
  const segundos = Math.max(1, Math.min(86400, Number(segundosRaw) || 0));
  if (!segundos || Number.isNaN(segundos)) {
    return {
      fala: 'Me diga quanto tempo você quer no timer, por exemplo: timer de 5 minutos.',
      emocao: 'confuso'
    };
  }
  const id = String(Date.now()) + Math.floor(Math.random() * 100);
  const motivo = String(motivoRaw || '').trim();
  const terminaEm = Date.now() + segundos * 1000;

  const handle = setTimeout(() => {
    activeTimers.delete(id);
    const falaFinal = motivo
      ? `Atenção! Seu timer para ${motivo} acabou!`
      : 'Pi pi pi! Seu timer acabou!';
    setRosto('surpreso');
    broadcast({
      tipo: 'alerta',
      fala: falaFinal,
      emocao: 'surpreso',
      timers: getTimerList()
    });
  }, segundos * 1000);

  activeTimers.set(id, { id, motivo, terminaEm, handle });

  const mins = Math.floor(segundos / 60);
  const secs = segundos % 60;
  let tempoTxt = '';
  if (mins > 0 && secs > 0) tempoTxt = `${mins} minutos e ${secs} segundos`;
  else if (mins > 0) tempoTxt = `${mins} ${mins === 1 ? 'minuto' : 'minutos'}`;
  else tempoTxt = `${secs} ${secs === 1 ? 'segundo' : 'segundos'}`;

  return {
    fala: motivo
      ? `Timer de ${tempoTxt} iniciado para ${motivo}!`
      : `Timer de ${tempoTxt} iniciado! Eu te aviso quando acabar.`,
    emocao: 'feliz',
    timers: getTimerList()
  };
}

function cancelTimer(id) {
  const t = activeTimers.get(id);
  if (!t) return false;
  clearTimeout(t.handle);
  activeTimers.delete(id);
  broadcast({ tipo: 'timers', timers: getTimerList() });
  return true;
}

async function handleUserText(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return;

  console.log(`[VOZ/TXT] "${text}"`);
  setRosto('pensando');

  const decision = await askBrain(text);
  let resposta = {
    fala: decision.fala,
    emocao: decision.emocao,
    acao: decision.acao
  };

  try {
    switch (decision.acao) {
      case 'clima':
        resposta = { ...resposta, ...(await tools.getWeather(decision.param?.cidade)) };
        break;
      case 'feriado':
        resposta = { ...resposta, ...(await tools.getNextHoliday()) };
        break;
      case 'moeda':
        resposta = {
          ...resposta,
          ...(await tools.convertCurrency(
            decision.param?.valor,
            decision.param?.de,
            decision.param?.para
          ))
        };
        break;
      case 'lista_ver':
        resposta = { ...resposta, ...tools.getTasks() };
        break;
      case 'lista_add':
        resposta = { ...resposta, ...tools.addTask(decision.param?.item) };
        break;
      case 'lista_rem':
        resposta = { ...resposta, ...tools.removeTask(decision.param?.item) };
        break;
      case 'lista_limpar':
        resposta = { ...resposta, ...tools.clearTasks() };
        break;
      case 'timer':
        resposta = {
          ...resposta,
          ...scheduleTimer(decision.param?.segundos, decision.param?.motivo)
        };
        break;
      case 'musica':
        broadcast({
          tipo: 'status',
          texto: 'Buscando música e letra...'
        });
        resposta = { ...resposta, ...(await tools.playMusic(decision.param?.busca)) };
        break;
      case 'hora':
        resposta = { ...resposta, ...tools.getDateTime() };
        break;
      case 'ajuda':
        resposta = { ...resposta, ...tools.getHelpText() };
        break;
      case 'dormir':
        dormindo = true;
        resposta.emocao = 'dormindo';
        break;
      case 'acordar':
        dormindo = false;
        resposta.emocao = 'feliz';
        break;
      default:
        break;
    }
  } catch (err) {
    console.error('[TOOL] Erro:', err);
    resposta = {
      fala: 'Ops, deu um erro aqui ao executar esse comando.',
      emocao: 'triste'
    };
  }

  if (decision.acao !== 'dormir' && dormindo) {
    dormindo = false;
  }

  estadoAtual = resposta.emocao || 'feliz';
  broadcast({
    tipo: 'resposta',
    entrada: text,
    fala: resposta.fala,
    emocao: estadoAtual,
    dormindo,
    lista: resposta.lista || tools.loadList(),
    timers: resposta.timers || getTimerList(),
    musica: resposta.musica || null
  });

  return resposta;
}

function safeJoin(baseDir, reqPath) {
  const normalized = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(baseDir, normalized);
  if (!fullPath.startsWith(baseDir)) return null;
  return fullPath;
}

function serveFileWithRange(req, res, filePath) {
  if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Não encontrado');
  }

  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const range = req.headers.range;

  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    const start = match && match[1] ? Number.parseInt(match[1], 10) : 0;
    const end = match && match[2] ? Number.parseInt(match[2], 10) : stat.size - 1;
    if (start >= stat.size || end >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      return res.end();
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': contentType
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Length': stat.size,
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
  });
  fs.createReadStream(filePath).pipe(res);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 64 * 1024) {
        reject(new Error('Payload muito grande'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

async function handleRequest(req, res) {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  if (pathname === '/api/status' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(
      JSON.stringify({
        ok: true,
        nome: 'E.V.E.R.S.O.N',
        estado: estadoAtual,
        dormindo,
        iaAtiva: Boolean(process.env.GEMINI_API_KEY),
        climaAtivo: Boolean(process.env.OPENWEATHER_API_KEY),
        modelo: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        timers: getTimerList(),
        listaCount: tools.loadList().length
      })
    );
  }

  if (pathname === '/api/lista' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ lista: tools.loadList() }));
  }

  if (pathname === '/api/ask' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const result = await handleUserText(body.texto);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(result || { ok: false }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ erro: err.message }));
    }
  }

  if (pathname.startsWith('/media/')) {
    const filePath = safeJoin(tools.MEDIA_DIR, pathname.slice('/media/'.length));
    return serveFileWithRange(req, res, filePath);
  }

  const target = pathname === '/' ? 'index.html' : pathname.slice(1);
  const filePath = safeJoin(PUBLIC_DIR, target);
  if (!filePath || !fs.existsSync(filePath)) {
    return serveFileWithRange(req, res, path.join(PUBLIC_DIR, 'index.html'));
  }
  return serveFileWithRange(req, res, filePath);
}

const useHttps = fs.existsSync(KEY_PATH) && fs.existsSync(CERT_PATH);
const server = useHttps
  ? https.createServer(
      { key: fs.readFileSync(KEY_PATH), cert: fs.readFileSync(CERT_PATH) },
      handleRequest
    )
  : http.createServer(handleRequest);

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws.send(
    JSON.stringify({
      tipo: 'init',
      estado: estadoAtual,
      dormindo,
      iaAtiva: Boolean(process.env.GEMINI_API_KEY),
      climaAtivo: Boolean(process.env.OPENWEATHER_API_KEY),
      lista: tools.loadList(),
      timers: getTimerList()
    })
  );

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    switch (msg.tipo) {
      case 'fala':
        await handleUserText(msg.texto);
        break;
      case 'estado':
        setRosto(msg.estado);
        break;
      case 'lista_add': {
        const res = tools.addTask(msg.texto);
        broadcast({ tipo: 'lista', lista: res.lista });
        break;
      }
      case 'lista_rem': {
        const res = tools.removeTask(msg.query);
        broadcast({ tipo: 'lista', lista: res.lista });
        break;
      }
      case 'lista_limpar': {
        const res = tools.clearTasks();
        broadcast({ tipo: 'lista', lista: res.lista });
        break;
      }
      case 'timer_cancel':
        cancelTimer(msg.id);
        break;
      case 'limpar_memoria':
        clearHistory();
        broadcast({
          tipo: 'resposta',
          entrada: '',
          fala: 'Memória da conversa limpinha!',
          emocao: 'feliz',
          lista: tools.loadList(),
          timers: getTimerList(),
          musica: null
        });
        break;
      case 'ping':
        ws.send(JSON.stringify({ tipo: 'pong' }));
        break;
      default:
        break;
    }
  });
});

function getLocalIps() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    const proto = useHttps ? 'https' : 'http';
    console.log('');
    console.log('==============================================');
    console.log(`  E.V.E.R.S.O.N online (${proto.toUpperCase()})`);
    console.log(`  PC:     ${proto}://localhost:${PORT}`);
    for (const ip of getLocalIps()) {
      console.log(`  Wi-Fi:  ${proto}://${ip}:${PORT}`);
    }
    console.log(`  IA:     ${process.env.GEMINI_API_KEY ? 'Gemini ativo' : 'Modo local (configure GEMINI_API_KEY no .env)'}`);
    console.log(`  Clima:  ${process.env.OPENWEATHER_API_KEY ? 'Ativo' : 'Configure OPENWEATHER_API_KEY no .env'}`);
    console.log('==============================================');
    console.log('');
  });
}

module.exports = { setRosto, server, handleUserText };
