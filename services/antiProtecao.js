// ==================== ANTI-PROTEÇÃO ====================
// services/antiProtecao.js
//
// 2 comandos num módulo só:
//   °antifake   on/off  → bane números que NÃO são do Brasil (+55)
//   °antitrava  on/off  → apaga mensagens invisíveis/erro do WhatsApp
//
// CORREÇÕES v2:
//   • Resolve LID → PN antes de decidir qualquer coisa
//   • Compara números com mesmoNumero (não com ===)
//   • Bot/ADM/Dono imunes mesmo se vierem como LID
//   • Avisos mostram sempre o número real (nunca LID)
//   • Se não conseguir resolver LID, NÃO bane (evita falso positivo)
// ============================================================

const {
    limparId,
    mesmoNumero,
    resolverLidParaPn
} = require('./dono.js');

// ==================== CONFIG ====================
const CONFIG_PROT = {
    DDI_PERMITIDO: '55',
    FAKE_CHECK_DELAY: 1500,
    FAKE_BAN_DELAY: 1500,
    FAKE_MAX_POR_RODADA: 5,

    TRAVA_COOLDOWN: 3000,
    TRAVA_MSGS_ANTES_PUNIR: 3,

    // Cache de LID → PN (evita varrer grupos toda hora)
    CACHE_TTL_MS: 10 * 60 * 1000
};

// ==================== CACHE LID → PN ====================
const cacheLidPn = new Map(); // lidNum -> { pn, expira }

async function resolverComCache(jid) {
    if (!jid) return null;

    const s = String(jid);
    if (!s.includes('@lid')) {
        return limparId(s);
    }

    const lidNum = s.split('@')[0].split(':')[0];
    const agora = Date.now();
    const hit = cacheLidPn.get(lidNum);

    if (hit && hit.expira > agora) {
        return hit.pn;
    }

    let pn = null;
    try {
        pn = await resolverLidParaPn(s);
    } catch (e) {
        console.log('⚠️ [antiProtecao] erro ao resolver LID:', e.message);
    }

    if (pn) {
        cacheLidPn.set(lidNum, {
            pn,
            expira: agora + CONFIG_PROT.CACHE_TTL_MS
        });
    }

    return pn;
}

// ==================== CHARS INVISÍVEIS ====================
const CHARS_INVISIVEIS = [
    '\u200B', '\u200C', '\u200D', '\u200E', '\u200F',
    '\u2060', '\u2061', '\u2062', '\u2063', '\u2064',
    '\uFEFF', '\u00AD', '\u034F', '\u115F', '\u1160',
    '\u17B4', '\u17B5', '\u180E', '\u3164', '\uFFA0'
];

const REGEX_INVISIVEL = new RegExp(`[${CHARS_INVISIVEIS.join('')}]`, 'g');
const REGEX_CONTROLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const REGEX_RTL = /[\u202A-\u202E\u2066-\u2069]/g;

function textoEhInvisivel(texto) {
    if (!texto) return false;
    const sem = texto
        .replace(REGEX_INVISIVEL, '')
        .replace(REGEX_CONTROLE, '')
        .replace(REGEX_RTL, '')
        .trim();
    if (sem.length > 0) return false;
    return texto.length > 0;
}

function contarInvisiveis(texto) {
    if (!texto) return 0;
    return (texto.match(REGEX_INVISIVEL) || []).length;
}

function extrairTexto(msg) {
    const m = msg.message || {};
    return (
        m.conversation ||
        m.extendedTextMessage?.text ||
        m.imageMessage?.caption ||
        m.videoMessage?.caption ||
        m.documentMessage?.caption ||
        ''
    ).trim();
}

// ==================== EXTRAIR DDI (com PN já resolvido) ====================
function extrairDDI(pnOuJid) {
    if (!pnOuJid) return null;

    // Se receber JID, limpa
    const num = limparId(pnOuJid);
    if (!num || num.length < 10) return null;

    // Brasil = 55 + DDD(2) + 8~9 = 12~13 dígitos
    if (num.startsWith('55') && (num.length === 12 || num.length === 13)) {
        return '55';
    }

    // Se tiver 12/13 dígitos mas não começa com 55, tenta 2 primeiros
    // (mas cuidado: alguns países têm DDI de 1 dígito — ex: EUA=1)
    // Vamos tratar casos comuns:
    if (num.length >= 12) {
        const ddi2 = num.slice(0, 2);
        // Lista mínima de DDIs de 2 dígitos conhecidos (evita erro)
        if (/^(1[1-9]|[2-9][0-9])$/.test(ddi2)) return ddi2;
    }

    return num.slice(0, 2);
}

