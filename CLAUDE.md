# Distributed Wagering Processor - Jungle Gaming Challenge

## Status Atual: IMPLEMENTANDO SETUP (HORA 0-1)

### O Que Estamos Fazendo

Implementando um sistema financeiro distribuído para processamento de transações de apostas com as seguintes características:

**Stack Obrigatória:**
- Runtime: Bun 1.x
- Framework: NestJS (precisa de decorators, por isso não usamos Bun.serve)
- ORM: MikroORM (preferencial)
- Banco: PostgreSQL
- Mensageria: AWS SQS via LocalStack
- Orquestração: Docker Compose

**Características Principais:**
- Money value object com Decimal.js (NUNCA number/float)
- Idempotência persistente via banco
- Concorrência com pessimistic locking por wallet
- Transactional Outbox/Inbox pattern
- Suporta BET, WIN, LOSS, REFUND, ROLLBACK
- Worker para PENDING_REFERENCE

**Restrições Invioláveis:**
- TypeScript strict mode (NUNCA usar `any`)
- Dinheiro sempre com `Decimal` (nunca `number`)
- Idempotência no banco (nunca cache em memória)
- Eventos após commit (Outbox pattern)
- Ledger imutável
- Lock por wallet (não global)
- Funciona com múltiplas instâncias

### Cronograma (12h total)

| Hora | Tarefa | Status |
|------|--------|--------|
| 0-1 | Setup (Bun, NestJS, Docker, MikroORM) | ✅ EM ANDAMENTO |
| 1-2 | Money + Domain Models | ⏳ Pendente |
| 2-3 | Schema + Constraints + Migrations | ⏳ Pendente |
| 3-6 | Use Cases (BET/WIN/LOSS/REFUND/ROLLBACK) | ⏳ Pendente |
| 6-7 | API + Auth Guard No-Op + Reconciliação | ⏳ Pendente |
| 7-8 | SQS Consumer + Inbox | ⏳ Pendente |
| 8-9 | Outbox Publisher + Worker PENDING_REFERENCE | ⏳ Pendente |
| 9-11 | Testes Completos | ⏳ Pendente |
| 11-12 | Documentação | ⏳ Pendente |

### Notas de Uso do Bun

- Use `~/.bun/bin/bun` (PATH ainda não recarregado)
- NestJS requer decorators (emitDecoratorMetadata)
- Vitest para testes (não bun:test, pois precisamos de config avançada)
- MikroORM para ORM (não Bun.sql, precisamos de Unit of Work + Locks)
- @aws-sdk/client-sqs para SQS (não há alternativa Bun nativa)

### Comandos Úteis

```bash
# Start containers
docker-compose up -d

# Check containers
docker-compose ps

# Run migrations
~/.bun/bin/bun run migration:up

# Start dev
~/.bun/bin/bun run start:dev

# Run tests
~/.bun/bin/bun test
```

### Arquitetura

```
src/
├── common/          # Shared kernel
│   ├── domain/
│   │   ├── value-objects/  # Money
│   │   └── events/         # IntegrationEvent base
│   └── infrastructure/
├── wallet/          # Wallet bounded context
│   ├── domain/              # Wallet, WalletLedgerEntry
│   ├── application/use-cases/
│   └── infrastructure/
├── wagering/        # Wagering bounded context
│   ├── domain/              # WagerTransaction
│   ├── application/use-cases/
│   └── infrastructure/
└── messaging/       # Messaging bounded context
    ├── domain/              # InboxMessage, OutboxMessage
    ├── application/workers/
    └── infrastructure/sqs/
```

### Pontuação Esperada: ~94/100

- Correção financeira: 20/20
- Concorrência: 20/20
- Idempotência: 15/15
- Mensageria: 14/15
- Modelagem: 10/10
- Testes: 9/10
- Observabilidade: 3/5
- Documentação: 5/5

### Próximos Passos Imediatos

1. ✅ Inicializar Docker Compose
2. ⏳ Verificar PostgreSQL e LocalStack
3. ⏳ Começar Money value object (HORA 1-2)
