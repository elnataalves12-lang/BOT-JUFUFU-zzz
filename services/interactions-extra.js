// ==================== SISTEMA DE INTERAÇÕES — PARTE 2 ====================
// services/interactions-extra.js
//
// 6 interações extras + cache PERSISTENTE em disco.
// Baixa o GIF UMA vez, converte pra MP4 e salva em database/interactions/.
// Nunca mais apaga — nas próximas vezes envia direto do disco.
// ============================================================

const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const os = require('os');

// ==================== PASTAS ====================
const TEMP_DIR = path.join(os.tmpdir(), 'jufufu_interactions');
const PERM_DIR = path.join(__dirname, '..', 'database', 'interactions');

for (const d of [TEMP_DIR, PERM_DIR]) {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
}

// ==================== VÍDEOS (DEIXE OS LINKS AQUI) ====================
// 👉 Cole o link DIRETO do GIF/MP4 em cada um.
// O bot baixa UMA vez e salva o MP4 em database/interactions/<acao>.mp4
const VIDEOS_INTERACAO = {
    morder:    'https://dbzrrcjeciyprxyvoqra.supabase.co/storage/v1/object/sign/uploads/59fa77d2-ef28-4f03-bc44-1d96dbb87293/VID-20261114-WA0271.mp4?token=eyJraWQiOiI2M2QxNzA5MS00NzYxLTRjY2EtOWZmMS1hYThiMzA5MmRmMGQiLCJhbGciOiJIUzUxMiJ9.eyJ1cmwiOiJ1cGxvYWRzLzU5ZmE3N2QyLWVmMjgtNGYwMy1iYzQ0LTFkOTZkYmI4NzI5My9WSUQtMjAyNjExMTQtV0EwMjcxLm1wNCIsInNjb3BlIjoiZG93bmxvYWQiLCJpYXQiOjE3OTQ2ODQ5MzYsImV4cCI6MjExMDA0NDkzNn0.YJAGrsPoV-DiT2i9n3kQ4mlfLG7Nk5HZC9y64tVif7SakFkJyRmNUDIEJx6geVObwUFX6Ruso7HJdIARDwUOkg', // ex: https://exemplo.com/morder.gif
    lamber:    'https://dbzrrcjeciyprxyvoqra.supabase.co/storage/v1/object/sign/uploads/856b47f7-97e2-42da-a431-435f93634b17/VID-20261114-WA0270.mp4?token=eyJraWQiOiI2M2QxNzA5MS00NzYxLTRjY2EtOWZmMS1hYThiMzA5MmRmMGQiLCJhbGciOiJIUzUxMiJ9.eyJ1cmwiOiJ1cGxvYWRzLzg1NmI0N2Y3LTk3ZTItNDJkYS1hNDMxLTQzNWY5MzYzNGIxNy9WSUQtMjAyNjExMTQtV0EwMjcwLm1wNCIsInNjb3BlIjoiZG93bmxvYWQiLCJpYXQiOjE3OTQ2ODQ5MzIsImV4cCI6MjExMDA0NDkzMn0.PiCtwknq_EC1KjWI9kUXmalCHyJbpN5ruCz3dgIkjEMtZZHBi4jEYBEDOO7_ObaprrpaRwaBlTZbIeZbQBPnvw',
    chutar:    'https://dbzrrcjeciyprxyvoqra.supabase.co/storage/v1/object/sign/uploads/71b0523b-ae86-4255-891e-31151f753d92/VID-20261114-WA0272.mp4?token=eyJraWQiOiI2M2QxNzA5MS00NzYxLTRjY2EtOWZmMS1hYThiMzA5MmRmMGQiLCJhbGciOiJIUzUxMiJ9.eyJ1cmwiOiJ1cGxvYWRzLzcxYjA1MjNiLWFlODYtNDI1NS04OTFlLTMxMTUxZjc1M2Q5Mi9WSUQtMjAyNjExMTQtV0EwMjcyLm1wNCIsInNjb3BlIjoiZG93bmxvYWQiLCJpYXQiOjE3OTQ2ODQ5NDEsImV4cCI6MjExMDA0NDk0MX0.8cTBHib2YER1p1trgKHxXiedGlbrcfMMdy1FVAmtFqtcnD7JLErjjqtUw_rLXaEs3LFmw0mqJBRqhmt-dNHEiA',
    empurrar:  'https://dbzrrcjeciyprxyvoqra.supabase.co/storage/v1/object/sign/uploads/d4dcbb5f-12d3-4316-9f66-a19c41f76eea/VID-20261114-WA0267.mp4?token=eyJraWQiOiI2M2QxNzA5MS00NzYxLTRjY2EtOWZmMS1hYThiMzA5MmRmMGQiLCJhbGciOiJIUzUxMiJ9.eyJ1cmwiOiJ1cGxvYWRzL2Q0ZGNiYjVmLTEyZDMtNDMxNi05ZjY2LWExOWM0MWY3NmVlYS9WSUQtMjAyNjExMTQtV0EwMjY3Lm1wNCIsInNjb3BlIjoiZG93bmxvYWQiLCJpYXQiOjE3OTQ2ODQ5MTcsImV4cCI6MjExMDA0NDkxN30.lVw2ffXdnlviXPl1ketlunZayAzhU9PNUYJluX75ZsIFuqgUivozKZ-RrXisE48PurFhNqRoKvnkuLKXwdEhfw',
    acariciar: 'https://dbzrrcjeciyprxyvoqra.supabase.co/storage/v1/object/sign/uploads/dbbd5c37-6a84-4492-a0cc-6e60f50b3b7f/VID-20261114-WA0268.mp4?token=eyJraWQiOiI2M2QxNzA5MS00NzYxLTRjY2EtOWZmMS1hYThiMzA5MmRmMGQiLCJhbGciOiJIUzUxMiJ9.eyJ1cmwiOiJ1cGxvYWRzL2RiYmQ1YzM3LTZhODQtNDQ5Mi1hMGNjLTZlNjBmNTBiM2I3Zi9WSUQtMjAyNjExMTQtV0EwMjY4Lm1wNCIsInNjb3BlIjoiZG93bmxvYWQiLCJpYXQiOjE3OTQ2ODQ5MjQsImV4cCI6MjExMDA0NDkyNH0.cawlDmXXXWaIkaRUcGQNU9GUq87SAwUE-4cSYg08C-ALyKtlS7rsmcnmmAB2xYaIAPSpMjI7UD5IWn_83Jz18Q',
    dancar:    'https://dbzrrcjeciyprxyvoqra.supabase.co/storage/v1/object/sign/uploads/2075c42f-f587-4636-8c71-ad2b6244b161/VID-20261114-WA0269.mp4?token=eyJraWQiOiI2M2QxNzA5MS00NzYxLTRjY2EtOWZmMS1hYThiMzA5MmRmMGQiLCJhbGciOiJIUzUxMiJ9.eyJ1cmwiOiJ1cGxvYWRzLzIwNzVjNDJmLWY1ODctNDYzNi04YzcxLWFkMmI2MjQ0YjE2MS9WSUQtMjAyNjExMTQtV0EwMjY5Lm1wNCIsInNjb3BlIjoiZG93bmxvYWQiLCJpYXQiOjE3OTQ2ODQ5MjksImV4cCI6MjExMDA0NDkyOX0.4tjYY3S7MbkPOj6tqBxDhCJoHQREgmEiMEHFLgKZxana77_zQQqsM7MInIX49EP3_uG_yKJrkKyX6kk_NiZQQQ'
};

