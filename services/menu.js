// ============================================================
//  JUFUFU BOT • MENUS (VERSÃO SEM SITE — 100% DENTRO DO BOT)
//  Arquivo: services/menus.js  (substitua o antigo por este)
//
//  Não precisa de token, site nem internet para montar os menus.
//  Tudo fica salvo dentro do próprio bot (pasta database/menus).
//
//  👉 O ÚNICO lugar que você precisa mexer é o bloco
//     "MÍDIA ORIGINAL DO MENU" logo abaixo (ou no config.js).
// ============================================================

const fs = require('fs');
const path = require('path');
let generateWAMessageFromContent = null;
try { ({ generateWAMessageFromContent } = require('@whiskeysockets/baileys')); } catch (_) {
    try { ({ generateWAMessageFromContent } = require('baileys')); } catch (__) {}
}
const _fetch = (...args) => globalThis.fetch ? globalThis.fetch(...args) : require('node-fetch')(...args);
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const executar = promisify(execFile);
const MAX_BYTES = 16 * 1024 * 1024;

// ============================================================
//  🖼️ MÍDIA ORIGINAL DO MENU  (coloque os links aqui)
//  É o que aparece no menu antes de o dono trocar, e é para
//  onde o menu volta quando alguém usa resetmenu / delmidia.
//  Pode deixar vazio ('') se não quiser foto/vídeo/áudio.
//  Também dá para colocar no config.js:
//     menuMidia: { imagem: 'https://...', video: '', audio: 'https://...' }
// ============================================================
const MIDIA_ORIGINAL_PADRAO = {
    imagem: 'COLE_AQUI_O_LINK_DA_FOTO_DO_MENU', // ex: https://i.imgur.com/abc123.jpg
    video: '',                                   // vídeo até 20s (vira GIF). Se tiver, tem prioridade sobre a foto
    audio: ''                                    // áudio enviado antes do menu (mp3/ogg/m4a)
};

// ============================================================
//  CONFIG DO BOT (nome, dono, prefixo, versão vêm do config.js)
// ============================================================
function carregarConfigDoBot() {
    const caminhos = ['../config.js', '../config', './config', '../../config', '../settings', '../../settings'];
    for (const c of caminhos) {
        try {
            const m = require(c);
            if (m && typeof m === 'object') return m.default || m;
        } catch (_) {}
    }
    return {};
} 
const CONFIG = carregarConfigDoBot();

function linkValido(v) {
    const s = String(v || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
}
function midiaOriginal() {
    const c = CONFIG.menuMidia || {};
    return {
        imagem: linkValido(c.imagem || c.image || c.foto) || linkValido(MIDIA_ORIGINAL_PADRAO.imagem),
        video: linkValido(c.video) || linkValido(MIDIA_ORIGINAL_PADRAO.video),
        audio: linkValido(c.audio) || linkValido(MIDIA_ORIGINAL_PADRAO.audio)
    };
}

// ============================================================
//  ARMAZENAMENTO LOCAL (o que o dono trocar fica salvo aqui)
// ============================================================
const PASTA = path.join(__dirname, '..', 'database', 'menus');
const ARQ_ESTADO = path.join(PASTA, 'menus-config.json');
try { fs.mkdirSync(PASTA, { recursive: true }); } catch (_) {}

function lerEstado() {
    try { return JSON.parse(fs.readFileSync(ARQ_ESTADO, 'utf8')) || {}; } catch (_) { return {}; }
}
let ESTADO = lerEstado(); // { prefix, imagem, video, audio }  (cada mídia = { arquivo } ou { url })
function salvarEstado() {
    try {
        const tmp = ARQ_ESTADO + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(ESTADO, null, 2));
        fs.renameSync(tmp, ARQ_ESTADO);
    } catch (e) { ESTADO = lerEstado(); throw new Error('Não foi possível salvar as configurações no bot: ' + e.message); }
}
function apagarArquivoMidia(m) {
    if (m && m.arquivo) { try { fs.unlinkSync(path.join(PASTA, m.arquivo)); } catch (_) {} }
}

// ============================================================
//  PREFIXO (config.js → trocado com setprefix, salvo no bot)
// ============================================================
const PREFIXO_DO_CONFIG = String(CONFIG.prefix || CONFIG.prefixo || CONFIG.PREFIX || '°').trim() || '°';
let PREFIXO_ATUAL = PREFIXO_DO_CONFIG;

function aplicarPrefixoNoBot(novo) {
    const px = String(novo || '').trim() || PREFIXO_DO_CONFIG;
    PREFIXO_ATUAL = px;
    for (const k of ['prefix', 'prefixo', 'PREFIX']) {
        if (k in CONFIG || k === 'prefix') { try { CONFIG[k] = px; } catch (_) {} }
    }
    try { global.prefix = px; global.prefixo = px; } catch (_) {}
    return px;
}
function prefixoAtual() { return PREFIXO_ATUAL; }
function sincronizarPrefixo() { return aplicarPrefixoNoBot(ESTADO.prefix); }
sincronizarPrefixo(); // aplica o prefixo salvo assim que o bot liga

// ============================================================
//  DADOS DO BOT
// ============================================================
function primeiro(...valores) {
    for (const v of valores) {
        if (v === undefined || v === null) continue;
        const s = Array.isArray(v) ? String(v[0] ?? '') : String(v);
        if (s.trim()) return s.trim();
    }
    return '';
}
function primeiroNumero(v) {
    if (v === undefined || v === null) return '';
    const s = Array.isArray(v) ? String(v[0] ?? '') : String(v);
    const parte = s.split(/[,;|\n\/]+/).map((x) => x.trim()).find(Boolean) || '';
    return parte.replace(/@.*$/, '').replace(/\D/g, '');
}
function dadosDoBot() {
    const dono = primeiroNumero(primeiro(CONFIG.donos, CONFIG.numerodono, CONFIG.numeroDono, CONFIG.donoNumero, CONFIG.dono, CONFIG.owner, CONFIG.ownerNumber));
    return {
        bot: primeiro(CONFIG.botNome, CONFIG.nomeBot, CONFIG.nomedobot, CONFIG.nomeDoBot, CONFIG.botName, CONFIG.nome) || 'JUFUFU',
        dono,
        prefix: PREFIXO_ATUAL,
        versao: primeiro(CONFIG.versao, CONFIG.version) || '1.0',
        contato: primeiroNumero(primeiro(CONFIG.contato, CONFIG.suporte)) || dono
    };
}

