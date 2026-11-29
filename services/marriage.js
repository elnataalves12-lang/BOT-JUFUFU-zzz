// ==================== SISTEMA DE CASAMENTO E SHIP ====================
// services/marriage.js
//
// 🔥 NOVIDADES:
//  - Prefixo dinâmico (CONFIG.prefix) nas mensagens
//  - °aceitar / °recusar funcionam RESPONDENDO à mensagem do pedido
//  - Pedido expira em 20 minutos (se não responder, precisa pedir de novo)
// ============================================================

const fs = require('fs');
const path = require('path');

// ==================== CONFIGURAÇÃO ====================
const TEMP_DIR = path.join(process.cwd(), 'temp');
if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });

const EXPIRA_MS = 20 * 60 * 1000; // 20 minutos

// ==================== AUXILIARES ====================
function getRandomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function formatarData(data) {
    return new Date(data).toLocaleDateString('pt-BR');
}

function getRandomShipEmoji() {
    const emojis = ['💕', '💖', '💗', '💝', '❤️', '🧡', '💛', '💚', '💙', '💜', '🩷', '🩵', '💞', '💓', '✨', '🌟', '🌈', '🔥', '💘', '🥰'];
    return emojis[Math.floor(Math.random() * emojis.length)];
}

function getRandomShipText() {
    const texts = [
        '🌹 Perfeitos um para o outro!', '💕 Combinação perfeita!',
        '💖 Feitos para ficar juntos!', '✨ O amor está no ar!',
        '🌟 Uma dupla imbatível!', '🌈 O destino os uniu!',
        '💘 Casal do ano!', '🥰 Que fofura!', '❤️ Verdadeiro amor!',
        '💞 Almas gêmeas!', '🔥 Química pura!', '💝 Romance verdadeiro!',
        '💗 Amizade que virou amor!', '🧡 Parceria perfeita!', '💚 Harmonia total!'
    ];
    return texts[Math.floor(Math.random() * texts.length)];
}

function prefixo(CONFIG) {
    return (CONFIG && (CONFIG.prefix || CONFIG.prefixo)) || '°';
}

// ==================== EXPIRAÇÃO DOS PEDIDOS ====================
// Remove pedidos com mais de 20 min automaticamente
function limparPedidosExpirados(db) {
    if (!db.proposals) return;
    const agora = Date.now();
    let removeu = false;
    for (const key of Object.keys(db.proposals)) {
        const p = db.proposals[key];
        const ts = p?.date ? new Date(p.date).getTime() : 0;
        if (!ts || (agora - ts) > EXPIRA_MS) {
            delete db.proposals[key];
            removeu = true;
        }
    }
    return removeu;
}

function pedidoExpirado(p) {
    if (!p?.date) return true;
    return (Date.now() - new Date(p.date).getTime()) > EXPIRA_MS;
}

// ==================== INICIALIZAR DADOS ====================
function initMarriage(db) {
    if (!db.marriage) db.marriage = {};
    if (!db.shipping) db.shipping = {};
    if (!db.proposals) db.proposals = {};
}

function getMarriage(db, userId) {
    initMarriage(db);
    if (!db.marriage[userId]) {
        db.marriage[userId] = {
            spouse: null, marriedAt: null, lovePoints: 0,
            status: 'solteiro', anniversary: null, gifts: [], messages: []
        };
    }
    return db.marriage[userId];
}

function getShipping(db, userId1, userId2) {
    initMarriage(db);
    const key = [userId1, userId2].sort().join('_');
    if (!db.shipping[key]) {
        db.shipping[key] = {
            user1: userId1, user2: userId2,
            compatibility: getRandomInt(0, 100), shipCount: 0,
            firstShip: new Date().toISOString(),
            lastShip: new Date().toISOString(),
            emoji: getRandomShipEmoji()
        };
    }
    return db.shipping[key];
}

function salvarDB(db, DB_PATH) {
    try { fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2)); }
    catch (e) { console.error('❌ Erro ao salvar DB:', e.message); }
}

