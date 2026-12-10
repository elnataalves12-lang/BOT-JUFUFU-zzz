// ==================== bot.js - JUFUFU FINAL SEM TRAVA 🐯 ====================
// ANIMAÇÕES SÓ NO INICIAR / RECONECTAR! Quando tá online, PARADO!
const path = require('path');
const fs = require('fs');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const P = require('pino');
const { Boom } = require('@hapi/boom');
const readline = require('readline');
const dns = require('dns').promises;
const qrcode = require('qrcode-terminal');
const CONFIG = require('./config.js');

const C = {
  reset: "\x1b[0m",
  yellow: "\x1b[38;2;255;210;0m",
  orange: "\x1b[38;2;255;159;10m",
  white: "\x1b[97m",
  green: "\x1b[38;2;0;255;136m",
  pink: "\x1b[38;2;255;105;180m",
  cyan: "\x1b[38;2;0;229;255m",
  red: "\x1b[38;2;255;70;70m",
  dim: "\x1b[2m",
  bold: "\x1b[1m"
};
const Y = C.yellow, O = C.orange, B = C.bold, D = C.dim, R = C.reset, G = C.green, PINK = C.pink, CYAN = C.cyan;

let botStarted = false, pairingRequested = false, connectionAttempts = 0;
let esperandoNumero = false;
let onBotOnline = null;
let arteDoIndex = null;
let reconnectTimeout = null, sockInstance = null, healthCheckFailures = 0, healthInterval = null;
let modoEscolhido = null;

const PASTAS = { session: path.join(process.cwd(), 'session') };
if (!fs.existsSync(PASTAS.session)) fs.mkdirSync(PASTAS.session, { recursive: true });

const MODO_FILE = path.join(PASTAS.session, 'modo.json');
function salvarModo(m) { try { fs.writeFileSync(MODO_FILE, JSON.stringify({ modo: m })); } catch {} }
function carregarModo() { try { if (fs.existsSync(MODO_FILE)) return JSON.parse(fs.readFileSync(MODO_FILE, 'utf8')).modo; } catch {} return null; }
if (!modoEscolhido) modoEscolhido = carregarModo();

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

// ==================== 🎬 ANIMAÇÕES - SÓ INICIAR / RECONECTAR ====================
const FRAMES = ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏'];
let spinnerInterval = null;

function startSpinner(texto) {
  stopSpinner();
  let i = 0;
  spinnerInterval = setInterval(() => {
    const frame = FRAMES[i % FRAMES.length];
    process.stdout.write(`\r${Y}  ${frame} 🐯 ${texto} ${D}${'.'.repeat(i % 4)}${R}   `);
    i++;
  }, 80);
}
function stopSpinner() {
  if (spinnerInterval) { clearInterval(spinnerInterval); spinnerInterval = null; process.stdout.write('\r' + ' '.repeat(90) + '\r'); }
}
function matarAnimacoes() { stopSpinner(); }

async function barraCarregando(texto, tempo = 1000) {
  const total = 12;
  for (let i = 0; i <= total; i++) {
    const cheio = '▰'.repeat(i);
    const vazio = '▭'.repeat(total - i);
    const porc = Math.floor((i / total) * 100);
    process.stdout.write(`\r${Y}  ${texto} [${cheio}${vazio}] ${porc}%${R}`);
    await delay(tempo / total);
  }
  console.log('');
}

async function tigreAndando() {
  const passos = ['🐯          ', '  🐯        ', '    🐯      ', '      🐯    ', '        🐯  ', '          🐯', '        🐅  ', '      🐅    ', '    🐅      ', '  🐅        '];
  for (let p of passos) {
    process.stdout.write(`\r${Y}  ${p} ${D}▰▰▭▭▭${R}   `);
    await delay(100);
  }
  console.log('');
}

async function efeitoDigitando(texto, velocidade = 20) {
  process.stdout.write(`${Y}  `);
  for (let letra of texto) { process.stdout.write(letra); await delay(velocidade); }
  console.log(`${R}`);
}

