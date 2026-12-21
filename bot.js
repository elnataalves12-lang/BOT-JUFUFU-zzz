// ==================== bot.js - JUFUFU CÓDIGO DE PAREAMENTO CORRIGIDO 🐯 ====================
// - Só barrinha
// - Código pede UMA VEZ SÓ quando o primeiro QR chega
// - Não salva creds falso (corrige o 401)
// - Usa versão LIVE do WhatsApp Web (corrige o 405)
// - Reconexão persistente 5s / espera internet
const path = require('path');
const fs = require('fs');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestWaWebVersion, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const P = require('pino');
const { Boom } = require('@hapi/boom');
const readline = require('readline');
const dns = require('dns').promises;
const qrcode = require('qrcode-terminal');
const CONFIG = require('./config.js');

const C = { reset: "\x1b[0m", yellow: "\x1b[38;2;255;210;0m", green: "\x1b[38;2;0;255;136m", dim: "\x1b[2m", bold: "\x1b[1m" };
const Y = C.yellow, R = C.reset, G = C.green, D = C.dim, B = C.bold;

let sockInstance = null, botStarted = false, pairingRequested = false, esperandoNumero = false;
let onBotOnline = null, arteDoIndex = null, reconnectTimeout = null, modoEscolhido = null, tentativas = 0;

const PASTAS = { session: path.join(process.cwd(), 'session') };
if (!fs.existsSync(PASTAS.session)) fs.mkdirSync(PASTAS.session, { recursive: true });
const MODO_FILE = path.join(PASTAS.session, 'modo.json');
function salvarModo(m) { try { fs.writeFileSync(MODO_FILE, JSON.stringify({ modo: m })); } catch {} }
function carregarModo() { try { if (fs.existsSync(MODO_FILE)) return JSON.parse(fs.readFileSync(MODO_FILE, 'utf8')).modo; } catch {} return null; }
if (!modoEscolhido) modoEscolhido = carregarModo();

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

async function barraCarregando(texto, tempo = 800) {
  const total = 12;
  for (let i = 0; i <= total; i++) {
    process.stdout.write(`\r${Y}  ${texto} [${'▰'.repeat(i)}${'▭'.repeat(total-i)}] ${Math.floor(i/total*100)}%${R}`);
    await delay(tempo / total);
  }
  console.log('');
}
function pergunta(t) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(res => rl.question(`${Y}  > ${t}${R}`, a => { rl.close(); res(a); }));
}
function bannerBoot() {
  console.log(`${Y}${B}\n  ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰\n  ▰  🐯  J U F U F U   S Y S T E M  ▰\n  ▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰▰${R}`);
}
async function esperarInternet() {
  console.log(`${Y}  Sem internet... esperando voltar... 🐾${R}`);
  while (true) { try { await dns.lookup('google.com'); console.log(`${G}  Internet voltou!${R}`); return; } catch { await delay(5000); } }
}

// ===== PEGA A VERSÃO VIVA DO WHATSAPP, NÃO A VELHA DO BAILEYS =====
async function pegarVersao() {
  try {
    const r = await fetchLatestWaWebVersion();
    if (r?.version) { console.log(`${Y}  [ SYS ] Versão WA Web viva: v${r.version.join('.')}${R}`); return r.version; }
  } catch {}
  try {
    const r2 = await fetchLatestBaileysVersion();
    return r2.version;
  } catch { return undefined; }
}

process.on('uncaughtException', (err) => {
  console.error(`\n[ ERRO ]`, err.message);
  if (esperandoNumero) return;
  botStarted = false;
  setTimeout(() => startBot().catch(()=>{}), 5000);
});
process.on('unhandledRejection', (r) => {
  console.error(`\n[ ERRO ]`, r?.message || r);
  if (esperandoNumero) return;
  botStarted = false;
  setTimeout(() => startBot().catch(()=>{}), 5000);
});

