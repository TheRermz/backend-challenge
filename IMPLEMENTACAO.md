# Implementação do Wagering Backend

## Visão Geral da Arquitetura

A implementação segue os princípios de Domain-Driven Design (DDD) com arquitetura em camadas:

- **Camada de Domínio**: Lógica de negócio, entidades e value objects
- **Camada de Aplicação**: Casos de uso e serviços de aplicação
- **Camada de Infraestrutura**: Repositórios, banco de dados e integrações externas
- **Camada de Apresentação**: Controladores REST e DTOs

## Decisões Técnicas Principais

### 1. Manipulação de Dinheiro
- Usa `Decimal.js` para cálculos monetários precisos
- Value object `Money` imutável previne erros de precisão
- Máximo de 2 casas decimais enforçado
- Validação de moeda incompatível

### 2. Controle de Concorrência
- **Locking pessimista** via `SELECT FOR UPDATE` nas operações de carteira
- **Locking otimista** via coluna `version` para detectar conflitos
- MikroORM auto-incrementa version quando a entidade muda

### 3. Idempotência
- Idempotência persistente via constraints de banco
- Chave única composta: `providerId + externalTransactionId`
- Comparação de hash do payload para detectar conflitos
- Tabela inbox com PK composta para deduplicação de SQS

### 4. Arquitetura Orientada a Eventos
- Padrão Transactional Outbox para garantia de entrega de eventos
- Padrão Transactional Inbox para processamento exactly-once de mensagens
- Workers em background com decoradores @Interval
- Backoff exponencial para retentativas

### 5. Máquina de Estados de Transação
```
PENDING → PROCESSED (terminal)
       → REJECTED (terminal)
       → FAILED (terminal)
       → PENDING_REFERENCE → (retentativas com backoff exponencial)
```

## Schema do Banco de Dados

### Wallets (wallets)
- Constraint unique em `(playerId, currency)`
- CHECK constraint: `balance_amount >= 0`
- Coluna version para locking otimista
- Índice em `playerId`

### Transações de Aposta (wager_transactions)
- Constraints unique:
  - `idempotencyKey`
  - `(providerId, externalTransactionId)`
- CHECK constraints:
  - `kind IN ('OPENING', 'BET', 'WIN', 'LOSS', 'REFUND', 'ROLLBACK')`
  - `status IN ('PENDING', 'PENDING_REFERENCE', 'PROCESSED', 'REJECTED', 'FAILED')`
  - `retry_count >= 0`
- Foreign key para `wallets(id)`
- Índice parcial em `nextRetryAt` WHERE `status = 'PENDING_REFERENCE'`
- Índice composto em `(providerId, referenceExternalTransactionId)`

### Entradas do Ledger (wallet_ledger_entries)
- Trilha de auditoria imutável de todas as mudanças de saldo
- Constraint unique em `transactionId` (relação 1-1 com wager_transactions)
- CHECK constraint: `direction IN ('CREDIT', 'DEBIT')`
- Foreign key para `wallets(id)`
- Índice composto em `(wallet_id, created_at)`
- Validação aritmética: `balanceAfter = balanceBefore ± money`

### Mensagens Inbox (inbox_messages)
- Primary key composta: `(messageId, consumerName)`
- Índice parcial em `(consumerName, receivedAt)` WHERE `processedAt IS NULL`
- Hash do payload para detectar mensagens duplicadas com conteúdo diferente

### Mensagens Outbox (outbox_messages)
- CHECK constraint: `attempts >= 0`
- Índice parcial em `nextAttemptAt` WHERE `publishedAt IS NULL`
- Backoff exponencial: `2^attempts * 5 segundos` (máximo 5 minutos)

## Endpoints da API

### POST /wallet/open
Abre uma nova carteira com saldo inicial.

Request:
```json
{
  "playerId": "uuid",
  "initialAmount": 100.00,
  "currency": "BRL"
}
```

Response:
```json
{
  "id": "wallet-uuid",
  "playerId": "uuid",
  "balance": {
    "amount": "100.00",
    "currency": "BRL"
  },
  "version": 1
}
```

### GET /wallet/:playerId/:currency
Consulta o saldo da carteira.

Response:
```json
{
  "id": "wallet-uuid",
  "playerId": "uuid",
  "balance": {
    "amount": "150.50",
    "currency": "BRL"
  },
  "version": 5
}
```

### POST /wager/process
Processa uma transação de aposta (BET/WIN/LOSS/REFUND/ROLLBACK).

Request:
```json
{
  "providerId": "provider-1",
  "externalTransactionId": "ext-123",
  "roundId": "round-1",
  "gameId": "game-1",
  "playerId": "uuid",
  "kind": "BET",
  "amount": 50.00,
  "currency": "BRL",
  "referenceExternalTransactionId": "ext-122" // Obrigatório para REFUND/ROLLBACK
}
```

Response:
```json
{
  "id": "transaction-uuid",
  "status": "PROCESSED",
  "balance": {
    "amount": "100.50",
    "currency": "BRL"
  }
}
```

## Workers em Background