function gerarBarra(valor) {
    const tamanho = 15;
    const preenchido = Math.floor((valor / 100) * tamanho);
    let barra = '';
    for (let i = 0; i < tamanho; i++) barra += i < preenchido ? '▰' : '▱';
    return barra;
}

// Extrai o "participant" da mensagem citada (quem enviou a msg que foi respondida)
function getQuotedParticipant(msg) {
    return msg.message?.extendedTextMessage?.contextInfo?.participant || null;
}

// Pega o texto da mensagem citada
function getQuotedText(msg) {
    return msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation
        || msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.extendedTextMessage?.text
        || '';
}

// ==================== COMANDO °SHIP ====================
async function cmdShip(sock, chat, sender, msg, args, db, DB_PATH, enviarResposta, reagir, CONFIG) {
    initMarriage(db);
    const P = prefixo(CONFIG);

    const mentionedJid = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const participantes = mentionedJid.filter(id => id !== sender);

    // SHIP ALEATÓRIO
    if (participantes.length === 0) {
        try {
            const metadata = await sock.groupMetadata(chat);
            const membros = metadata.participants.map(p => p.id)
                .filter(id => id !== sender && id !== sock.user.id);

            if (membros.length < 2) {
                await enviarResposta(chat, sock, '👥 Precisa de pelo menos 2 pessoas no grupo para ship aleatório!', msg);
                return;
            }

            const shuffled = membros.sort(() => Math.random() - 0.5);
            const user1 = shuffled[0];
            const user2 = shuffled[1];

            const ship = getShipping(db, user1, user2);
            ship.shipCount++;
            ship.lastShip = new Date().toISOString();
            ship.compatibility = getRandomInt(0, 100);
            ship.emoji = getRandomShipEmoji();
            salvarDB(db, DB_PATH);

            const nome1 = user1.split('@')[0];
            const nome2 = user2.split('@')[0];
            const texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 💕 **SHIP ALEATÓRIO**
╰━━━━━━━━━━━━━━━━━━━━━⬢

${ship.emoji} @${nome1} ❤️ @${nome2}

┃ 📊 Compatibilidade: ${ship.compatibility}%
┃ ${gerarBarra(ship.compatibility)}
┃ 📝 ${getRandomShipText()}
┃ 🔄 Ships totais: ${ship.shipCount}

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

            await sock.sendMessage(chat, { text: texto, mentions: [user1, user2] }, { quoted: msg });
            await reagir(sock, chat, msg.key.id, '💕');
        } catch (error) {
            console.error('❌ Erro no ship aleatório:', error);
            await enviarResposta(chat, sock, '❌ Erro ao fazer ship aleatório!', msg);
        }
        return;
    }

    // SHIP COM 1 PESSOA
    if (participantes.length === 1) {
        const user1 = sender;
        const user2 = participantes[0];

        if (user1 === user2) {
            await enviarResposta(chat, sock, '❌ Você não pode shipar com você mesmo!', msg);
            return;
        }

        const ship = getShipping(db, user1, user2);
        ship.shipCount++;
        ship.lastShip = new Date().toISOString();
        ship.compatibility = getRandomInt(0, 100);
        ship.emoji = getRandomShipEmoji();
        salvarDB(db, DB_PATH);

        const nome1 = user1.split('@')[0];
        const nome2 = user2.split('@')[0];
        const texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 💕 **SHIP**
╰━━━━━━━━━━━━━━━━━━━━━⬢

${ship.emoji} @${nome1} ❤️ @${nome2}

┃ 📊 Compatibilidade: ${ship.compatibility}%
┃ ${gerarBarra(ship.compatibility)}
┃ 📝 ${getRandomShipText()}
┃ 🔄 Ships totais: ${ship.shipCount}

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

        await sock.sendMessage(chat, { text: texto, mentions: [user1, user2] }, { quoted: msg });
        await reagir(sock, chat, msg.key.id, '💕');
        return;
    }

    // SHIP COM 2+ PESSOAS (usa as 2 primeiras)
    const user1 = participantes[0];
    const user2 = participantes[1];
    const ship = getShipping(db, user1, user2);
    ship.shipCount++;
    ship.lastShip = new Date().toISOString();
    ship.compatibility = getRandomInt(0, 100);
    ship.emoji = getRandomShipEmoji();
    salvarDB(db, DB_PATH);

    const nome1 = user1.split('@')[0];
    const nome2 = user2.split('@')[0];
    const texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 💕 **SHIP**
╰━━━━━━━━━━━━━━━━━━━━━⬢

${ship.emoji} @${nome1} ❤️ @${nome2}

┃ 📊 Compatibilidade: ${ship.compatibility}%
┃ ${gerarBarra(ship.compatibility)}
┃ 📝 ${getRandomShipText()}
┃ 🔄 Ships totais: ${ship.shipCount}

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

    await sock.sendMessage(chat, { text: texto, mentions: [user1, user2] }, { quoted: msg });
    await reagir(sock, chat, msg.key.id, '💕');
}

