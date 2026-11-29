'use strict';

// ==========================================
// JUFUFU BOT — FIGURINHAS COM SOM
// Comando: °fsom
// services/stickerSound.js
// Qualidade igual ao sticker.js + áudio Opus
// ==========================================

const fs = require('fs');
const fsPromises = fs.promises;
const path = require('path');
const os = require('os');
const { promisify } = require('util');
const { exec, execFile } = require('child_process');

const webp = require('node-webpmux');

const {
    proto,
    generateWAMessageFromContent,
    prepareWAMessageMedia
} = require('@whiskeysockets/baileys');

const execFileAsync = promisify(execFile);

// ==========================================
// CONFIGURAÇÕES — IGUAIS AO sticker.js
// ==========================================

const CAMPO_AUDIO = 26;
const TAG_AUDIO = (CAMPO_AUDIO << 3) | 2;

const PATCHED = Symbol.for('jufufu.sound.sticker.v4');

const audiosPendentes = new Map();
const emProcessamento = new Set();

const MAX_AUDIO_SEGUNDOS = 300;
const MAX_VIDEO_SEGUNDOS = 15;   // 15s no máximo

const MIME_OPUS = 'audio/ogg; codecs=opus';

// Parâmetros idênticos ao sticker.js
const PARAMS = {
    scaleImage: 512,
    qualityImage: 90,

    scaleVideo: 350,
    fps: 15,
    qualityVideo: 8,
    compressionLevel: 6,
    method: 6,
    preset: 'picture'
};

// ==========================================
// UTILITÁRIOS
// ==========================================

function runExec(cmd) {
    return new Promise((resolve, reject) => {
        exec(cmd, { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
            if (error) {
                const detail = String(stderr || error.message || '').slice(-1200);
                reject(new Error('FFmpeg falhou: ' + detail));
            } else {
                resolve(stdout);
            }
        });
    });
}

async function runFfmpegArgs(args) {
    try {
        await execFileAsync('ffmpeg', args, {
            maxBuffer: 64 * 1024 * 1024
        });
    } catch (e) {
        const detail = String(e.stderr || e.message || '').slice(-1200);
        throw new Error('Falha na conversão FFmpeg: ' + detail);
    }
}

async function probe(file) {
    const { stdout } = await execFileAsync('ffprobe', [
        '-v', 'error',
        '-show_entries',
        'format=duration:stream=codec_type,width,height',
        '-of', 'json',
        file
    ]);

    return JSON.parse(stdout);
}

// ==========================================
// PATCH DE ÁUDIO
// ==========================================

function hashKey(hash) {
    return hash ? Buffer.from(hash).toString('base64') : '';
}

function instalarPatch() {
    const StickerMessage = proto.Message.StickerMessage;

    if (StickerMessage.encode[PATCHED]) return;

    const original = StickerMessage.encode;

    function encodePatched(message, writer) {
        const result = original.call(this, message, writer);

        try {
            const audio = message?.fileSha256 &&
                audiosPendentes.get(hashKey(message.fileSha256));

            if (audio) {
                result.uint32(TAG_AUDIO).bytes(audio);
            }
        } catch (e) {

        }

        return result;
    }

    encodePatched[PATCHED] = true;
    StickerMessage.encode = encodePatched;


}

// ==========================================
// DESEMBRULHAR MENSAGENS
// ==========================================

function unwrap(message) {
    let current = message;

    while (current) {
        const next =
            current.ephemeralMessage?.message ||
            current.viewOnceMessage?.message ||
            current.viewOnceMessageV2?.message ||
            current.viewOnceMessageV2Extension?.message ||
            current.documentWithCaptionMessage?.message;

        if (!next) break;
        current = next;
    }

    return current || {};
}

function getQuoted(msg) {
    const m = unwrap(msg.message);

    return (
        m.extendedTextMessage?.contextInfo ||
        m.imageMessage?.contextInfo ||
        m.videoMessage?.contextInfo ||
        m.stickerMessage?.contextInfo ||
        m.documentMessage?.contextInfo ||
        null
    );
}

function getMedia(message) {
    const m = unwrap(message);

    if (m.imageMessage) return { type: 'image', data: m.imageMessage };
    if (m.videoMessage) return { type: 'video', data: m.videoMessage };
    if (m.stickerMessage) return { type: 'sticker', data: m.stickerMessage };

    return null;
}

