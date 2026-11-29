# Architecture Decision Records

## Visão Geral

Sistema financeiro distribuído para processamento de transações de apostas com garantias de correção monetária, idempotência e consistência sob concorrência.

**Stack:**
- Runtime: Bun 1.x
- Framework: NestJS
- ORM: MikroORM
- Database: PostgreSQL
- Message Broker: AWS SQS (LocalStack)
- Auth: Keycloak (OIDC/JWT)

---

## 1. Escolha do ORM: MikroORM

**Decisão:** Usar MikroORM ao invés de TypeORM ou Prisma.

**Justificativa:**

MikroORM foi escolhido porque oferece:

1. **Unit of Work explícito**: Controle fino sobre quando mudanças são persistidas, essencial para atomicidade entre wallet, ledger, inbox e outbox.

2. **Pessimistic Locking nativo**: `em.lock(wallet, LockMode.PESSIMISTIC_WRITE)` permite serializar operações concorrentes por wallet sem locks globais.

3. **Identity Map**: Garante que múltiplas leituras da mesma entidade retornam a mesma instância, evitando inconsistências dentro de uma transação.

4. **Transações explícitas**: `em.transactional()` com suporte a callbacks, permitindo rollback automático em caso de erro.

**Trade-offs:**
- Curva de aprendizado maior que TypeORM
- Comunidade menor que Prisma
- Performance ligeiramente inferior ao Prisma em operações simples

**Por que não Prisma:**
- Não suporta pessimistic locking
- Modelo de transações menos flexível
- Dificulta implementação de Unit of Work pattern

---

## 2. Representação Monetária

**Decisão:** Usar `Decimal.js` encapsulado em um Value Object `Money`.

**Justificativa:**

1. **Precisão arbitrária**: JavaScript `number` usa IEEE-754 (ponto flutuante), que causa erros de arredondamento:
   ```ts
   0.1 + 0.2 === 0.30000000000004 // ❌
   ```

2. **Imutabilidade**: Toda operação retorna nova instância, evitando mutações acidentais.

3. **Type Safety**: Moeda sempre validada, impossível somar BRL + USD.

4. **Serialização controlada**: Sempre 2 casas decimais em formato string (`"25.00"`).

**Implementação:**
```ts
class Money {
  private constructor(
    private readonly value: Decimal,
    public readonly currency: string,
  ) {}

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.value.plus(other.value), this.currency);
  }
}
```

**Persistência:**
- Banco: `DECIMAL(19,2)` para amount, `VARCHAR(3)` para currency
- Reidratação: `Money.from({ amount: "25.00", currency: "BRL" })`

---

## 3. Estratégia de Concorrência

**Decisão:** Pessimistic Locking por `walletId` com retry limitado.

**Cenário Crítico (Section 8):**
```
Saldo inicial: 100 BRL
Duas apostas de 80 BRL simultâneas
Resultado esperado: 1 PROCESSED, 1 REJECTED, saldo final 20 BRL
```

**Implementação:**

```ts
async execute(transactionId: string) {
  return this.em.transactional(async (em) => {
    const transaction = await this.transactionRepo.findById(transactionId);

    // Lock pessimista APENAS por wallet (não global)
    const wallet = await em.findOne(Wallet, { id: transaction.walletId });
    await em.lock(wallet, LockMode.PESSIMISTIC_WRITE);

    // Operação financeira
    if (transaction.kind === 'BET') {
      if (wallet.balance.isLessThan(transaction.money)) {
        transaction.reject(FailureCode.INSUFFICIENT_BALANCE);
        return;
      }
      wallet.debit(transaction.money);
    }

    // Ledger + Outbox na mesma transação
    // ...
  });
}
```

**Garantias:**
- ✅ Wallets diferentes nunca bloqueiam entre si
- ✅ Operações na mesma wallet são serializadas
- ✅ Deadlocks impossíveis (apenas 1 lock por transação)
- ✅ Lost updates impossíveis

**Por que não Optimistic Locking:**
- Requer retry lógico complexo
- Maior latência em cenários de hot wallet
- Dificulta debugging (conflitos silenciosos)

