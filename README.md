
￼
￼
￼


￼


    



￼

🐯 Jufufu Bot — WhatsApp Bot em Node.js

Automação • Moderação • Música • Figurinhas • RPG • Diversão
Última atualização: 23 de dezembro de 2026
Repositório · Canal oficial

O Jufufu Bot é um bot para WhatsApp desenvolvido em Node.js e JavaScript, com foco no gerenciamento e na diversão em grupos. O projeto reúne ferramentas de moderação, mídia, figurinhas, jogos, RPG, utilidades e muito mais.
Cada pessoa instala e executa sua própria cópia, conectando sua própria conta do WhatsApp. O Jufufu não é um servidor público: este repositório disponibiliza o código para instalação, personalização e uso.
Importante
O bot foi projetado para funcionar em grupos e não responde em conversas privadas (PV).
A leitura automática de mensagens vem ativada por padrão. Para alterar esse comportamento, é necessário modificar o código.
📚 Índice
Funcionalidades
Novidades da versão Turbo
Requisitos
Instalação no Termux
Configuração
Conectar o WhatsApp e iniciar
Comandos principais
Estrutura do projeto
Reiniciar o bot
Tecnologias utilizadas
Segurança
Solução de problemas
Canal oficial e links
Licença e créditos
✨ Funcionalidades
O Jufufu reúne diferentes categorias de comandos para tornar os grupos mais completos e interativos.
Categoria
Recursos
🎵 Mídia e entretenimento
Play, YouTube, imagem por IA, Pinterest, TTS e efeitos de áudio
🎨 Figurinhas
Criar, converter, packs, Sticker → GIF, Vídeo → GIF, Sticker → imagem, EmojiMix e figurinha com som
🛡️ Moderação
Anti-link, anti-mídia, anti-palavrão, blacklist, proteção ADM, anti-bot, visuúnica, Bot Off, anti-fake e anti-trava
🎭 Interações
Tapa, beijo, abraço, soco, casamento e ship
🎮 RPG
Trabalhar, minerar, favo de mel, cassino, jogo da velha e quiz
🎌 Anime e notícias
Informações de anime, notícias em carrossel, botões interativos e capa automática
🏆 Rankings e status
XP, níveis, ranking ativo e rankings temáticos
👑 Menus e configurações
Menu principal, menu ADM, menu Dono, boas-vindas e agendamentos
💤 Utilidades
AFK, perfil, BotInfo, revelar view-once, PDF, enquete, listar grupos, fixar mensagens e tema do grupo
￼ 

🚀 Novidades da versão Turbo
Recurso
Descrição
📢 Encaminhamento do canal
Mensagens do bot são enviadas como “Encaminhada do canal”.
💡 Sugestão de comandos
Ao digitar um comando incorreto, o bot sugere nomes parecidos. Exemplo: °stiker → °sticker.
⚡ Banco em lote
Os dados são salvos em intervalos de 3 segundos, reduzindo gravações a cada mensagem.
🛡️ Proteção anti-ban
Fila de envio, indicador de digitação, limite por minuto e proteção anti-spam.
📋 Menus atualizados
services/menus.js integrado ao bot.
🎨 Tema do grupo
Altera o papel de parede do grupo para os participantes (°settema).
📌 Fixar mensagens
Permite fixar mensagens por 24 horas, 7 dias ou 30 dias (°fixar).
🎬 Vídeo para GIF
Converte vídeos de até 35 segundos em GIF (°togif).
🕵️ Anti-Fake
Identifica e bane números que não são do Brasil (°antifake).
🧹 Anti-Trava
Remove mensagens invisíveis ou com comportamento problemático (°antitrava).
📋 Requisitos
Antes de instalar, confira os requisitos:
Android com Termux instalado.
Conexão com a internet.
Uma conta do WhatsApp para vincular ao bot.
Node.js, Git, FFmpeg e libwebp.
Espaço livre para dependências, arquivos e sessão.
Recomendação: instale o Termux pelo F-Droid. A versão antiga da Play Store está desatualizada e pode apresentar problemas.
￼ 