// ==================== DETECTA MENSAGEM TRAVADA/VAZIA ====================
function mensagemTravada(msg) {
    const m = msg.message || {};
    if (!m || Object.keys(m).length === 0) return 'vazia';

    if (m.protocolMessage && !m.protocolMessage.editedMessage) return 'protocolo';

    if (m.interactiveMessage) {
        const im = m.interactiveMessage;
        const temBody = im.body?.text?.trim();
        const temButtons = im.nativeFlowMessage?.buttons?.length;
        if (!temBody && !temButtons) return 'interactive_vazio';
    }

    if (m.interactiveResponseMessage) {
        const ir = m.interactiveResponseMessage;
        const params = ir.nativeFlowResponseMessage?.paramsJson;
        if (!params || params === '{}' || params === '') return 'interactive_response_vazia';
    }

    if (m.buttonsResponseMessage) {
        const b = m.buttonsResponseMessage;
        if (!b.selectedButtonId && !b.selectedDisplayText) return 'button_vazio';
    }
    if (m.listResponseMessage) {
        const l = m.listResponseMessage;
        if (!l.singleSelectReply?.selectedRowId) return 'list_vazia';
    }

    if (m.stickerMessage && (!m.stickerMessage.fileLength || Number(m.stickerMessage.fileLength) < 100)) {
        return 'sticker_corrompido';
    }
    if (m.audioMessage && (!m.audioMessage.fileLength || Number(m.audioMessage.fileLength) < 100)) {
        return 'audio_corrompido';
    }

    return null;
}

// ==================== HELPER: é o próprio bot? ====================
function ehProprioBot(sock, jid) {
    if (!sock?.user) return false;

    const candidatos = [
        sock.user.id,
        sock.user.lid,
        sock.user.jid
    ].filter(Boolean);

    const alvo = limparId(jid);
    if (!alvo) return false;

    for (const c of candidatos) {
        const cNum = limparId(c);
        if (cNum && mesmoNumero(cNum, alvo)) return true;
    }

    return false;
}