---

## 4. Idempotência

**Decisão:** Idempotência persistente no banco com `idempotencyKey` + `payloadHash`.

**Estratégia:**

1. **Idempotency Key**: `{providerId}:{externalTransactionId}` (único por provider)

2. **Payload Hash**: SHA-256 do JSON canônico (chaves ordenadas)
   ```ts
   const payloadHash = createHash('sha256')
     .update(JSON.stringify(sortKeys(dto)))
     .digest('hex');
   ```

3. **Validação:**
   - Mesma key + mesmo hash → replay (retorna resultado original)
   - Mesma key + hash diferente → conflito (409 Conflict)

4. **Observed Balance**: Armazena saldo no momento do processamento para replay exato
   ```ts
   transaction.setObservedBalance(wallet.balance);
   ```

**Garantias:**
- ✅ 50 requests idênticos em paralelo → 1 débito
- ✅ Replay retorna exatamente o mesmo `transactionId` e `balance`
- ✅ Detecta tentativas de modificar payload com mesma key

**Constraints de banco:**
```sql
UNIQUE INDEX idx_wager_transactions_idempotency_key ON wager_transactions(idempotency_key);
```

---

## 5. Transactional Outbox Pattern

**Decisão:** Outbox persistente com worker assíncrono para publicação.

**Problema:** Publicar evento antes do commit causa inconsistência se o commit falhar.

**Solução:**

```
┌─────────────────────────────────────────┐
│ Transaction SQL                         │
│                                         │
│  1. INSERT wager_transaction            │
│  2. UPDATE wallet SET balance = ...     │
│  3. INSERT wallet_ledger_entry          │
│  4. INSERT outbox_message               │  ← Evento persiste atomicamente
│                                         │
│  COMMIT;                                │
└─────────────────────────────────────────┘
         │
         │ Após commit bem-sucedido
         ▼
┌─────────────────────────────────────────┐
│ Worker (OutboxPublisherService)         │
│  - Busca outbox_message WHERE           │
│    published_at IS NULL                 │
│  - Publica em SQS                       │
│  - Marca published_at = NOW()           │
│  - Retry com backoff exponencial        │
└─────────────────────────────────────────┘
```

**Garantias:**
- ✅ Evento só é publicado se transação commitou
- ✅ Processo pode morrer antes de publicar → worker recupera
- ✅ Múltiplos publishers concorrentes → safe (UPDATE com WHERE published_at IS NULL)

**Inbox Pattern (SQS → Processing):**
```ts
// Deduplicação via inbox
const existing = await em.findOne(InboxMessage, {
  consumerName: 'wager-consumer',
  messageId: msg.MessageId,
});

if (existing) {
  return; // Já processada (redelivery)
}

// Processar + marcar inbox na mesma transação
const inbox = InboxMessage.receive({ messageId, consumerName });
em.persist(inbox);
await useCase.execute(transactionId);
inbox.markProcessed(new Date());
```

---

## 6. Autenticação

**Decisão:** JWT com Keycloak como Identity Provider externo.

**Arquitetura:**

```
┌──────────┐         ┌──────────┐         ┌──────────┐
│ Provider │  POST   │ Keycloak │  Token  │ Wagering │
│ (Client) │───────▶ │  (IdP)   │───────▶ │   API    │
└──────────┘ creds   └──────────┘  JWT    └──────────┘
                                              │
                                              │ Valida JWT
                                              │ (RS256 + JWKS)
                                              ▼
                                        JwtStrategy
```

**Validação:**
1. Token assinado com RS256 (chave pública de Keycloak)
2. Extrai `preferred_username` → `providerId`
3. Valida que `dto.providerId === user.providerId` (Provider Isolation)

**Provider Isolation:**
```ts
if (user.providerId !== dto.providerId) {
  throw new ForbiddenException('Provider ID mismatch');
}
```

**Endpoints Públicos:**
- `/health/live`
- `/health/ready`
- `/wallet/open` (canal admin/interno)