📱 Instalação no Termux
Siga os passos na ordem indicada.
1. Atualize o Termux
pkg update && pkg upgrade -y
2. Instale os requisitos
pkg install git nodejs ffmpeg libwebp -y
Pacote
Finalidade
git
Baixar o projeto
nodejs
Executar o bot
ffmpeg
Processar áudio, vídeo e figurinhas
libwebp
Criar e manipular figurinhas WebP (cwebp e webpmux)
3. Permita acesso ao armazenamento (opcional)
termux-setup-storage
Aceite a permissão exibida pelo Android.
4. Baixe o projeto
git clone https://github.com/elnataalves12-lang/BOT-JUFUFU-zzz.git
5. Entre na pasta
cd BOT-JUFUFU-zzz
6. Crie o arquivo .npmrc (obrigatório)
O projeto utiliza o fork xpro-bail do Baileys, que depende de pacotes hospedados no GitHub (libsignal). Para permitir a instalação dessas dependências, crie o arquivo .npmrc:
echo "allow-git=all" > .npmrc
echo "legacy-peer-deps=true" >> .npmrc
Atenção: o arquivo começa com ponto: .npmrc. Se o gerenciador de arquivos do celular não permitir criar arquivos ocultos, use os comandos acima diretamente no Termux.
7. Instale as dependências do projeto
npm install
8. Instale os pacotes auxiliares
npm install node-fetch@2 pdfkit
Esses pacotes são utilizados em requisições a APIs (YouTube, Pinterest, Anime etc.) e na geração de arquivos PDF.
￼ 

⚙️ Configuração
1. Abra o arquivo de configuração
nano config.js
2. Confira os campos principais
Campo
Descrição
prefix
Prefixo usado nos comandos. Exemplo: °.
botNome
Nome exibido pelo bot.
versao
Versão exibida no comando °bot.
canalLink
Link do canal do WhatsApp.
donos
Lista de números autorizados como dono.
jufufuAPI.apiKey
Chave de API usada por recursos como YouTube, Anime e TTS.
antiBan
Configurações opcionais de proteção anti-ban.
O próprio config.js contém comentários para orientar o preenchimento. Se não for utilizar algum serviço, deixe o campo correspondente vazio, quando aplicável.
Para salvar no Nano:
Pressione Ctrl + O.
Confirme com Enter.
Saia com Ctrl + X.
▶️ Conectar o WhatsApp e iniciar
1. Inicie o bot
Dentro da pasta do projeto, execute:
npm start
2. Informe seu número
Quando o terminal solicitar, digite o número com DDI e DDD, somente números:
Digite seu número (ex: 5599999999999):
O terminal exibirá um código de pareamento.
3. Vincule o dispositivo pelo WhatsApp
No celular:
Abra o WhatsApp.
Entre em Dispositivos vinculados pelo menu de três pontos.
Toque em Vincular um dispositivo.
Escolha Vincular com número de telefone.
Digite o código exibido no Termux.
4. Confirme a conexão
Quando a conexão for concluída, o terminal deverá exibir uma mensagem semelhante a:
╔═══════════════════════════════════╗
║  🐯 JUFUFU ACORDOU!               ║
║  Mestre, tô pronta pra missão!    ║
╚═══════════════════════════════════╝
Depois, envie °menu em um grupo no qual o bot esteja presente.
￼ 