// ==================== COMANDO °SHIPTOP ====================
async function cmdShipTop(sock, chat, msg, db, enviarResposta, CONFIG) {
    initMarriage(db);

    const ships = Object.entries(db.shipping || {})
        .map(([key, data]) => ({
            key, user1: data.user1, user2: data.user2,
            compatibility: data.compatibility || 0,
            shipCount: data.shipCount || 0,
            emoji: data.emoji || '💕'
        }))
        .sort((a, b) => b.compatibility - a.compatibility)
        .slice(0, 10);

    if (ships.length === 0) {
        await enviarResposta(chat, sock, `📊 Nenhum ship registrado ainda! Use ${prefixo(CONFIG)}ship @user @user`, msg);
        return;
    }

    let texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 🏆 **TOP SHIPS**
╰━━━━━━━━━━━━━━━━━━━━━⬢\n`;

    ships.forEach((ship, index) => {
        const medalha = index === 0 ? '👑' : index === 1 ? '🥇' : index === 2 ? '🥈' : index === 3 ? '🥉' : `${index+1}°`;
        const nome1 = ship.user1.split('@')[0];
        const nome2 = ship.user2.split('@')[0];
        texto += `\n┃ ${medalha} ${ship.emoji} @${nome1} ❤️ @${nome2}
┃    Compatibilidade: ${ship.compatibility}%
┃    ${gerarBarra(ship.compatibility)}
┃    Ships: ${ship.shipCount}\n`;
    });

    texto += `\n╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

    const mentions = ships.flatMap(s => [s.user1, s.user2]);
    await sock.sendMessage(chat, { text: texto, mentions }, { quoted: msg });
}

// ==================== BUSCAR PEDIDO PENDENTE PARA A PESSOA ====================
// Procura QUALQUER pedido pending direcionado a "sender" e não expirado.
// Se achar mais de um, pega o mais recente.
function acharPedidoPendente(db, sender) {
    initMarriage(db);
    const agora = Date.now();
    let melhor = null;

    for (const [key, p] of Object.entries(db.proposals || {})) {
        if (!p || p.to !== sender) continue;
        if (p.status !== 'pending') continue;
        if (pedidoExpirado(p)) { delete db.proposals[key]; continue; }
        const ts = new Date(p.date).getTime();
        if (!melhor || ts > melhor.ts) melhor = { key, proposal: p, ts };
    }

    return melhor; // { key, proposal, ts } ou null
}