function audioFrom(message) {
    const m = unwrap(message);

    if (m.audioMessage) {
        return { data: m.audioMessage, message };
    }

    if (m.documentMessage) {
        const d = m.documentMessage;
        const mime = String(d.mimetype || '').toLowerCase();
        const name = String(d.fileName || '').toLowerCase();

        if (
            mime.startsWith('audio/') ||
            /\.(mp3|ogg|opus|m4a|aac|wav|flac)$/i.test(name)
        ) {
            return { data: d, message };
        }
    }

    return null;
}

function quotedKey(chat, context, sock) {
    const participant = context.participant;
    const norm = x => String(x || '').split(':')[0];

    return {
        remoteJid: chat,
        id: context.stanzaId,
        fromMe:
            !!participant &&
            norm(participant) === norm(sock.user?.id || sock.user?.lid || ''),
        ...(participant ? { participant } : {})
    };
}

function userName(msg, sender) {
    const name = String(msg?.pushName || '').trim();

    return (
        name &&
        !/^\d+$/.test(name) &&
        !name.includes('@')
    )
        ? name
        : String(sender || '').split('@')[0] || 'Usuário';
}

function randomEmojis() {
    return ['🔊', '✨', '🎵'];
}

// ==========================================
// METADADOS — MESMO PADRÃO DO sticker.js
// ==========================================

async function addMetadata(inputPath, outputPath, pack, author) {
    const img = new webp.Image();
    await img.load(inputPath);

    const json = {
        'sticker-pack-id': String(Math.floor(Math.random() * 90000) + 10000),

        'sticker-pack-name':
            `꧁༺ ${pack || 'JUFUFU BOT'} ༻꧂\n` +
            '✦ 𝑺𝒐𝒖𝒏𝒅 𝑺𝒕𝒊𝒄𝒌𝒆𝒓 ✦',

        'sticker-pack-publisher': author || 'Usuário',

        emojis: randomEmojis()
    };

    const header = Buffer.from([
        0x49, 0x49, 0x2a, 0x00,
        0x08, 0x00, 0x00, 0x00,
        0x01, 0x00, 0x41, 0x57,
        0x07, 0x00, 0x00, 0x00,
        0x00, 0x00, 0x16, 0x00,
        0x00, 0x00
    ]);

    const body = Buffer.from(JSON.stringify(json), 'utf8');
    const exif = Buffer.concat([header, body]);
    exif.writeUIntLE(body.length, 14, 4);

    img.exif = exif;
    await img.save(outputPath);
}

// ==========================================
// ÁUDIO — OPUS 48k mono
// ==========================================

async function makeAudio(input, output, duration) {
    await runFfmpegArgs([
        '-y',
        '-i', input,
        '-map', '0:a:0',
        '-vn', '-sn', '-dn',
        '-t', duration.toFixed(3),
        '-af', 'aresample=48000:first_pts=0',
        '-ac', '1',
        '-c:a', 'libopus',
        '-b:a', '48k',
        '-application', 'audio',
        '-vbr', 'on',
        '-avoid_negative_ts', 'make_zero',
        '-map_metadata', '-1',
        '-f', 'ogg',
        output
    ]);
}

// ==========================================
// FOTO — MESMO PADRÃO DO sticker.js
// ==========================================

function processarImagem(inputPath, outputPath) {
    return new Promise((resolve, reject) => {
        const cmd =
            `ffmpeg -y -i "${inputPath}" ` +
            `-vf "scale=${PARAMS.scaleImage}:${PARAMS.scaleImage}:force_original_aspect_ratio=decrease" ` +
            `-f webp -quality ${PARAMS.qualityImage} ` +
            `"${outputPath}"`;

        exec(cmd, { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
            if (error) {
                console.error('❌ FFmpeg erro:', stderr);
                reject(new Error(`FFmpeg falhou: ${stderr || error.message}`));
            } else {
                resolve(outputPath);
            }
        });
    });
}

// ==========================================
// VÍDEO — MESMO PADRÃO DO sticker.js
// ==========================================