async function startBot() {
  if (botStarted) return sockInstance;
  botStarted = true;
  try {
    bannerBoot();
    await barraCarregando('  Carregando', 800);

    const { state, saveCreds } = await useMultiFileAuthState(PASTAS.session);
    const version = await pegarVersao();
    const jaRegistrado = !!state.creds.registered;

    let numeroPraPairing = null, usarQR = false;

    if (!jaRegistrado) {
      if (!modoEscolhido) {
        console.log(`${Y}  [A] 📱 Código de pareamento${R}`);
        console.log(`${Y}  [B] 📷 QR Code${R}`);
        esperandoNumero = true;
        const escolha = await pergunta('Digite A ou B e aperte ENTER: ');
        esperandoNumero = false;
        modoEscolhido = escolha.trim().toUpperCase();
        if (modoEscolhido !== 'A' && modoEscolhido !== 'B') modoEscolhido = 'B';
        salvarModo(modoEscolhido);
      }
      if (modoEscolhido === 'A') {
        esperandoNumero = true;
        const numeroDigitado = await pergunta('Digite seu número com DDD + país (ex: 5591999999999): ');
        esperandoNumero = false;
        if (numeroDigitado?.trim()) numeroPraPairing = numeroDigitado.trim().replace(/\D/g, '');
        else { console.log(`  Número vazio!`); modoEscolhido = null; botStarted = false; setTimeout(() => startBot().catch(()=>{}), 1000); return; }
      } else usarQR = true;
    } else {
      console.log(`${G}  Session encontrada! Reconectando sozinho...${R}`);
      await barraCarregando('  Reconectando', 600);
    }

    // ===== NÃO SALVA O creds.me FALSO DO PAREAMENTO =====
    // Isso que causava o 401 na próxima conexão
    const saveCredsFiltrado = async () => {
      if (!jaRegistrado && pairingRequested && state.creds.me?.id === '@s.whatsapp.net') {
        // placeholder, não salva
        return;
      }
      await saveCreds();
    };

    const sock = makeWASocket({
      auth: state, version,
      logger: P({ level: "silent" }),
      browser: Browsers.macOS("Chrome"), // macOS funciona p/ pairing no Baileys novo, ubuntu tava dando bad-request
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      defaultQueryTimeoutMs: 60000,
      printQRInTerminal: false
    });
    sockInstance = sock;
    sock.ev.on("creds.update", saveCredsFiltrado);

    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      // ===== AQUI É O PULO DO GATO: PEDE O CÓDIGO QUANDO O 1º QR CHEGA =====
      // O QR significa que o handshake já foi feito, aí o pedido não dá Connection Closed
      if (qr && !jaRegistrado && modoEscolhido === 'A' && numeroPraPairing && !pairingRequested) {
        pairingRequested = true;
        try {
          const code = await sock.requestPairingCode(numeroPraPairing);
          const fmt = code.match(/.{1,4}/g)?.join('-') || code;
          console.log(`\n${Y}  📱 CÓDIGO: ${B}${fmt}${R}`);
          console.log(`${D}  WhatsApp > Dispositivos > Vincular com número${R}`);
          console.log(`${D}  Digita esse código no celular AGORA, ele expira rápido!${R}\n`);
        } catch (err) {
          console.log(`  ❌ Erro no código:`, err.message);
          console.log(`  Espera 2 min e tenta de novo, não fica pedindo em loop que o WhatsApp bloqueia.`);
          pairingRequested = false;
        }
      }

      if (qr && usarQR && !jaRegistrado) {
        console.log(`\n${Y}  📷 ESCANEIA AÍ!${R}`);
        qrcode.generate(qr, { small: true });
      }

      if (connection === "open") {
        console.log(`\n${G}  🐯 ${CONFIG.botNome} ONLINE!${R}\n`);
        if (arteDoIndex) { try { await arteDoIndex(); } catch(e){} }
        botStarted = true; tentativas = 0;
        if (reconnectTimeout) { clearTimeout(reconnectTimeout); reconnectTimeout = null; }
        if (typeof onBotOnline === 'function') await onBotOnline(sock);
        return;
      }

      if (connection === "close") {
        if (esperandoNumero) return;
        const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
        const errorMsg = lastDisconnect?.error?.message || '';
        console.log(`\n  Desconectado: ${statusCode} - ${errorMsg}`);
        botStarted = false;

        // 515 = normal depois de parear, só reconecta
        if (statusCode === 515) {
          console.log(`  515 normal pós-pareamento, voltando em 3s...`);
          setTimeout(() => startBot().catch(()=>{}), 3000);
          return;
        }

        if (statusCode === DisconnectReason.loggedOut) {
          console.log(`  Deslogado de verdade! Apaga a session e loga de novo.`);
          pairingRequested = false; modoEscolhido = null;
          try { fs.unlinkSync(MODO_FILE); } catch {}
          return;
        }

        // Se tava pedindo código e caiu, NÃO fica em loop pedindo código
        // Volta pro estado de esperar, pra não tomar rate-limit
        if (!jaRegistrado && modoEscolhido === 'A' && pairingRequested) {
          console.log(`  Falhou no pareamento. Apaga a session, espera 2 min e tenta 1 vez só.`);
          pairingRequested = false;
          return;
        }

        const isNetError = [440, 428, 408, 516].includes(statusCode) || /ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|Timeout|Network/i.test(errorMsg);
        if (isNetError) {
          await esperarInternet();
          setTimeout(() => startBot().catch(()=>{}), 2000);
          return;
        }

        // 405 = versão velha, na próxima tentativa já pega versão nova
        if (statusCode === 405) {
          console.log(`  405 = versão recusada, vou pegar versão nova e tentar de novo em 5s...`);
        }

        tentativas++;
        console.log(`${Y}  🔄 Tentativa ${tentativas}... reconectando em 5s sem pedir login de novo.${R}`);
        reconnectTimeout = setTimeout(() => startBot().catch(()=>{}), 5000);
      }
    });

    return sock;
  } catch (err) {
    console.error(`  Erro ao iniciar:`, err.message);
    botStarted = false;
    if (!esperandoNumero) setTimeout(() => startBot().catch(()=>{}), 5000);
  }
}

function getSocket() { return sockInstance; }
function isConnected() { return sockInstance?.ws?.readyState === 1; }
module.exports = { startBot, getSocket, isConnected, PASTAS, setOnBotOnline: (cb) => { onBotOnline = cb; }, setArteIndex: (fn) => { arteDoIndex = fn; } };