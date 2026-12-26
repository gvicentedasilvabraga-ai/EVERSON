const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const DATA_DIR = path.join(__dirname, '..', 'data');
const MEDIA_DIR = path.join(__dirname, '..', 'media');
const LIST_FILE = path.join(DATA_DIR, 'tarefas.json');

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(MEDIA_DIR)) fs.mkdirSync(MEDIA_DIR, { recursive: true });
}

ensureDirs();

function loadList() {
  try {
    if (!fs.existsSync(LIST_FILE)) return [];
    const data = JSON.parse(fs.readFileSync(LIST_FILE, 'utf-8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function saveList(items) {
  ensureDirs();
  fs.writeFileSync(LIST_FILE, JSON.stringify(items, null, 2), 'utf-8');
}

function addTask(texto) {
  const clean = String(texto || '').trim();
  if (!clean) {
    return {
      fala: 'O que você quer que eu anote na lista?',
      emocao: 'confuso',
      lista: loadList()
    };
  }
  const items = loadList();
  items.push({ id: Date.now(), texto: clean, feita: false });
  saveList(items);
  return {
    fala: `Anotado! "${clean}" está na sua lista.`,
    emocao: 'feliz',
    lista: items
  };
}

function getTasks() {
  const items = loadList();
  if (items.length === 0) {
    return {
      fala: 'Sua lista está vazia por enquanto.',
      emocao: 'ocioso',
      lista: items
    };
  }
  const resumo = items
    .map((it, idx) => `${idx + 1}. ${it.feita ? '[x] ' : ''}${it.texto}`)
    .join(', ');
  const fala =
    items.length === 1
      ? `Você tem 1 item na lista: ${items[0].texto}.`
      : `Você tem ${items.length} itens na lista: ${resumo}.`;
  return { fala, emocao: 'feliz', lista: items };
}

function removeTask(query) {
  const items = loadList();
  if (items.length === 0) {
    return { fala: 'Sua lista já está vazia.', emocao: 'ocioso', lista: items };
  }
  const q = String(query || '').trim().toLowerCase();
  if (!q) {
    return {
      fala: 'Me diga o número ou o nome do item que quer remover.',
      emocao: 'confuso',
      lista: items
    };
  }

  let index = -1;
  const num = Number.parseInt(q, 10);
  if (String(num) === q && num >= 1 && num <= items.length) {
    index = num - 1;
  } else {
    index = items.findIndex((it) => it.texto.toLowerCase().includes(q));
  }

  if (index === -1) {
    return {
      fala: `Não achei "${query}" na sua lista.`,
      emocao: 'triste',
      lista: items
    };
  }

  const [removed] = items.splice(index, 1);
  saveList(items);
  return {
    fala: `Removi "${removed.texto}" da sua lista.`,
    emocao: 'feliz',
    lista: items
  };
}

function clearTasks() {
  saveList([]);
  return {
    fala: 'Prontinho, limpei toda a sua lista.',
    emocao: 'feliz',
    lista: []
  };
}

function formatDatePtBr(isoDate) {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

async function getWeather(cidadeInput) {
  const cidade = String(cidadeInput || '').trim() || process.env.DEFAULT_CITY || 'São Paulo';
  const apiKey = process.env.OPENWEATHER_API_KEY;
  if (!apiKey) {
    return {
      fala: `Para consultar o clima de ${cidade}, adicione sua OPENWEATHER_API_KEY no arquivo .env.`,
      emocao: 'confuso'
    };
  }

  const url = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(cidade)}&appid=${encodeURIComponent(apiKey)}&units=metric&lang=pt_br`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const dados = await res.json();
    if (!res.ok || Number(dados.cod) !== 200) {
      return {
        fala: `Não consegui encontrar o clima para ${cidade}.`,
        emocao: 'triste'
      };
    }

    const temp = Math.round(dados.main.temp);
    const sensacao = Math.round(dados.main.feels_like);
    const desc = dados.weather?.[0]?.description || 'tempo indefinido';
    const descLower = desc.toLowerCase();
    let emocao = 'feliz';
    if (descLower.includes('chuva') || descLower.includes('tempest') || descLower.includes('garoa')) {
      emocao = 'triste';
    } else if (descLower.includes('nublad') || descLower.includes('névoa') || descLower.includes('neblina')) {
      emocao = 'ocioso';
    }

    return {
      fala: `Em ${dados.name} está fazendo ${temp} graus, sensação de ${sensacao}, com ${desc}.`,
      emocao,
      clima: {
        cidade: dados.name,
        temp,
        sensacao,
        descricao: desc
      }
    };
  } catch {
    return {
      fala: `Deu erro de conexão ao buscar o clima de ${cidade}.`,
      emocao: 'triste'
    };
  }
}

async function getNextHoliday() {
  const hoje = new Date();
  const hojeStr = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;

  async function fetchYear(year) {
    const res = await fetch(`https://brasilapi.com.br/api/feriados/v1/${year}`, {
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  try {
    let feriados = await fetchYear(hoje.getFullYear());
    let proximo = feriados.find((f) => f.date >= hojeStr);

    // Fix pós-Natal: se acabaram os feriados do ano, busca o próximo ano
    if (!proximo) {
      feriados = await fetchYear(hoje.getFullYear() + 1);
      proximo = feriados[0];
    }

    if (!proximo) {
      return { fala: 'Não encontrei o próximo feriado.', emocao: 'confuso' };
    }

    const dataObj = new Date(`${proximo.date}T12:00:00`);
    const hojeMid = new Date(`${hojeStr}T12:00:00`);
    const diffDias = Math.round((dataObj - hojeMid) / (1000 * 60 * 60 * 24));
    const quando =
      diffDias === 0
        ? 'é hoje!'
        : diffDias === 1
          ? 'é amanhã!'
          : `faltam ${diffDias} dias.`;

    return {
      fala: `O próximo feriado é ${proximo.name}, em ${formatDatePtBr(proximo.date)} — ${quando}`,
      emocao: diffDias <= 7 ? 'feliz' : 'ocioso'
    };
  } catch {
    return {
      fala: 'Não consegui consultar os feriados agora.',
      emocao: 'triste'
    };
  }
}

const CURRENCY_ALIASES = {
  dolar: 'USD',
  dolares: 'USD',
  dólar: 'USD',
  dólares: 'USD',
  usd: 'USD',
  euro: 'EUR',
  euros: 'EUR',
  eur: 'EUR',
  libra: 'GBP',
  libras: 'GBP',
  gbp: 'GBP',
  iene: 'JPY',
  ienes: 'JPY',
  jpy: 'JPY',
  bitcoin: 'BTC',
  btc: 'BTC',
  peso: 'ARS',
  ars: 'ARS',
  real: 'BRL',
  reais: 'BRL',
  brl: 'BRL'
};

function normalizeCurrency(code) {
  const key = String(code || '').trim().toLowerCase();
  return CURRENCY_ALIASES[key] || key.toUpperCase();
}

async function convertCurrency(valorInput = 1, deInput = 'USD', paraInput = 'BRL') {
  const valor = Number(String(valorInput).replace(',', '.')) || 1;
  const de = normalizeCurrency(deInput);
  const para = normalizeCurrency(paraInput);

  if (de === para) {
    return { fala: `${valor} ${de} continua sendo ${valor} ${para}!`, emocao: 'feliz' };
  }

  try {
    const pair = `${de}-${para}`;
    const res = await fetch(`https://economia.awesomeapi.com.br/json/last/${pair}`, {
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) {
      return {
        fala: `Não consegui converter de ${de} para ${para}.`,
        emocao: 'confuso'
      };
    }
    const json = await res.json();
    const info = json[`${de}${para}`];
    if (!info || !info.bid) {
      return {
        fala: `Cotação de ${de} para ${para} não encontrada.`,
        emocao: 'confuso'
      };
    }
    const taxa = Number(info.bid);
    const total = valor * taxa;
    const fmtValor = valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    const fmtTotal = total.toLocaleString('pt-BR', {
      minimumFractionDigits: total < 1 ? 4 : 2,
      maximumFractionDigits: total < 1 ? 4 : 2
    });
    return {
      fala: `${fmtValor} ${de} equivale a cerca de ${fmtTotal} ${para}.`,
      emocao: 'feliz'
    };
  } catch {
    return {
      fala: 'Falhou a conexão com a cotação de moedas agora.',
      emocao: 'triste'
    };
  }
}

function getDateTime() {
  const agora = new Date();
  const hora = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const data = agora.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });
  return {
    fala: `Agora são ${hora}, ${data}.`,
    emocao: 'ocioso'
  };
}

function findYtDlpBinary() {
  const candidates = [
    'yt-dlp',
    path.join(process.env.LOCALAPPDATA || '', 'Python', 'bin', 'yt-dlp.exe')
  ];
  for (const bin of candidates) {
    if (!bin) continue;
    if (bin === 'yt-dlp' || fs.existsSync(bin)) {
      return bin;
    }
  }
  return null;
}

function cleanOldMedia() {
  ensureDirs();
  for (const file of fs.readdirSync(MEDIA_DIR)) {
    if (file.startsWith('musica_atual.')) {
      try {
        fs.unlinkSync(path.join(MEDIA_DIR, file));
      } catch {
        // ignora se estiver em uso
      }
    }
  }
}

function runYtDlp(query) {
  return new Promise((resolve) => {
    const bin = findYtDlpBinary();
    if (!bin) {
      return resolve({ ok: false, motivo: 'yt-dlp não encontrado neste PC.' });
    }

    cleanOldMedia();
    const outTpl = path.join(MEDIA_DIR, 'musica_atual.%(ext)s');
    const args = [
      '-f',
      'bestaudio[ext=m4a]/bestaudio[ext=mp3]/bestaudio[ext=webm]/bestaudio',
      '--no-playlist',
      '--max-filesize',
      '20M',
      '-o',
      outTpl,
      '--quiet',
      '--no-warnings',
      `ytsearch1:${query} official audio`
    ];

    execFile(bin, args, { timeout: 60000 }, (err) => {
      if (err) {
        return resolve({ ok: false, motivo: 'Não consegui baixar o áudio agora.' });
      }
      const files = fs.readdirSync(MEDIA_DIR).filter((f) => f.startsWith('musica_atual.'));
      if (!files.length) {
        return resolve({ ok: false, motivo: 'Nenhum arquivo de áudio foi gerado.' });
      }
      resolve({ ok: true, filename: files[0], url: `/media/${files[0]}?t=${Date.now()}` });
    });
  });
}

async function fetchLyrics(artista, titulo) {
  if (!artista || !titulo) return '';
  try {
    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artista)}/${encodeURIComponent(titulo)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return '';
    const json = await res.json();
    return typeof json.lyrics === 'string' ? json.lyrics.trim() : '';
  } catch {
    return '';
  }
}

async function playMusic(rawQuery) {
  const query = String(rawQuery || '').trim();
  if (!query) {
    return {
      fala: 'Me diga o nome da música. Por exemplo: toca Daft Punk - Instant Crush.',
      emocao: 'confuso'
    };
  }

  let artista = '';
  let titulo = query;
  if (query.includes('-')) {
    const parts = query.split('-', 2);
    artista = parts[0].trim();
    titulo = parts[1].trim();
  }

  const [letra, download] = await Promise.all([
    fetchLyrics(artista, titulo),
    runYtDlp(query)
  ]);

  if (!download.ok) {
    return {
      fala: letra
        ? `Não consegui baixar o áudio de ${titulo}, mas encontrei a letra!`
        : `Não consegui baixar ${query} agora. (${download.motivo})`,
      emocao: letra ? 'feliz' : 'triste',
      musica: letra
        ? {
            titulo: artista ? `${artista} - ${titulo}` : titulo,
            url: null,
            letra
          }
        : undefined
    };
  }

  return {
    fala: `Tocando ${artista ? `${titulo} de ${artista}` : titulo}!`,
    emocao: 'dancando',
    musica: {
      titulo: artista ? `${artista} - ${titulo}` : titulo,
      url: download.url,
      letra: letra || 'Letra não encontrada para esta faixa.'
    }
  };
}

function getHelpText() {
  return {
    fala: 'Você pode conversar comigo naturalmente, ou pedir clima, próximo feriado, conversão de moedas, lista de tarefas, timer, música, hora ou pedir para eu dormir. Também aceito comandos com exclamação, tipo !clima, !feriado, !moeda, !lista, !timer e !musica.',
    emocao: 'feliz'
  };
}

module.exports = {
  DATA_DIR,
  MEDIA_DIR,
  loadList,
  addTask,
  getTasks,
  removeTask,
  clearTasks,
  getWeather,
  getNextHoliday,
  convertCurrency,
  getDateTime,
  playMusic,
  getHelpText
};
