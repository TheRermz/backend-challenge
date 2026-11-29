# Quick Start

Guia rápido para rodar o projeto.

## 1. Iniciar Infraestrutura

```bash
docker-compose up -d
```

Aguarde os containers ficarem healthy (~30 segundos).

## 2. Configurar Keycloak

```bash
./scripts/setup-keycloak.sh
```

Isso cria:
- Realm `wagering`
- Client `wagering-api` com secret
- 3 providers de teste: `provider-1`, `provider-2`, `provider-3`

## 3. Executar Migrations

```bash
bun run migration:up
```

## 4. Iniciar Aplicação

```bash
bun run start:dev
```

A aplicação estará em: http://localhost:3000

## 5. Testar API

```bash
./scripts/test-api.sh
```

Ou manualmente:

### Obter Token

```bash
curl -X POST 'http://localhost:8080/realms/wagering/protocol/openid-connect/token' \
  -d 'grant_type=password' \
  -d 'client_id=wagering-api' \
  -d 'client_secret=wagering-secret' \
  -d 'username=provider-1' \
  -d 'password=provider1'
```

Copie o `access_token` do response.

### Criar Wallet

```bash
curl -X POST 'http://localhost:3000/wallet/open' \
  -H 'Content-Type: application/json' \
  -d '{
    "playerId": "player-123",
    "initialAmount": 1000.00,
    "currency": "BRL"
  }'
```

### Processar BET

```bash
curl -X POST 'http://localhost:3000/wager/process' \
  -H 'Authorization: Bearer SEU_TOKEN_AQUI' \
  -H 'Content-Type: application/json' \
  -d '{
    "providerId": "provider-1",
    "externalTransactionId": "bet-123",
    "roundId": "round-1",
    "gameId": "slots",
    "playerId": "player-123",
    "kind": "BET",
    "amount": 50.00,
    "currency": "BRL"
  }'
```

### Processar WIN

```bash
curl -X POST 'http://localhost:3000/wager/process' \
  -H 'Authorization: Bearer SEU_TOKEN_AQUI' \
  -H 'Content-Type: application/json' \
  -d '{
    "providerId": "provider-1",
    "externalTransactionId": "win-123",
    "roundId": "round-1",
    "gameId": "slots",
    "playerId": "player-123",
    "kind": "WIN",
    "amount": 100.00,
    "currency": "BRL"
  }'
```

### Consultar Saldo

```bash
curl 'http://localhost:3000/wallet/player-123/BRL'
```

## URLs Úteis

- **API**: http://localhost:3000
- **Keycloak Admin**: http://localhost:8080/admin (admin/admin)
- **PostgreSQL**: localhost:5433 (wagering_user/wagering_pass)
- **LocalStack**: http://localhost:4566

## Executar Testes

```bash
# Testes unitários
bun test test/unit/

# Todos os testes
bun test
```

## Parar Infraestrutura

```bash
docker-compose down
```

## Troubleshooting

### Keycloak não inicia
- Aguarde ~30 segundos
- Verifique: `docker logs wagering-keycloak`

### Erro ao obter token
- Certifique que executou `./scripts/setup-keycloak.sh`
- Verifique Keycloak está rodando: `curl http://localhost:8080/health/ready`

### API retorna 401
- Token expirado (duração: 5 minutos)
- Obtenha novo token

### Provider ID não corresponde
- Verifique que o `providerId` no body é o mesmo do usuário no token
- `provider-1` só pode criar transações com `providerId: "provider-1"`