// ==================== INICIALIZAR ====================
function initModule(db, salvarDB, verificarAdmin, isDono, CONFIG) {

    if (!db.antiFake) db.antiFake = {};
    if (!db.antiTrava) db.antiTrava = {};
    if (!db.antiTravaState) db.antiTravaState = {};

    const banEmAndamento = new Set();
    const ultimoAvisoTrava = new Map();

    // ============================================================
    // HELPER: apaga mensagem
    // ============================================================
    async function apagar(sock, chat, msg) {
        try { await sock.sendMessage(chat, { delete: msg.key }); } catch {}
    }

    // ============================================================
    // HELPER: verifica admin (funciona com LID ou PN)
    // ============================================================
    async function ehAdmin(sock, chat, jid) {
        try {
            // Tenta direto
            const direto = await verificarAdmin(sock, chat, jid).catch(() => false);
            if (direto) return true;

            // Se for LID, tenta com o PN resolvido
            if (String(jid).includes('@lid')) {
                const pn = await resolverComCache(jid);
                if (pn) {
                    const comPn = await verificarAdmin(sock, chat, pn + '@s.whatsapp.net').catch(() => false);
                    if (comPn) return true;
                }
            }

            return false;
        } catch {
            return false;
        }
    }

    // ============================================================
    // HELPER: verifica dono (funciona com LID ou PN)
    // ============================================================
    async function ehDono(jid) {
        try {
            const direto = await isDono(jid).catch(() => false);
            if (direto) return true;

            if (String(jid).includes('@lid')) {
                const pn = await resolverComCache(jid);
                if (pn) {
                    const comPn = await isDono(pn + '@s.whatsapp.net').catch(() => false);
                    if (comPn) return true;
                }
            }

            return false;
        } catch {
            return false;
        }
    }

    // ============================================================
    // HELPER: número legível para avisos (sempre PN, nunca LID)
    // ============================================================
    async function numeroLegivel(jid) {
        try {
            if (String(jid).includes('@lid')) {
                const pn = await resolverComCache(jid);
                if (pn) return pn;
            }
            return limparId(jid) || String(jid).split('@')[0];
        } catch {
            return String(jid).split('@')[0];
        }
    }

    // ============================================================
    // HELPER: bane com delay e retry
    // ============================================================
    async function banirComSeguranca(sock, chat, jid, motivo, enviarResposta, msg) {
        try {
            await new Promise(r => setTimeout(r, CONFIG_PROT.FAKE_BAN_DELAY));

            try {
                await sock.groupParticipantsUpdate(chat, [jid], 'remove');
            } catch (e) {
                console.error(`❌ [antiProtecao] erro ao banir ${jid}:`, e.message);

                if (String(e.message).includes('rate-overlimit')) {
                    await new Promise(r => setTimeout(r, 3000));
                    try {
                        await sock.groupParticipantsUpdate(chat, [jid], 'remove');
                    } catch (e2) {
                        console.error(`❌ [antiProtecao] retry falhou:`, e2.message);
                        return false;
                    }
                } else {
                    return false;
                }
            }

            if (enviarResposta && msg) {
                const num = await numeroLegivel(jid);
                await enviarResposta(chat, sock,
                    `🚫 *ANTI-FAKE*\n\n👤 @${num}\n📌 Motivo: ${motivo}\n⚡ Ação: Removido do grupo`,
                    msg, [jid]
                );
            }

            return true;
        } catch (e) {
            console.error('❌ [antiProtecao] erro ao banir:', e.message);
            return false;
        }
    }

    // ============================================================
    // ANTI-FAKE
    // ============================================================
    async function processarAntiFake(sock, chat, participantJid, enviarResposta) {
        try {
            if (!chat.endsWith('@g.us')) return false;
            if (!db.antiFake || !db.antiFake[chat]) return false;

            // 🔒 NUNCA banir o próprio bot (compara por número)
            if (ehProprioBot(sock, participantJid)) return false;

            // 🔒 NUNCA banir ADM nem DONO (com resolução LID→PN)
            const isAdmin = await ehAdmin(sock, chat, participantJid);
            const isDonoBot = await ehDono(participantJid);
            if (isAdmin || isDonoBot) return false;

            // 🔒 Trava global
            if (banEmAndamento.has(chat)) return false;
            banEmAndamento.add(chat);

            try {
                await new Promise(r => setTimeout(r, CONFIG_PROT.FAKE_CHECK_DELAY));

                // 🔥 RESOLVE LID → PN ANTES DE EXTRAIR DDI
                const pn = await resolverComCache(participantJid);

                if (!pn) {
                    console.log(`⚠️ [antiFake] não conseguiu resolver PN de ${participantJid} — NÃO banindo (segurança)`);
                    return false;
                }

                const ddi = extrairDDI(pn);

                if (!ddi) {
                    console.log(`⚠️ [antiFake] DDI indeterminado de ${pn} — NÃO banindo (segurança)`);
                    return false;
                }

                if (ddi === CONFIG_PROT.DDI_PERMITIDO) {
                    return false;
                }

                await banirComSeguranca(
                    sock, chat, participantJid,
                    `Número não brasileiro (DDI +${ddi})`,
                    enviarResposta, null
                );
                return true;

            } finally {
                banEmAndamento.delete(chat);
            }
        } catch (e) {
            console.error('❌ [antiFake] erro:', e.message);
            return false;
        }
    }

    // ============================================================
    // ANTI-TRAVA
    // ============================================================
    async function processarAntiTrava(sock, chat, sender, msg, enviarResposta) {
        try {
            if (!chat.endsWith('@g.us')) return false;
            if (!db.antiTrava || !db.antiTrava[chat]) return false;

            const isAdmin = await ehAdmin(sock, chat, sender);
            const isDonoBot = await ehDono(sender);
            const podePunir = !isAdmin && !isDonoBot;

            const texto = extrairTexto(msg);

            const motivoTravada = mensagemTravada(msg);
            if (motivoTravada) {
                await apagar(sock, chat, msg);
                if (podePunir) {
                    await registrarTrava(chat, sender, motivoTravada, enviarResposta, sock, msg);
                }
                return true;
            }

            if (texto) {
                const qtdInv = contarInvisiveis(texto);

                if (qtdInv >= 3 && textoEhInvisivel(texto)) {
                    await apagar(sock, chat, msg);
                    if (podePunir) {
                        await registrarTrava(chat, sender, 'invisível', enviarResposta, sock, msg);
                    }
                    return true;
                }

                if (qtdInv >= 20) {
                    await apagar(sock, chat, msg);
                    if (podePunir) {
                        await registrarTrava(chat, sender, 'muitos invisíveis', enviarResposta, sock, msg);
                    }
                    return true;
                }
            }

            return false;
        } catch (e) {
            console.error('❌ [antiTrava] erro:', e.message);
            return false;
        }
    }

    // ============================================================
    // HELPER: registra trava e avisa (com cooldown)
    // ============================================================
    async function registrarTrava(chat, sender, motivo, enviarResposta, sock, msg) {
        if (!db.antiTravaState[chat]) db.antiTravaState[chat] = {};
        if (!db.antiTravaState[chat][sender]) {
            db.antiTravaState[chat][sender] = { count: 0, primeiro: Date.now() };
        }

        const st = db.antiTravaState[chat][sender];
        st.count++;

        if (st.count < CONFIG_PROT.TRAVA_MSGS_ANTES_PUNIR) {
            salvarDB();
            return;
        }

        const chave = `${chat}|${sender}`;
        const agora = Date.now();
        const ultimo = ultimoAvisoTrava.get(chave) || 0;
        if (agora - ultimo < CONFIG_PROT.TRAVA_COOLDOWN) {
            salvarDB();
            return;
        }
        ultimoAvisoTrava.set(chave, agora);

        if (enviarResposta && msg) {
            const num = await numeroLegivel(sender);
            enviarResposta(chat, sock,
                `⚠️ *ANTI-TRAVA*\n\n👤 @${num}\n📌 Motivo: ${motivo}\n📊 Total: ${st.count}\n⚡ Ação: Mensagem apagada`,
                msg, [sender]
            ).catch(() => {});
        }

        salvarDB();
    }

    // ============================================================
    // COMANDO °antifake on/off
    // ============================================================
    async function cmdAntiFake(chat, sock, sender, msg, args, enviarResposta) {
        if (!chat.endsWith('@g.us')) {
            await enviarResposta(chat, sock, '❌ Apenas em grupos!', msg);
            return;
        }

        const isAdmin = await ehAdmin(sock, chat, sender);
        const isDonoBot = await ehDono(sender);
        if (!isAdmin && !isDonoBot) {
            await enviarResposta(chat, sock, '🚫 Apenas administradores ou dono do bot!', msg);
            return;
        }

        const acao = (args[0] || '').toLowerCase();
        if (!db.antiFake[chat]) db.antiFake[chat] = false;

        if (acao === 'on' || acao === 'ativar') {
            db.antiFake[chat] = true;
            salvarDB();
            await enviarResposta(chat, sock,
                `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 🕵️ *ANTI-FAKE ATIVADO*
╰━━━━━━━━━━━━━━━━━━━━━⬢

┃ ✅ Proteção contra números
┃ estrangeiros ativada!

┃ 🔍 *Regra:*
┃ ▸ DDI +55 (Brasil) → ✅ Permitido
┃ ▸ Qualquer outro DDI → 🚫 Banido

┃ 🛡️ *Imunes:*
┃ ▸ O próprio bot
┃ ▸ Administradores
┃ ▸ Donos do bot

┃ ⏱️ *Verificação:* 1.5s após entrada
┃ ⚡ *Ação:* Remoção automática

┃ 📌 Para desativar:
┃ ${CONFIG.prefix}antifake off

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`,
                msg
            );
            return;
        }

        if (acao === 'off' || acao === 'desativar') {
            db.antiFake[chat] = false;
            salvarDB();
            await enviarResposta(chat, sock,
                `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ ❌ *ANTI-FAKE DESATIVADO*
╰━━━━━━━━━━━━━━━━━━━━━⬢

┃ 📌 Números estrangeiros agora
┃ podem entrar no grupo.

┃ 📌 Para reativar:
┃ ${CONFIG.prefix}antifake on

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`,
                msg
            );
            return;
        }

        const ativo = db.antiFake[chat] === true;
        await enviarResposta(chat, sock,
            `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 🕵️ *ANTI-FAKE*
╰━━━━━━━━━━━━━━━━━━━━━⬢

┃ 📊 Status: ${ativo ? '✅ ATIVADO' : '❌ DESATIVADO'}

┃ 📌 *Como usar:*
┃ ${CONFIG.prefix}antifake on  → Ativar
┃ ${CONFIG.prefix}antifake off → Desativar

┃ 🔍 *Bane números que NÃO
┃ são do Brasil (DDI +55).*

┃ 🛡️ Bot, ADMs e donos são imunes.

┃ ⚠️ Só ADMs e dono podem usar.

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`,
            msg
        );
    }

    // ============================================================
    // COMANDO °antitrava on/off
    // ============================================================
    async function cmdAntiTrava(chat, sock, sender, msg, args, enviarResposta) {
        if (!chat.endsWith('@g.us')) {
            await enviarResposta(chat, sock, '❌ Apenas em grupos!', msg);
            return;
        }

        const isAdmin = await ehAdmin(sock, chat, sender);
        const isDonoBot = await ehDono(sender);
        if (!isAdmin && !isDonoBot) {
            await enviarResposta(chat, sock, '🚫 Apenas administradores ou dono do bot!', msg);
            return;
        }

        const acao = (args[0] || '').toLowerCase();
        if (!db.antiTrava[chat]) db.antiTrava[chat] = false;

        if (acao === 'on' || acao === 'ativar') {
            db.antiTrava[chat] = true;
            salvarDB();
            await enviarResposta(chat, sock,
                `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 🧹 *ANTI-TRAVA ATIVADO*
╰━━━━━━━━━━━━━━━━━━━━━⬢

┃ ✅ O grupo está protegido!

┃ 🔍 *Detecta e apaga:*
┃ ▸ Mensagens invisíveis (zero-width)
┃ ▸ Mensagens vazias (bug do WhatsApp)
┃ ▸ Interactive/button vazios
┃ ▸ Stickers/áudios corrompidos
┃ ▸ Excesso de caracteres invisíveis

┃ 📊 *Avisos:*
┃ ▸ 3+ travas → aviso no grupo
┃ ⏱️ *Cooldown:* 3s entre avisos

┃ ⚠️ Admins e donos são imunes
┃ (mas suas mensagens travadas
┃ também são apagadas).

┃ 📌 Para desativar:
┃ ${CONFIG.prefix}antitrava off

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`,
                msg
            );
            return;
        }

        if (acao === 'off' || acao === 'desativar') {
            db.antiTrava[chat] = false;
            delete db.antiTravaState[chat];
            salvarDB();
            await enviarResposta(chat, sock,
                `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ ❌ *ANTI-TRAVA DESATIVADO*
╰━━━━━━━━━━━━━━━━━━━━━⬢

┃ 📌 Mensagens travadas agora
┃ NÃO serão apagadas.

┃ 📌 Para reativar:
┃ ${CONFIG.prefix}antitrava on

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`,
                msg
            );
            return;
        }

        const ativo = db.antiTrava[chat] === true;
        await enviarResposta(chat, sock,
            `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 🧹 *ANTI-TRAVA*
╰━━━━━━━━━━━━━━━━━━━━━⬢

┃ 📊 Status: ${ativo ? '✅ ATIVADO' : '❌ DESATIVADO'}

┃ 📌 *Como usar:*
┃ ${CONFIG.prefix}antitrava on  → Ativar
┃ ${CONFIG.prefix}antitrava off → Desativar

┃ 🔍 *Apaga mensagens invisíveis
┃ e bugs do WhatsApp.*

┃ ⚠️ Só ADMs e dono podem usar.

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`,
            msg
        );
    }

    return {
        processarAntiFake,
        processarAntiTrava,
        cmdAntiFake,
        cmdAntiTrava
    };
}

module.exports = {
    initModule,
    extrairDDI,
    CONFIG_PROT
};