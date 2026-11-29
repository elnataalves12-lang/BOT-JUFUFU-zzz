// ==================== ANTI-FLOOD ====================
// services/antiFlood.js
//
// Sistema profissional de anti-flood para grupos.
// Comando único: °antiflood on/off
// Quando ATIVO → TODAS as detecções são ligadas.
//
// Detecta:
//   • Mensagens repetidas (texto/mídia/sticker/áudio/doc)
//   • Flood por velocidade (mensagens diferentes em janela curta)
//   • Mensagens invisíveis (zero-width, control chars, RTL override)
//   • Mensagens vazias (bug/exploit do WhatsApp)
//   • Mensagens de pagamento/erro do WhatsApp
//   • Spam de emojis
//   • Spam de menções
//   • Stickers repetidos
// ============================================================

const crypto = require('crypto');

// ==================== CONFIG FIXA (sempre ativa) ====================
const CONFIG_FLOOD = {
    limiteMsgs: 8,               // máx. mensagens na janela
    janelaSegundos: 10,          // janela de tempo
    repeticaoMax: 5,             // máx. repetições da MESMA mensagem
    punirCom: 'kick',            // 'kick' | 'mute' | 'aviso'
    emojiSpamLimite: 15,
    mencaoSpamLimite: 10,
    avisosAntesDePunir: 1,
    tempoMute: 600000            // 10 min
};

// ==================== HASH DE MENSAGEM ====================
function gerarHashMensagem(msg) {
    try {
        const m = msg.message || {};

        const texto = (
            m.conversation ||
            m.extendedTextMessage?.text ||
            m.imageMessage?.caption ||
            m.videoMessage?.caption ||
            m.documentMessage?.caption ||
            ''
        ).trim();

        let tipo = 'text';
        let extra = '';
        if (m.imageMessage) { tipo = 'image'; extra = String(m.imageMessage.fileLength || ''); }
        else if (m.videoMessage) { tipo = 'video'; extra = String(m.videoMessage.fileLength || ''); }
        else if (m.audioMessage) { tipo = 'audio'; extra = String(m.audioMessage.fileLength || ''); }
        else if (m.stickerMessage) { tipo = 'sticker'; extra = String(m.stickerMessage.fileLength || ''); }
        else if (m.documentMessage) { tipo = 'doc'; extra = String(m.documentMessage.fileLength || ''); }
        else if (m.locationMessage) { tipo = 'loc'; extra = `${m.locationMessage.degreesLatitude},${m.locationMessage.degreesLongitude}`; }
        else if (m.contactMessage || m.contactsArrayMessage) { tipo = 'contact'; extra = JSON.stringify(m.contactMessage || m.contactsArrayMessage).slice(0, 200); }
        else if (m.pollCreationMessage) { tipo = 'poll'; extra = m.pollCreationMessage.name || ''; }
        else if (m.reactionMessage) { tipo = 'react'; extra = m.reactionMessage.text || ''; }

        const base = `${tipo}|${extra}|${texto}`;
        return crypto.createHash('sha256').update(base).digest('hex').slice(0, 32);
    } catch {
        return 'hash_erro';
    }
}

// ==================== DETECÇÃO DE INVISÍVEL ====================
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
    const semInvisivel = texto
        .replace(REGEX_INVISIVEL, '')
        .replace(REGEX_CONTROLE, '')
        .replace(REGEX_RTL, '')
        .trim();
    if (semInvisivel.length > 0) return false;
    return texto.length > 0;
}

function contarInvisiveis(texto) {
    if (!texto) return 0;
    const matches = texto.match(REGEX_INVISIVEL) || [];
    return matches.length;
}

// ==================== DETECÇÃO DE VAZIO ====================
function mensagemVazia(msg) {
    const m = msg.message || {};
    if (!m || Object.keys(m).length === 0) return true;

    if (m.conversation && m.conversation.trim()) return false;
    if (m.extendedTextMessage?.text && m.extendedTextMessage.text.trim()) return false;
    if (m.imageMessage) return false;
    if (m.videoMessage) return false;
    if (m.audioMessage) return false;
    if (m.stickerMessage) return false;
    if (m.documentMessage) return false;
    if (m.locationMessage) return false;
    if (m.contactMessage) return false;
    if (m.contactsArrayMessage) return false;
    if (m.pollCreationMessage) return false;
    if (m.buttonsMessage) return false;
    if (m.templateMessage) return false;
    if (m.listMessage) return false;
    if (m.reactionMessage) return false;
    if (m.protocolMessage) return false;

    return true;
}

