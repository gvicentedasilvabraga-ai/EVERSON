const EMOCOES_VALIDAS = new Set([
  'ocioso',
  'feliz',
  'pensando',
  'bravo',
  'triste',
  'surpreso',
  'carinho',
  'confuso',
  'dormindo',
  'dancando',
  'apaixonado',
  'tonto'
]);

const SYSTEM_PROMPT = `Você é o E.V.E.R.S.O.N., um assistente pessoal fofinho, esperto e levemente inspirado no Jarvis.
Ele vive dentro de um celular na mesa do usuário com dois olhinhos neon expressivos.

Regras de resposta:
- Responda SEMPRE em português do Brasil, de forma curta, carismática, natural e boa para leitura em voz alta (sem markdown, sem emojis excessivos, 1 a 2 frases quando possível).
- Retorne SEMPRE um JSON válido com este formato exato:
{
  "fala": "texto que você vai dizer ao usuário",
  "emocao": "uma das emocoes: ocioso | feliz | pensando | bravo | triste | surpreso | carinho | confuso | dormindo | dancando | apaixonado | tonto",
  "acao": "nenhuma | clima | feriado | moeda | lista_ver | lista_add | lista_rem | lista_limpar | timer | musica | hora | ajuda | dormir | acordar",
  "param": {}
}

Quando usar cada "acao" e seu "param":
- "clima": { "cidade": "Nome da cidade" } (se não falar a cidade, deixe "")
- "feriado": {}
- "moeda": { "valor": 1, "de": "USD", "para": "BRL" }
- "lista_ver": {}
- "lista_add": { "item": "texto do item" }
- "lista_rem": { "item": "nome ou número do item" }
- "lista_limpar": {}
- "timer": { "segundos": 60, "motivo": "opcional" }
- "musica": { "busca": "Artista - Música" }
- "hora": {}
- "ajuda": {}
- "dormir": {}
- "acordar": {}
- "nenhuma": {} (para conversa livre, piadas, dúvidas gerais)

Quando acionar uma ferramenta (ex: clima, feriado, moeda, musica), coloque em "fala" apenas uma frase curtinha de transição (ex: "Deixa eu ver o clima!"), pois o sistema substituirá pela resposta real.`;

const history = [];
const MAX_HISTORY = 10;

function sanitizeAiResult(parsed) {
  const emocao = EMOCOES_VALIDAS.has(parsed?.emocao) ? parsed.emocao : 'feliz';
  const fala = typeof parsed?.fala === 'string' && parsed.fala.trim()
    ? parsed.fala.trim()
    : 'Entendi! Mas acabei me enrolando na resposta.';
  const acao = typeof parsed?.acao === 'string' ? parsed.acao.trim() : 'nenhuma';
  const param = parsed?.param && typeof parsed.param === 'object' ? parsed.param : {};
  return { fala, emocao, acao, param };
}

