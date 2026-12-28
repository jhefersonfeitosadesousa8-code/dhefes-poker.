# Publicar o Dhefes Poker na internet

O projeto é um site Node.js com frontend em `public/` e servidor multiplayer.
Este pacote não cria automaticamente um endereço público: é necessário conectar
uma conta de hospedagem e autorizar a publicação.

## Opção de hospedagem: Render

1. Crie uma conta em https://render.com
2. Crie um repositório Git no GitHub e envie todos os arquivos deste projeto.
3. No Render, escolha **New > Blueprint** e conecte o repositório.
4. O Render identificará `render.yaml` e preparará o serviço `dhefes-poker`.
5. Revise as configurações e confirme a criação.
6. Quando o deploy terminar, abra o endereço `.onrender.com` exibido no painel.

O arquivo `render.yaml` configura um disco persistente para o SQLite e gera
automaticamente um segredo JWT. O plano de hospedagem pode ter custos; confira
os valores atuais antes de confirmar.

## Importante antes de abrir ao público

Este é um MVP técnico, não um jogo completo nem um serviço auditado.
- As salas são mantidas em memória e serão encerradas quando o servidor reiniciar.
- A lógica de apostas, ranking das mãos e liquidação do pote ainda precisa ser concluída.
- Não habilite pagamentos, PIX, depósitos, saques ou prêmios em dinheiro.
- Faça revisão de segurança, privacidade, termos de uso e análise jurídica antes
  de disponibilizar publicamente.
- Para operação com usuários reais, planeje banco de dados gerenciado,
  monitoramento, backups, testes de carga e política de recuperação de conta.