**Por que não autenticação artesanal:**
- Requisito explícito do README (Section 2)
- Keycloak oferece OIDC completo
- Rotação de chaves automática
- Suporte a múltiplos realms/clients

---

## 7. Referências Fora de Ordem (PENDING_REFERENCE)

**Problema:** `REFUND` ou `ROLLBACK` pode chegar antes da transação referenciada.

**Solução:** Worker com retry exponencial.

```ts
// Use Case detecta referência ausente
const reference = await this.transactionRepo.findByProviderAndExternalId(
  transaction.providerId,
  transaction.referenceExternalTransactionId,
);

if (!reference) {
  transaction.markPendingReference();
  return; // Status: PENDING_REFERENCE
}
```

**Worker (PendingReferenceWorkerService):**
```ts
@Interval(5000) // A cada 5s
async processPendingReferences() {
  const pending = await this.transactionRepo.findPendingReferenceTransactions(10);

  for (const tx of pending) {
    tx.incrementRetryCount();

    if (tx.retryCount > MAX_RETRIES) {
      tx.reject(FailureCode.REFERENCE_TIMEOUT);
    } else {
      await this.useCase.execute(tx.id); // Retry
    }
  }
}
```

**Backoff:**
- Retry 1: imediato
- Retry 2: 5s
- Retry 3: 10s
- ...
- Retry 10: timeout → REJECTED

---

## 8. Reversões (REFUND/ROLLBACK)

**Requisito:** "Uma referência não pode ser revertida duas vezes pelo mesmo tipo de operação."

**Validação:**
```ts
// Checa se já existe reversão PROCESSED para esta referência
const existingReversal = await this.transactionRepo.findProcessedReversalByReference(
  referenceTransaction.id,
  transaction.kind, // REFUND ou ROLLBACK
);

if (existingReversal) {
  transaction.reject(FailureCode.REFERENCE_ALREADY_REVERSED);
  return;
}
```

**Teste de Concorrência:**
- 10 `REFUND` simultâneos no mesmo `BET`
- Resultado: 1 PROCESSED, 9 REJECTED (REFERENCE_ALREADY_REVERSED)

**Constraints de Domínio:**
- `REFUND` só reverte `BET`
- `ROLLBACK` reverte `BET`, `WIN` ou `REFUND`
- Valor deve ser igual ao da referência (reversão parcial fora de escopo)

---

## 9. Estrutura de Bounded Contexts

```
src/
├── common/
│   └── domain/
│       └── value-objects/
│           └── money.ts                # Shared Kernel
│
├── wallet/                             # Wallet BC
│   ├── domain/
│   │   ├── wallet.entity.ts           # Aggregate Root
│   │   └── wallet-ledger-entry.entity.ts
│   ├── application/
│   └── infrastructure/
│
├── wagering/                           # Wagering BC
│   ├── domain/
│   │   └── wager-transaction.entity.ts
│   ├── application/use-cases/
│   │   └── process-wager-transaction.use-case.ts
│   └── infrastructure/
│
└── messaging/                          # Messaging BC
    ├── domain/
    │   ├── inbox-message.entity.ts
    │   └── outbox-message.entity.ts
    ├── application/workers/
    │   ├── outbox-publisher.service.ts
    │   └── pending-reference-worker.service.ts
    └── infrastructure/sqs/
```

**Princípios DDD:**
- Aggregates com construtor `private` + factories estáticas
- `rehydrate()` para reconstrução do banco (sem validações de transição)
- Eventos de domínio materializados como `IntegrationEvent<T>`

---

## 10. Observabilidade

**Logs Estruturados:**
```ts
this.logger.log(`Processed transaction ${transactionId}`, {
  correlationId,
  walletId,
  providerId,
  status,
});
```

**Política de Logging:**
- ✅ Transaction IDs, wallet IDs, provider IDs, status
- ✅ Correlation IDs para rastreamento
- ❌ Valores monetários completos (apenas para debug controlado)
- ❌ Player IDs em texto claro (usar hashed se necessário em produção)

**Health Checks:**
- `GET /health/live`: Processo vivo
- `GET /health/ready`: PostgreSQL + SQS alcançáveis