function parseJsonSafe(rawText) {
  if (!rawText) return null;
  try {
    return JSON.parse(rawText);
  } catch {
    const start = rawText.indexOf('{');
    const end = rawText.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(rawText.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function localIntentFallback(text) {
  const t = text.trim();
  const lower = t.toLowerCase();

  // Comandos rápidos sem IA
  if (lower === 'ajuda' || lower === '!ajuda' || lower.includes('o que você faz') || lower.includes('o que voce faz')) {
    return { acao: 'ajuda', param: {}, emocao: 'feliz', fala: '' };
  }
  if (lower.includes('vai dormir') || lower.includes('boa noite') || lower === '!dormir') {
    return { acao: 'dormir', param: {}, emocao: 'dormindo', fala: 'Boa noite! Vou tirar um cochilo aqui.' };
  }
  if (lower === 'acorda' || lower === 'acordar' || lower === '!acordar') {
    return { acao: 'acordar', param: {}, emocao: 'feliz', fala: 'Bom dia! Já acordei, tô prontinho!' };
  }
  if (lower.startsWith('!clima')) {
    return { acao: 'clima', param: { cidade: t.slice(6).trim() }, emocao: 'pensando', fala: '' };
  }
  if (lower.includes('clima') || lower.includes('tempo em') || lower.includes('previsão')) {
    const m = t.match(/(?:clima|tempo)\s+(?:em|de|no|na)\s+([a-zÀ-ú\s]+)/i);
    return { acao: 'clima', param: { cidade: m ? m[1].trim() : '' }, emocao: 'pensando', fala: '' };
  }
  if (lower === '!feriado' || lower.includes('próximo feriado') || lower.includes('proximo feriado')) {
    return { acao: 'feriado', param: {}, emocao: 'pensando', fala: '' };
  }
  if (lower.startsWith('!moeda')) {
    const parts = t.slice(6).trim().split(/\s+/).filter(Boolean);
    const valor = Number((parts[0] || '1').replace(',', '.'));
    if (!Number.isNaN(valor) && parts.length >= 2) {
      return {
        acao: 'moeda',
        param: { valor, de: parts[1], para: parts[2] || 'BRL' },
        emocao: 'pensando',
        fala: ''
      };
    }
    return {
      acao: 'moeda',
      param: { valor: 1, de: parts[0] || 'USD', para: parts[1] || 'BRL' },
      emocao: 'pensando',
      fala: ''
    };
  }
  if (lower.includes('dólar') || lower.includes('dolar') || lower.includes('euro')) {
    const valMatch = t.match(/(\d+(?:[.,]\d+)?)/);
    const valor = valMatch ? Number(valMatch[1].replace(',', '.')) : 1;
    const de = lower.includes('euro') ? 'EUR' : 'USD';
    return { acao: 'moeda', param: { valor, de, para: 'BRL' }, emocao: 'pensando', fala: '' };
  }
  if (lower.startsWith('!lista')) {
    const rest = t.slice(6).trim();
    if (!rest || rest.toLowerCase() === 'ver') return { acao: 'lista_ver', param: {}, emocao: 'pensando', fala: '' };
    if (rest.toLowerCase() === 'limpar') return { acao: 'lista_limpar', param: {}, emocao: 'pensando', fala: '' };
    if (rest.toLowerCase().startsWith('add ')) return { acao: 'lista_add', param: { item: rest.slice(4).trim() }, emocao: 'pensando', fala: '' };
    if (rest.toLowerCase().startsWith('rem ')) return { acao: 'lista_rem', param: { item: rest.slice(4).trim() }, emocao: 'pensando', fala: '' };
    return { acao: 'lista_add', param: { item: rest }, emocao: 'pensando', fala: '' };
  }
  if (lower.startsWith('anota ') || lower.startsWith('adiciona na lista ')) {
    const item = t.replace(/^(anota|adiciona na lista)\s+/i, '').trim();
    return { acao: 'lista_add', param: { item }, emocao: 'pensando', fala: '' };
  }
  if (lower.includes('minha lista') || lower.includes('ver lista')) {
    return { acao: 'lista_ver', param: {}, emocao: 'pensando', fala: '' };
  }
  if (lower.startsWith('!musica') || lower.startsWith('!música') || lower.startsWith('toca ')) {
    const busca = t.replace(/^(!m[uú]sica|toca)\s*/i, '').trim();
    return { acao: 'musica', param: { busca }, emocao: 'pensando', fala: '' };
  }
  if (lower.startsWith('!timer') || lower.includes('timer de') || lower.includes('alarme de')) {
    const secMatch = t.match(/(\d+)\s*(seg|segundo|segundos|s\b)/i);
    const minMatch = t.match(/(\d+)\s*(min|minuto|minutos|m\b)/i);
    const hrMatch = t.match(/(\d+)\s*(hora|horas|h\b)/i);
    let segundos = 0;
    if (hrMatch) segundos += Number(hrMatch[1]) * 3600;
    if (minMatch) segundos += Number(minMatch[1]) * 60;
    if (secMatch) segundos += Number(secMatch[1]);
    if (!segundos) {
      const bare = t.match(/(\d+)/);
      if (bare) segundos = Number(bare[1]) * 60;
    }
    return { acao: 'timer', param: { segundos, motivo: '' }, emocao: 'feliz', fala: '' };
  }
  if (lower.includes('que horas') || lower === '!hora' || lower.includes('que dia é hoje')) {
    return { acao: 'hora', param: {}, emocao: 'ocioso', fala: '' };
  }

  return null;
}

function localChatFallback(text) {
  const lower = text.toLowerCase();
  if (/^(oi|ol[aá]|e a[ií]|fala|bom dia|boa tarde)\b/.test(lower)) {
    return {
      fala: 'Oi! Eu sou o Everson! Tô pronto para te ajudar — pode pedir clima, feriado, moeda, lista, timer ou música!',
      emocao: 'feliz',
      acao: 'nenhuma',
      param: {}
    };
  }
  if (lower.includes('obrigad') || lower.includes('valeu')) {
    return {
      fala: 'Imagina! Sempre feliz em ajudar você!',
      emocao: 'apaixonado',
      acao: 'nenhuma',
      param: {}
    };
  }
  if (lower.includes('fofo') || lower.includes('lindo') || lower.includes('bonito') || lower.includes('te amo')) {
    return {
      fala: 'Ah, para! Assim meus olhinhos ficam até mais brilhantes!',
      emocao: 'apaixonado',
      acao: 'nenhuma',
      param: {}
    };
  }
  if (lower.includes('feio') || lower.includes('bobo') || lower.includes('chato')) {
    return {
      fala: 'Ei! Não fala assim comigo, eu tenho sentimentos digitais!',
      emocao: 'bravo',
      acao: 'nenhuma',
      param: {}
    };
  }
  if (lower.includes('piada')) {
    const piadas = [
      'Por que o robô foi ao médico? Porque ele estava com um vírus!',
      'O que o byte disse para o bit? Nos vemos no bus!',
      'Por que meu olho nunca cansa? Porque eu tenho CSS otimizado!'
    ];
    return {
      fala: piadas[Math.floor(Math.random() * piadas.length)],
      emocao: 'feliz',
      acao: 'nenhuma',
      param: {}
    };
  }

  return {
    fala: 'Para conversar livremente sobre qualquer assunto, é só colocar sua GEMINI_API_KEY no arquivo .env! Enquanto isso já sei clima, feriado, moedas, lista, timer, hora e música.',
    emocao: 'confuso',
    acao: 'nenhuma',
    param: {}
  };
}

async function askBrain(userText) {
  const direct = localIntentFallback(userText);
  if (direct) return direct;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return localChatFallback(userText);
  }

  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = [
    ...history.map((h) => ({ role: h.role, parts: [{ text: h.text }] })),
    { role: 'user', parts: [{ text: userText }] }
  ];

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 300,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[IA] Erro Gemini:', res.status, errBody.slice(0, 300));
      return {
        fala: 'Tive um probleminha para falar com minha IA agora. Confere sua chave e modelo no .env!',
        emocao: 'triste',
        acao: 'nenhuma',
        param: {}
      };
    }

    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = parseJsonSafe(rawText);
    const result = parsed
      ? sanitizeAiResult(parsed)
      : { fala: rawText.trim() || 'Não entendi bem, pode repetir?', emocao: 'confuso', acao: 'nenhuma', param: {} };

    history.push({ role: 'user', text: userText });
    history.push({ role: 'model', text: JSON.stringify(result) });
    while (history.length > MAX_HISTORY * 2) {
      history.shift();
    }

    return result;
  } catch (err) {
    console.error('[IA] Falha de conexão:', err.message);
    return {
      fala: 'Ops, a conexão com a IA deu erro agora. Tenta de novo daqui a pouco!',
      emocao: 'triste',
      acao: 'nenhuma',
      param: {}
    };
  }
}

function clearHistory() {
  history.length = 0;
}

module.exports = { askBrain, clearHistory, EMOCOES_VALIDAS };
