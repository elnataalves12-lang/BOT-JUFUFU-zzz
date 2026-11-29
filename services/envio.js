// ================================================================
//  JUFUFU BOT • ENVIO INTELIGENTE  (services/envio.js)
// ----------------------------------------------------------------
//  ✔ Toda mensagem do bot sai como "Encaminhada do canal" (config.js → canal)
//  ✔ Fila por chat com pequenos intervalos humanos (anti-ban)
//  ✔ Limite global de mensagens por minuto (anti-ban)
//  ✔ "digitando..." antes de textos (opcional)
//  ✔ Cache de dados do grupo (bot muito mais rápido)
//  ✔ Sugestão de comando parecido quando digitam errado
// ================================================================
const CONFIG = require('../config.js');

const CANAL_SVC = require('./canal.js');

const ANTIBAN = Object.assign({
    atrasoMin: 350,          // ms mínimos entre mensagens no mesmo chat
    atrasoMax: 900,          // ms máximos
    maxPorMinuto: 40,        // limite global do bot
    digitando: true,         // mostra "digitando..." antes de textos
    cooldownUsuario: 2500    // tempo mínimo entre comandos da mesma pessoa
}, CONFIG.antiBan || {});

async function resolverCanal(sock) { return CANAL_SVC.pegarJidCanal(sock); }
let _ctx = null;
function contextoCanal() { return _ctx; }
// Tipos que NÃO devem ganhar contexto de canal
const PULAR = ['react', 'delete', 'edit', 'pin', 'poll', 'groupInvite', 'disappearingMessagesInChat', 'forward'];

// ---------- fila por chat + limite global ----------
const filas = new Map();
const enviosRecentes = [];
const esperar = ms => new Promise(r => setTimeout(r, ms));
const aleatorio = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

async function aguardarLimiteGlobal() {
    for (;;) {
        const agora = Date.now();
        while (enviosRecentes.length && agora - enviosRecentes[0] > 60000) enviosRecentes.shift();
        if (enviosRecentes.length < ANTIBAN.maxPorMinuto) { enviosRecentes.push(agora); return; }
        await esperar(60000 - (agora - enviosRecentes[0]) + 50);
    }
}

function naFila(chat, tarefa) {
    const anterior = filas.get(chat) || Promise.resolve();
    const atual = anterior.catch(() => {}).then(tarefa);
    filas.set(chat, atual);
    atual.finally(() => { if (filas.get(chat) === atual) filas.delete(chat); }).catch(() => {});
    return atual;
}

// ---------- instala no socket ----------
function instalarEnvio(sock) {
    if (sock.__envioInstalado) return sock;
    sock.__envioInstalado = true;
    const original = sock.sendMessage.bind(sock);
    resolverCanal(sock);

    sock.sendMessage = async (jid, content = {}, options = {}) => {
        const tipo = Object.keys(content).find(k => PULAR.includes(k));
        if (tipo === 'react' || tipo === 'delete') return original(jid, content, options); // instantâneo

        if (!tipo && !content.forward) {
            const jid = await resolverCanal(sock);
            const ctx = jid ? (_ctx = CANAL_SVC.montarContextoEncaminhamento(jid)) : null;
            if (ctx && !ctx.isForwarded) _ctx = null;
            if (ctx && ctx.isForwarded) content = { ...content, contextInfo: { ...ctx, ...(content.contextInfo || {}) } };
        }

        return naFila(jid, async () => {
            await aguardarLimiteGlobal();
            if (ANTIBAN.digitando && content.text && !jid.endsWith('@newsletter')) {
                try { await sock.sendPresenceUpdate('composing', jid); } catch (_) {}
                await esperar(Math.min(1500, 250 + content.text.length * 4));
                try { await sock.sendPresenceUpdate('paused', jid); } catch (_) {}
            } else {
                await esperar(aleatorio(ANTIBAN.atrasoMin, ANTIBAN.atrasoMax));
            }
            return original(jid, content, options);
        });
    };

    // cache de metadados do grupo (evita uma consulta por mensagem)
    const metaOriginal = sock.groupMetadata.bind(sock);
    const cache = new Map();
    sock.groupMetadata = async (jid) => {
        const c = cache.get(jid);
        if (c && Date.now() - c.t < 5 * 60000) return c.v;
        const v = await metaOriginal(jid);
        cache.set(jid, { v, t: Date.now() });
        return v;
    };
    const limpar = (id) => cache.delete(id);
    sock.ev.on('groups.update', ups => ups.forEach(u => limpar(u.id)));
    sock.ev.on('group-participants.update', u => limpar(u.id));
    return sock;
}