// Canal: vem SÓ de services/canal.js (config.js → canal.link)
const canalSvc = require('./canal.js');
async function contextoCanal(sock) { try { return await canalSvc.contextoCanal(sock); } catch (_) { return {}; } }
async function ehDono(sender, verificar) {
    if (typeof verificar === 'function') return Boolean(await verificar(sender));
    return Boolean(dadosDoBot().dono && primeiroNumero(sender) === dadosDoBot().dono);
}
async function ehAdmin(sock, chat, sender, verificar) {
    if (typeof verificar === 'function') return Boolean(await verificar(sock, chat, sender));
    if (!chat.endsWith('@g.us') || !sock.groupMetadata) return false;
    try {
        const meta = await sock.groupMetadata(chat);
        return meta.participants.some(p => (p.id === sender || p.phoneNumber === sender) && Boolean(p.admin));
    } catch (_) { return false; }
}

// ============================================================
//  TEXTOS ORIGINAIS DOS MENUS (não mexa — idênticos ao original)
// ============================================================
    // Só os comandos (sem variantes/atalhos). {prefix} vira o prefixo atual.
const CABECALHO = `✦ {bot} ✦
╭━━━━━━━━━━━━━━━━━━━━━━╮
┃  ◈ 𝑼𝒔𝒖𝒂𝒓𝒊𝒐: 『 @{user}! 』
┃  ◈ 𝑩𝒐𝒕: 『 {bot} 』
┃  ◈ 𝑫𝒐𝒏𝒐: 『 {dono} 』
┃  ◈ 𝑽𝒆𝒓𝒔𝒂̃𝒐: 『 {versao} 』
┃  ◈ 𝑫𝒂𝒕𝒂: 『 {data} 』
┃  ◈ 𝑯𝒐𝒓𝒂: 『 {hora} 』
╰━━━━━━━━━━━━━━━━━━━━━━╯
❯ 𝒎𝒆𝒏𝒖...​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​​ㅤ
`;