// ==================== FRASES POR AÇÃO ====================
const FRASES = {
    morder: [
        'mordeu',
        'deu uma mordida em',
        'mordiscou',
        'fincou os dentes em'
    ],
    lamber: [
        'lambeu',
        'deu uma lambida em',
        'passou a língua em',
        'lambuzou'
    ],
    chutar: [
        'chutou',
        'deu um chute em',
        'acertou um pontapé em',
        'chutou a bunda de'
    ],
    empurrar: [
        'empurrou',
        'deu um empurrão em',
        'empurrou com força',
        'derrubou'
    ],
    acariciar: [
        'acariciou',
        'fez carinho em',
        'afagou',
        'cafunfou'
    ],
    dancar: [
        'dançou com',
        'dançou forró com',
        'rebolaram juntos com',
        'arrasou dançando com'
    ]
};

// ==================== CACHE EM MEMÓRIA (rápido) ====================
const _cacheMp4 = new Map();
const CACHE_TTL = 10 * 60 * 1000; // 10 min

// ==================== CONVERTER GIF → MP4 ====================
async function converterGifParaMp4(gifBuffer) {
    const id = crypto.randomBytes(8).toString('hex');
    const inputPath = path.join(TEMP_DIR, `inter-${id}.gif`);
    const outputPath = path.join(TEMP_DIR, `inter-${id}.mp4`);

    try {
        await fs.promises.writeFile(inputPath, gifBuffer);

        await new Promise((resolve, reject) => {
            const ffmpeg = spawn('ffmpeg', [
                '-y', '-hide_banner', '-loglevel', 'error',
                '-i', inputPath,
                '-movflags', 'faststart',
                '-pix_fmt', 'yuv420p',
                '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=20',
                '-c:v', 'libx264',
                '-preset', 'fast',
                '-crf', '28',
                '-an',
                outputPath
            ]);
            let stderr = '';
            ffmpeg.stderr.on('data', c => stderr += c.toString());
            ffmpeg.on('error', reject);
            ffmpeg.on('close', code => code === 0 ? resolve() : reject(new Error(`FFmpeg falhou (${code}): ${stderr}`)));
        });

        const mp4Buffer = await fs.promises.readFile(outputPath);
        if (!mp4Buffer || mp4Buffer.length < 1000) throw new Error('MP4 inválido');
        return mp4Buffer;
    } finally {
        try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch (_) {}
        try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch (_) {}
    }
}

