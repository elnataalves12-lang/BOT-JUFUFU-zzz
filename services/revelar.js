// ==================== REVELAR ====================
// services/revelar.js
// Cache de 10 minutos
// ============================================================

const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const P = require('pino');

function desembrulhar(msg) {
    let m = msg;
    for (let i = 0; i < 5; i++) {
        if (!m) break;
        if (m.ephemeralMessage) { m = m.ephemeralMessage.message; continue; }
        if (m.viewOnceMessage) { m = m.viewOnceMessage.message; continue; }
        if (m.viewOnceMessageV2) { m = m.viewOnceMessageV2.message; continue; }
        if (m.viewOnceMessageV2Extension) { m = m.viewOnceMessageV2Extension.message; continue; }
        break;
    }
    return m;
}

async function cmdRevelar(chat, sock, sender, msg, args, enviarResposta, reagir, verificarAdmin, isDono, CONFIG) {
    const isAdmin = await verificarAdmin(sock, chat, sender);
    const isDonoBot = await isDono(sender);

    if (!isAdmin && !isDonoBot) {
        await enviarResposta(chat, sock, '🚫 Apenas administradores podem usar este comando!', msg);
        return;
    }

    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quotedInfo = msg.message?.extendedTextMessage?.contextInfo;

    if (!quoted) {
        await enviarResposta(chat, sock, `📌 Responda uma mídia de visualização única com ${CONFIG.prefix}revelar`, msg);
        return;
    }

    // 🔥 PEGA DO CACHE DE 10 MIN
    const itemCache = global.viewOnceCache?.get(quotedInfo?.stanzaId);

    if (!itemCache) {
        await enviarResposta(chat, sock, '❌ Essa mídia já expirou do cache!\n\n📌 O cache dura só 10 minutos.\nManda a mídia de novo e usa o comando na hora.', msg);
        await reagir(sock, chat, msg.key.id, '❌');
        return;
    }

    // Se já passou de 10 min, apaga e avisa
    if (Date.now() > itemCache.expira) {
        global.viewOnceCache.delete(quotedInfo.stanzaId);
        await enviarResposta(chat, sock, '❌ Essa mídia já expirou (10 min)!\nManda de novo e revela na hora.', msg);
        return;
    }

    const msgOriginal = itemCache.msg;
    const conteudo = desembrulhar(msgOriginal.message);

    let midia = null;
    let tipo = null;

    if (conteudo?.imageMessage) { midia = conteudo.imageMessage; tipo = 'imagem'; }
    else if (conteudo?.videoMessage) { midia = conteudo.videoMessage; tipo = 'video'; }
    else if (conteudo?.audioMessage) { midia = conteudo.audioMessage; tipo = 'audio'; }

    if (!midia || !tipo) {
        await enviarResposta(chat, sock, '❌ Não encontrei uma mídia válida!', msg);
        return;
    }

    await reagir(sock, chat, msg.key.id, '🔄');

    try {
        const target = {
            key: msgOriginal.key,
            message: conteudo
        };

        const buffer = await downloadMediaMessage(
            target,
            'buffer',
            {},
            { logger: P({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage }
        );

        if (!buffer || buffer.length < 100) throw new Error('Mídia vazia ou inválida');

        const caption = `👁️ *REVELADO*\n📌 Tipo: ${tipo}\n『 ${CONFIG.botNome} 』`;

        if (tipo === 'imagem') {
            await sock.sendMessage(chat, { image: buffer, caption, mimetype: midia.mimetype || 'image/jpeg' }, { quoted: msg });
        } else if (tipo === 'video') {
            await sock.sendMessage(chat, { video: buffer, caption, mimetype: midia.mimetype || 'video/mp4' }, { quoted: msg });
        } else if (tipo === 'audio') {
            await sock.sendMessage(chat, { audio: buffer, mimetype: midia.mimetype || 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
            await enviarResposta(chat, sock, `👁️ *REVELADO* — ${tipo}`, msg);
        }

        // 🔥 Apaga do cache depois de revelar, pra não revelar 2x
        global.viewOnceCache.delete(quotedInfo.stanzaId);

        await reagir(sock, chat, msg.key.id, '✅');

    } catch (error) {
        console.log('[REVELAR ERRO]', error);
        await enviarResposta(chat, sock, `❌ Erro ao revelar: ${error.message}`, msg);
        await reagir(sock, chat, msg.key.id, '❌');
    }
}

module.exports = { cmdRevelar };