const MENUS_TEXTO = {
    "menu": CABECALHO + `
╭━━━━━━━━━━━━━━━━━━━━━⬢
┃  ✴ MENU PRINCIPAL ✴
┣─━─━─〔 ✦◉✦ 〕─━─━─╮
┃ ✦ {prefix}ping
┃ ✦ {prefix}perfil
┃ ✦ {prefix}afk
┃ ✦ {prefix}regras
┃ ✦ {prefix}meustatus
┃ ✦ {prefix}prefixo
┃ ✦ {prefix}criador
┃ ✦ {prefix}bot
┃ ✦ {prefix}verdonobot
┣─━─━─〔 ✦★✦ 〕─━─━─╮
┃ ✦ {prefix}grupoinfo
┃ ✦ {prefix}descricao
┃ ✦ {prefix}admins
┃ ✦ {prefix}membros
┃ ✦ {prefix}groupid
┃ ✦ {prefix}criacao
┃ ✦ {prefix}linkgp
┃ ✦ {prefix}enquete
┣─━─━─〔 ✦❈✦ 〕─━─━─╮
┃ ✦ {prefix}rank
┃ ✦ {prefix}rankativo
┃ ✦ {prefix}rank-feio
┃ ✦ {prefix}rank-fofo
┃ ✦ {prefix}rank-gay
┃ ✦ {prefix}rank-corno
┃ ✦ {prefix}rank-doido
┃ ✦ {prefix}rank-bonito
┃ ✦ {prefix}rank-rico
┃ ✦ {prefix}rank-pobre
┃ ✦ {prefix}rank-inteligente
┃ ✦ {prefix}rank-burro
┃ ✦ {prefix}rank-chato
┃ ✦ {prefix}rank-cheiroso
┣─━─━─〔 ✦◊✦ 〕─━─━─╮
┃ ✦ {prefix}play <pesquisa>
┃ ✦ {prefix}yt <pesquisa>
┃ ✦ {prefix}pinterest <nº> <pesquisa>
┣─━─━─〔 ✦§✦ 〕─━─━─╮
┃ ✦ {prefix}sticker
┃ ✦ {prefix}sticker2gif
┃ ✦ {prefix}sticker2img
┃ ✦ {prefix}emojimix
┃ ✦ {prefix}pack
┃ ✦ {prefix}nomear
┃ ✦ {prefix}fsom
┃ ✦ {prefix}togif
┣─━─━─〔 ✦❂✦ 〕─━─━─╮
┃ ✦ {prefix}videoaudio
┃ ✦ {prefix}audio <efeito>
┃ ✦ {prefix}efeitos
┃ ✦ {prefix}gerar
┃ ✦ {prefix}tts
┃ ✦ {prefix}pdf
┃ ✦ {prefix}cv
┃ ✦ {prefix}visuunica
┣─━─━─〔 ✦◈✦ 〕─━─━─╮
┃ ✦ {prefix}gemini
┃ ✦ {prefix}gpt
┃ ✦ {prefix}deepseek
┣─━─━─〔 ✦✰✦ 〕─━─━─╮
┃ ✦ {prefix}anime
┃ ✦ {prefix}animenews
┃ ✦ {prefix}waifu
┃ ✦ {prefix}neko
┃ ✦ {prefix}noticias
┃ ✦ {prefix}interacoes
╰━━━━━━━━━━━━━━━━━━━━━⬢`,

    "menuadm": CABECALHO + `
╭━━━━━━━━━━━━━━━━━━━━━⬢
┃  ✪ MENU ADM ✪
┣─━─━─〔 ✦✗✦ 〕─━─━─╮
┃ ✦ {prefix}ban
┃ ✦ {prefix}promover
┃ ✦ {prefix}rebaixar
┃ ✦ {prefix}mute
┃ ✦ {prefix}desmute
┃ ✦ {prefix}del
┃ ✦ {prefix}revelar
┃ ✦ {prefix}protecaoadm
┃ ✦ {prefix}admallowed
┣─━─━─〔 ✦⊄✦ 〕─━─━─╮
┃ ✦ {prefix}abrir
┃ ✦ {prefix}fechar
┃ ✦ {prefix}agendarabrir
┃ ✦ {prefix}agendarfechar
┃ ✦ {prefix}veragenda
┃ ✦ {prefix}deletaragenda
┃ ✦ {prefix}settema
┣─━─━─〔 ✦◐✦ 〕─━─━─╮
┃ ✦ {prefix}welcome
┃ ✦ {prefix}setwelcome
┃ ✦ {prefix}resetwelcome
┃ ✦ {prefix}wsaida
┃ ✦ {prefix}setwsaida
┃ ✦ {prefix}resetwsaida
┣─━─━─〔 ✦✚✦ 〕─━─━─╮
┃ ✦ {prefix}aprovar
┃ ✦ {prefix}solicitacoes
┃ ✦ {prefix}addblacklist @user
┃ ✦ {prefix}removeblacklist @user
┃ ✦ {prefix}blacklist
┣─━─━─〔 ✦❦✦ 〕─━─━─╮
┃ ✦ {prefix}marcatodos
┃ ✦ {prefix}marcaradm
┃ ✦ {prefix}citar
┃ ✦ {prefix}ap on/off
┣─━─━─〔 ✦❑✦ 〕─━─━─╮
┃ ✦ {prefix}setfoto
┃ ✦ {prefix}setdesc
┃ ✦ {prefix}setnome
┃ ✦ {prefix}setregras
┃ ✦ {prefix}resetlink
┃ ✦ {prefix}status
┃ ✦ {prefix}semprefixo
┃ ✦ {prefix}rpgcd
┣─━─━─〔 ✦❆✦ 〕─━─━─╮
┃ ✦ {prefix}antilink
┃ ✦ {prefix}antipalavrao
┃ ✦ {prefix}antifake
┃ ✦ {prefix}antistatus
┃ ✦ {prefix}anti-audio 1/0
┃ ✦ {prefix}anti-image 1/0
┃ ✦ {prefix}anti-video 1/0
┃ ✦ {prefix}anti-sticker 1/0
┃ ✦ {prefix}anti-document 1/0
┣─━─━─〔 ✦↻✦ 〕─━─━─╮
┃ ✦ {prefix}statusgrupo
┃ ✦ {prefix}listarstatus
┃ ✦ {prefix}apagarstatus
┃ ✦ {prefix}resumomsgs
┃ ✦ {prefix}resetrankativo
┃ ✦ {prefix}setrankimage
┣─━─━─〔 ✦∅✦ 〕─━─━─╮
┃ ✦ {prefix}setbansticker
┃ ✦ {prefix}delbansticker
┃ ✦ {prefix}verbansticker
╰━━━━━━━━━━━━━━━━━━━━━⬢`,

    "menubrincadeira": CABECALHO + `
╭━━━━━━━━━━━━━━━━━━━━━⬢
┃  ❀ BRINCADEIRAS ❀
┣─━─━─〔 ✦❝✦ 〕─━─━─╮
┃ ✦ {prefix}tapa @user
┃ ✦ {prefix}matar @user
┃ ✦ {prefix}beijar @user
┃ ✦ {prefix}abraçar @user
┃ ✦ {prefix}socar @user
┃ ✦ {prefix}morder @user
┃ ✦ {prefix}lamber @user
┃ ✦ {prefix}chutar @user
┃ ✦ {prefix}empurrar @user
┃ ✦ {prefix}acariciar @user
┃ ✦ {prefix}dancar @user
┣─━─━─〔 ✦≮✦ 〕─━─━─╮
┃ ✦ {prefix}gay
┃ ✦ {prefix}corno
┃ ✦ {prefix}passivo
┃ ✦ {prefix}lindo
┃ ✦ {prefix}feio
┃ ✦ {prefix}lesbica
┃ ✦ {prefix}inteligente
┃ ✦ {prefix}burro
┣─━─━─〔 ✦❦✦ 〕─━─━─╮
┃ ✦ {prefix}ship @user
┃ ✦ {prefix}shiptop
┃ ✦ {prefix}pedir @user
┃ ✦ {prefix}aceitar @user
┃ ✦ {prefix}recusar @user
┃ ✦ {prefix}pedidos
┃ ✦ {prefix}casados
┃ ✦ {prefix}divorciar
┃ ✦ {prefix}amor @user
┃ ✦ {prefix}presentear @user
┣─━─━─〔 ✦✧✦ 〕─━─━─╮
┃ ✦ {prefix}trabalhar
┃ ✦ {prefix}diaria
┃ ✦ {prefix}vagas
┃ ✦ {prefix}vaga <nome>
┃ ✦ {prefix}contratar <nome>
┃ ✦ {prefix}demitir
┃ ✦ {prefix}ranktrabalho
┣─━─━─〔 ✦✬✦ 〕─━─━─╮
┃ ✦ {prefix}carteira
┃ ✦ {prefix}depositar <valor>
┃ ✦ {prefix}sacar <valor>
┃ ✦ {prefix}transferir @user <valor>
┃ ✦ {prefix}pix
┣─━─━─〔 ✦↬✦ 〕─━─━─╮
┃ ✦ {prefix}jogodavelha @user
┃ ✦ {prefix}jogarvelha <1-9>
┃ ✦ {prefix}cassino <nº> <valor>
┃ ✦ {prefix}quiz
┣─━─━─〔 ✦σ✦ 〕─━─━─╮
┃ ✦ {prefix}minerar
┃ ✦ {prefix}comprarpicareta
┃ ✦ {prefix}comprarescudo
┃ ✦ {prefix}colherpolen
┃ ✦ {prefix}rankgold
╰━━━━━━━━━━━━━━━━━━━━━⬢`,

    "menudono": CABECALHO + `
╭━━━━━━━━━━━━━━━━━━━━━⬢
┃  ✧ MENU DONO ✧
┣─━─━─〔 ✦●✦ 〕─━─━─╮
┃ ✦ {prefix}adddono
┃ ✦ {prefix}removerdono
┃ ✦ {prefix}listadonos
┃ ✦ {prefix}limpardonos
┣─━─━─〔 ✦●✦ 〕─━─━─╮
┃ ✦ {prefix}boton
┃ ✦ {prefix}botoff
┃ ✦ {prefix}setprefix
┃ ✦ {prefix}resetprefix
┃ ✦ {prefix}listagrupos
┃ ✦ {prefix}allglb
┣─━─━─〔 ✦●✦ 〕─━─━─╮
┃ ✦ {prefix}setmenuimage
┃ ✦ {prefix}setmenuview
┃ ✦ {prefix}setmenuaudio
┃ ✦ {prefix}delmidia
┃ ✦ {prefix}resetmenu
┣─━─━─〔 ✦●✦ 〕─━─━─╮
┃ ✦ {prefix}settapa
┃ ✦ {prefix}setmatar
┃ ✦ {prefix}setbeijar
┃ ✦ {prefix}setabracar
┃ ✦ {prefix}setsocar
┣─━─━─〔 ✦●✦ 〕─━─━─╮
┃ ✦ {prefix}limparcache
┃ ✦ {prefix}cachestatus
┃ ✦ {prefix}baixarrankimages
╰━━━━━━━━━━━━━━━━━━━━━⬢`
};
const MENUS = Object.keys(MENUS_TEXTO);