// ==================== BAIXAR + CONVERTER + SALVAR PERMANENTE ====================
async function baixarEConverter(acao) {
    // 1) cache em memória
    const hit = _cacheMp4.get(acao);
    if (hit && Date.now() - hit.t < CACHE_TTL) return hit.buffer;

    // 2) arquivo permanente em disco
    const arquivoPerm = path.join(PERM_DIR, `${acao}.mp4`);
    if (fs.existsSync(arquivoPerm)) {
        const buf = await fs.promises.readFile(arquivoPerm);
        if (buf && buf.length > 1000) {
            _cacheMp4.set(acao, { buffer: buf, t: Date.now() });
            return buf;
        }
    }

    // 3) baixar da internet (primeira vez)
    const videoUrl = VIDEOS_INTERACAO[acao];
    if (!videoUrl) return null;

    const res = await fetch(videoUrl);
    if (!res.ok) throw new Error(`Erro ao baixar vídeo: ${res.status}`);

    const gifBuffer = Buffer.from(await res.arrayBuffer());
    if (!gifBuffer || gifBuffer.length < 1000) throw new Error('GIF vazio ou inválido');

    const mp4Buffer = await converterGifParaMp4(gifBuffer);

    // 4) salva PERMANENTE em disco (nunca apaga)
    try {
        await fs.promises.writeFile(arquivoPerm, mp4Buffer);
        console.log(`✅ [interactions] MP4 salvo: database/interactions/${acao}.mp4 (${(mp4Buffer.length / 1024).toFixed(1)} KB)`);
    } catch (e) {
        console.warn(`⚠️ [interactions] não consegui salvar ${acao}.mp4: ${e.message}`);
    }

    // 5) cache memória
    _cacheMp4.set(acao, { buffer: mp4Buffer, t: Date.now() });
    return mp4Buffer;
}

// ==================== HELPERS ====================
function extrairNumero(sender) {
    if (!sender) return 'unknown';
    return sender.split('@')[0].split(':')[0];
}

async function acharAlvo(msg, args, chat, sock) {
    const mentionedJid = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    let alvo = mentionedJid[0];

    if (!alvo) {
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.participant;
        if (quoted) alvo = quoted;
    }

    if (!alvo && args.length > 0) {
        const arg = args[0].replace('@', '').replace(/\D/g, '');
        if (arg && arg.length >= 8) {
            try {
                const meta = await sock.groupMetadata(chat);
                for (const p of meta.participants) {
                    const ids = [p.id, p.lid, p.jid].map(x => String(x || ''));
                    if (ids.some(x => x.includes(arg))) { alvo = p.id || p.lid || p.jid; break; }
                }
            } catch (_) {}
        }
    }
    return alvo;
}

