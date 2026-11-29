// ==================== SISTEMA DE CITAR ====================
// services/citar.js

// ==================== SISTEMA DE CITAR ====================
// services/citar.js

// ================================================================
// JUFUFU BOT • SISTEMA DE CITAR COMPLETO
//
// Comandos:
// °marcatodos
// °marcaradm
// °citar
//
// Recursos:
// - Atribuição de encaminhamento do canal
// - Fallback automático para envio normal
// - Texto, imagens, vídeos, áudios e figurinhas
// - Documentos e mídias com legenda
// - Localização e contatos
// - Enquetes reais recriadas
// - Encaminhamento nativo para outros tipos de mensagem
// - Menções em grupos grandes (120 por parte)
// ================================================================

const {
    downloadMediaMessage,
    generateForwardMessageContent,
    generateWAMessageFromContent
} = require('@whiskeysockets/baileys');

const P = require('pino');

const {
    pegarJidCanal,
    montarContextoEncaminhamento
} = require('./canal.js');

// ==================== CONFIGURAÇÕES ====================

const MAX_MENCOES = 400;
const DELAY_PARTES = 2000;

let CONFIG = null;
let enviarResposta = null;
let reagir = null;
let verificarAdmin = null;
let isDono = null;

// ==================== INICIALIZAÇÃO ====================

function initModule(
    configInstance,
    sendResponseFunction,
    reactFunction,
    verificarAdminFn,
    isDonoFn
) {
    CONFIG = configInstance;
    enviarResposta = sendResponseFunction;
    reagir = reactFunction;
    verificarAdmin = verificarAdminFn;
    isDono = isDonoFn;

    console.log('✅ Módulo Citar inicializado!');
}

// ==================== UTILIDADES ====================