function agoraBR() {
    const d = new Date();
    return {
        data: d.toLocaleDateString('pt-BR', { timeZone: 'America/Belem' }),
        hora: d.toLocaleTimeString('pt-BR', { timeZone: 'America/Belem', hour: '2-digit', minute: '2-digit' })
    };
}
function preencher(tpl, numero) {
    const b = dadosDoBot();
    const { data, hora } = agoraBR();
    return tpl
        .split('{prefix}').join(PREFIXO_ATUAL)
        .split('{bot}').join(b.bot)
        .split('{dono}').join(b.dono)
        .split('{versao}').join(b.versao)
        .split('{contato}').join(b.contato)
        .split('{user}').join(numero)
        .split('{data}').join(data)
        .split('{hora}').join(hora);
}
function montarMenu(chave, numero) {
    return preencher(MENUS_TEXTO[chave] || MENUS_TEXTO.menu, numero);
}

// ============================================================
//  HELPERS
// ============================================================
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
async function comRetry(nome, fn, tentativas = 3) {
    let ultimo;
    for (let i = 1; i <= tentativas; i++) {
        try { return await fn(i); } catch (e) {
            ultimo = e;
            if (i < tentativas) await dormir(600 * i);
        }
    }
    throw ultimo;
}
async function reagir(sock, chat, key, emoji) {
    try { await sock.sendMessage(chat, { react: { text: emoji, key } }); } catch (_) {}
}
function textoDaMensagem(msg) {
    const m = msg?.message || {};
    return m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption || '';
}
function argumento(msg) {
    return textoDaMensagem(msg).trim().split(/\s+/).slice(1).join(' ').replace(/^<\s*|\s*>$/g, '').trim();
}

// ---------- download com cache (envio quase instantâneo) ----------
const CACHE_MS = 10 * 60 * 1000;
const _cache = new Map();
const _pendentes = new Map();
async function baixar(url) {
    return comRetry('download', async () => {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 20000);
        try {
            const res = await _fetch(url, { signal: ctrl.signal });
            if (!res.ok) throw new Error(`link respondeu ${res.status}`);
            const declared = Number(res.headers?.get('content-length'));
            if (declared > MAX_BYTES) throw new Error('arquivo muito grande (máx 16 MB)');
            if (res.body?.getReader) {
                const reader = res.body.getReader(); const parts = []; let size = 0;
                try {
                    while (true) {
                        const { done, value } = await reader.read(); if (done) break;
                        size += value.length;
                        if (size > MAX_BYTES) throw new Error('arquivo muito grande (máx 16 MB)');
                        parts.push(Buffer.from(value));
                    }
                    return Buffer.concat(parts);
                } finally { await reader.cancel().catch(() => {}); }
            }
            const buffer = Buffer.from(await res.arrayBuffer());
            if (buffer.length > MAX_BYTES) throw new Error('arquivo muito grande (máx 16 MB)');
            return buffer;
        } finally { clearTimeout(t); }
    });
}
async function baixarCache(url) {
    const hit = _cache.get(url);
    if (hit && Date.now() - hit.t < CACHE_MS) return hit.buffer;
    if (_pendentes.has(url)) return _pendentes.get(url);
    const p = baixar(url).then((buffer) => {
        if (_cache.size >= 8) _cache.delete(_cache.keys().next().value);
        _cache.set(url, { t: Date.now(), buffer });
        return buffer;
    }).finally(() => _pendentes.delete(url));
    _pendentes.set(url, p);
    return p;
}
async function carregarMidia(m) {
    if (!m) return null;
    if (m.arquivo) {
        try { return fs.readFileSync(path.join(PASTA, m.arquivo)); } catch (_) { return null; }
    }
    if (m.url) return baixarCache(m.url);
    return null;
}