function processarVideo(inputPath, outputPath) {
    return new Promise((resolve, reject) => {
        const cmd =
            `ffmpeg -y -i "${inputPath}" ` +
            `-vf "scale=${PARAMS.scaleVideo}:${PARAMS.scaleVideo},fps=${PARAMS.fps}" ` +
            `-c:v libwebp ` +
            `-loop 0 ` +
            `-quality ${PARAMS.qualityVideo} ` +
            `-compression_level ${PARAMS.compressionLevel} ` +
            `-method ${PARAMS.method} ` +
            `-preset ${PARAMS.preset} ` +
            `-an -f webp ` +
            `"${outputPath}"`;

        exec(cmd, { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
            if (error) {
                console.error('❌ FFmpeg erro:', stderr);
                reject(new Error(`FFmpeg falhou: ${stderr || error.message}`));
            } else {
                resolve(outputPath);
            }
        });
    });
}

// ==========================================
// WAVEFORM
// ==========================================

async function makeWaveform(audioPath) {
    const { stdout } = await execFileAsync(
        'ffmpeg',
        [
            '-v', 'error',
            '-i', audioPath,
            '-vn',
            '-f', 's16le',
            '-ac', '1',
            '-ar', '8000',
            'pipe:1'
        ],
        { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 }
    );

    const samples = Math.floor(stdout.length / 2);
    const count = 64;
    const vals = [];
    let peak = 1;

    for (let i = 0; i < count; i++) {
        const a = Math.floor(i * samples / count);
        const b = Math.floor((i + 1) * samples / count);

        let sum = 0, n = 0;

        for (let j = a; j < b; j++) {
            sum += Math.abs(stdout.readInt16LE(j * 2));
            n++;
        }

        const v = sum / Math.max(n, 1);
        vals.push(v);
        peak = Math.max(peak, v);
    }

    return Uint8Array.from(
        vals.map(v => Math.min(100, Math.round(v / peak * 100)))
    );
}

// ==========================================
// PREPARAR ÁUDIO PARA WHATSAPP
// ==========================================

async function prepareAudioMessage(sock, audioPath, duration) {
    const prepared = await prepareWAMessageMedia(
        {
            audio: fs.readFileSync(audioPath),
            mimetype: MIME_OPUS,
            seconds: Math.ceil(duration)
        },
        { upload: sock.waUploadToServer }
    );

    const a = prepared.audioMessage;

    const encoded = proto.Message.AudioMessage.encode(
        proto.Message.AudioMessage.create({
            url: a.url,
            mimetype: MIME_OPUS,
            fileSha256: a.fileSha256,
            fileLength: a.fileLength,
            seconds: Math.ceil(duration),
            ptt: true,
            mediaKey: a.mediaKey,
            fileEncSha256: a.fileEncSha256,
            directPath: a.directPath,
            mediaKeyTimestamp:
                a.mediaKeyTimestamp || Math.floor(Date.now() / 1000),
            waveform: await makeWaveform(audioPath)
        })
    ).finish();

    return { stickerAudio: encoded };
}

// ==========================================
// ENVIAR FIGURINHA COM ÁUDIO
// ==========================================

async function sendWithAudio(
    sock,
    chat,
    webpPath,
    audioPath,
    duration,
    animated,
    quoted,
    channelContext
) {
    const audio = await prepareAudioMessage(sock, audioPath, duration);

    const prepared = await prepareWAMessageMedia(
        {
            sticker: fs.readFileSync(webpPath),
            isAnimated: animated
        },
        { upload: sock.waUploadToServer }
    );

    const sticker = prepared.stickerMessage;
    sticker.isAnimated = animated;

    const visualInfo = await probe(webpPath);
    const visualStream = visualInfo.streams?.find(s => s.codec_type === 'video');

    sticker.width = Number(visualStream?.width) || PARAMS.scaleVideo;
    sticker.height = Number(visualStream?.height) || PARAMS.scaleVideo;

    if (channelContext) {
        sticker.contextInfo = channelContext;
    }

    audiosPendentes.set(hashKey(sticker.fileSha256), audio.stickerAudio);

    try {
        const userJid =
            chat.endsWith('@lid') && sock.user?.lid
                ? sock.user.lid
                : sock.user.id;

        const generated = generateWAMessageFromContent(
            chat,
            { stickerMessage: sticker },
            { quoted, userJid }
        );

        await sock.relayMessage(
            chat,
            generated.message,
            { messageId: generated.key.id }
        );
    } finally {
        audiosPendentes.delete(hashKey(sticker.fileSha256));
    }
}

