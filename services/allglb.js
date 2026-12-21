// ==================== ALLGLB - TUDO ENCAMINHADO DO CANAL ====================
// services/allglb.js
//
// - Foto/Vídeo → carrossel de 1 card (texto + botões) + ENCAMINHADO DO CANAL
// - Texto puro → encaminhado do canal (sem botões)
// - Áudio → encaminhado do canal (sem botões)
// - Figurinha → encaminhada do canal (sem botões)
// ============================================================

const { downloadMediaMessage, generateWAMessageFromContent, generateWAMessageContent, proto } = require('@whiskeysockets/baileys');
const P = require('pino');

const DELAY_ENTRE_GRUPOS = 5000;
const MAX_TENTATIVAS = 2;

// ==================== PEGA PRIMEIRO DONO ====================
function pegarPrimeiroDono(CONFIG) {
    try {
        const donos = CONFIG.donos || CONFIG.numeroDono || [];
        const lista = Array.isArray(donos) ? donos : [donos];
        return String(lista[0] || '').replace(/\D/g, '');
    } catch {
        return '';
    }
}

// ==================== CONTEXTO DE CANAL (ENCAMINHAMENTO) ====================
function montarContextoCanal(CONFIG) {
    const canalLink = CONFIG.canalLink || CONFIG.linkCanal || null;
    if (!canalLink) return undefined;

    const match = String(canalLink).match(/channel\/([A-Za-z0-9]+)/);
    if (!match) return undefined;

    return {
        forwardingScore: 999,
        isForwarded: true,
        forwardedNewsletterMessageInfo: {
            newsletterJid: `${match[1]}@newsletter`,
            newsletterName: CONFIG.botNome || 'JUFUFU BOT',
            serverMessageId: -1
        }
    };
}

// ==================== ENVIA TEXTO ENCAMINHADO (SEM BOTÃO) ====================
async function enviarTextoEncaminhado(sock, groupId, texto, ctxCanal) {
    await sock.sendMessage(groupId, {
        text: texto,
        ...(ctxCanal ? { contextInfo: ctxCanal } : {})
    });
}

// ==================== ENVIA ÁUDIO ENCAMINHADO ====================
async function enviarAudioEncaminhado(sock, groupId, buffer, mimetype, ctxCanal) {
    await sock.sendMessage(groupId, {
        audio: buffer,
        mimetype: mimetype || 'audio/ogg; codecs=opus',
        ptt: false,
        ...(ctxCanal ? { contextInfo: ctxCanal } : {})
    });
}

// ==================== ENVIA FIGURINHA ENCAMINHADA ====================
async function enviarStickerEncaminhado(sock, groupId, buffer, ctxCanal) {
    await sock.sendMessage(groupId, {
        sticker: buffer,
        ...(ctxCanal ? { contextInfo: ctxCanal } : {})
    });
}

// ==================== ENVIA CARROSSEL DE 1 CARD (FOTO/VÍDEO) + ENCAMINHADO ====================
async function enviarCarrosselMidia(sock, groupId, buffer, mimetype, tipo, texto, botoes, ctxCanal) {
    // 1) Prepara a mídia (upload pro WhatsApp)
    const mediaInput = tipo === 'imagem' ? { image: buffer } : { video: buffer };
    const mediaContent = await generateWAMessageContent(mediaInput, {
        upload: sock.waUploadToServer
    });

    // 2) Monta o card
    const card = {
        body: proto.Message.InteractiveMessage.Body.create({ text: texto || '' }),
        footer: proto.Message.InteractiveMessage.Footer.create({ text: '💛 JUFUFU BOT' }),
        header: proto.Message.InteractiveMessage.Header.create({
            hasMediaAttachment: true,
            ...mediaContent
        }),
        nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
            buttons: botoes || []
        })
    };

    // 3) Monta a mensagem interativa com carrossel
    const interactiveMessage = proto.Message.InteractiveMessage.create({
        body: proto.Message.InteractiveMessage.Body.create({ text: '' }),
        footer: proto.Message.InteractiveMessage.Footer.create({ text: '' }),
        carouselMessage: proto.Message.InteractiveMessage.CarouselMessage.create({
            cards: [card],
            messageVersion: 1
        })
    });

    // 4) Envia - AGORA COM CONTEXTO DE CANAL
    const msgContent = generateWAMessageFromContent(groupId, {
        viewOnceMessage: {
            message: {
                messageContextInfo: {
                    deviceListMetadata: {},
                    deviceListMetadataVersion: 2,
                    // 👇 AQUI que faz aparecer como "Encaminhado do canal"
                    ...(ctxCanal ? ctxCanal : {})
                },
                interactiveMessage
            }
        }
    }, { userJid: sock.user.id });

    await sock.relayMessage(groupId, msgContent.message, {
        messageId: msgContent.key.id,
        additionalNodes: [
            {
                tag: 'biz',
                attrs: {},
                content: [
                    {
                        tag: 'interactive',
                        attrs: { type: 'native_flow', v: '1' },
                        content: [
                            { tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }
                        ]
                    }
                ]
            }
        ]
    });

    return true;
}