function esperar(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function dividirMembros(ids) {
    const partes = [];

    for (let i = 0; i < ids.length; i += MAX_MENCOES) {
        partes.push(ids.slice(i, i + MAX_MENCOES));
    }

    return partes;
}

function gerarListaMembros(ids) {
    return ids.map(id => {
        const nome = id.split('@')[0].split(':')[0];
        return `@${nome}`;
    }).join('\n');
}

async function pegarMembros(sock, chat) {
    const metadata = await sock.groupMetadata(chat);

    return {
        metadata,
        allIds: metadata.participants.map(p => p.id)
    };
}

// ==================== CONTEXTO DO CANAL ====================

async function obterContextoCanal(sock) {
    try {
        const canalJid = await pegarJidCanal(sock, CONFIG);

        if (!canalJid) {
            return null;
        }

        return montarContextoEncaminhamento(
            canalJid,
            CONFIG.botNome
        );

    } catch (error) {
        console.error(
            '⚠️ Não foi possível obter o contexto do canal:',
            error.message
        );

        return null;
    }
}

// ==================== EXTRAIR MENSAGEM ====================

function extrairConteudo(message) {
    if (!message) return {};

    if (message.ephemeralMessage?.message) {
        return extrairConteudo(message.ephemeralMessage.message);
    }

    if (message.viewOnceMessage?.message) {
        return extrairConteudo(message.viewOnceMessage.message);
    }

    if (message.viewOnceMessageV2?.message) {
        return extrairConteudo(message.viewOnceMessageV2.message);
    }

    if (message.viewOnceMessageV2Extension?.message) {
        return extrairConteudo(
            message.viewOnceMessageV2Extension.message
        );
    }

    if (message.documentWithCaptionMessage?.message) {
        return extrairConteudo(
            message.documentWithCaptionMessage.message
        );
    }

    if (message.deviceSentMessage?.message) {
        return extrairConteudo(message.deviceSentMessage.message);
    }

    return message;
}

// ==================== IDENTIFICAR MÍDIA ====================

function identificarTipo(conteudo) {
    const tipos = [
        'imageMessage',
        'videoMessage',
        'audioMessage',
        'stickerMessage',
        'documentMessage'
    ];

    for (const tipo of tipos) {
        if (conteudo[tipo]) {
            return tipo;
        }
    }

    return null;
}

// ==================== TEXTO DA MENSAGEM ====================

function extrairTexto(conteudo) {
    return (
        conteudo.conversation ||
        conteudo.extendedTextMessage?.text ||
        conteudo.imageMessage?.caption ||
        conteudo.videoMessage?.caption ||
        conteudo.documentMessage?.caption ||
        conteudo.documentWithCaptionMessage?.message?.documentMessage?.caption ||
        ''
    );
}

// ==================== ENVIAR COM CONTEXTO ====================

async function enviarComContexto(
    sock,
    chat,
    payload,
    mentions,
    contextInfo,
    quoted
) {
    const mensagem = {
        ...payload,
        ...(mentions?.length ? { mentions } : {}),
        ...(contextInfo ? { contextInfo } : {})
    };

    try {
        return await sock.sendMessage(
            chat,
            mensagem,
            quoted ? { quoted } : {}
        );

    } catch (error) {
        if (!contextInfo) {
            throw error;
        }

        console.warn(
            '⚠️ Contexto incompatível. Tentando envio normal:',
            error.message
        );

        const mensagemNormal = {
            ...payload,
            ...(mentions?.length ? { mentions } : {})
        };

        return await sock.sendMessage(
            chat,
            mensagemNormal,
            quoted ? { quoted } : {}
        );
    }
}

// ==================== DOWNLOAD DE MÍDIA ====================

async function baixarMidia(
    quoted,
    quotedInfo,
    chat
) {
    const target = {
        message: quoted,
        key: {
            remoteJid: chat,
            id: quotedInfo?.stanzaId,
            participant: quotedInfo?.participant,
            fromMe: false
        }
    };

    return await downloadMediaMessage(
        target,
        'buffer',
        {},
        {
            logger: P({ level: 'silent' })
        }
    );
}

// ==================== PREPARAR MÍDIA ====================

function montarPayloadMidia(tipo, buffer, conteudo, texto) {
    switch (tipo) {

        case 'imageMessage': {
            const media = conteudo.imageMessage;

            return {
                image: buffer,
                caption: texto || media.caption || '',
                mimetype: media.mimetype || 'image/jpeg'
            };
        }

        case 'videoMessage': {
            const media = conteudo.videoMessage;

            return {
                video: buffer,
                caption: texto || media.caption || '',
                mimetype: media.mimetype || 'video/mp4',
                gifPlayback: media.gifPlayback || false
            };
        }

        case 'audioMessage': {
            const media = conteudo.audioMessage;

            return {
                audio: buffer,
                mimetype: media.mimetype || 'audio/ogg; codecs=opus',
                ptt: media.ptt || false
            };
        }

        case 'stickerMessage': {
            return {
                sticker: buffer
            };
        }

        case 'documentMessage': {
            const media = conteudo.documentMessage;

            return {
                document: buffer,
                mimetype: media.mimetype || 'application/octet-stream',
                fileName: media.fileName || 'documento',
                caption: texto || media.caption || ''
            };
        }

        default:
            return null;
    }
}

// ==================== ENCAMINHAMENTO NATIVO ====================

async function encaminharMensagemNativa(
    sock,
    chat,
    quoted,
    targetKey,
    mentions,
    contextInfo
) {
    try {
        const forwarded = generateForwardMessageContent(
            {
                key: targetKey,
                message: quoted
            },
            true
        );

        if (!forwarded) {
            throw new Error('Não foi possível gerar o encaminhamento.');
        }

        const tipo = Object.keys(forwarded).find(
            key => key !== 'messageContextInfo'
        );

        if (tipo && forwarded[tipo]) {
            const contextoOriginal =
                forwarded[tipo].contextInfo || {};

            forwarded[tipo].contextInfo = {
                ...contextoOriginal,
                ...(contextInfo || {}),
                ...(mentions?.length
                    ? { mentionedJid: mentions }
                    : {})
            };
        }

        const generated = generateWAMessageFromContent(
            chat,
            forwarded,
            {
                userJid: sock.user?.id
            }
        );

        await sock.relayMessage(
            chat,
            generated.message,
            {
                messageId: generated.key.id
            }
        );

        return true;

    } catch (error) {
        console.error(
            '⚠️ Encaminhamento nativo falhou:',
            error.message
        );

        return false;
    }
}

// ==================== ENVIAR MENSAGEM CITADA ====================

async function enviarMensagemCitada(
    sock,
    chat,
    quoted,
    quotedInfo,
    msg,
    mentions,
    contextInfo,
    args
) {
    const conteudo = extrairConteudo(quoted);

    const tipo = identificarTipo(conteudo);
    const texto = extrairTexto(conteudo);

    // ============================================================
    // MÍDIAS
    // ============================================================

    if (tipo) {
        try {
            const buffer = await baixarMidia(
                quoted,
                quotedInfo,
                chat
            );

            const payload = montarPayloadMidia(
                tipo,
                buffer,
                conteudo,
                texto
            );

            if (payload) {
                await enviarComContexto(
                    sock,
                    chat,
                    payload,
                    mentions,
                    contextInfo,
                    msg
                );

                return true;
            }

        } catch (error) {
            console.error(
                '⚠️ Envio de mídia normal falhou:',
                error.message
            );

            const sucesso = await encaminharMensagemNativa(
                sock,
                chat,
                quoted,
                {
                    remoteJid: chat,
                    id: quotedInfo?.stanzaId,
                    participant: quotedInfo?.participant
                },
                mentions,
                contextInfo
            );

            if (sucesso) return true;

            throw error;
        }
    }

    // ============================================================
    // TEXTO
    // ============================================================

    if (texto) {
        await enviarComContexto(
            sock,
            chat,
            { text: texto },
            mentions,
            contextInfo,
            msg
        );

        return true;
    }

    // ============================================================
    // LOCALIZAÇÃO
    // ============================================================

    if (conteudo.locationMessage) {
        const loc = conteudo.locationMessage;

        await enviarComContexto(
            sock,
            chat,
            {
                location: {
                    degreesLatitude: loc.degreesLatitude,
                    degreesLongitude: loc.degreesLongitude,
                    name: loc.name,
                    address: loc.address
                }
            },
            mentions,
            contextInfo,
            msg
        );

        return true;
    }

    // ============================================================
    // CONTATO
    // ============================================================

    if (conteudo.contactMessage) {
        const contato = conteudo.contactMessage;

        await enviarComContexto(
            sock,
            chat,
            {
                contacts: {
                    displayName: contato.displayName || 'Contato',
                    contacts: [
                        {
                            vcard: contato.vcard
                        }
                    ]
                }
            },
            mentions,
            contextInfo,
            msg
        );

        return true;
    }

    // ============================================================
    // LISTA DE CONTATOS
    // ============================================================

    if (conteudo.contactsArrayMessage) {
        const contatos = conteudo.contactsArrayMessage;

        await enviarComContexto(
            sock,
            chat,
            {
                contacts: {
                    displayName: contatos.displayName || 'Contatos',
                    contacts: (contatos.contacts || []).map(c => ({
                        vcard: c.vcard
                    }))
                }
            },
            mentions,
            contextInfo,
            msg
        );

        return true;
    }

    // ============================================================
    // ENQUETE
    // ============================================================

    const poll =
        conteudo.pollCreationMessage ||
        conteudo.pollCreationMessageV2 ||
        conteudo.pollCreationMessageV3;

    if (poll) {
        await enviarComContexto(
            sock,
            chat,
            {
                text: `📊 *ENQUETE*\n\n${poll.name || 'Enquete do grupo'}`
            },
            mentions,
            contextInfo,
            msg
        );

        const options = (poll.options || [])
            .map(option => option.optionName)
            .filter(Boolean);

        if (!options.length) {
            throw new Error('A enquete não possui opções válidas.');
        }

        await sock.sendMessage(chat, {
            poll: {
                name: poll.name || 'Enquete',
                values: options,
                selectableCount:
                    poll.selectableOptionsCount || 1
            }
        });

        return true;
    }

    // ============================================================
    // OUTROS TIPOS DE MENSAGEM
    // ============================================================

    const sucesso = await encaminharMensagemNativa(
        sock,
        chat,
        quoted,
        {
            remoteJid: chat,
            id: quotedInfo?.stanzaId,
            participant: quotedInfo?.participant
        },
        mentions,
        contextInfo
    );

    if (sucesso) return true;

    await enviarComContexto(
        sock,
        chat,
        {
            text: texto || '📎 Não foi possível reproduzir este conteúdo.'
        },
        mentions,
        contextInfo,
        msg
    );

    return true;
}

// ==================== ENVIAR PARA TODOS ====================

async function enviarParaTodos(
    sock,
    chat,
    allIds,
    callback
) {
    const partes = dividirMembros(allIds);

    for (let i = 0; i < partes.length; i++) {
        await callback(partes[i], i);

        if (i < partes.length - 1) {
            await esperar(DELAY_PARTES);
        }
    }
}

// ==================== COMANDO MARCATODOS ====================

async function cmdMarcaTodos(chat, sock, sender, msg) {
    const admin = await verificarAdmin(sock, chat, sender);
    const dono = await isDono(sender);

    if (!admin && !dono) {
        await enviarResposta(
            chat,
            sock,
            '🚫 Apenas administradores!',
            msg
        );
        return;
    }

    await reagir(sock, chat, msg.key.id, '📢');

    try {
        const { metadata, allIds } = await pegarMembros(sock, chat);

        const admins = metadata.participants.filter(
            p => p.admin === 'admin' || p.admin === 'superadmin'
        );

        const total = allIds.length;
        const grupoNome = metadata.subject || 'Grupo';

        const data = new Date().toLocaleDateString('pt-BR');
        const hora = new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit'
        });

        const mensagemBase = `开启 ${CONFIG.botNome} - 📢 MARCA TODOS 〛
╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 🏠 ${grupoNome}
┃ 📅 ${data} | 🕐 ${hora}
╰━━━━━━━━━━━━━━━━━━━━━⬢

📊 ESTATÍSTICAS
┃ 👥 Total: ${total} membros
┃ 👑 ADMs: ${admins.length}
┃ 👤 Membros: ${total - admins.length}

🔔 ATENÇÃO!

━━━━━━━━━━━━━━━━━━━━━⬢
👥 MEMBROS:`;

        await enviarParaTodos(
            sock,
            chat,
            allIds,
            async (parte, index) => {
                const texto = partesTexto(
                    mensagemBase,
                    parte,
                    index,
                    dividirMembros(allIds).length
                );

                await sock.sendMessage(
                    chat,
                    {
                        text: texto,
                        mentions: parte
                    },
                    { quoted: msg }
                );
            }
        );

        await reagir(sock, chat, msg.key.id, '✅');

    } catch (error) {
        console.error('❌ Erro no marcatodos:', error);

        await enviarResposta(
            chat,
            sock,
            `❌ Erro: ${error.message}`,
            msg
        );

        await reagir(sock, chat, msg.key.id, '❌');
    }
}