// ==================== COMANDO GENÉRICO ====================
async function cmdInteracao(chat, sock, sender, msg, args, acao, enviarResposta, isDono, CONFIG) {
    try {
        const alvo = await acharAlvo(msg, args, chat, sock);

        if (!alvo) {
            await enviarResposta(chat, sock, `⚠️ Marque alguém: ${CONFIG.prefix}${acao} @user`, msg);
            return;
        }
        if (alvo === sender) {
            await enviarResposta(chat, sock, `❌ Não pode ${acao} a si mesmo!`, msg);
            return;
        }
        if (await isDono(alvo)) {
            await enviarResposta(chat, sock, '👑 Não pode fazer isso com o dono do bot!', msg);
            return;
        }

        const frases = FRASES[acao] || ['interagiu com'];
        const frase = frases[Math.floor(Math.random() * frases.length)];

        const nomeSender = extrairNumero(sender);
        const nomeAlvo = extrairNumero(alvo);

        const texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 💥 **${acao.toUpperCase()}**
╰━━━━━━━━━━━━━━━━━━━━━⬢

@${nomeSender} ${frase} @${nomeAlvo}

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`;

        try {
            const mp4Buffer = await baixarEConverter(acao);
            if (!mp4Buffer) {
                await enviarResposta(chat, sock, texto, msg, [sender, alvo]);
                return;
            }
            await sock.sendMessage(chat, {
                video: mp4Buffer,
                gifPlayback: true,
                caption: texto,
                mimetype: 'video/mp4',
                mentions: [sender, alvo]
            }, { quoted: msg });
        } catch (e) {
            console.warn(`⚠️ [interactions] ${acao}: ${e.message}`);
            await enviarResposta(chat, sock, texto, msg, [sender, alvo]);
        }
    } catch (error) {
        await enviarResposta(chat, sock, `❌ Erro: ${error.message}`, msg);
    }
}

// ==================== COMANDOS INDIVIDUAIS ====================
async function cmdMorder(chat, sock, sender, msg, args, enviarResposta, isDono, CONFIG) {
    await cmdInteracao(chat, sock, sender, msg, args, 'morder', enviarResposta, isDono, CONFIG);
}
async function cmdLamber(chat, sock, sender, msg, args, enviarResposta, isDono, CONFIG) {
    await cmdInteracao(chat, sock, sender, msg, args, 'lamber', enviarResposta, isDono, CONFIG);
}
async function cmdChutar(chat, sock, sender, msg, args, enviarResposta, isDono, CONFIG) {
    await cmdInteracao(chat, sock, sender, msg, args, 'chutar', enviarResposta, isDono, CONFIG);
}
async function cmdEmpurrar(chat, sock, sender, msg, args, enviarResposta, isDono, CONFIG) {
    await cmdInteracao(chat, sock, sender, msg, args, 'empurrar', enviarResposta, isDono, CONFIG);
}
async function cmdAcariciar(chat, sock, sender, msg, args, enviarResposta, isDono, CONFIG) {
    await cmdInteracao(chat, sock, sender, msg, args, 'acariciar', enviarResposta, isDono, CONFIG);
}
async function cmdDancar(chat, sock, sender, msg, args, enviarResposta, isDono, CONFIG) {
    await cmdInteracao(chat, sock, sender, msg, args, 'dancar', enviarResposta, isDono, CONFIG);
}

// ==================== LISTAR ====================
async function cmdListarInteracoes(chat, sock, msg, enviarResposta, CONFIG) {
    let texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 🎭 **INTERAÇÕES DISPONÍVEIS**
╰━━━━━━━━━━━━━━━━━━━━━⬢\n\n`;
    for (const acao of Object.keys(FRASES)) {
        const tem = VIDEOS_INTERACAO[acao] ? '✅' : '❌';
        texto += `┃ ${tem} °${acao} @user\n`;
    }
    texto += `\n╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome} 』`;
    await enviarResposta(chat, sock, texto, msg);
}

// ==================== EXPORTAR ====================
module.exports = {
    cmdInteracao,
    cmdMorder,
    cmdLamber,
    cmdChutar,
    cmdEmpurrar,
    cmdAcariciar,
    cmdDancar,
    cmdListarInteracoes,
    VIDEOS_INTERACAO,
    FRASES,
    baixarEConverter
};