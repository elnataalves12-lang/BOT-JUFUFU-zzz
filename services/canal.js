// ================================================================
//  JUFUFU BOT • CANAL (services/canal.js)
//  Único lugar que lê o canal do config.js → canal.link
//  ✔ Valida o link na inicialização (avisa se for placeholder/inválido)
//  ✔ Só consulta o WhatsApp se o link for válido (sem "Bad Request")
//  ✔ Uma consulta só, com cache — e no máximo 1 aviso no console 
// ================================================================
const CONFIG = require('../config.js');

const PLACEHOLDERS = /SEU_CANAL|SEU_LINK|COLE_AQUI|XXXX|EXEMPLO|LINK_AQUI/i;

function dadosCanal() {
    const c = CONFIG.canal || {};
    return {
        link: String(c.link || CONFIG.canalLink || '').trim(),
        jid: String(c.jid || '').trim(),
        nome: c.nome || CONFIG.botNome || 'JUFUFU Bot',
        encaminhar: c.encaminhar !== false
    };
}

// Retorna { ok, code, motivo }
function validarLinkCanal(link = dadosCanal().link) {
    const s = String(link || '').trim();
    if (!s) return { ok: false, motivo: 'o link do canal está vazio' };
    if (PLACEHOLDERS.test(s)) return { ok: false, motivo: 'o link do canal ainda é o exemplo (SEU_CANAL_AQUI)' };
    const m = s.match(/^https?:\/\/(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9]{20,32})\/?(?:[?#].*)?$/i);
    if (!m) return { ok: false, motivo: 'o link não é de um canal do WhatsApp (formato: https://whatsapp.com/channel/XXXXXXXX)' };
    return { ok: true, code: m[1] };
}
function jidValido(jid) { return /^\d{10,25}@newsletter$/.test(String(jid || '')); }

// ← UMA única declaração (a antiga foi removida)
let _jid = null, _nomeCanal = null, _buscando = null, _falhou = false, _avisou = false;

async function pegarJidCanal(sock) {
    if (_jid) return _jid;
    const c = dadosCanal();
    if (jidValido(c.jid)) return (_jid = c.jid);
    if (_falhou || !sock?.newsletterMetadata) return null;
    const v = validarLinkCanal(c.link);
    if (!v.ok) { _falhou = true; return null; }
    if (_buscando) return _buscando;
    _buscando = Promise.race([
        sock.newsletterMetadata('invite', v.code),
        new Promise((_, rej) => setTimeout(() => rej(new Error('tempo esgotado')), 8000))
    ]).then(m => {
    _jid = m?.id || null;
    _nomeCanal = m?.name?.text || m?.thread_metadata?.name?.text || null;
    return _jid;
})
      .catch(e => {
          _falhou = true;
          if (!_avisou) {
              _avisou = true;
              console.warn(`⚠️ Canal: não consegui identificar o canal (${e.message}). As mensagens saem sem "Encaminhada".\n   👉 Confira o link em config.js → canal.link ou preencha canal.jid ("1203...@newsletter").`);
          }
          return null;
      })
      .finally(() => { _buscando = null; });
    return _buscando;
}

function montarContextoEncaminhamento(canalJid, nome) {
    const c = dadosCanal();
    if (!canalJid || !c.encaminhar) return {};
    return {
        isForwarded: true,
        forwardingScore: 1,
        forwardedNewsletterMessageInfo: {
            newsletterJid: canalJid,
            newsletterName: _nomeCanal || nome || c.nome,
            serverMessageId: -1
        }
    };
}

async function contextoCanal(sock) { return montarContextoEncaminhamento(await pegarJidCanal(sock)); }

// Chamado ao ligar o bot: valida e avisa o dono
async function verificarCanalNaInicializacao(sock) {
    const c = dadosCanal();
    if (!c.encaminhar) return console.log('ℹ️ Canal: encaminhamento desligado (config.js → canal.encaminhar).');
    if (jidValido(c.jid)) return console.log(`✅ Canal: usando o JID do config.js (${c.jid}).`);
    const v = validarLinkCanal(c.link);
    let problema = v.ok ? null : v.motivo;
    if (!problema) {
        const jid = await pegarJidCanal(sock);
        if (jid) return console.log(`✅ Canal válido: ${jid}`);
        problema = 'o WhatsApp não encontrou esse canal (link errado ou canal apagado)';
    }
    const aviso =
`╭━━━━━━━━━━━━━━━━━━━━━━━━━━━⬢
┃ ⚠️ *AVISO DO CANAL*
┣━━━━━━━━━━━━━━━━━━━━━━━━━━━
┃ Problema: ${problema}.
┃ As mensagens vão sair SEM o
┃ "Encaminhada do canal".
┃
┃ 👉 Abra o *config.js* e coloque
┃ o link real em *canal.link*
┃ Ex: https://whatsapp.com/channel/0029Va...
╰━━━━━━━━━━━━━━━━━━━━━━━━━━━⬢`;
    console.warn('\n' + aviso.replace(/\*/g, '') + '\n');
    const dono = String((CONFIG.donos || [])[0] || '').replace(/\D/g, '');
    if (dono && !/^5599999999999$/.test(dono) && sock?.sendMessage) {
        try { await sock.sendMessage(`${dono}@s.whatsapp.net`, { text: aviso }); } catch (_) {}
    }
}

module.exports = { pegarJidCanal, montarContextoEncaminhamento, contextoCanal, validarLinkCanal, dadosCanal, verificarCanalNaInicializacao };
