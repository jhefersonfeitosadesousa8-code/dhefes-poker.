# Dhefes Poker — MVP multiplayer

Este projeto é um ponto de partida executável para mesas multiplayer de Texas Hold'em **com fichas sem valor monetário**.

## O que já existe
- Cadastro e login com hash de senha (bcrypt).
- Sessões JWT com expiração.
- SQLite para contas e saldo demonstrativo.
- Salas multiplayer de até 6 pessoas via Socket.IO.
- Baralho criado e embaralhado no servidor com `crypto.randomInt` (Fisher–Yates).
- Cartas privadas enviadas somente ao respectivo jogador.
- Cartas comunitárias reveladas pelo servidor.
- Limitação de requisições na API e cabeçalhos de segurança.

## Limitações importantes desta versão
- Ainda não é um jogo completo: não há rodadas de apostas, blinds completos, avaliação final das mãos, divisão de pote ou reconexão resiliente.
- Salas ficam em memória; reiniciar o servidor encerra as mesas.
- O saldo inicial é demonstrativo e não pode ser comprado, vendido, sacado ou convertido em dinheiro.
- Não é uma plataforma pronta para produção nem foi submetida a auditoria independente.
- Não inclui pagamentos, PIX, depósitos, saques, prêmios ou qualquer fluxo financeiro.

## Requisitos
- Node.js 20 ou superior
- npm

## Executar localmente
1. Copie `.env.example` para `.env`.
2. Defina `JWT_SECRET` com uma sequência aleatória longa (mínimo 32 caracteres).
3. Instale dependências: `npm install`
4. Inicie: `npm start`
5. Acesse `http://localhost:3000` em dois navegadores/dispositivos e crie duas contas diferentes para testar multiplayer.

## Antes de publicar
- Hospedar atrás de HTTPS.
- Definir CORS/origens permitidas explicitamente.
- Usar secrets manager, backups, monitoramento e política de privacidade.
- Adicionar testes automatizados, auditoria de segurança e revisão independente do RNG.
- Implementar lógica completa de poker no servidor, controle de turnos, apostas e reconexão.
- Fazer análise jurídica e regulatória específica antes de qualquer funcionalidade com dinheiro real.
