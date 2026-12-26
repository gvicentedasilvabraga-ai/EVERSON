(() => {
  'use strict';

  const rosto = document.getElementById('rosto');
  const stage = document.getElementById('stage');
  const legenda = document.getElementById('legenda');
  const timerPill = document.getElementById('timer-pill');
  const connDot = document.getElementById('conn-dot');
  const hudClock = document.getElementById('hud-clock');
  const hudBattery = document.getElementById('hud-battery');
  const btnSound = document.getElementById('btn-sound');
  const btnFullscreen = document.getElementById('btn-fullscreen');
  const btnMenu = document.getElementById('btn-menu');
  const btnCloseDrawer = document.getElementById('btn-close-drawer');
  const btnMic = document.getElementById('btn-mic');
  const micLabel = document.getElementById('mic-label');
  const btnSleep = document.getElementById('btn-sleep');
  const btnOpenChat = document.getElementById('btn-open-chat');
  const btnClearMem = document.getElementById('btn-clear-mem');
  const btnClearList = document.getElementById('btn-clear-list');
  const drawer = document.getElementById('drawer');
  const drawerStatus = document.getElementById('drawer-status');
  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  const listForm = document.getElementById('list-form');
  const listInput = document.getElementById('list-input');
  const taskList = document.getElementById('task-list');
  const timersBlock = document.getElementById('timers-block');
  const timerList = document.getElementById('timer-list');
  const musicBlock = document.getElementById('music-block');
  const musicTitle = document.getElementById('music-title');
  const musicAudio = document.getElementById('music-audio');
  const musicLyrics = document.getElementById('music-lyrics');
  const toast = document.getElementById('toast');

  let ws = null;
  let estadoAtual = 'ocioso';
  let vozAtiva = true;
  let dormindo = false;
  let timersAtivos = [];
  let legendaTimer = null;
  let toastTimer = null;
  let moodRevertTimer = null;
  let audioCtx = null;
  let recognition = null;
  let ouvindo = false;
  let wakeLock = null;
  let voicePt = null;

  // ---------- Helpers ----------
  function showToast(msg, ms = 4200) {
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, ms);
  }

  function showLegenda(texto, ms = 6500) {
    if (!texto) {
      legenda.classList.remove('visivel');
      return;
    }
    legenda.textContent = texto;
    legenda.classList.add('visivel');
    clearTimeout(legendaTimer);
    if (ms > 0) {
      legendaTimer = setTimeout(() => legenda.classList.remove('visivel'), ms);
    }
  }

  function setEstado(novoEstado, revertMs = 0) {
    estadoAtual = novoEstado || 'ocioso';
    rosto.className = 'rosto ' + estadoAtual;
    clearTimeout(moodRevertTimer);
    if (revertMs > 0) {
      moodRevertTimer = setTimeout(() => {
        setEstado(dormindo ? 'dormindo' : 'ocioso');
      }, revertMs);
    }
  }

  // ---------- Bips fofinhos (Web Audio API, zero downloads) ----------
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function beep(freq = 660, duration = 0.09, type = 'sine', gainVal = 0.05) {
    if (!vozAtiva) return;
    try {
      ensureAudio();
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch {
      // ignora silenciosamente em navegadores restritivos
    }
  }

  function somAcordar() {
    beep(520, 0.07);
    setTimeout(() => beep(780, 0.1), 80);
  }

  function somCarinho() {
    beep(680, 0.06, 'triangle', 0.04);
    setTimeout(() => beep(920, 0.08, 'triangle', 0.04), 70);
  }

  function somAlarme() {
    beep(880, 0.14, 'square', 0.06);
    setTimeout(() => beep(1040, 0.14, 'square', 0.06), 190);
    setTimeout(() => beep(880, 0.2, 'square', 0.06), 380);
    if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 300]);
  }

  // ---------- TTS (Voz de resposta em pt-BR) ----------
  function carregarVozes() {
    if (!('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices() || [];
    voicePt =
      voices.find((v) => /pt[-_]BR/i.test(v.lang) && /google|luciana|francisca|thalita/i.test(v.name)) ||
      voices.find((v) => /pt[-_]BR/i.test(v.lang)) ||
      voices.find((v) => /^pt/i.test(v.lang)) ||
      null;
  }

  if ('speechSynthesis' in window) {
    carregarVozes();
    window.speechSynthesis.onvoiceschanged = carregarVozes;
  }

  function falar(texto, emocaoDepois = 'feliz') {
    if (!texto) return;
    showLegenda(texto, Math.max(5500, texto.length * 75));

    if (!vozAtiva || !('speechSynthesis' in window)) {
      setEstado(emocaoDepois, emocaoDepois === 'dormindo' ? 0 : 7000);
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(texto);
      utter.lang = 'pt-BR';
      if (voicePt) utter.voice = voicePt;
      utter.rate = 1.06;
      utter.pitch = 1.12;

      utter.onstart = () => {
        if (emocaoDepois !== 'dancando') setEstado('falando');
      };
      utter.onend = () => {
        const stay = emocaoDepois === 'dormindo' || emocaoDepois === 'dancando';
        setEstado(emocaoDepois, stay ? 0 : 6000);
      };
      utter.onerror = () => {
        setEstado(emocaoDepois, emocaoDepois === 'dormindo' ? 0 : 5000);
      };

      window.speechSynthesis.speak(utter);
    } catch {
      setEstado(emocaoDepois, 5000);
    }
  }

  // ---------- STT (Reconhecimento de voz em pt-BR) ----------
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;

  function pararEscuta() {
    ouvindo = false;
    btnMic.classList.remove('ouvindo');
    micLabel.textContent = 'Toque para falar';
    if (recognition) {
      try {
        recognition.stop();
      } catch {
        // ignora
      }
    }
  }

  function iniciarEscuta() {
    ensureAudio();

    if (!window.isSecureContext) {
      showToast(
        'Microfone bloqueado em HTTP no Wi-Fi. Use USB (adb reverse) com http://localhost:3000 ou HTTPS. Ou toque em ⌨ para digitar!',
        6500
      );
      abrirDrawer(true);
      return;
    }

    if (!SpeechRec) {
      showToast('Este navegador não tem reconhecimento de voz. Use o Chrome ou digite em ⌨.');
      abrirDrawer(true);
      return;
    }

    if (ouvindo) {
      pararEscuta();
      setEstado(dormindo ? 'dormindo' : 'ocioso');
      return;
    }

    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (!musicAudio.paused) musicAudio.pause();

    recognition = new SpeechRec();
    recognition.lang = 'pt-BR';
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let finalText = '';

    recognition.onstart = () => {
      ouvindo = true;
      btnMic.classList.add('ouvindo');
      micLabel.textContent = 'Ouvindo...';
      setEstado('ouvindo');
      somAcordar();
      showLegenda('Estou ouvindo...', 0);
    };

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalText += res[0].transcript;
        } else {
          interim += res[0].transcript;
        }
      }
      const preview = (finalText + interim).trim();
      if (preview) showLegenda(`"${preview}"`, 0);
    };

    recognition.onerror = (event) => {
      pararEscuta();
      if (event.error === 'not-allowed') {
        showToast('Permissão de microfone negada nas configurações do Chrome.');
      } else if (event.error === 'no-speech') {
        showLegenda('Não ouvi nada... toca de novo quando quiser!', 3000);
      } else {
        showLegenda(`Erro no mic: ${event.error}`, 3500);
      }
      setEstado(dormindo ? 'dormindo' : 'ocioso');
    };

    recognition.onend = () => {
      pararEscuta();
      const limpo = finalText.trim();
      if (limpo) {
        enviarTexto(limpo);
      } else if (estadoAtual === 'ouvindo') {
        setEstado(dormindo ? 'dormindo' : 'ocioso');
      }
    };

    try {
      recognition.start();
    } catch {
      pararEscuta();
    }
  }

  // ---------- WebSocket ----------
  function sendWs(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  async function enviarTexto(texto) {
    const clean = String(texto || '').trim();
    if (!clean) return;
    setEstado('pensando');
    showLegenda(`"${clean}"`, 0);

    if (!sendWs({ tipo: 'fala', texto: clean })) {
      // Fallback HTTP se WS estiver reconectando
      try {
        const res = await fetch('/api/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texto: clean })
        });
        const data = await res.json();
        if (data.fala) falar(data.fala, data.emocao || 'feliz');
        if (data.lista) renderLista(data.lista);
        if (data.timers) {
          timersAtivos = data.timers;
          renderTimers();
        }
        if (data.musica) renderMusica(data.musica);
      } catch {
        setEstado('triste', 3500);
        showLegenda('Sem conexão com o servidor no PC.', 4000);
      }
    }
  }

  function conectarWs() {
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    ws = new WebSocket(proto + location.host);

    ws.onopen = () => {
      connDot.classList.add('online');
      drawerStatus.textContent = 'Conectado ao PC';
    };

    ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        // compatibilidade com strings simples
        setEstado(event.data);
        return;
      }

      switch (msg.tipo) {
        case 'init':
          dormindo = Boolean(msg.dormindo);
          setEstado(msg.estado || 'ocioso');
          drawerStatus.textContent =
            `Conectado • IA: ${msg.iaAtiva ? 'Gemini ativa' : 'Modo local'} • Clima: ${msg.climaAtivo ? 'OK' : 'Sem chave'}`;
          renderLista(msg.lista || []);
          timersAtivos = msg.timers || [];
          renderTimers();
          break;
        case 'estado':
          setEstado(msg.estado);
          break;
        case 'status':
          showLegenda(msg.texto, 0);
          break;
        case 'lista':
          renderLista(msg.lista || []);
          break;
        case 'timers':
          timersAtivos = msg.timers || [];
          renderTimers();
          break;
        case 'alerta':
          somAlarme();
          timersAtivos = msg.timers || [];
          renderTimers();
          falar(msg.fala, msg.emocao || 'surpreso');
          break;
        case 'resposta':
          if (typeof msg.dormindo === 'boolean') dormindo = msg.dormindo;
          if (msg.lista) renderLista(msg.lista);
          if (msg.timers) {
            timersAtivos = msg.timers;
            renderTimers();
          }
          if (msg.musica) renderMusica(msg.musica);
          falar(msg.fala, msg.emocao || 'feliz');
          break;
        default:
          break;
      }
    };

    ws.onclose = () => {
      connDot.classList.remove('online');
      drawerStatus.textContent = 'Reconectando...';
      setTimeout(conectarWs, 1500);
    };
  }

  // ---------- Renderizações ----------
  function renderLista(items) {
    taskList.innerHTML = '';
    if (!items.length) {
      const li = document.createElement('li');
      li.style.opacity = '0.6';
      li.textContent = 'Lista vazia.';
      taskList.appendChild(li);
      return;
    }
    items.forEach((it) => {
      const li = document.createElement('li');
      const span = document.createElement('span');
      span.textContent = it.texto;
      const btn = document.createElement('button');
      btn.textContent = '✕';
      btn.title = 'Remover';
      btn.addEventListener('click', () => sendWs({ tipo: 'lista_rem', query: it.texto }));
      li.append(span, btn);
      taskList.appendChild(li);
    });
  }

  function formatRemaining(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function renderTimers() {
    if (!timersAtivos.length) {
      timerPill.hidden = true;
      timersBlock.hidden = true;
      timerList.innerHTML = '';
      return;
    }
    timersBlock.hidden = false;
    timerList.innerHTML = '';
    const next = [...timersAtivos].sort((a, b) => a.terminaEm - b.terminaEm)[0];
    timerPill.hidden = false;
    timerPill.textContent = `⏱ ${formatRemaining(next.terminaEm - Date.now())}${next.motivo ? ' • ' + next.motivo : ''}`;

    timersAtivos.forEach((t) => {
      const li = document.createElement('li');
      const span = document.createElement('span');
      span.textContent = `${formatRemaining(t.terminaEm - Date.now())}${t.motivo ? ' - ' + t.motivo : ''}`;
      const btn = document.createElement('button');
      btn.textContent = '✕';
      btn.addEventListener('click', () => sendWs({ tipo: 'timer_cancel', id: t.id }));
      li.append(span, btn);
      timerList.appendChild(li);
    });
  }

  function renderMusica(musica) {
    musicBlock.hidden = false;
    musicTitle.textContent = musica.titulo || '';
    musicLyrics.textContent = musica.letra || '';
    if (musica.url) {
      musicAudio.src = musica.url;
      musicAudio.play().catch(() => {
        showToast('Toque em play no painel ☰ para ouvir a música.');
      });
      setEstado('dancando');
    }
  }

  // ---------- Relógio & Timers ----------
  function tickClock() {
    const now = new Date();
    hudClock.textContent = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (timersAtivos.length) renderTimers();
  }
  tickClock();
  setInterval(tickClock, 1000);

  // ---------- Bateria (opcional no Chrome Android) ----------
  if (navigator.getBattery) {
    navigator.getBattery().then((bat) => {
      const updateBat = () => {
        const pct = Math.round(bat.level * 100);
        hudBattery.textContent = `${bat.charging ? '⚡' : ''}${pct}%`;
        if (!bat.charging && pct <= 15 && estadoAtual === 'ocioso' && !dormindo) {
          setEstado('triste', 5000);
          showLegenda('Minha bateria tá fraquinha... me coloca pra carregar?', 5000);
        }
      };
      updateBat();
      bat.addEventListener('levelchange', updateBat);
      bat.addEventListener('chargingchange', updateBat);
    }).catch(() => {});
  }

  // ---------- Wake Lock (mantém a tela do Redmi 8A acesa) ----------
  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => {
          wakeLock = null;
        });
      }
    } catch {
      // ignora em browsers sem suporte
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestWakeLock();
  });
  requestWakeLock();

  // ---------- Gestos fofos: carinho, cutucada, toque ----------
  let tapCount = 0;
  let tapResetTimer = null;
  let pointerStart = null;
  let foiCarinho = false;

  stage.addEventListener('pointerdown', (e) => {
    if (e.target !== stage && !rosto.contains(e.target)) return;
    ensureAudio();
    requestWakeLock();
    pointerStart = { x: e.clientX, y: e.clientY, t: Date.now() };
    foiCarinho = false;
  });

  stage.addEventListener('pointermove', (e) => {
    if (!pointerStart) return;
    const dx = Math.abs(e.clientX - pointerStart.x);
    const dy = Math.abs(e.clientY - pointerStart.y);
    if (dx + dy > 42 && !foiCarinho) {
      foiCarinho = true;
      dormindo = false;
      setEstado('carinho', 2600);
      somCarinho();
      showLegenda('Nhaaa, carinho!', 2200);
    }
  });

  stage.addEventListener('pointerup', () => {
    if (!pointerStart) return;
    const elapsed = Date.now() - pointerStart.t;
    pointerStart = null;
    if (foiCarinho || elapsed > 600) return;

    tapCount += 1;
    clearTimeout(tapResetTimer);
    tapResetTimer = setTimeout(() => {
      if (tapCount === 1) {
        if (dormindo) {
          dormindo = false;
          setEstado('feliz', 2500);
          somAcordar();
          showLegenda('Oi! Acordei!', 2000);
        } else {
          iniciarEscuta();
        }
      }
      tapCount = 0;
    }, 320);

    if (tapCount >= 3) {
      tapCount = 0;
      clearTimeout(tapResetTimer);
      setEstado(Math.random() > 0.4 ? 'bravo' : 'tonto', 2600);
      beep(300, 0.12, 'sawtooth', 0.04);
      showLegenda('Ei! Para de me cutucar!', 2400);
    }
  });

  // ---------- Acelerômetro: chacoalhou = tonto ----------
  let lastShake = 0;
  window.addEventListener('devicemotion', (e) => {
    const acc = e.accelerationIncludingGravity;
    if (!acc) return;
    const force = Math.abs(acc.x || 0) + Math.abs(acc.y || 0) + Math.abs(acc.z || 0);
    if (force > 34 && Date.now() - lastShake > 3500) {
      lastShake = Date.now();
      setEstado('tonto', 3000);
      beep(420, 0.1, 'triangle', 0.04);
      showLegenda('Uouuu, fiquei tonto!', 2600);
    }
  });

  // ---------- Controles UI ----------
  function abrirDrawer(focarInput = false) {
    drawer.classList.add('aberto');
    drawer.setAttribute('aria-hidden', 'false');
    if (focarInput) setTimeout(() => chatInput.focus(), 200);
  }

  function fecharDrawer() {
    drawer.classList.remove('aberto');
    drawer.setAttribute('aria-hidden', 'true');
  }

  btnMic.addEventListener('click', (e) => {
    e.stopPropagation();
    iniciarEscuta();
  });

  btnSleep.addEventListener('click', (e) => {
    e.stopPropagation();
    dormindo = !dormindo;
    setEstado(dormindo ? 'dormindo' : 'feliz', dormindo ? 0 : 2500);
    showLegenda(dormindo ? 'Zzz... boa noite.' : 'Acordei!', 2500);
    sendWs({ tipo: 'estado', estado: dormindo ? 'dormindo' : 'ocioso' });
  });

  btnOpenChat.addEventListener('click', (e) => {
    e.stopPropagation();
    abrirDrawer(true);
  });

  btnMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    abrirDrawer(false);
  });

  btnCloseDrawer.addEventListener('click', fecharDrawer);

  btnSound.addEventListener('click', () => {
    vozAtiva = !vozAtiva;
    btnSound.textContent = vozAtiva ? '🔊' : '🔇';
    if (!vozAtiva && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    showToast(vozAtiva ? 'Voz ligada!' : 'Voz silenciada.', 1800);
  });

  btnFullscreen.addEventListener('click', () => {
    const el = document.documentElement;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  btnClearMem.addEventListener('click', () => sendWs({ tipo: 'limpar_memoria' }));
  btnClearList.addEventListener('click', () => sendWs({ tipo: 'lista_limpar' }));

  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = chatInput.value.trim();
    if (!val) return;
    chatInput.value = '';
    enviarTexto(val);
    fecharDrawer();
  });

  listForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = listInput.value.trim();
    if (!val) return;
    listInput.value = '';
    sendWs({ tipo: 'lista_add', texto: val });
  });

  document.querySelectorAll('.chip[data-cmd]').forEach((chip) => {
    chip.addEventListener('click', () => {
      enviarTexto(chip.dataset.cmd);
      fecharDrawer();
    });
  });

  document.querySelectorAll('.chip[data-mood]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const m = chip.dataset.mood;
      dormindo = m === 'dormindo';
      setEstado(m);
      sendWs({ tipo: 'estado', estado: m });
    });
  });

  musicAudio.addEventListener('play', () => setEstado('dancando'));
  musicAudio.addEventListener('pause', () => {
    if (estadoAtual === 'dancando') setEstado('feliz', 2500);
  });
  musicAudio.addEventListener('ended', () => setEstado('feliz', 3000));

  conectarWs();
})();