🎮 Comandos principais
Os comandos abaixo são alguns dos principais recursos disponíveis. Alguns exigem que o bot seja administrador do grupo.
Comando
Função
°menu
Exibe o menu principal
°menuadm
Exibe o menu de administração
°menudono
Exibe o menu do dono
°sticker
Cria figurinha a partir de foto ou vídeo
°fsom
Cria figurinha com som
°togif
Converte vídeo em GIF (até 35 segundos)
°sticker2gif
Converte figurinha em GIF
°settema
Altera o papel de parede do grupo (ADM)
°fixar / °desfixar
Fixa ou desafixa mensagens (ADM)
°setfoto
Altera a foto do grupo (ADM)
°ban
Remove um membro do grupo (ADM)
°antifake
Configura a proteção contra números não brasileiros (ADM)
°antitrava
Ativa ou configura a proteção anti-trava (ADM)
°play
Pesquisa e baixa música do YouTube
°yt
Baixa vídeo do YouTube
°perfil
Exibe seu perfil
°afk
Marca o usuário como ausente
°casamento
Acessa o sistema de casamento
°rpg
Ativa ou desativa o RPG no grupo
°trabalhar
Trabalha no sistema RPG
°minerar
Minera no sistema RPG
📂 Estrutura do projeto
A estrutura abaixo apresenta os principais arquivos e módulos do bot:
BOT-JUFUFU-zzz/
├── index.js              # Arquivo principal do bot
├── bot.js                # Gerenciador da conexão com WhatsApp
├── config.js             # Configurações do bot
├── package.json          # Dependências e scripts
├── .npmrc                # Configuração de instalação do xpro-bail
├── database.json         # Banco de dados (criado automaticamente)
├── services/             # Módulos e comandos
│   ├── play.js
│   ├── youtube.js
│   ├── imageAI.js
│   ├── sticker.js
│   ├── stickerToGif.js
│   ├── videoToGif.js
│   ├── stickerSound.js
│   ├── welcome.js
│   ├── menus.js
│   ├── rpgSystem.js
│   ├── blacklist.js
│   ├── protecaoAdm.js
│   ├── antiMidiaNormal.js
│   ├── antiProtecao.js
│   ├── revelar.js
│   ├── mensagens.js
│   ├── emojimix.js
│   ├── pack.js
│   ├── pdf.js
│   ├── ping.js
│   ├── morie.js
│   ├── listarGrupos.js
│   ├── botOff.js
│   ├── dono.js
│   ├── pinMessage.js
│   ├── groupStatus.js
│   └── ... outros módulos
└── session/              # Sessão do WhatsApp (criada ao parear)
🔁 Reiniciar o bot
Para iniciar o bot novamente depois de fechar o Termux:
cd BOT-JUFUFU-zzz
npm start
A sessão fica armazenada na pasta session/. Assim, normalmente não é necessário parear novamente, desde que a sessão continue válida e você não tenha feito logout.
🛠️ Tecnologias utilizadas

     
Node.js · JavaScript · Git · WhatsApp · FFmpeg · GitHub

🔒 Segurança
Nunca publique ou compartilhe informações privadas da sua instalação.
Não compartilhe
Motivo
Tokens e chaves de API
Podem permitir uso não autorizado dos serviços.
Senhas e credenciais
Protegem suas contas e serviços.
Códigos de pareamento
Podem permitir vincular dispositivos à sua conta.
Pasta session/
Contém dados da sessão do WhatsApp.
Arquivo database.json
Pode conter dados dos grupos e usuários.
config.js
Pode conter chaves e informações privadas.
.npmrc
Verifique se não contém tokens ou credenciais.
Cada usuário deve executar sua própria instalação e conectar sua própria conta do WhatsApp. Não envie sua pasta de sessão para outras pessoas.
🆘 Solução de problemas
Problema
Possível solução
npm install falha com EALLOWGIT
Confira se o .npmrc foi criado na pasta do projeto e contém allow-git=all.
Cannot find module '@whiskeysockets/baileys'
Remova node_modules e package-lock.json, depois execute npm install novamente.
Bot não conecta (erro 405)
Verifique a conexão e, se necessário, refaça o pareamento. Apagar session/ encerra a sessão salva e exige novo pareamento.
FFmpeg não encontrado
Execute pkg install ffmpeg -y.
Figurinhas não são criadas
Execute pkg install libwebp -y.
Bot não responde aos comandos
Confira se está no grupo, se o prefixo está correto e se o bot tem as permissões necessárias.
°settema falha
Verifique se o bot é administrador do grupo.
Vídeo não converte para GIF
Confira se o vídeo respeita o limite indicado pelo comando (até 35 segundos).
📢 Canal oficial e links
Acompanhe as atualizações, avisos e novidades do Jufufu pelo canal oficial:





Link
Descrição
Repositório oficial
Código-fonte e arquivos do projeto
Canal do WhatsApp
Atualizações e comunicados
Termux no F-Droid
Download recomendado do Termux

📜 Licença e créditos
Este projeto é disponibilizado como open source para uso pessoal e educacional.
✅ Permitido: estudar, personalizar e modificar o código.
✅ Permitido: compartilhar o projeto mantendo os créditos.
❌ Não apresente o projeto como se fosse de sua autoria.
❌ Não remova os créditos dos autores.
Respeite também as licenças e os termos de uso das bibliotecas, APIs e serviços utilizados pelo projeto.
⭐ Apoie o projeto
Se o Jufufu Bot foi útil para você, considere deixar uma estrela no GitHub. Isso ajuda outras pessoas a encontrar o projeto e acompanha seu desenvolvimento.





🐯 JUFUFU BOT
Feito para a comunidade. ❤️
￼