function partesTexto(base, parte, index, totalPartes) {
    if (totalPartes === 1) {
        return `${base}\n\n${gerarListaMembros(parte)}\n╰━━━━━━━━━━━━━━━━━━━━━⬢\n『 ${CONFIG.botNome} 』`;
    }

    return `开启 ${CONFIG.botNome} - 📢 MARCA TODOS 〛
╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 📌 Parte ${index + 1}/${totalPartes}
┃ 👥 ${parte.length} membros
╰━━━━━━━━━━━━━━━━━━━━━⬢

${gerarListaMembros(parte)}
╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`;
}

// ==================== COMANDO MARCARADM ====================

async function cmdMarcarAdm(chat, sock, sender, msg) {
    const admin = await verificarAdmin(sock, chat, sender);
    const dono = await isDono(sender);

    if (!admin && !dono) {
        await enviarResposta(
            chat,
            sock,
            '🚫 Apenas administradores!',
            msg
        );
        return;
    }

    await reagir(sock, chat, msg.key.id, '👑');

    try {
        const { metadata } = await pegarMembros(sock, chat);

        const admins = metadata.participants.filter(
            p => p.admin === 'admin' || p.admin === 'superadmin'
        );

        if (!admins.length) {
            await enviarResposta(
                chat,
                sock,
                '📊 Nenhum administrador encontrado!',
                msg
            );
            return;
        }

        const ids = admins.map(p => p.id);

        const texto = `开启 ${CONFIG.botNome} - 👑 ADMINS 〛
╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 🏠 ${metadata.subject || 'Grupo'}
┃ 👑 ${admins.length} administradores
╰━━━━━━━━━━━━━━━━━━━━━⬢

${gerarListaMembros(ids)}
╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`;

        await sock.sendMessage(
            chat,
            {
                text: texto,
                mentions: ids
            },
            { quoted: msg }
        );

        await reagir(sock, chat, msg.key.id, '✅');

    } catch (error) {
        console.error('❌ Erro no marcaradm:', error);

        await enviarResposta(
            chat,
            sock,
            `❌ Erro: ${error.message}`,
            msg
        );

        await reagir(sock, chat, msg.key.id, '❌');
    }
}