**Não Implementado (Trade-off de Tempo):**
- Métricas Prometheus (transações/s, latência p95/p99)
- OpenTelemetry tracing distribuído
- Dashboard Grafana
- Alerting (Sentry/Datadog)

---

## 11. Testes

**Unitários (38 testes):**
- `Money` value object (validações, operações)
- `Wallet` domain logic (debit, credit, invariantes)
- `WagerTransaction` state machine

**Concorrência (4 testes críticos):**
1. **50x idempotência paralela**: Único débito
2. **Race condition**: 2×80 BRL com 100 BRL → 1 PROCESSED, 1 REJECTED
3. **Wallets paralelas**: Locks independentes
4. **Reversões concorrentes**: 10 REFUNDs → 1 PROCESSED, 9 REJECTED

**Estratégia:**
- Testes reais (HTTP + PostgreSQL + LocalStack)
- Sem mocks de infraestrutura
- Validação de reconciliação após cada teste

**Cobertura Faltante:**
- Outbox concorrente (2 publishers simultâneos)
- Worker morto após commit e antes de ACK
- Reinício com consistência final
- Teste de carga (throughput, p95/p99)

---

## 12. Limitações Conhecidas

1. **Sem particionamento de wallet**: Hot wallets podem causar contenção. Solução futura: sharding por `playerId`.

2. **Sem circuit breaker**: Falhas em Keycloak/SQS não têm fallback. Solução: Resilience4j.

3. **Sem rate limiting**: Provider pode sobrecarregar sistema. Solução: Redis rate limiter.

4. **Sem multi-currency real**: Sistema suporta modelo, mas testes assumem BRL. Solução: adicionar conversão de moeda.

5. **Observabilidade básica**: Métricas e tracing ausentes. Solução: Prometheus + Grafana + OpenTelemetry.

6. **SQS FIFO não garante ordem global**: Apenas dentro do `MessageGroupId`. Aceito (ordem não é requisito crítico).

---

## 13. Decisões de Trade-off

| Decisão | Prós | Contras | Escolhido |
|---------|------|---------|-----------|
| Pessimistic Lock | Correção garantida, simples | Latência maior, contenção | ✅ Sim |
| Optimistic Lock | Baixa latência | Complexidade de retry | ❌ Não |
| Outbox Pattern | Garantia de entrega | Latência assíncrona | ✅ Sim |
| Publicação direta | Baixa latência | Risco de perda | ❌ Não |
| Keycloak | OIDC completo | Overhead de setup | ✅ Sim |
| Auth artesanal | Controle total | Risco de segurança | ❌ Não |
| MikroORM | Locking + UoW | Curva de aprendizado | ✅ Sim |
| Prisma | Performance | Sem locking | ❌ Não |

---

## 14. Próximos Passos (Produção)

1. **Métricas e Alerting:**
   - Prometheus + Grafana
   - Alertas: latência p99 > 500ms, erro rate > 1%

2. **Resiliência:**
   - Circuit breaker (Keycloak, SQS)
   - Retry com backoff em chamadas externas
   - Timeout configurável

3. **Performance:**
   - Cache de JWKS (reduzir calls ao Keycloak)
   - Connection pool tuning (PostgreSQL)
   - Batch processing no Outbox

4. **Auditoria:**
   - Event Sourcing opcional (histórico completo)
   - Logs de auditoria imutáveis
   - GDPR compliance (anonimização de PIIs)

5. **Deployment:**
   - Docker multi-stage build
   - Kubernetes manifests
   - CI/CD pipeline
   - Blue-green deployment

---

## Conclusão

Este sistema foi desenhado para **correção** acima de tudo. Latência e throughput foram otimizados dentro das restrições de correção financeira.

As decisões arquiteturais priorizam:
- ✅ Impossibilidade de perder dinheiro
- ✅ Impossibilidade de duplicar créditos/débitos
- ✅ Auditabilidade completa via ledger
- ✅ Recuperação após falhas

Trade-offs de performance são aceitáveis em um sistema financeiro onde **correção > velocidade**.