// ==================== COMANDO °PEDIR ====================
async function cmdPedir(sock, chat, sender, msg, args, db, DB_PATH, enviarResposta, reagir, CONFIG) {
    initMarriage(db);
    limparPedidosExpirados(db);
    const P = prefixo(CONFIG);

    // 1) Tenta por MENÇÃO
    const mentionedJid = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    let alvo = mentionedJid[0] || null;

    // 2) Se não tem menção, tenta por RESPOSTA (quem enviou a msg citada)
    if (!alvo) {
        const quotedParticipant = msg.message?.extendedTextMessage?.contextInfo?.participant;
        if (quotedParticipant && quotedParticipant !== sender) alvo = quotedParticipant;
    }

    if (!alvo) {
        await enviarResposta(chat, sock,
            `📌 Marque a pessoa ou responda uma mensagem dela:\n` +
            `   ${P}pedir @usuario  ou  (responder) ${P}pedir`,
            msg
        );
        return;
    }

    if (alvo === sender) {
        await enviarResposta(chat, sock, '❌ Você não pode pedir você mesmo em casamento!', msg);
        return;
    }

    const userMarriage = getMarriage(db, sender);
    if (userMarriage.status === 'casado') {
        await enviarResposta(chat, sock, `❌ Você já é casado! Use ${P}divorciar para se separar.`, msg);
        return;
    }

    const targetMarriage = getMarriage(db, alvo);
    if (targetMarriage.status === 'casado') {
        await enviarResposta(chat, sock, `❌ @${alvo.split('@')[0]} já é casado(a)!`, msg, [alvo]);
        return;
    }

    // Já pediu? (ainda pendente e não expirado)
    const userKey = `proposal_${sender}_${alvo}`;
    if (db.proposals[userKey] && !pedidoExpirado(db.proposals[userKey])) {
        await enviarResposta(chat, sock, '⏳ Você já fez um pedido para essa pessoa! Aguarde ela responder.', msg);
        return;
    }

    // A pessoa já te pediu? (pendente e não expirado)
    const targetKey = `proposal_${alvo}_${sender}`;
    if (db.proposals[targetKey] && !pedidoExpirado(db.proposals[targetKey])) {
        await enviarResposta(chat, sock,
            `💕 @${alvo.split('@')[0]} já te pediu em casamento!\n` +
            `👉 Basta mandar *${P}aceitar* ou *${P}recusar*`,
            msg, [alvo]
        );
        return;
    }

    // Cria o pedido
    db.proposals[userKey] = {
        from: sender, to: alvo,
        date: new Date().toISOString(),
        status: 'pending',
        expiresAt: Date.now() + EXPIRA_MS
    };
    salvarDB(db, DB_PATH);

    const nome1 = sender.split('@')[0];
    const nome2 = alvo.split('@')[0];
    const emojis = ['💍', '💒', '💕', '💖', '💗', '💝', '✨', '🌟', '🌈', '💞', '💘', '🥰'];
    const emoji = emojis[Math.floor(Math.random() * emojis.length)];

    const texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 💍 **PEDIDO DE CASAMENTO**
╰━━━━━━━━━━━━━━━━━━━━━⬢

${emoji} @${nome1} pediu @${nome2} em casamento!

┃ 📝 **Como responder:**
┃ @${nome2}, basta mandar:
┃   *${P}aceitar*   ou   *${P}recusar*
┃ (sem precisar marcar ninguém)
┃
┃ ⏰ Expira em: 20 minutos
┃ 📅 ${formatarData(new Date())}

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

    await sock.sendMessage(chat, { text: texto, mentions: [sender, alvo] }, { quoted: msg });
    await reagir(sock, chat, msg.key.id, '💌');
}