// ==================== COMANDO ====================
async function cmdAllGlb(chat, sock, sender, msg, args, enviarResposta, reagir, isDono, CONFIG) {
    if (!(await isDono(sender))) {
        await enviarResposta(chat, sock, '🔒 Apenas o dono pode usar este comando!', msg);
        await reagir(sock, chat, msg.key.id, '❌');
        return;
    }

    await reagir(sock, chat, msg.key.id, '📢');

    try {
        const contextInfo = msg.message?.extendedTextMessage?.contextInfo;
        const quoted = contextInfo?.quotedMessage;
        const quotedStanzaId = contextInfo?.stanzaId;
        const quotedParticipant = contextInfo?.participant;

        let texto = args.join(' ').trim();
        let tipo = null;
        let midiaBuffer = null;
        let mimetype = null;

        // ==================== DETECTA TIPO ====================
        if (quoted) {
            const quotedFull = {
                message: quoted,
                key: { remoteJid: chat, id: quotedStanzaId, participant: quotedParticipant }
            };

            if (quoted.imageMessage) {
                tipo = 'imagem';
                mimetype = quoted.imageMessage.mimetype || 'image/jpeg';
                texto = texto || quoted.imageMessage.caption || '';
                midiaBuffer = await downloadMediaMessage(quotedFull, 'buffer', {}, { logger: P({ level: 'silent' }) });
            } else if (quoted.videoMessage) {
                tipo = 'video';
                mimetype = quoted.videoMessage.mimetype || 'video/mp4';
                texto = texto || quoted.videoMessage.caption || '';
                midiaBuffer = await downloadMediaMessage(quotedFull, 'buffer', {}, { logger: P({ level: 'silent' }) });
            } else if (quoted.audioMessage) {
                tipo = 'audio';
                mimetype = quoted.audioMessage.mimetype || 'audio/ogg; codecs=opus';
                midiaBuffer = await downloadMediaMessage(quotedFull, 'buffer', {}, { logger: P({ level: 'silent' }) });
            } else if (quoted.stickerMessage) {
                tipo = 'sticker';
                midiaBuffer = await downloadMediaMessage(quotedFull, 'buffer', {}, { logger: P({ level: 'silent' }) });
            } else {
                tipo = 'texto';
                texto = texto || quoted.extendedTextMessage?.text || quoted.conversation || '';
            }
        } else {
            if (!texto) {
                await enviarResposta(chat, sock,
                    `📌 *Como usar:*\n\n` +
                    `▸ ${CONFIG.prefix}allglb sua mensagem\n` +
                    `▸ Responda uma foto/vídeo/texto/áudio/sticker com ${CONFIG.prefix}allglb`,
                    msg
                );
                return;
            }
            tipo = 'texto';
        }

        if (!texto && !midiaBuffer) {
            await enviarResposta(chat, sock, '❌ Nada para enviar!', msg);
            return;
        }

        // ==================== PEGA GRUPOS ====================
        const numeroDono = pegarPrimeiroDono(CONFIG);
        const linkDono = numeroDono ? `https://wa.me/${numeroDono}` : null;
        const canalLink = CONFIG.canalLink || CONFIG.linkCanal || null;

        const grupos = await sock.groupFetchAllParticipating();
        const groupIds = Object.keys(grupos);

        if (groupIds.length === 0) {
            await enviarResposta(chat, sock, '❌ Bot não está em nenhum grupo!', msg);
            return;
        }

        // ==================== MONTA BOTÕES (só para carrossel) ====================
        const botoes = [];
        if (linkDono) {
            botoes.push({
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                    display_text: '👑 Falar com Dono',
                    url: linkDono
                })
            });
        }
        if (canalLink) {
            botoes.push({
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                    display_text: '📢 Canal Oficial',
                    url: canalLink
                })
            });
        }

        const ctxCanal = montarContextoCanal(CONFIG);
        const emojiTipo = tipo === 'imagem' ? '🖼️' : tipo === 'video' ? '🎥' : tipo === 'audio' ? '🎵' : tipo === 'sticker' ? '🎨' : '📝';

        // ==================== MENSAGEM INICIAL ====================
        await sock.sendMessage(chat, {
            text: `📢 *INICIANDO DISPARO*\n\n${emojiTipo} Tipo: *${tipo}*\n📊 Total: *${groupIds.length}* grupos\n⏱️ Intervalo: ${DELAY_ENTRE_GRUPOS / 1000}s\n\n📝 "${texto.slice(0, 100)}"`
        }, { quoted: msg });

        let enviados = 0;
        let falhas = 0;

        // ==================== LOOP ====================
        for (let i = 0; i < groupIds.length; i++) {
            const groupId = groupIds[i];
            let sucesso = false;

            for (let tentativa = 1; tentativa <= MAX_TENTATIVAS && !sucesso; tentativa++) {
                try {
                    if (tipo === 'imagem' || tipo === 'video') {
                        // 🔥 CARROSSEL DE 1 CARD + ENCAMINHADO DO CANAL
                        await enviarCarrosselMidia(sock, groupId, midiaBuffer, mimetype, tipo, texto, botoes, ctxCanal);
                        sucesso = true;
                    } else if (tipo === 'audio') {
                        await enviarAudioEncaminhado(sock, groupId, midiaBuffer, mimetype, ctxCanal);
                        sucesso = true;
                    } else if (tipo === 'sticker') {
                        await enviarStickerEncaminhado(sock, groupId, midiaBuffer, ctxCanal);
                        sucesso = true;
                    } else {
                        await enviarTextoEncaminhado(sock, groupId, texto, ctxCanal);
                        sucesso = true;
                    }
                } catch (err) {
                    if (tentativa < MAX_TENTATIVAS) {
                        await new Promise(r => setTimeout(r, 1500));
                    }
                }
            }

            if (sucesso) {
                enviados++;
            } else {
                // Fallback simples - TAMBÉM ENCAMINHADO
                try {
                    if (tipo === 'imagem') {
                        await sock.sendMessage(groupId, { image: midiaBuffer, caption: texto || '', ...(ctxCanal ? { contextInfo: ctxCanal } : {}) });
                    } else if (tipo === 'video') {
                        await sock.sendMessage(groupId, { video: midiaBuffer, caption: texto || '', ...(ctxCanal ? { contextInfo: ctxCanal } : {}) });
                    } else if (tipo === 'audio') {
                        await sock.sendMessage(groupId, { audio: midiaBuffer, mimetype: mimetype || 'audio/ogg; codecs=opus', ...(ctxCanal ? { contextInfo: ctxCanal } : {}) });
                    } else if (tipo === 'sticker') {
                        await sock.sendMessage(groupId, { sticker: midiaBuffer, ...(ctxCanal ? { contextInfo: ctxCanal } : {}) });
                    } else {
                        await sock.sendMessage(groupId, { text: texto, ...(ctxCanal ? { contextInfo: ctxCanal } : {}) });
                    }
                    enviados++;
                } catch (e2) {
                    falhas++;
                }
            }

            if (i < groupIds.length - 1) {
                if ((i + 1) % 5 === 0) {
                    await sock.sendMessage(chat, {
                        text: `⏳ ${i + 1}/${groupIds.length} enviados...`
                    }).catch(() => {});
                }
                await new Promise(r => setTimeout(r, DELAY_ENTRE_GRUPOS));
            }
        }

        // ==================== MENSAGEM FINAL ====================
        await sock.sendMessage(chat, {
            text: `╭━━━ 📢 *DISPARO FINALIZADO* ━━━⬣\n┃ ✅ Enviado: ${enviados}\n┃ ❌ Falhas: ${falhas}\n┃ 📊 Total: ${groupIds.length}\n╰━━━━━━━━━━━━━━━━━━━━⬣\n『 ${CONFIG.botNome} 』`
        });

        await reagir(sock, chat, msg.key.id, '✅');

    } catch (error) {
        await enviarResposta(chat, sock, `❌ Erro: ${error.message}`, msg);
        await reagir(sock, chat, msg.key.id, '❌');
    }
}

module.exports = { cmdAllGlb, DELAY_ENTRE_GRUPOS };