async function hollowAbrindo() {
  const frames = ['  ▭▭▭▭▭▭▭▭▭▭','  ▰▭▭▭▭▭▭▭▭▭','  ▰▰▰▭▭▭▭▭▭▭','  ▰▰▰▰▰▭▭▭▭▭','  ▰▰▰▰▰▰▰▭▭▭','  ▰▰▰▰▰▰▰▰▰▰','  🌀 HOLLOW ABERTO! 🌀'];
  for (let f of frames) { process.stdout.write(`\r${CYAN}${f}${R}   `); await delay(120); }
  console.log('');
}

async function chuvaZZZ() {
  const linhas = ['▰▭▰▭▭▰▭▰▭▰', '▭▰▭▰▰▭▰▭▭▰', '▰▰▭▭▰▭▰▰▭▭'];
  for (let l of linhas) { console.log(`${D}  ${l}${R}`); await delay(60); }
}

async function contagem(segundos) {
  for (let i = segundos; i > 0; i--) {
    process.stdout.write(`\r${Y}  Voltando em ${B}${i}${R}${Y}... 🐯${R}   `);
    await delay(1000);
  }
  console.log('');
}

function bannerBoot() {
  // NÃO usa console.clear() aqui mais, pra não brigar com a arte!
  console.log(`${Y}${B}`);
  console.log(`  ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰`);
  console.log(`  ▰  🐯  J U F U F U   S Y S T E M  ▰`);
  console.log(`  ▰  ${C.white}Yunkui Summit // Tiger Thiren${Y}  ▰`);
  console.log(`  ▰  ${D}/// ZENLESS ZONE ZERO ///${Y}        ▰`);
  console.log(`  ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰`);
  console.log(`${R}`);
}

function bannerOnline() {
  console.log(`\n${G}${B}`);
  console.log(`  ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰`);
  console.log(`  ▰  🐯 ${Y}${CONFIG.botNome} ACORDOU!${G}  ▰`);
  console.log(`  ▰  ${D}Mestre, tô pronta pra missão!${G}      ▰`);
  console.log(`  ▰  ${CYAN}▰▰▰▰▰▰▰▰▰▰ 100% ONLINE${G}           ▰`);
  console.log(`  ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰`);
  console.log(`${R}\n`);
}

function pergunta(t) {
  matarAnimacoes();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(res => rl.question(`${Y}  > ${t}${R}`, a => { rl.close(); res(a); }));
}

async function esperarInternet() {
  console.log(`${Y}  [ JUFUFU ] Sem internet... esperando... 🐾${R}`);
  while (true) {
    try { await dns.lookup('google.com'); console.log(`${G}  ▰▰▰▰▰▰▰▰▰▰ Internet voltou!${R}`); return true; }
    catch { await delay(5000); }
  }
}

process.on('uncaughtException', (err) => {
  matarAnimacoes();
  console.error(`\n${O}  [ OW ] Erro:${R}`, err.message);
  if (esperandoNumero) return;
  botStarted = false;
  setTimeout(() => startBot().catch(()=>{}), 3000);
});
process.on('unhandledRejection', (r) => {
  matarAnimacoes();
  console.error(`\n${O}  [ OW ] Promise:${R}`, r?.message || r);
  if (esperandoNumero) return;
  botStarted = false;
  setTimeout(() => startBot().catch(()=>{}), 3000);
});

function setupHealthCheck() {
  if (healthInterval) clearInterval(healthInterval);
  healthInterval = setInterval(() => {
    if (esperandoNumero) return;
    if (!sockInstance?.ws) return;
    if (sockInstance.ws.readyState === 1) { healthCheckFailures = 0; return; }
    if (sockInstance.ws.readyState === 3) {
      healthCheckFailures++;
      if (healthCheckFailures >= 3) { console.log(`${Y}  [ JUFUFU ]${R} Link caiu, vou pular de volta!`); healthCheckFailures = 0; botStarted = false; startBot().catch(()=>{}); }
    }
  }, 15000);
}