// ==================== COMANDO °ACEITAR ====================
async function cmdAceitar(sock, chat, sender, msg, args, db, DB_PATH, enviarResposta, reagir, CONFIG) {
    initMarriage(db);
    limparPedidosExpirados(db);
    const P = prefixo(CONFIG);

    // Procura QUALQUER pedido pendente para essa pessoa
    const achado = acharPedidoPendente(db, sender);

    if (!achado) {
        await enviarResposta(chat, sock,
            `📭 Você não tem nenhum pedido de casamento pendente!\n` +
            `(se já passou de 20 minutos, o pedido expirou — peça para a pessoa pedir de novo)`,
            msg
        );
        return;
    }

    const proposal = achado.proposal;
    const from = proposal.from;
    const to = proposal.to;

    const fromMarriage = getMarriage(db, from);
    if (fromMarriage.status === 'casado') {
        await enviarResposta(chat, sock, `❌ @${from.split('@')[0]} já se casou com outra pessoa!`, msg, [from]);
        delete db.proposals[achado.key];
        salvarDB(db, DB_PATH);
        return;
    }

    const toMarriage = getMarriage(db, to);
    if (toMarriage.status === 'casado') {
        await enviarResposta(chat, sock, '❌ Você já é casado(a)!', msg);
        delete db.proposals[achado.key];
        salvarDB(db, DB_PATH);
        return;
    }

    proposal.status = 'accepted';

    fromMarriage.status = 'casado';
    fromMarriage.spouse = to;
    fromMarriage.marriedAt = new Date().toISOString();
    fromMarriage.anniversary = new Date().toISOString();
    fromMarriage.lovePoints = 50;

    toMarriage.status = 'casado';
    toMarriage.spouse = from;
    toMarriage.marriedAt = new Date().toISOString();
    toMarriage.anniversary = new Date().toISOString();
    toMarriage.lovePoints = 50;

    delete db.proposals[achado.key];
    salvarDB(db, DB_PATH);

    const emojis = ['💍', '💒', '🎉', '🥂', '💕', '💖', '💗', '💝', '✨', '🌟', '🌈', '🎊', '🎇', '💞', '💘'];
    const emoji = emojis[Math.floor(Math.random() * emojis.length)];

    const texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 💍 **CASAMENTO REALIZADO!**
╰━━━━━━━━━━━━━━━━━━━━━⬢

${emoji} @${from.split('@')[0]} 💕 @${to.split('@')[0]}

┃ 🎉 PARABÉNS! Vocês estão casados!
┃ 💒 Que sejam muito felizes!
┃ 📅 Data: ${formatarData(new Date())}
┃ 💝 Amor: 50 pontos

┃ 📌 Comandos:
┃ ${P}amor @${to.split('@')[0]} - Ver amor
┃ ${P}divorciar - Se separar

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

    await sock.sendMessage(chat, { text: texto, mentions: [from, to] }, { quoted: msg });
    await reagir(sock, chat, msg.key.id, '💍');
}

// ==================== COMANDO °RECUSAR ====================
async function cmdRecusar(sock, chat, sender, msg, args, db, DB_PATH, enviarResposta, reagir, CONFIG) {
    initMarriage(db);
    limparPedidosExpirados(db);
    const P = prefixo(CONFIG);

    // Procura QUALQUER pedido pendente para essa pessoa
    const achado = acharPedidoPendente(db, sender);

    if (!achado) {
        await enviarResposta(chat, sock,
            `📭 Você não tem nenhum pedido de casamento pendente!\n` +
            `(se já passou de 20 minutos, o pedido expirou — peça para a pessoa pedir de novo)`,
            msg
        );
        return;
    }

    const proposal = achado.proposal;
    const from = proposal.from;

    proposal.status = 'rejected';
    delete db.proposals[achado.key];
    salvarDB(db, DB_PATH);

    const emojis = ['💔', '😢', '😭', '💀', '😿', '🥀', '💧', '😞', '💫'];
    const emoji = emojis[Math.floor(Math.random() * emojis.length)];

    const texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 💔 **PEDIDO RECUSADO**
╰━━━━━━━━━━━━━━━━━━━━━⬢

${emoji} @${sender.split('@')[0]} recusou o pedido de @${from.split('@')[0]}

┃ 📝 "Não é você, sou eu..."
┃ 💔 Coração partido!

┃ 📅 ${formatarData(new Date())}

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

    await sock.sendMessage(chat, { text: texto, mentions: [from, sender] }, { quoted: msg });
    await reagir(sock, chat, msg.key.id, '💔');
}