// ==========================================
// COMANDO °FSOM
// ==========================================

async function cmdFSom(sock, chat, sender, msg, helpers) {
    const {
        enviarResposta,
        reagir,
        CONFIG,
        downloadMediaMessage,
        P,
        pegarJidCanal,
        montarContextoEncaminhamento
    } = helpers;

    if (emProcessamento.has(chat)) {
        return enviarResposta(
            chat,
            sock,
            '⏳ Já estou criando uma figurinha neste chat. Aguarde terminar.',
            msg
        );
    }

    emProcessamento.add(chat);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jufufu-fsom-'));
    const inputMedia = path.join(dir, 'midia.bin');
    const inputAudio = path.join(dir, 'audio-original.bin');
    const audioOut = path.join(dir, 'audio.ogg');
    const webpOut = path.join(dir, 'sticker.webp');
    const webpMeta = path.join(dir, 'sticker-meta.webp');

    try {
        instalarPatch();

        const current = unwrap(msg.message);

        const currentType =
            current.imageMessage ? 'image' :
            current.videoMessage ? 'video' :
            null;

        const ctx = getQuoted(msg);
        const quotedMsg = ctx?.quotedMessage ? unwrap(ctx.quotedMessage) : null;
        const quotedMedia = quotedMsg ? getMedia(quotedMsg) : null;

        let mediaType = currentType;
        let mediaMessage = currentType ? msg.message : null;
        let mediaKey = currentType ? msg.key : null;
        let audioMessage = null;
        let audioKey = null;

        // MODO 1
        if (currentType) {
            const quotedAudio = ctx?.quotedMessage && audioFrom(ctx.quotedMessage);

            if (quotedAudio) {
                audioMessage = ctx.quotedMessage;
                audioKey = quotedKey(chat, ctx, sock);
            } else if (currentType === 'video') {
                audioMessage = msg.message;
                audioKey = msg.key;
            } else {
                const nested = quotedMsg && getQuoted({ message: ctx.quotedMessage });
                const nestedAudio = nested?.quotedMessage && audioFrom(nested.quotedMessage);

                if (nestedAudio) {
                    audioMessage = nested.quotedMessage;
                    audioKey = quotedKey(chat, nested, sock);
                }
            }
        } else if (quotedMedia) {
            // MODO 2
            mediaType = quotedMedia.type;
            mediaMessage = ctx.quotedMessage;
            mediaKey = quotedKey(chat, ctx, sock);

            const nested = getQuoted({ message: ctx.quotedMessage });
            const nestedAudio = nested?.quotedMessage && audioFrom(nested.quotedMessage);

            if (nestedAudio) {
                audioMessage = nested.quotedMessage;
                audioKey = quotedKey(chat, nested, sock);
            } else if (mediaType === 'video') {
                audioMessage = ctx.quotedMessage;
                audioKey = mediaKey;
            }
        }

        // MODO 3
        if (mediaType === 'sticker') {
            const nested = getQuoted({ message: ctx.quotedMessage });
            const nestedAudio = nested?.quotedMessage && audioFrom(nested.quotedMessage);

            if (!nestedAudio) {
                throw new Error(
                    'Essa figurinha não está respondendo a um áudio. ' +
                    'Envie um áudio e depois responda a ele com uma figurinha.'
                );
            }

            audioMessage = nested.quotedMessage;
            audioKey = quotedKey(chat, nested, sock);
        }

        if (!mediaType || !mediaMessage) {
            throw new Error(
                'Use °fsom na legenda de uma foto/vídeo ' +
                'ou responda a uma foto, vídeo ou figurinha.'
            );
        }

        if (!audioMessage) {
            throw new Error(
                mediaType === 'image'
                    ? 'Para uma foto, responda a um áudio/arquivo de áudio com a foto; ou responda à foto que foi enviada em resposta ao áudio.'
                    : 'Não encontrei um áudio associado a essa mídia.'
            );
        }

        await reagir(sock, chat, msg.key.id, '⏳');

        const logger = P({ level: 'silent' });

        // ===== BAIXAR MÍDIA =====
        const mediaBuffer = await downloadMediaMessage(
            { key: mediaKey, message: mediaMessage },
            'buffer', {}, { logger }
        );

        if (!mediaBuffer || mediaBuffer.length < 32) {
            throw new Error('Não consegui baixar a mídia.');
        }

        fs.writeFileSync(inputMedia, mediaBuffer);

        // ===== BAIXAR ÁUDIO =====
        const audioBuffer = await downloadMediaMessage(
            { key: audioKey, message: audioMessage },
            'buffer', {}, { logger }
        );

        if (!audioBuffer || audioBuffer.length < 32) {
            throw new Error('Não consegui baixar o áudio citado.');
        }

        fs.writeFileSync(inputAudio, audioBuffer);

        // ===== ANALISAR =====
        const mediaInfo = await probe(inputMedia);
        const audioInfo = await probe(inputAudio);

        const hasAudio = audioInfo.streams?.some(s => s.codec_type === 'audio');
        if (!hasAudio) {
            throw new Error('O arquivo citado não contém uma faixa de áudio compatível.');
        }

        const audioDuration = Number(audioInfo.format?.duration);
        if (!Number.isFinite(audioDuration) || audioDuration <= 0) {
            throw new Error('Não consegui identificar a duração do áudio.');
        }

        if (audioDuration > MAX_AUDIO_SEGUNDOS + 1) {
            throw new Error('O limite de áudio é de 5 minutos.');
        }

        let duration = Math.min(audioDuration, MAX_AUDIO_SEGUNDOS);
        let animated = false;

        // ===== FOTO =====
        if (mediaType === 'image') {
            await processarImagem(inputMedia, webpOut);
        }

        // ===== VÍDEO =====
        else if (mediaType === 'video') {
            const videoDuration = Number(mediaInfo.format?.duration);

            if (!Number.isFinite(videoDuration) || videoDuration <= 0) {
                throw new Error('Não consegui identificar a duração do vídeo.');
            }

            if (videoDuration < 0.3) {
                throw new Error('A duração do vídeo é muito curta.');
            }

            if (videoDuration > MAX_VIDEO_SEGUNDOS + 0.5) {
                throw new Error(
                    `O vídeo tem mais de ${MAX_VIDEO_SEGUNDOS} segundos! Envie um vídeo menor.`
                );
            }

            await processarVideo(inputMedia, webpOut);
            animated = true;

            await makeAudio(
                inputMedia,
                audioOut,
                Math.min(videoDuration, MAX_AUDIO_SEGUNDOS)
            );

            duration = Math.min(videoDuration, MAX_AUDIO_SEGUNDOS);
        }

        // ===== FIGURINHA EXISTENTE =====
        else if (mediaType === 'sticker') {
            fs.writeFileSync(webpOut, mediaBuffer);
            animated = !!unwrap(mediaMessage).stickerMessage?.isAnimated;
        }

        // ===== ÁUDIO =====
        if (mediaType !== 'video') {
            await makeAudio(inputAudio, audioOut, duration);
        }

        // ===== METADADOS =====
        await addMetadata(
            webpOut,
            webpMeta,
            CONFIG.botNome,
            userName(msg, sender)
        );

        // ===== CONTEXTO DO CANAL =====
        const channelJid = await pegarJidCanal(sock).catch(() => null);
        const channelContext = channelJid
            ? montarContextoEncaminhamento(channelJid, CONFIG.botNome)
            : undefined;

        // ===== ENVIAR =====
        await enviarResposta(
            chat,
            sock,
            '🔊 Criando sua figurinha com som...',
            msg
        );

        await sendWithAudio(
            sock,
            chat,
            webpMeta,
            audioOut,
            duration,
            animated,
            msg,
            channelContext
        );

        await reagir(sock, chat, msg.key.id, '✅');


    } catch (err) {
        console.error('[FSOM]', err);

        await enviarResposta(
            chat,
            sock,
            '❌ Não consegui criar a figurinha com som.\n\n' + err.message,
            msg
        );

        await reagir(sock, chat, msg.key.id, '❌');

    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
        emProcessamento.delete(chat);
    }
}

// ==========================================
// EXPORTAR
// ==========================================

module.exports = {
    cmdFSom,
    instalarPatch
};