async function startBot() {
  if (botStarted) return sockInstance;
  botStarted = true;
  try {
    bannerBoot();
    await chuvaZZZ();
    await barraCarregando('  Carregando garrinhas', 900);
    await tigreAndando();
    await efeitoDigitando('Farejando o Hollow...', 25);
    console.log(`${Y}  [ SYS ]${R} Abrindo [ session ]...`);
    const { state, saveCreds } = await useMultiFileAuthState(PASTAS.session);
    const { version } = await fetchLatestBaileysVersion();
    console.log(`${Y}  [ SYS ]${R} Versão: ${D}v${version.join('.')}${R}`);
    await hollowAbrindo();

    let numeroPraPairing = null;
    let usarQR = false;

    if (!state.creds.registered) {
      if (!modoEscolhido) {
        matarAnimacoes();
        console.log(`${Y}  ┌─ ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰ ─┐${R}`);
        console.log(`${Y}  │  ${B}[A] 📱 Código de pareamento${R}${Y}  │${R}`);
        console.log(`${Y}  │  ${B}[B] 📷 QR Code${R}${Y}             │${R}`);
        console.log(`${Y}  └─ ▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭ ─┘${R}`);
        esperandoNumero = true;
        const escolha = await pergunta('Digite A ou B e aperte ENTER: ');
        esperandoNumero = false;
        modoEscolhido = escolha.trim().toUpperCase();
        if (modoEscolhido !== 'A' && modoEscolhido !== 'B') modoEscolhido = 'B';
        salvarModo(modoEscolhido);
        console.log(`${G}  ▰▰▰▰▰▰▰▰▰▰ Modo ${modoEscolhido} salvo!${R}`);
      } else {
        console.log(`${Y}  [ SYS ]${R} Modo salvo: ${B}${modoEscolhido}${R} - Usando sozinho...`);
      }

      if (modoEscolhido === 'A') {
        esperandoNumero = true;
        const numeroDigitado = await pergunta('Digite seu número com código do país (ex: 5511999999999): ');
        esperandoNumero = false;
        if (numeroDigitado?.trim()) {
          numeroPraPairing = numeroDigitado.trim().replace(/\D/g, '');
          pairingRequested = true;
          console.log(`${Y}  [ SYS ]${R} Modo CÓDIGO ativado! Conectando com ${numeroPraPairing}...`);
        } else {
          console.log(`${O}  Número vazio, tenta de novo!${R}`);
          modoEscolhido = null; pairingRequested = false; botStarted = false;
          setTimeout(() => startBot().catch(()=>{}), 1000); return;
        }
      } else {
        usarQR = true;
        await efeitoDigitando('Modo QR CODE ativado! Não precisa digitar número...', 18);
      }
    } else {
      console.log(`${G}  ▰▰▰▰▰▰▰▰▰▰ Session encontrada!${R}`);
      console.log(`${CYAN}  ↻ Reconectando sozinho... sem precisar de ENTER!${R}`);
      await barraCarregando('  Reconectando', 700);
    }

    startSpinner('Conectando no WhatsApp');
    const sock = makeWASocket({
      auth: state, version, logger: P({ level: "silent" }),
      browser: Browsers.macOS("Chrome"), syncFullHistory: false,
      generateHighQualityLinkPreview: false, defaultQueryTimeoutMs: 60000, 
      printQRInTerminal: false
    });
    sockInstance = sock;
    sock.ev.on("creds.update", saveCreds);
    
    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr && usarQR) {
        matarAnimacoes();
        console.log(`\n${Y}  ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰${R}`);
        console.log(`${Y}  ▰  📷 ESCANEIA AÍ, MESTRE!  ▰${R}`);
        qrcode.generate(qr, { small: true });
        console.log(`${Y}  ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰${R}`);
        console.log(`${D}  > WhatsApp > Aparelhos conectados > Conectar aparelho${R}\n`);
        startSpinner('Esperando você escanear');
      }

      if (connection === "open") {
        matarAnimacoes();
        await delay(100);
        await tigreAndando();
        bannerOnline();
        // ===== SUA ARTE DO INDEX.JS AQUI! SEM CLEAR, SEM TRAVAR! =====
        if (arteDoIndex) { try { await arteDoIndex(); } catch(e){} }
        await efeitoDigitando('Pronta pra missão, Mestre! 🐯', 25);
        console.log(`${D}  ── ▰▰▰▰▰▰▰▰▰▰ Bot funcionando... terminal livre ──${R}\n`);
        matarAnimacoes();

        connectionAttempts = 0; botStarted = true; healthCheckFailures = 0;
        if (reconnectTimeout) { clearTimeout(reconnectTimeout); reconnectTimeout = null; }
        if (typeof onBotOnline === 'function') await onBotOnline(sock);
        return;
      }
      if (connection === "close") {
        matarAnimacoes();
        if (esperandoNumero) return;
        const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
        const errorMsg = lastDisconnect?.error?.message || '';
        console.log(`\n${O}  ▭▭▭▭▭▭▭▭▭▭ LINK LOST ${statusCode} :: ${errorMsg}${R}`);
        botStarted = false;
        if (statusCode === 405) {
  const erro = lastDisconnect?.error;

  console.log(`${PINK}  [ JUFUFU ] Erro 405 — diagnóstico:${R}`);

  console.dir({
    name: erro?.name,
    message: erro?.message,
    statusCode: erro?.output?.statusCode,
    payload: erro?.output?.payload,
    data: erro?.data,
    stack: erro?.stack?.split('\n').slice(0, 8)
  }, { depth: 4 });

  pairingRequested = false;
  return;
}
        if (statusCode === DisconnectReason.loggedOut) {
          console.log(`${PINK}  [ JUFUFU ] Fui deslogada! Apaga a session: rm -rf session${R}`);
          pairingRequested = false; modoEscolhido = null;
          try { fs.unlinkSync(MODO_FILE); } catch {}
          return;
        }
        const isNetError = [440, 428, 408, 515, 516].includes(statusCode) || /ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|Timeout|Network/i.test(errorMsg);
        if (isNetError) {
          console.log(`${Y}  [ JUFUFU ] Ops, sem internet! Vou ficar aqui esperando... 🐾${R}`);
          await esperarInternet();
          connectionAttempts = 0;
          setTimeout(() => startBot().catch(()=>{}), 2000);
          return;
        }
        connectionAttempts++;
        const waitTime = Math.min(3000 * connectionAttempts, 15000);
        console.log(`${Y}  [ JUFUFU ] 🐯 Tentando de novo... (tentativa ${connectionAttempts}) ${R}`);
        console.log(`${D}  Você não precisa fazer nada, eu volto sozinha!${R}`);
        await contagem(Math.min(waitTime/1000, 5));
        reconnectTimeout = setTimeout(() => startBot().catch(()=>{}), waitTime);
      }
    });

    if (numeroPraPairing) {
      try {
        await delay(1500); matarAnimacoes();
        const code = await sock.requestPairingCode(numeroPraPairing);
        const fmt = code.match(/.{1,4}/g)?.join('-') || code;
        console.log(`${Y}  ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰${R}`);
        console.log(`${Y}  ▰  ${B}${C.white}  ${fmt}  ${R}${Y}  ▰${R}`);
        console.log(`${Y}  ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰${R}`);
        console.log(`${D}  > WhatsApp > Dispositivos > Vincular com número${R}\n`);
      } catch (err) {
        console.log(`${O}  Erro no código:${R}`, err.message);
        pairingRequested = false; botStarted = false;
        setTimeout(() => startBot().catch(()=>{}), 3000);
      }
    }

    setupHealthCheck();
    return sock;
  } catch (err) {
    matarAnimacoes();
    console.error(`${O}  Erro ao iniciar:${R}`, err.message);
    botStarted = false;
    if (!esperandoNumero) setTimeout(() => startBot().catch(()=>{}), 5000);
  }
}

function getSocket() { return sockInstance; }
function isConnected() { return sockInstance?.ws?.readyState === 1; }
module.exports = {
  startBot, getSocket, isConnected, PASTAS,
  setOnBotOnline: (cb) => { onBotOnline = cb; },
  setArteIndex: (fn) => { arteDoIndex = fn; }
};