### Consumidor SQS (intervalo de 1s)
- Faz polling da fila FIFO SQS para transações de aposta
- Implementa padrão Inbox para deduplicação
- Processa mensagens de forma transacional
- Deleta mensagem da fila após processamento bem-sucedido

### Publicador Outbox (intervalo de 2s)
- Publica eventos pendentes para a fila FIFO SQS
- Usa MessageGroupId = aggregateId para ordenação
- Usa MessageDeduplicationId = id da mensagem outbox
- Retenta publicações falhas com backoff exponencial

### Worker de Referência Pendente (intervalo de 5s)
- Retenta transações em status PENDING_REFERENCE
- Verifica se a transação de referência ficou disponível
- Máximo de 10 retentativas com backoff exponencial
- Marca como FAILED após máximo de retentativas

## Executando a Aplicação

### Pré-requisitos
- Bun 1.4.5+
- Docker & Docker Compose
- PostgreSQL 16+
- LocalStack (para SQS)

### Setup
```bash
# Instalar dependências
bun install

# Iniciar infraestrutura
docker-compose up -d

# Executar migrations
bun run migration:up

# Iniciar aplicação
bun run start:dev
```

### Variáveis de Ambiente
```
DATABASE_HOST=localhost
DATABASE_PORT=5433
DATABASE_USER=wagering_user
DATABASE_PASSWORD=wagering_pass
DATABASE_NAME=wagering

AWS_REGION=us-east-1
AWS_ENDPOINT=http://localhost:4566
AWS_ACCESS_KEY_ID=test
AWS_SECRET_ACCESS_KEY=test
WAGER_QUEUE_URL=http://localhost:4566/000000000000/wagering-transactions.fifo
EVENT_QUEUE_URL=http://localhost:4566/000000000000/wagering-events.fifo

PORT=3000
```

### Executando Testes
```bash
# Testes unitários
bun test test/unit/

# Testes de integração
bun test test/integration/

# Todos os testes
bun test
```

## Destaques da Implementação

### 1. Fluxo de Processamento de Transação
1. Validar kind da transação (sem OPENING via API)
2. Checar idempotência (buscar tx existente por idempotency key)
3. Se existe e payload corresponde, retornar resultado existente
4. Se existe e payload difere, lançar IDEMPOTENCY_CONFLICT
5. Criar nova transação em status PENDING
6. Executar caso de uso dentro de transação de banco:
   - Travar carteira (SELECT FOR UPDATE)
   - Validar correspondência de moeda
   - Aplicar mudança de saldo (débito/crédito)
   - Criar entrada de ledger com saldos antes/depois
   - Marcar transação como PROCESSED
   - Criar evento outbox
7. Flush de todas as mudanças atomicamente

### 2. Manipulação de Transação com Referência
- REFUND e ROLLBACK requerem `referenceExternalTransactionId`
- Se referência não encontrada ou não terminal, marcar como PENDING_REFERENCE
- Worker retenta periodicamente até referência ficar disponível
- Após máximo de retentativas, marca como FAILED com REFERENCE_TIMEOUT

### 3. Transação LOSS
- Não afeta saldo da carteira
- Cria registro de transação para auditoria
- Marca como PROCESSED imediatamente
- Nenhuma entrada de ledger criada

### 4. Comportamento de ROLLBACK
- Inverte a direção da transação referenciada
- Rollback de BET → CREDIT (devolve a aposta)
- Rollback de WIN → DEBIT (remove os ganhos)

## Estratégia de Testes

### Testes Unitários
- Aritmética e validações do value object Money
- Lógica de domínio de Wallet (debit/credit/constraints)
- Máquina de estados e transições de WagerTransaction
- Invariantes de domínio e regras de negócio

### Testes de Integração
- Enforcement de constraints de banco de dados
- Locking otimista via coluna version
- Operações de carteira com persistência
- Idempotência de transação

## Considerações de Performance

1. **Índices de Banco de Dados**
   - Índices compostos para queries comuns
   - Índices parciais para queries de workers
   - Índices FK criados automaticamente

2. **Intervalos de Workers**
   - Consumidor SQS: 1s (ajustável baseado em carga)
   - Publicador Outbox: 2s (balanceia throughput vs latência)
   - Worker de referência: 5s (resolução de referência não é crítica)

3. **Processamento em Lote**
   - Workers processam até 10 mensagens/transações por iteração
   - Previne sobrecarga do sistema durante picos de carga

4. **Pool de Conexões**
   - MikroORM gerencia pool de conexões automaticamente
   - Cada worker faz fork do EntityManager para isolamento

## Considerações de Segurança

1. **Validação de Input**
   - Decoradores class-validator em todos os DTOs
   - ValidationPipe global com whitelist
   - Comprimentos máximos de string enforçados

2. **SQL Injection**
   - Query builder do MikroORM previne SQL injection
   - Queries parametrizadas em toda parte

3. **Autenticação**
   - Implementada como no-op conforme requisitos do desafio
   - Abordagem documentada para implementação em produção

## Logging & Observabilidade

Logging:
- Logger built-in do NestJS
- Logs de processamento dos workers
- Logs de erro com stack traces
