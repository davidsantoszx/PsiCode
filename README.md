# PsiCode

Plataforma web para gestão de uma clínica de psicologia, com duas experiências independentes: uma para **pacientes** (agendamento e pagamento) e outra para a **psicóloga** (agenda, pacientes, prontuários, financeiro, relatórios e configuração do consultório).

> Projeto de portfólio, em estado demonstrativo. O pagamento é **simulado** e todos os dados exibidos são fictícios.

**Site ao vivo:** (https://psicode.pages.dev/)


> A API roda em plano gratuito e "dorme" após alguns minutos sem uso. O **primeiro acesso pode levar cerca de 1 minuto**; depois fica rápido.

![Home](docs/images/home.png)

## Capturas de tela

| Painel do paciente | Agendamento |
|---|---|
| ![Painel do paciente](docs/images/paciente-dashboard.png) | ![Agendamento](docs/images/agendamento.png) |

| Pagamento | Dashboard da psicóloga |
|---|---|
| ![Pagamento](docs/images/pagamento.png) | ![Dashboard da psicóloga](docs/images/psicologa-dashboard.png) |

| Agenda | Prontuário com histórico de versões |
|---|---|
| ![Agenda](docs/images/agenda.png) | ![Prontuário](docs/images/prontuario.png) |

| Financeiro | Relatórios |
|---|---|
| ![Financeiro](docs/images/financeiro.png) | ![Relatórios](docs/images/relatorios.png) |

**Versão mobile**

![Versão mobile](docs/images/mobile.png)

## Funcionalidades

### Paciente
- Cadastro e login (somente adultos) e edição de perfil
- Agendamento em etapas: serviço, modalidade (online ou presencial), data e horário
- Reserva do horário por 30 minutos até o pagamento
- Pagamento (simulado) com contagem regressiva
- Histórico de consultas com status da consulta e do pagamento
- Troca de senha e encerramento de sessões em outros aparelhos

### Psicóloga
- **Dashboard** com indicadores e lista de atendimentos filtrável
- **Agenda** em visão diária, semanal e mensal, com horários de atendimento e consultas
- **Pacientes** com busca, perfil e histórico de consultas
- **Sessões e prontuários**: registro clínico por sessão, linha do tempo por paciente
- **Histórico de versões** de cada registro e **registro de acessos** (auditoria)
- **Financeiro**: recebimentos por mês, a receber, gráfico dos últimos 6 meses, confirmação de pagamento
- **Relatórios** por período: consultas, taxa de cancelamento por motivo, receita, ticket médio, distribuições e exportação em CSV
- **Consultório**: dados, serviços (preço e duração), modalidades e horários por dia
- **Configurações**: perfil, senha e sessões

## Regras de negócio

| Regra | Definição |
|---|---|
| Público | Somente adultos (18+) |
| Modalidades | Online e presencial (configuráveis) |
| Atendimento | Terça a sexta |
| Duração e valor | Definidos por serviço |
| Agendamento | Horário reservado por 30 minutos; a consulta só é confirmada após o pagamento |
| Pagamento | Simulado nesta versão |
| Perfis | Paciente e psicóloga |

## Decisões técnicas

- **Reserva com prazo:** consultas sem pagamento em 30 minutos são canceladas automaticamente e o horário volta a ficar livre.
- **Sem agendamento duplo:** a criação da consulta roda em transação com bloqueio (`pg_advisory_xact_lock`), então dois pedidos simultâneos para o mesmo horário nunca passam juntos.
- **Fuso horário fixo:** os horários do consultório são interpretados em Brasília, independente do fuso do servidor.
- **Validação no servidor:** o backend confere disponibilidade, modalidade ativa, conflitos e duração, mesmo que a API seja chamada diretamente.
- **Dados clínicos protegidos:** rotas clínicas exclusivas da psicóloga, listas sem texto clínico, versionamento de cada edição e log de acessos que nunca guarda o conteúdo.
- **Autenticação:** JWT com versão de sessão (trocar a senha encerra as outras sessões), senhas com bcrypt, limite de tentativas no login, cadastro e troca de senha.
- **Relatórios sem dados pessoais:** o endpoint devolve linhas enxutas, e as somas são feitas no navegador no fuso local.
- **Sem dependências extras** para CORS restrito, cabeçalhos de segurança e limite de tentativas.

## Tecnologias

**Frontend:** React 19, TypeScript, Vite, React Router, Tailwind CSS e CSS próprio
**Backend:** Node.js, Express 5, TypeScript
**Banco:** PostgreSQL com Prisma ORM 7
**Segurança:** JWT, bcrypt, controle de acesso por perfil
**Hospedagem (gratuita):** frontend em hospedagem estática, API no Render e banco no Supabase

## Estrutura

```
PsiCode/
├── backend/
│   ├── prisma/            # schema.prisma
│   └── src/
│       ├── config/        # prisma, tempo, reservas, consultório, limite de tentativas
│       ├── middleware/    # autenticação
│       ├── routes/        # auth, consultas, pagamentos, clínico, relatórios...
│       └── server.ts
├── frontend/
│   └── src/
│       ├── components/    # rotas protegidas, sidebar, editor de sessão
│       ├── pages/         # telas do paciente e da psicóloga
│       ├── styles/
│       └── App.tsx
└── docs/images/           # capturas de tela
```

## Como rodar localmente

**Requisitos:** Node.js 22+ e PostgreSQL.

```bash
git clone https://github.com/SEU-USUARIO/PsiCode.git
cd PsiCode
```

**Backend**

```bash
cd backend
npm install
cp .env.example .env       # preencha DATABASE_URL e JWT_SECRET
npx prisma generate
npm run dev                # http://localhost:5000
```

**Frontend**

```bash
cd frontend
npm install
cp .env.example .env       # VITE_API_URL=http://localhost:5000/api
npm run dev                # http://localhost:3030
```

**Banco de dados:** crie um banco PostgreSQL vazio e aplique as tabelas a partir do `backend/prisma/schema.prisma` (por exemplo, `npx prisma db push` em um banco local de desenvolvimento).

**Criar a psicóloga:** o cadastro cria apenas pacientes. Cadastre-se pelo site e promova a conta:

```sql
UPDATE "User" SET "role" = 'PSYCHOLOGIST' WHERE "email" = 'seu-email@exemplo.com';
```

Depois, em **Consultório**, cadastre os dados, ao menos um serviço e os horários de atendimento.

## Roadmap

- [ ] Integração com gateway de pagamento real
- [ ] E-mails de confirmação e lembrete
- [ ] Bloqueios de agenda (feriados e férias)
- [ ] Criptografia dos textos clínicos em repouso
- [ ] Criação manual e remarcação de consultas pela psicóloga
- [ ] Política de privacidade e consentimento (LGPD)

## Aviso

Projeto educacional e de portfólio. Não use com dados reais de pacientes sem antes implementar os itens de segurança e privacidade do roadmap.

## Autor

**SEU-NOME**
[GitHub](https://github.com/davidsantoszx) · [LinkedIn](https://linkedin.com/in/davidsantoszx)