// Converte qualquer áudio/vídeo citado para nota de voz OGG/Opus real.
const audioCache = new Map();
const audioPendentes = new Map();
async function converterAudio(buffer) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jufufu-audio-'));
    const entrada = path.join(dir, 'entrada'); const saida = path.join(dir, 'voz.ogg');
    try {
        fs.writeFileSync(entrada, buffer);
        await executar(CONFIG.ffmpegPath || 'ffmpeg', ['-y', '-i', entrada, '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '48k', '-f', 'ogg', saida], { timeout: 30000, maxBuffer: 1024 * 1024 });
        const voz = fs.readFileSync(saida);
        return { audio: voz, mimetype: 'audio/ogg; codecs=opus', ptt: true };
    } catch (_) {
        // Não rotula bytes MP3/MP4 como OGG: deixa o WhatsApp identificar o arquivo.
        return { audio: buffer, ptt: false };
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
async function prepararAudio(fonte) {
    const key = fonte.arquivo || fonte.url;
    const hit = audioCache.get(key);
    if (hit && Date.now() - hit.t < CACHE_MS) return hit.value;
    if (audioPendentes.has(key)) return audioPendentes.get(key);
    const p = carregarMidia(fonte).then(async b => {
        if (!b) return null;
        const value = await converterAudio(b);
        if (audioCache.size >= 8) audioCache.delete(audioCache.keys().next().value);
        audioCache.set(key, { t: Date.now(), value }); return value;
    }).finally(() => audioPendentes.delete(key));
    audioPendentes.set(key, p); return p;
}
async function validarVideo(buffer) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jufufu-video-'));
    try {
        const file = path.join(dir, 'video'); fs.writeFileSync(file, buffer);
        let stdout;
        try {
            ({ stdout } = await executar(CONFIG.ffprobePath || 'ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', file], { timeout: 15000 }));
        } catch (_) { throw new Error('Não consegui conferir o vídeo; instale ffmpeg/ffprobe no servidor do bot.'); }
        const info = JSON.parse(stdout); const duration = Number(info.format?.duration);
        if (!info.streams?.some(x => x.codec_type === 'video') || !Number.isFinite(duration)) throw new Error('O arquivo não é um vídeo válido.');
        if (duration > 20) throw new Error('O vídeo do menu pode ter no máximo 20 segundos!');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// Mídia efetiva: a trocada pelo dono, senão a ORIGINAL
function midiaAtual() {
    const orig = midiaOriginal();
    const visual = ESTADO.video ? { tipo: 'video', fonte: ESTADO.video }
        : ESTADO.imagem ? { tipo: 'image', fonte: ESTADO.imagem }
        : orig.video ? { tipo: 'video', fonte: { url: orig.video } }
        : orig.imagem ? { tipo: 'image', fonte: { url: orig.imagem } }
        : null;
    const audio = ESTADO.audio || (orig.audio ? { url: orig.audio } : null);
    return { visual, audio };
}

async function preAquecer() {
    const { visual, audio } = midiaAtual();
    await Promise.all([
        visual ? carregarMidia(visual.fonte).catch(() => null) : null,
        audio ? prepararAudio(audio).catch(() => null) : null
    ]);
}

// ============================================================
//  ENVIO DO MENU: carregando → apaga → áudio → menu
// ============================================================
async function enviarMenuDireto(sock, chat, msg, chave) {
    const sender = msg.key.participant || msg.key.remoteJid;
    const numero = String(sender).split('@')[0].split(':')[0]; // tira :device
    const texto = montarMenu(chave, numero);
    const { visual, audio } = midiaAtual();
    const [ctxCanal, m, audioBuf] = await Promise.all([
        contextoCanal(sock),
        visual ? carregarMidia(visual.fonte).then(b => b && { tipo: visual.tipo, buffer: b }).catch(() => null) : null,
        audio ? prepararAudio(audio).catch(() => null) : null
    ]);

    const contextInfo = { ...ctxCanal, mentionedJid: [sender] };
      
    if (audioBuf) { try { await sock.sendMessage(chat, { ...audioBuf, contextInfo }, { quoted: msg }); } catch (_) {} }
    try {
        if (m && m.tipo === 'video') return await comRetry('menu vídeo', () => sock.sendMessage(chat, { video: m.buffer, caption: texto, gifPlayback: true, contextInfo }, { quoted: msg }));
        if (m) return await comRetry('menu foto', () => sock.sendMessage(chat, { image: m.buffer, caption: texto, contextInfo }, { quoted: msg }));
    } catch (e) { console.log('❌ [menus] mídia:', e.message); }
    try { await sock.sendMessage(chat, { text: texto, contextInfo }, { quoted: msg }); } catch (_) {}
}

// ============================================================
//  BOTÕES (lista para escolher o menu + canal)
//  Desligar: no config.js coloque  menuBotoes: false
// ============================================================
const OPCOES_LISTA = [
    { title: '📋 Menu Principal', description: 'Comandos principais do bot', id: 'menu_menu' },
    { title: '🎮 Brincadeiras', description: 'Diversão, jogos e RPG', id: 'menu_menubrincadeira' },
    { title: '⚠️ Menu ADM', description: 'Só para administradores', id: 'menu_menuadm' },
    { title: '👑 Menu Dono', description: 'Só para o dono do bot', id: 'menu_menudono' }
];

// Mensagem encaminhada do canal com UM botão que abre a lista de menus
async function enviarListaMenus(chat, sock, msg) {
    if (!generateWAMessageFromContent) throw new Error('baileys sem suporte a lista');

    const sender = msg.key.participant || msg.key.remoteJid;
    const numero = String(sender).split('@')[0].split(':')[0]; // tira :device se houver

    const b = dadosDoBot(); // ← faltava isso

    const corpo = `╭── ✦ 𝙹𝚄𝙵𝚄𝙵𝚄-ᶻᶻᶻ_𝚋𝚘𝚝 ✦ ──╮
│
│  👋 Olá, @${numero}!
│  ━━━━━━━━━━━━━━━━
│  📂 𝐿𝑖𝑠𝑡𝑎 𝑑𝑒 𝑚𝑒𝑛𝑢𝑠
│  ✨ 4 𝑴𝒆𝒏𝒖𝒔 𝒅𝒊𝒔𝒑𝒐𝒏𝒊𝒗𝒆𝒊𝒔
│
╰──────────────────╯`;

    const conteudo = generateWAMessageFromContent(chat, {
        viewOnceMessage: { message: {
            messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
            interactiveMessage: {
                header: { title: `✦ ${b.bot} ✦`, hasMediaAttachment: false },
                body: { text: corpo },
                footer: { text: `Prefixo: ${PREFIXO_ATUAL}` },
                contextInfo: { ...(await contextoCanal(sock)), mentionedJid: [sender] },
                nativeFlowMessage: { buttons: [{
                    name: 'single_select',
                    buttonParamsJson: JSON.stringify({ title: '📂 Ver menus', sections: [{ title: 'Escolha um menu', rows: OPCOES_LISTA }] })
                }] }
            }
        } }
    }, { userJid: sock.user?.id, quoted: msg });

    await sock.relayMessage(chat, conteudo.message, {
        messageId: conteudo.key.id,
        additionalNodes: [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }]
    });
}

async function enviarMenuApp(chave, chat, sock, msg) {
    const sender = msg.key.participant || msg.key.remoteJid;
    if (!(await podeAbrir(chave, { sock, chat, sender, msg }))) return;
    await enviarMenuDireto(sock, chat, msg, chave);
}

// Lê o id do botão/lista clicado (use no index.js se quiser)
function extrairIdBotao(msg) {
    const m = msg?.message || {};
    try {
        const nf = m.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
        if (nf) return JSON.parse(nf).id || '';
    } catch (_) {}
    return m.listResponseMessage?.singleSelectReply?.selectedRowId
        || m.buttonsResponseMessage?.selectedButtonId
        || m.templateButtonReplyMessage?.selectedId || '';
}

async function responderBotaoMenu(sock, chat, sender, msg, buttonId, ctx = {}) {
    const id = String(buttonId || extrairIdBotao(msg) || '');
    if (id.startsWith('menu_')) {
        const chave = id.slice(5);
        if (!MENUS.includes(chave)) return false;
        if (!(await podeAbrir(chave, { ...ctx, sock, chat, sender, msg }))) return true;
        await enviarMenuDireto(sock, chat, msg, chave);
        return true;
    }
    if (id.startsWith('fechar_')) {
        try { await sock.sendMessage(chat, { delete: msg.key }); } catch (_) {}
        return true;
    }
    return false;
}

async function podeAbrir(chave, ctx) {
    const { sock, chat, sender, msg, enviarResposta, verificarAdmin, isDono } = ctx;
    const responder = (t) => enviarResposta ? enviarResposta(chat, sock, t, msg) : sock.sendMessage(chat, { text: t }, { quoted: msg });
    const dono = await ehDono(sender, isDono);
    if (chave === 'menudono' && !dono) { await responder('🔒 SOMENTE O DONO pode abrir esse menu!'); return false; }
    if (chave === 'menuadm' && !dono) {
        const admin = await ehAdmin(sock, chat, sender, verificarAdmin);
        if (!admin) { await responder('🚫 Apenas administradores!'); return false; }
    }
    return true;
}

// ============================================================
//  COMANDOS DO DONO: trocar / resetar mídia e prefixo
// ============================================================
const EXT = { image: 'jpg', video: 'mp4', audio: 'ogg' };
const CAMPO = { image: 'imagem', video: 'video', audio: 'audio' };
const NOME = { image: 'Foto', video: 'Vídeo (GIF)', audio: 'Áudio' };

function trocarMidia(tipo, valor) {
    const campo = CAMPO[tipo];
    const antigos = [ESTADO[campo]];
    ESTADO[campo] = valor;
    if (tipo === 'image') { antigos.push(ESTADO.video); delete ESTADO.video; }
    if (tipo === 'video') { antigos.push(ESTADO.imagem); delete ESTADO.imagem; }
    salvarEstado();
    antigos.forEach(apagarArquivoMidia);
    _cache.clear();
    audioCache.clear();
    preAquecer().catch(() => {});
}

async function cmdSetMidia(tipo, sock, chat, sender, msg, enviarResposta, downloadMediaMessage, P, isDono) {
    if (!(await ehDono(sender, isDono))) return enviarResposta(chat, sock, '🔒 Apenas o dono do bot pode usar este comando!', msg);
    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const alvo = tipo === 'image' ? quoted?.imageMessage
        : tipo === 'video' ? (quoted?.videoMessage)
        : (quoted?.audioMessage || quoted?.videoMessage);
    if (!quoted || !alvo) {
        const dica = tipo === 'image' ? '🖼️ Responda uma FOTO com esse comando'
            : tipo === 'video' ? '📹 Responda um VÍDEO (até 20s) com esse comando'
            : '🎵 Responda um ÁUDIO com esse comando';
        return enviarResposta(chat, sock, dica, msg);
    }
    if (tipo === 'video' && alvo.seconds && alvo.seconds > 20) return enviarResposta(chat, sock, '⏱️ O vídeo do menu pode ter no máximo 20 segundos!', msg);

    await reagir(sock, chat, msg.key, '⏳');
    try {
        const logger = typeof P === 'function' ? P({ level: 'silent' }) : undefined;
        const buffer = await downloadMediaMessage({ message: quoted, key: msg.key }, 'buffer', {}, logger ? { logger } : {});
        if (!buffer || !buffer.length) throw new Error('não consegui baixar a mídia');
        if (tipo === 'video') await validarVideo(buffer);
        if (buffer.length > 16 * 1024 * 1024) throw new Error('arquivo muito grande (máx 16 MB)');
        const arquivo = `${CAMPO[tipo]}-${Date.now()}.${EXT[tipo]}`;
        fs.writeFileSync(path.join(PASTA, arquivo), buffer);
        trocarMidia(tipo, { arquivo });
        await enviarResposta(chat, sock, `✅ ${NOME[tipo]} do menu atualizado! Já vale para TODOS os menus.`, msg);
        await reagir(sock, chat, msg.key, '✅');
    } catch (e) {
        await enviarResposta(chat, sock, `❌ Erro: ${e.message}`, msg);
        await reagir(sock, chat, msg.key, '❌');
    }
}

async function cmdSetLink(tipo, sock, chat, sender, msg, enviarResposta, isDono, cmd) {
    if (!(await ehDono(sender, isDono))) return enviarResposta(chat, sock, '🔒 Apenas o dono do bot pode usar este comando!', msg);
    const link = linkValido(argumento(msg));
    if (!link) return enviarResposta(chat, sock, `ℹ️ Use: ${PREFIXO_ATUAL}${cmd} <link direto https://...>`, msg);
    await reagir(sock, chat, msg.key, '⏳');
    try {
        const buf = await baixar(link); // confere antes de alterar a mídia
        if (tipo === 'video') await validarVideo(buf);
        if (!buf.length) throw new Error('link vazio');
        const arquivo = `${CAMPO[tipo]}-${Date.now()}-${Math.random().toString(16).slice(2)}.${EXT[tipo]}`;
        fs.writeFileSync(path.join(PASTA, arquivo), buf);
        trocarMidia(tipo, { arquivo, url: link });
        await enviarResposta(chat, sock, `✅ ${NOME[tipo]} do menu trocado pelo link! Já vale no próximo menu.`, msg);
        await reagir(sock, chat, msg.key, '✅');
    } catch (e) {
        await enviarResposta(chat, sock, `❌ Esse link não funcionou: ${e.message}\nUse um link DIRETO do arquivo.`, msg);
        await reagir(sock, chat, msg.key, '❌');
    }
}

function resetar(campos) {
    const antigos = campos.map(c => ESTADO[c]);
    for (const c of campos) delete ESTADO[c];
    salvarEstado();
    antigos.forEach(apagarArquivoMidia);
    _cache.clear();
    audioCache.clear();
    preAquecer().catch(() => {});
}

async function cmdResetMenu(sock, chat, sender, msg, enviarResposta, isDono, campos = ['imagem', 'video', 'audio']) {
    if (!(await ehDono(sender, isDono))) return enviarResposta(chat, sock, '🔒 Apenas o dono do bot pode usar este comando!', msg);
    resetar(campos);
    const o = midiaOriginal();
    const oq = campos.length === 3 ? 'Foto, vídeo e áudio voltaram' : campos.includes('audio') ? 'O áudio voltou' : 'A foto/vídeo voltou';
    const tem = campos.some((c) => o[c]) ? 'ao ORIGINAL' : 'ao padrão (sem mídia original definida)';
    await enviarResposta(chat, sock, `🔄 ${oq} ${tem}!`, msg);
}

async function cmdPrefixo(cmd, sock, chat, sender, msg, enviarResposta, isDono) {
    if (!(await ehDono(sender, isDono))) return enviarResposta(chat, sock, '🔒 Apenas o dono do bot pode usar este comando!', msg);
    if (cmd.startsWith('reset')) {
        delete ESTADO.prefix; salvarEstado();
        const px = aplicarPrefixoNoBot(PREFIXO_DO_CONFIG);
        return enviarResposta(chat, sock, `🔄 Prefixo voltou ao do config.js: *${px}*\nEx: ${px}menu`, msg);
    }
    const valor = argumento(msg);
    if (!valor) return enviarResposta(chat, sock, `ℹ️ Use: ${PREFIXO_ATUAL}setprefix <novo prefixo>\nEx: ${PREFIXO_ATUAL}setprefix !\nPara voltar ao do config.js: ${PREFIXO_ATUAL}resetprefix`, msg);
    if (valor.length > 5 || /\s/.test(valor)) return enviarResposta(chat, sock, '❌ O prefixo deve ter até 5 caracteres e sem espaços.', msg);
    ESTADO.prefix = valor; salvarEstado();
    const px = aplicarPrefixoNoBot(valor);
    await enviarResposta(chat, sock, `✅ Prefixo alterado para *${px}*\nAgora o bot e os menus respondem só com ele. Ex: ${px}menu`, msg);
}

async function cmdStatusMenu(sock, chat, msg, enviarResposta) {
    const o = midiaOriginal();
    const d = (x) => !x ? '—' : x.arquivo ? 'trocada (arquivo no bot)' : 'trocada (link)';
    const txt = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ ⚙️ *STATUS DO MENU*
┣━━━━━━━━━━━━━━━━━━━━━
┃ Prefixo: *${PREFIXO_ATUAL}* (config: ${PREFIXO_DO_CONFIG})
┃ Foto: ${ESTADO.imagem ? d(ESTADO.imagem) : o.imagem ? 'original' : '—'}
┃ Vídeo: ${ESTADO.video ? d(ESTADO.video) : o.video ? 'original' : '—'}
┃ Áudio: ${ESTADO.audio ? d(ESTADO.audio) : o.audio ? 'original' : '—'}
╰━━━━━━━━━━━━━━━━━━━━━⬢`;
    await enviarResposta(chat, sock, txt, msg);
}

// ============================================================
//  ROTEADOR ÚNICO — chame no handler de mensagens:
//  const tratou = await tratarComandoMenu({ comando, chat, sock, msg, sender,
//        enviarResposta, verificarAdmin, isDono, downloadMediaMessage, P });
//  if (tratou) return;
// ============================================================
async function tratarComandoMenu(ctx) {
    const { comando, chat, sock, msg, sender, enviarResposta, verificarAdmin, isDono, downloadMediaMessage, P } = ctx;
    try {
        // clique em botão/lista
        const idBotao = extrairIdBotao(msg);
        if (idBotao && (idBotao.startsWith('menu_') || idBotao.startsWith('fechar_'))) return responderBotaoMenu(sock, chat, sender, msg, idBotao, ctx);

        let bruto = String(comando || '').trim();
        const original = textoDaMensagem(msg).trim().split(/\s+/)[0];
        if (original && /^[°!\/.#$%&*]/.test(original) && !original.startsWith(PREFIXO_ATUAL)) return false;
        if (PREFIXO_ATUAL && bruto.startsWith(PREFIXO_ATUAL)) bruto = bruto.slice(PREFIXO_ATUAL.length);
        const cmd = bruto.trim().split(/\s+/)[0].toLowerCase().replace(/^[°!\/.#$%&*]+/, '');

        if (['setprefix', 'setprefixo', 'resetprefix', 'resetprefixo'].includes(cmd)) { await cmdPrefixo(cmd, sock, chat, sender, msg, enviarResposta, isDono); return true; }

        // respondendo a mídia
        if (cmd === 'setmenuimage' || cmd === 'setmenufoto') { await cmdSetMidia('image', sock, chat, sender, msg, enviarResposta, downloadMediaMessage, P, isDono); return true; }
        if (cmd === 'setmenuview' || cmd === 'setmenuvideo' || cmd === 'setmenugif') { await cmdSetMidia('video', sock, chat, sender, msg, enviarResposta, downloadMediaMessage, P, isDono); return true; }
        if (cmd === 'setmenuaudio' || cmd === 'setmenuaudiodono') { await cmdSetMidia('audio', sock, chat, sender, msg, enviarResposta, downloadMediaMessage, P, isDono); return true; }

        // por link
        if (cmd === 'setfoto' && argumento(msg)) { await cmdSetLink('image', sock, chat, sender, msg, enviarResposta, isDono, cmd); return true; }
        if (cmd === 'setvideo') { await cmdSetLink('video', sock, chat, sender, msg, enviarResposta, isDono, cmd); return true; }
        if (cmd === 'setaudio') { await cmdSetLink('audio', sock, chat, sender, msg, enviarResposta, isDono, cmd); return true; }

        // resets (voltam ao ORIGINAL)
        if (cmd === 'resetmenu') { await cmdResetMenu(sock, chat, sender, msg, enviarResposta, isDono); return true; }
        if (cmd === 'delmidia' || cmd === 'resetmenuimage' || cmd === 'resetmenuvideo') { await cmdResetMenu(sock, chat, sender, msg, enviarResposta, isDono, ['imagem', 'video']); return true; }
        if (cmd === 'resetmenuaudio' || cmd === 'delaudio') { await cmdResetMenu(sock, chat, sender, msg, enviarResposta, isDono, ['audio']); return true; }
        if (cmd === 'statusmenu') { if (!(await ehDono(sender, isDono))) { await sock.sendMessage(chat, { text: '🔒 Apenas o dono!' }, { quoted: msg }); return true; } await cmdStatusMenu(sock, chat, msg, enviarResposta); return true; }

        // °menu / °menus → lista para escolher (se a lista falhar, manda o menu principal)
        if (cmd === 'menu' || cmd === 'menus') {
            if (CONFIG.menuBotoes !== false) {
                try { await enviarListaMenus(chat, sock, msg); return true; }
                catch (e) { console.log('⚠️ [menus] lista indisponível:', e.message); }
            }
            await enviarMenuDireto(sock, chat, msg, 'menu');
            return true;
        }
        if (!MENUS.includes(cmd)) return false;
        if (!(await podeAbrir(cmd, ctx))) return true;
        await enviarMenuDireto(sock, chat, msg, cmd);
        return true;
    } catch (e) {
        console.log('❌ [menus] erro:', e.message);
        try { await sock.sendMessage(chat, { text: '❌ Erro ao abrir o menu, tente de novo.' }, { quoted: msg }); } catch (_) {}
        return true;
    }
}

// Compatível com o index.js antigo (não precisa mais de site)
async function iniciarAvisosDoPainel() { preAquecer().catch(() => {}); }
// Chame preAquecer() na conexão do bot, sem consultas periódicas ao site.

const enviarMenu = (chat, sock, msg) => enviarListaMenus(chat, sock, msg).catch(() => enviarMenuApp('menu', chat, sock, msg));
const enviarMenus = (chat, sock, msg) => enviarListaMenus(chat, sock, msg).catch(() => enviarMenuApp('menu', chat, sock, msg));
const enviarMenuAdm = (chat, sock, msg) => enviarMenuApp('menuadm', chat, sock, msg);
const enviarMenuBrincadeira = (chat, sock, msg) => enviarMenuApp('menubrincadeira', chat, sock, msg);
const enviarMenuDono = (chat, sock, msg) => enviarMenuApp('menudono', chat, sock, msg);

module.exports = {
    tratarComandoMenu,
    responderBotaoMenu,
    extrairIdBotao,
    montarMenu,
    dadosDoBot,
    prefixoAtual,
    sincronizarPrefixo,
    preAquecer,
    iniciarAvisosDoPainel,
    enviarMenuApp,
    enviarMenu,
    enviarMenus,
    enviarMenuAdm,
    enviarMenuBrincadeira,
    enviarMenuDono,
    cmdSetMidia,
    cmdResetMenu,
    midiaAtual,
    contextoCanal,
    enviarListaMenus
};