// ==================== COMANDO CITAR ====================

async function cmdCitar(chat, sock, msg, args, sender) {
    const admin = await verificarAdmin(sock, chat, sender);
    const dono = await isDono(sender);

    if (!admin && !dono) {
        await enviarResposta(
            chat,
            sock,
            '🚫 Apenas administradores!',
            msg
        );
        return;
    }

    await reagir(sock, chat, msg.key.id, '📢');

    try {
        const quoted =
            msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;

        const quotedInfo =
            msg.message?.extendedTextMessage?.contextInfo;

        const { allIds } = await pegarMembros(sock, chat);

        const contextInfo = await obterContextoCanal(sock);

        // ========================================================
        // CASO 1: RESPONDENDO UMA MENSAGEM
        // ========================================================

        if (quoted) {
            await enviarParaTodos(
                sock,
                chat,
                allIds,
                async parte => {
                    await enviarMensagemCitada(
                        sock,
                        chat,
                        quoted,
                        quotedInfo,
                        msg,
                        parte,
                        contextInfo,
                        args
                    );
                }
            );

            await reagir(sock, chat, msg.key.id, '✅');
            return;
        }

        // ========================================================
        // CASO 2: TEXTO DIGITADO NO COMANDO
        // ========================================================

        const textoDigitado = args.join(' ').trim();

        if (!textoDigitado) {
            await enviarResposta(
                chat,
                sock,
                `📌 *COMO USAR:*

▸ Responda uma mensagem e use ${CONFIG.prefix}citar

▸ Ou escreva:
${CONFIG.prefix}citar Olá, pessoal!

💡 *SUPORTA:*
📝 Texto
🖼️ Imagens
🎥 Vídeos
🎵 Áudios
🎨 Figurinhas
📄 Documentos
📍 Localizações
👤 Contatos
📊 Enquetes
📦 Outros conteúdos compatíveis`,
                msg
            );

            await reagir(sock, chat, msg.key.id, '❌');
            return;
        }

        await enviarParaTodos(
            sock,
            chat,
            allIds,
            async parte => {
                await enviarComContexto(
                    sock,
                    chat,
                    {
                        text: textoDigitado
                    },
                    parte,
                    contextInfo,
                    msg
                );
            }
        );

        await reagir(sock, chat, msg.key.id, '✅');

    } catch (error) {
        console.error('❌ Erro no citar:', error);

        await enviarResposta(
            chat,
            sock,
            `❌ Erro ao executar citar:\n${error.message}`,
            msg
        );

        await reagir(sock, chat, msg.key.id, '❌');
    }
}

// ==================== EXPORTAR ====================

module.exports = {
    initModule,
    cmdMarcaTodos,
    cmdMarcarAdm,
    cmdCitar
};