// ==================== DETECÇÃO DE PAGAMENTO / ERRO WHATSAPP ====================
function mensagemSuspeitaWhatsApp(msg) {
    const m = msg.message || {};

    if (m.requestPaymentMessage) return 'payment_request';
    if (m.sendPaymentMessage) return 'payment_send';
    if (m.paymentInviteMessage) return 'payment_invite';
    if (m.declinePaymentRequestMessage) return 'payment_decline';
    if (m.cancelPaymentRequestMessage) return 'payment_cancel';
    if (m.paymentMessage) return 'payment';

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

    if (m.protocolMessage && m.protocolMessage.type === 14) return 'edit_repetido';
    if (m.editedMessage) return 'edited_message';

    if (m.buttonsResponseMessage) {
        const b = m.buttonsResponseMessage;
        if (!b.selectedButtonId && !b.selectedDisplayText) return 'button_vazio';
    }
    if (m.listResponseMessage) {
        const l = m.listResponseMessage;
        if (!l.singleSelectReply?.selectedRowId) return 'list_vazia';
    }

    if (m.stickerMessage) {
        const s = m.stickerMessage;
        if (!s.fileLength || Number(s.fileLength) < 100) return 'sticker_corrompido';
    }

    if (m.audioMessage) {
        const a = m.audioMessage;
        if (!a.fileLength || Number(a.fileLength) < 100) return 'audio_corrompido';
    }

    return null;
}

// ==================== EMOJIS ====================
const REGEX_EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}\u{1F900}-\u{1F9FF}]/gu;

function contarEmojis(texto) {
    if (!texto) return 0;
    return (texto.match(REGEX_EMOJI) || []).length;
}

// ==================== TEXTO E MENÇÕES ====================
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

function contarMencoes(msg) {
    const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    return mentioned.length;
}

// ==================== DETECTAR TIPO ====================
function detectarTipo(msg) {
    const m = msg.message || {};
    if (m.conversation) return 'text';
    if (m.extendedTextMessage) return 'text';
    if (m.imageMessage) return 'image';
    if (m.videoMessage) return 'video';
    if (m.audioMessage) return 'audio';
    if (m.stickerMessage) return 'sticker';
    if (m.documentMessage) return 'doc';
    if (m.locationMessage) return 'loc';
    if (m.contactMessage) return 'contact';
    if (m.contactsArrayMessage) return 'contact';
    if (m.pollCreationMessage) return 'poll';
    if (m.reactionMessage) return 'react';
    return 'other';
}