// ---------- cooldown por usuário (anti-spam de comandos) ----------
const ultimoComando = new Map();
function emCooldown(sender) {
    const agora = Date.now();
    const ult = ultimoComando.get(sender) || 0;
    if (agora - ult < ANTIBAN.cooldownUsuario) return true;
    ultimoComando.set(sender, agora);
    if (ultimoComando.size > 5000) ultimoComando.clear();
    return false;
}

// ---------- sugestão de comandos ----------
function distancia(a, b) {
    const m = a.length, n = b.length;
    const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
}
const normalizar = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

let LISTA = [];
function carregarComandos(codigoFonte) {
    const set = new Set();
    for (const m of codigoFonte.matchAll(/comando\s*===\s*['"`]([\w\-çãéíóú]+)['"`]/gi)) set.add(m[1].toLowerCase());
    for (const m of codigoFonte.matchAll(/case\s+['"`]([\w\-]+)['"`]\s*:/g)) set.add(m[1].toLowerCase());
    LISTA = [...set];
    return LISTA.length;
}

function sugerir(digitado, max = 3) {
    const alvo = normalizar(digitado);
    if (!alvo) return [];
    return LISTA
        .map(c => {
            let s = distancia(alvo, normalizar(c));
            if (c.startsWith(alvo) || alvo.startsWith(c)) s -= 1.5;
            else if (c.includes(alvo)) s -= 0.8;
            return { c, s };
        })
        .filter(x => x.s <= Math.max(2, Math.ceil(alvo.length * 0.45)))
        .sort((a, b) => a.s - b.s)
        .filter((x, _, arr) => x.s <= arr[0].s + 1)
        .slice(0, max)
        .map(x => x.c);
}

function mensagemComandoErrado(digitado, nomeUsuario) {
    const p = CONFIG.prefix;
    const sugs = sugerir(digitado);
    const linhas = [
        '╭─────『 ⚠️ ᴄᴏᴍᴀɴᴅᴏ ɴãᴏ ᴇɴᴄᴏɴᴛʀᴀᴅᴏ 』',
        `│ 👤 ${nomeUsuario || 'Ei'}, 𝐧𝐚̃𝐨 𝐚𝐜𝐡𝐞𝐢 *${p}${digitado}*`,
        '│'
    ];
    if (sugs.length) {
        linhas.push('│ 💡 *𝐕𝐨𝐜𝐞̂ 𝐪𝐮𝐢𝐬 𝐝𝐢𝐳𝐞𝐫:*');
        sugs.forEach((s, i) => linhas.push(`│  ${['①', '②', '③'][i]} ${p}${s}`));
    } else {
        linhas.push('│ 🔎 𝐍𝐞𝐧𝐡𝐮𝐦 𝐜𝐨𝐦𝐚𝐧𝐝𝐨 𝐩𝐚𝐫𝐞𝐜𝐢𝐝𝐨.');
    }
    linhas.push('│', `│ 📖 ᵛᵉʲᵃ ᵗᵘᵈᵒ ᵉᵐ: *${p}menu*`, '╰──────────────────────⬣');
    return { texto: linhas.join('\n'), sugestoes: sugs };
}

module.exports = { instalarEnvio, resolverCanal, contextoCanal, emCooldown, carregarComandos, sugerir, mensagemComandoErrado };
