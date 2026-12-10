// ==================== CONVERSOR DE VÍDEO → GIF ====================
// services/videoToGif.js
//
// Comando: °togif <vídeo> (respondendo um vídeo)
// Limite: 35 segundos
// Formato: MP4 com gifPlayback (GIF nativo do WhatsApp)
// ============================================================

const fs = require('fs');
const fsPromises = fs.promises;
const path = require('path');
const { exec } = require('child_process');

// ==================== CONFIGURAÇÃO ====================
const CONFIG_GIF = {
    maxDuration: 35,
    maxSizeMB: 16,
    width: 480,
    fps: 12,
    tempDir: path.resolve(__dirname, '../temp')
};

// Garante que a pasta temp existe
if (!fs.existsSync(CONFIG_GIF.tempDir)) {
    fs.mkdirSync(CONFIG_GIF.tempDir, { recursive: true });
}

function getRandomName(ext = '') {
    return `${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
}

// ==================== EXECUTAR FFMPEG ====================
function runFfmpeg(cmd) {
    return new Promise((resolve, reject) => {
        exec(cmd, { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
            if (error) {
                const detalhe = String(stderr || error.message || '').slice(-800);
                reject(new Error('FFmpeg falhou: ' + detalhe));
            } else {
                resolve(stdout);
            }
        });
    });
}

// ==================== CONVERTER VÍDEO → GIF (MP4) ====================
async function converterParaGif(inputPath, outputPath, duracao) {
    const cmd =
        `ffmpeg -y -i "${inputPath}" ` +
        `-t ${duracao.toFixed(2)} ` +
        `-an -sn -dn ` +
        `-vf "fps=${CONFIG_GIF.fps},scale='min(${CONFIG_GIF.width},iw)':-2:flags=lanczos" ` +
        `-c:v libx264 ` +
        `-preset veryfast ` +
        `-crf 28 ` +
        `-pix_fmt yuv420p ` +
        `-movflags +faststart ` +
        `-f mp4 ` +
        `"${outputPath}"`;

    await runFfmpeg(cmd);
}

// ==================== COMANDO °TOGIF ====================
async function cmdVideoToGif(
    chat,
    sock,
    sender,
    msg,
    args,
    enviarResposta,
    reagir,
    CONFIG,
    downloadMediaMessage
) {
    // ============================================
    // PEGA O VÍDEO (respondido ou na própria mensagem)
    // ============================================
    const ctx =
        msg.message?.extendedTextMessage?.contextInfo ||
        msg.message?.videoMessage?.contextInfo ||
        null;

    const quoted = ctx?.quotedMessage || null;

    let videoMsg = null;
    let videoKey = null;
    let videoSeconds = 0;

    // Vídeo respondido tem prioridade
    if (quoted?.videoMessage) {
        videoMsg = quoted.videoMessage;
        videoKey = {
            remoteJid: chat,
            fromMe: false,
            id: ctx.stanzaId,
            participant: ctx.participant
        };
        videoSeconds = quoted.videoMessage.seconds || 0;
    } else if (msg.message?.videoMessage) {
        videoMsg = msg.message.videoMessage;
        videoKey = msg.key;
        videoSeconds = msg.message.videoMessage.seconds || 0;
    } else {
        await enviarResposta(
            chat,
            sock,
            `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 🎬 *VÍDEO → GIF*
╰━━━━━━━━━━━━━━━━━━━━━⬢

┃ 📌 Responda um vídeo com
┃ ${CONFIG.prefix}togif

┃ ⏱️ Limite: *35 segundos*
┃ 📦 Tamanho máx: *16 MB*

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`,
            msg
        );
        return;
    }

    // ============================================
    // VERIFICA DURAÇÃO
    // ============================================
    if (videoSeconds > CONFIG_GIF.maxDuration) {
        await enviarResposta(
            chat,
            sock,
            `❌ O vídeo tem *${videoSeconds}s*.\n` +
            `📌 O limite é de *${CONFIG_GIF.maxDuration}s*.`,
            msg
        );
        await reagir(sock, chat, msg.key.id, '❌');
        return;
    }

    await reagir(sock, chat, msg.key.id, '⏳');

    const inputPath = path.join(CONFIG_GIF.tempDir, getRandomName('mp4'));
    const outputPath = path.join(CONFIG_GIF.tempDir, getRandomName('mp4'));

    try {
        // ============================================
        // BAIXA O VÍDEO (🔥 usando downloadMediaMessage importado)
        // ============================================
        const buffer = await downloadMediaMessage(
            { key: videoKey, message: { videoMessage: videoMsg } },
            'buffer',
            {},
            { logger: require('pino')({ level: 'silent' }) }
        );

        if (!buffer || buffer.length < 32) {
            throw new Error('Não consegui baixar o vídeo.');
        }

        await fsPromises.writeFile(inputPath, buffer);

        // ============================================
        // CONVERTE PARA GIF
        // ============================================
        const duracaoFinal = Math.min(videoSeconds || 35, CONFIG_GIF.maxDuration);
        await converterParaGif(inputPath, outputPath, duracaoFinal);

        // ============================================
        // VERIFICA TAMANHO
        // ============================================
        const stats = fs.statSync(outputPath);
        const tamanhoMB = stats.size / (1024 * 1024);

        if (tamanhoMB > CONFIG_GIF.maxSizeMB) {
            throw new Error(
                `O GIF ficou com ${tamanhoMB.toFixed(1)} MB ` +
                `(limite: ${CONFIG_GIF.maxSizeMB} MB). ` +
                `Tente um vídeo mais curto.`
            );
        }

        // ============================================
        // ENVIA COMO GIF
        // ============================================
        const gifBuffer = await fsPromises.readFile(outputPath);

        await sock.sendMessage(
            chat,
            {
                video: gifBuffer,
                mimetype: 'video/mp4',
                gifPlayback: true, // 🔥 ISSO FAZ VIRAR GIF NO WHATSAPP
                caption: ''
            },
            { quoted: msg }
        );

        await reagir(sock, chat, msg.key.id, '✅');
    } catch (error) {
        console.error('❌ [toGif]', error.message);
        await enviarResposta(chat, sock, `❌ ${error.message}`, msg);
        await reagir(sock, chat, msg.key.id, '❌');
    } finally {
        // ============================================
        // LIMPA ARQUIVOS TEMPORÁRIOS
        // ============================================
        for (const file of [inputPath, outputPath]) {
            try {
                if (fs.existsSync(file)) await fsPromises.unlink(file);
            } catch {}
        }
    }
}

// ==================== EXPORTAR ====================
module.exports = {
    cmdVideoToGif,
    CONFIG_GIF
};