// ==================== INICIALIZAR MÓDULO ====================
function initModule(db, salvarDB, verificarAdmin, isDono, CONFIG) {

    if (!db.antiFlood) db.antiFlood = {};
    if (!db.antiFloodState) db.antiFloodState = {};
    if (!db.antiFloodMuted) db.antiFloodMuted = {};

    // ============================================================
    // ESTADO POR USUÁRIO
    // ============================================================
    function getState(chat, sender) {
        if (!db.antiFloodState[chat]) db.antiFloodState[chat] = {};
        if (!db.antiFloodState[chat][sender]) {
            db.antiFloodState[chat][sender] = {
                msgs: [],
                hashes: {},
                avisos: 0,
                ultimaPunicao: 0,
                stickerCount: {}
            };
        }
        return db.antiFloodState[chat][sender];
    }

    function resetState(chat) {
        if (chat) delete db.antiFloodState[chat];
        else db.antiFloodState = {};
        salvarDB();
    }

    function estaMutado(chat, sender) {
        const lista = db.antiFloodMuted[chat];
        return Array.isArray(lista) && lista.includes(sender);
    }

   // ============================================================
// APLICAR PUNIÇÃO (fecha grupo → bane → reabre)
// ============================================================
async function aplicarPunicao(sock, chat, sender, motivo, enviarResposta, msg) {
    const tipo = CONFIG_FLOOD.punirCom;
    let grupoFechado = false;

    try {
        // ----------------------------------------------------
        // 1) FECHA O GRUPO (pra ninguém floodar durante a ação)
        // ----------------------------------------------------
        try {
            await sock.groupSettingUpdate(chat, 'announcement');
            grupoFechado = true;
        } catch (e) {
            console.error('❌ [antiFlood] erro ao fechar grupo:', e.message);
        }

        // Pequeno delay pra garantir que o grupo fechou
        await new Promise(r => setTimeout(r, 800));

        // ----------------------------------------------------
        // 2) APLICA A PUNIÇÃO
        // ----------------------------------------------------
        if (tipo === 'kick') {
            try {
                await sock.groupParticipantsUpdate(chat, [sender], 'remove');
            } catch (e) {
                console.error('❌ [antiFlood] erro ao remover:', e.message);
            }

            if (enviarResposta && msg) {
                await enviarResposta(chat, sock,
                    `🚫 *ANTI-FLOOD*\n\n👤 @${sender.split('@')[0]}\n📌 Motivo: ${motivo}\n⚡ Ação: Removido do grupo`,
                    msg, [sender]
                );
            }
        } else if (tipo === 'mute') {
            if (!db.antiFloodMuted[chat]) db.antiFloodMuted[chat] = [];
            if (!db.antiFloodMuted[chat].includes(sender)) {
                db.antiFloodMuted[chat].push(sender);
            }
            salvarDB();

            setTimeout(async () => {
                try {
                    const lista = db.antiFloodMuted[chat] || [];
                    db.antiFloodMuted[chat] = lista.filter(x => x !== sender);
                    salvarDB();
                } catch {}
            }, CONFIG_FLOOD.tempoMute);

            if (enviarResposta && msg) {
                await enviarResposta(chat, sock,
                    `🔇 *ANTI-FLOOD*\n\n👤 @${sender.split('@')[0]}\n📌 Motivo: ${motivo}\n⚡ Ação: Silenciado por ${Math.floor(CONFIG_FLOOD.tempoMute / 60000)} min`,
                    msg, [sender]
                );
            }
        } else {
            if (enviarResposta && msg) {
                await enviarResposta(chat, sock,
                    `⚠️ *ANTI-FLOOD*\n\n👤 @${sender.split('@')[0]}\n📌 Motivo: ${motivo}\n⚡ Ação: Aviso registrado`,
                    msg, [sender]
                );
            }
        }

    } catch (e) {
        console.error('❌ [antiFlood] erro ao punir:', e.message);
    } finally {
        // ----------------------------------------------------
        // 3) REABRE O GRUPO (sempre, mesmo se der erro)
        // ----------------------------------------------------
        if (grupoFechado) {
            // Delay pra dar tempo da mensagem de punição ser enviada
            await new Promise(r => setTimeout(r, 1200));

            try {
                await sock.groupSettingUpdate(chat, 'not_announcement');
            } catch (e) {
                console.error('❌ [antiFlood] erro ao reabrir grupo:', e.message);
            }
        }

        // ----------------------------------------------------
        // 4) RESETA O ESTADO DO USUÁRIO
        // ----------------------------------------------------
        const s = getState(chat, sender);
        s.msgs = [];
        s.hashes = {};
        s.avisos = 0;
        s.stickerCount = {};
        s.ultimaPunicao = Date.now();
        salvarDB();
    }
}
    // ============================================================
    // AVALIAR (avisar ou punir)
    // ============================================================
    async function avaliar(chat, sender, motivo, enviarResposta, sock, msg) {
        const s = getState(chat, sender);
        s.avisos = (s.avisos || 0) + 1;

        if (s.avisos < CONFIG_FLOOD.avisosAntesDePunir + 1) {
            if (enviarResposta && msg) {
                await enviarResposta(chat, sock,
                    `⚠️ *ANTI-FLOOD*\n\n👤 @${sender.split('@')[0]}\n📌 Motivo: ${motivo}\n📊 Aviso ${s.avisos}/${CONFIG_FLOOD.avisosAntesDePunir + 1}`,
                    msg, [sender]
                );
            }
            salvarDB();
            return true;
        }

        await aplicarPunicao(sock, chat, sender, motivo, enviarResposta, msg);
        return true;
    }

    // ============================================================
    // PROCESSAR ANTI-FLOOD
    // ============================================================
    async function processarAntiFlood(sock, chat, sender, msg, enviarResposta, verificarAdminRef, isDonoRef) {
        try {
            if (!chat.endsWith('@g.us')) return false;

            const cfg = db.antiFlood[chat];
            if (!cfg || !cfg.ativo) return false;

            // ADM / DONO não são punidos
            const isAdmin = await verificarAdminRef(sock, chat, sender);
            const isDonoBot = await isDonoRef(sender);
            if (isAdmin || isDonoBot) return false;

            // Mutado → apaga tudo
            if (estaMutado(chat, sender)) {
                try { await sock.sendMessage(chat, { delete: msg.key }); } catch {}
                return true;
            }

            const state = getState(chat, sender);
            const agora = Date.now();
            const janelaMs = CONFIG_FLOOD.janelaSegundos * 1000;
            const texto = extrairTexto(msg);

            // ----------------------------------------------------
            // 1) MENSAGEM VAZIA
            // ----------------------------------------------------
            if (mensagemVazia(msg)) {
                try { await sock.sendMessage(chat, { delete: msg.key }); } catch {}
                return await avaliar(chat, sender, 'Mensagem vazia (bug do WhatsApp)', enviarResposta, sock, msg);
            }

            // ----------------------------------------------------
            // 2) MENSAGEM SUSPEITA (pagamento/erro WhatsApp)
            // ----------------------------------------------------
            const suspeita = mensagemSuspeitaWhatsApp(msg);
            if (suspeita) {
                try { await sock.sendMessage(chat, { delete: msg.key }); } catch {}
                return await avaliar(chat, sender, `Mensagem suspeita (${suspeita})`, enviarResposta, sock, msg);
            }

            // ----------------------------------------------------
            // 3) TEXTO INVISÍVEL
            // ----------------------------------------------------
            if (texto) {
                const qtdInv = contarInvisiveis(texto);
                if (qtdInv >= 3 && textoEhInvisivel(texto)) {
                    try { await sock.sendMessage(chat, { delete: msg.key }); } catch {}
                    return await avaliar(chat, sender, 'Mensagem invisível (zero-width)', enviarResposta, sock, msg);
                }
                if (qtdInv >= 20) {
                    try { await sock.sendMessage(chat, { delete: msg.key }); } catch {}
                    return await avaliar(chat, sender, 'Excesso de caracteres invisíveis', enviarResposta, sock, msg);
                }
            }

            // ----------------------------------------------------
            // 4) SPAM DE EMOJIS
            // ----------------------------------------------------
            if (texto) {
                const qtd = contarEmojis(texto);
                if (qtd >= CONFIG_FLOOD.emojiSpamLimite && texto.replace(REGEX_EMOJI, '').trim().length < qtd) {
                    try { await sock.sendMessage(chat, { delete: msg.key }); } catch {}
                    return await avaliar(chat, sender, 'Spam de emojis', enviarResposta, sock, msg);
                }
            }

            // ----------------------------------------------------
            // 5) SPAM DE MENÇÕES
            // ----------------------------------------------------
            const qtdMenc = contarMencoes(msg);
            if (qtdMenc >= CONFIG_FLOOD.mencaoSpamLimite) {
                try { await sock.sendMessage(chat, { delete: msg.key }); } catch {}
                return await avaliar(chat, sender, 'Spam de menções', enviarResposta, sock, msg);
            }

            // ----------------------------------------------------
            // 6) REGISTRA MENSAGEM NORMAL
            // ----------------------------------------------------
            const hash = gerarHashMensagem(msg);
            state.msgs.push({ ts: agora, hash, tipo: detectarTipo(msg) });
            state.msgs = state.msgs.filter(x => agora - x.ts < janelaMs);

            state.hashes = {};
            for (const m of state.msgs) {
                state.hashes[m.hash] = (state.hashes[m.hash] || 0) + 1;
            }

            // ----------------------------------------------------
            // 7) REPETIÇÃO DA MESMA MENSAGEM
            // ----------------------------------------------------
            const repeticoes = state.hashes[hash] || 0;
            if (repeticoes >= CONFIG_FLOOD.repeticaoMax) {
                try { await sock.sendMessage(chat, { delete: msg.key }); } catch {}
                return await avaliar(chat, sender,
                    `Mensagem repetida ${repeticoes}x em ${CONFIG_FLOOD.janelaSegundos}s`,
                    enviarResposta, sock, msg
                );
            }

            // ----------------------------------------------------
            // 8) FLOOD POR VELOCIDADE
            // ----------------------------------------------------
            if (state.msgs.length >= CONFIG_FLOOD.limiteMsgs) {
                return await avaliar(chat, sender,
                    `Flood: ${state.msgs.length} mensagens em ${CONFIG_FLOOD.janelaSegundos}s`,
                    enviarResposta, sock, msg
                );
            }

            // ----------------------------------------------------
            // 9) STICKER REPETIDO
            // ----------------------------------------------------
            if (msg.message?.stickerMessage) {
                const s = msg.message.stickerMessage;
                const key = `stk_${s.fileLength}_${s.width}_${s.height}`;
                state.stickerCount[key] = (state.stickerCount[key] || 0) + 1;
                if (state.stickerCount[key] >= CONFIG_FLOOD.repeticaoMax) {
                    try { await sock.sendMessage(chat, { delete: msg.key }); } catch {}
                    return await avaliar(chat, sender, 'Sticker repetido em massa', enviarResposta, sock, msg);
                }
            }

            salvarDB();
            return false;

        } catch (e) {
            console.error('❌ [antiFlood] erro:', e.message);
            return false;
        }
    }

    // ============================================================
    // COMANDO °antiflood on/off
    // ============================================================
    async function cmdAntiFlood(chat, sock, sender, msg, args, enviarResposta) {
        if (!chat.endsWith('@g.us')) {
            await enviarResposta(chat, sock, '❌ Apenas em grupos!', msg);
            return;
        }

        const isAdmin = await verificarAdmin(sock, chat, sender);
        const isDonoBot = await isDono(sender);
        if (!isAdmin && !isDonoBot) {
            await enviarResposta(chat, sock, '🚫 Apenas administradores ou dono do bot!', msg);
            return;
        }

        const acao = (args[0] || '').toLowerCase();

        if (!db.antiFlood[chat]) db.antiFlood[chat] = { ativo: false };

        if (acao === 'on' || acao === 'ativar') {
            db.antiFlood[chat].ativo = true;
            salvarDB();
            await enviarResposta(chat, sock,
                `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 🛡️ *ANTI-FLOOD ATIVADO*
╰━━━━━━━━━━━━━━━━━━━━━⬢

┃ ✅ O grupo está protegido!

┃ 🔍 *Proteções ativas:*
┃ ▸ Flood por velocidade
┃ ▸ Mensagens repetidas
┃ ▸ Mensagens invisíveis
┃ ▸ Mensagens vazias
┃ ▸ Pagamento/erro WhatsApp
┃ ▸ Spam de emojis
┃ ▸ Spam de menções
┃ ▸ Stickers repetidos

┃ ⚡ *Punição:* Remoção do grupo
┃ ⏱️ *Janela:* ${CONFIG_FLOOD.janelaSegundos}s / ${CONFIG_FLOOD.limiteMsgs} msgs

┃ 📌 Para desativar:
┃ ${CONFIG.prefix}antiflood off

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`,
                msg
            );
            return;
        }

        if (acao === 'off' || acao === 'desativar') {
            db.antiFlood[chat].ativo = false;
            resetState(chat);
            delete db.antiFloodMuted[chat];
            salvarDB();
            await enviarResposta(chat, sock,
                `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ ❌ *ANTI-FLOOD DESATIVADO*
╰━━━━━━━━━━━━━━━━━━━━━⬢

┃ 📌 O grupo não está mais
┃ protegido contra flood.

┃ 📌 Para ativar novamente:
┃ ${CONFIG.prefix}antiflood on

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`,
                msg
            );
            return;
        }

        // sem argumento → mostra como usar
        const ativo = db.antiFlood[chat]?.ativo === true;
        await enviarResposta(chat, sock,
            `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 🛡️ *ANTI-FLOOD*
╰━━━━━━━━━━━━━━━━━━━━━⬢

┃ 📊 Status: ${ativo ? '✅ ATIVADO' : '❌ DESATIVADO'}

┃ 📌 *Como usar:*
┃ ${CONFIG.prefix}antiflood on  → Ativar
┃ ${CONFIG.prefix}antiflood off → Desativar

┃ 🔍 *Quando ativo, detecta:*
┃ ▸ Flood por velocidade
┃ ▸ Mensagens repetidas
┃ ▸ Mensagens invisíveis
┃ ▸ Mensagens vazias
┃ ▸ Pagamento/erro WhatsApp
┃ ▸ Spam de emojis
┃ ▸ Spam de menções
┃ ▸ Stickers repetidos

┃ ⚠️ Só ADMs e dono podem usar.

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`,
            msg
        );
    }

    return { processarAntiFlood, cmdAntiFlood };
}

module.exports = {
    initModule,
    CONFIG_FLOOD
};