// ==================== COMANDO °PEDIDOS ====================
async function cmdPedidos(sock, chat, sender, msg, db, enviarResposta, CONFIG) {
    initMarriage(db);
    limparPedidosExpirados(db);
    const P = prefixo(CONFIG);

    const pedidos = Object.entries(db.proposals || {})
        .filter(([key, data]) => data.to === sender && data.status === 'pending' && !pedidoExpirado(data))
        .map(([key, data]) => ({ from: data.from, date: data.date }));

    if (pedidos.length === 0) {
        await enviarResposta(chat, sock, '📭 Você não tem pedidos de casamento pendentes!', msg);
        return;
    }

    let texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 💌 **PEDIDOS DE CASAMENTO**
╰━━━━━━━━━━━━━━━━━━━━━⬢\n`;

    pedidos.forEach((pedido, index) => {
        const nome = pedido.from.split('@')[0];
        const data = formatarData(pedido.date);
        texto += `\n┃ ${index+1}° @${nome}
┃    📅 ${data}
┃    ↪️ Responda a mensagem dele com
┃    *${P}aceitar* ou *${P}recusar*\n`;
    });

    texto += `\n╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

    const mentions = pedidos.map(p => p.from);
    await sock.sendMessage(chat, { text: texto, mentions }, { quoted: msg });
}

// ==================== COMANDO °CASADOS ====================
async function cmdCasados(sock, chat, msg, db, enviarResposta, CONFIG) {
    initMarriage(db);

    const casados = Object.entries(db.marriage || {})
        .filter(([id, data]) => data.status === 'casado')
        .map(([id, data]) => ({ user: id, spouse: data.spouse, marriedAt: data.marriedAt, lovePoints: data.lovePoints || 0 }));

    if (casados.length === 0) {
        await enviarResposta(chat, sock, `📊 Nenhum casal ainda! Use ${prefixo(CONFIG)}pedir @user para começar.`, msg);
        return;
    }

    let texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 💑 **CASAIS DO GRUPO**
╰━━━━━━━━━━━━━━━━━━━━━⬢\n`;

    casados.forEach((casal, index) => {
        const nome1 = casal.user.split('@')[0];
        const nome2 = casal.spouse.split('@')[0];
        const data = casal.marriedAt ? formatarData(casal.marriedAt) : 'N/A';
        const coracoes = casal.lovePoints > 0 ? '❤️'.repeat(Math.min(5, Math.floor(casal.lovePoints / 20))) : '💔';
        texto += `\n┃ ${index+1}° @${nome1} 💕 @${nome2}
┃    💍 Desde: ${data}
┃    💝 ${coracoes} (${casal.lovePoints} pts)\n`;
    });

    texto += `\n╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

    const mentions = casados.flatMap(c => [c.user, c.spouse]);
    await sock.sendMessage(chat, { text: texto, mentions }, { quoted: msg });
}

// ==================== COMANDO °DIVORCIAR ====================
async function cmdDivorciar(sock, chat, sender, msg, args, db, DB_PATH, enviarResposta, reagir, CONFIG) {
    initMarriage(db);
    const P = prefixo(CONFIG);

    const userMarriage = getMarriage(db, sender);
    if (userMarriage.status !== 'casado') {
        await enviarResposta(chat, sock, `❌ Você não é casado! Use ${P}pedir @user para se casar.`, msg);
        return;
    }

    const spouse = userMarriage.spouse;
    const spouseMarriage = getMarriage(db, spouse);

    if (args[0]?.toLowerCase() === 'confirmar') {
        userMarriage.status = 'solteiro';
        userMarriage.spouse = null;
        userMarriage.lovePoints = 0;
        spouseMarriage.status = 'solteiro';
        spouseMarriage.spouse = null;
        spouseMarriage.lovePoints = 0;
        salvarDB(db, DB_PATH);

        const texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 💔 **DIVÓRCIO CONFIRMADO**
╰━━━━━━━━━━━━━━━━━━━━━⬢

💔 @${sender.split('@')[0]} e @${spouse.split('@')[0]} se divorciaram!

┃ 📅 Data: ${formatarData(new Date())}
┃ 😢 Fim de uma história...

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

        await sock.sendMessage(chat, { text: texto, mentions: [sender, spouse] }, { quoted: msg });
        await reagir(sock, chat, msg.key.id, '💔');
        return;
    }

    const textoConfirm = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ ⚠️ **CONFIRMAR DIVÓRCIO**
╰━━━━━━━━━━━━━━━━━━━━━⬢

😢 @${sender.split('@')[0]} quer se divorciar de @${spouse.split('@')[0]}!

┃ ⚠️ Confirme: ${P}divorciar confirmar

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

    await sock.sendMessage(chat, { text: textoConfirm, mentions: [sender, spouse] }, { quoted: msg });
    await reagir(sock, chat, msg.key.id, '⚠️');
}

// ==================== COMANDO °AMOR ====================
async function cmdAmor(sock, chat, sender, msg, args, db, enviarResposta, CONFIG) {
    initMarriage(db);

    const mentionedJid = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const alvo = mentionedJid[0] || sender;

    const marriage = getMarriage(db, alvo);

    if (marriage.status !== 'casado') {
        await enviarResposta(chat, sock, `💔 @${alvo.split('@')[0]} está solteiro(a)!`, msg, [alvo]);
        return;
    }

    const spouse = marriage.spouse;
    const nome1 = alvo.split('@')[0];
    const nome2 = spouse.split('@')[0];
    const data = marriage.marriedAt ? formatarData(marriage.marriedAt) : 'N/A';
    const amor = marriage.lovePoints || 0;
    const coracoes = '❤️'.repeat(Math.min(5, Math.floor(amor / 20) + 1));

    const texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 💕 **NÍVEL DE AMOR**
╰━━━━━━━━━━━━━━━━━━━━━⬢

💑 @${nome1} 💕 @${nome2}

┃ 💍 Casados desde: ${data}
┃ 💝 Amor: ${amor} pontos
┃ ${coracoes}
┃ 📅 ${formatarData(new Date())}

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

    await sock.sendMessage(chat, { text: texto, mentions: [alvo, spouse] }, { quoted: msg });
}

// ==================== COMANDO °PRESENTEAR ====================
async function cmdPresentear(sock, chat, sender, msg, args, db, DB_PATH, enviarResposta, reagir, CONFIG) {
    initMarriage(db);
    const P = prefixo(CONFIG);

    const mentionedJid = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const alvo = mentionedJid[0];

    if (!alvo) {
        await enviarResposta(chat, sock, `📌 Marque a pessoa: ${P}presentear @usuario`, msg);
        return;
    }

    const marriage = getMarriage(db, sender);
    if (marriage.status !== 'casado' || marriage.spouse !== alvo) {
        await enviarResposta(chat, sock, '❌ Você só pode presentear seu cônjuge!', msg);
        return;
    }

    const spouseMarriage = getMarriage(db, alvo);
    const pontos = getRandomInt(5, 20);
    marriage.lovePoints += pontos;
    spouseMarriage.lovePoints += pontos;

    if (!marriage.gifts) marriage.gifts = [];
    marriage.gifts.push({ from: sender, to: alvo, points: pontos, date: new Date().toISOString() });
    salvarDB(db, DB_PATH);

    const nome1 = sender.split('@')[0];
    const nome2 = alvo.split('@')[0];
    const emojis = ['🎁', '💝', '🌹', '🍫', '💐', '🧸', '🎀', '💎', '✨', '🌟'];

    const texto = `╭━━━━━━━━━━━━━━━━━━━━━⬢
┃ 🎁 **PRESENTE ESPECIAL**
╰━━━━━━━━━━━━━━━━━━━━━⬢

${emojis[Math.floor(Math.random() * emojis.length)]} @${nome1} deu um presente para @${nome2}!

┃ 💝 +${pontos} pontos de amor!
┃ 💕 Amor total: ${marriage.lovePoints} pts

╰━━━━━━━━━━━━━━━━━━━━━⬢
『 ${CONFIG.botNome || 'JUFUFU Bot'} 』`;

    await sock.sendMessage(chat, { text: texto, mentions: [sender, alvo] }, { quoted: msg });
    await reagir(sock, chat, msg.key.id, '🎁');
}

// ==================== EXPORTAR ====================
module.exports = {
    cmdShip, cmdShipTop, cmdPedir, cmdAceitar, cmdRecusar,
    cmdPedidos, cmdCasados, cmdDivorciar, cmdAmor, cmdPresentear,
    getMarriage, getShipping, initMarriage,
    limparPedidosExpirados, pedidoExpirado,
    EXPIRA_MS
};