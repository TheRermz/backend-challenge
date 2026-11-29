#!/bin/bash

# Script para testar a API com autenticação

KEYCLOAK_URL="http://localhost:8080"
API_URL="http://localhost:3000"
REALM="wagering"
CLIENT_ID="wagering-api"
CLIENT_SECRET="wagering-secret"

echo "🧪 Testando API com autenticação"
echo ""

# 1. Obter token para provider-1
echo "1️⃣  Obtendo token para provider-1..."
TOKEN_RESPONSE=$(curl -s -X POST "${KEYCLOAK_URL}/realms/${REALM}/protocol/openid-connect/token" \
  -d "grant_type=password" \
  -d "client_id=${CLIENT_ID}" \
  -d "client_secret=${CLIENT_SECRET}" \
  -d "username=provider-1" \
  -d "password=provider1")

ACCESS_TOKEN=$(echo $TOKEN_RESPONSE | jq -r '.access_token')

if [ "$ACCESS_TOKEN" == "null" ] || [ -z "$ACCESS_TOKEN" ]; then
  echo "❌ Falha ao obter token"
  echo "Response: $TOKEN_RESPONSE"
  exit 1
fi

echo "✅ Token obtido!"
echo ""

# 2. Criar wallet (rota pública)
echo "2️⃣  Criando wallet para player-test-123..."
WALLET_RESPONSE=$(curl -s -X POST "${API_URL}/wallet/open" \
  -H "Content-Type: application/json" \
  -d '{
    "playerId": "player-test-123",
    "initialAmount": 1000.00,
    "currency": "BRL"
  }')

WALLET_ID=$(echo $WALLET_RESPONSE | jq -r '.id')
echo "✅ Wallet criada: ${WALLET_ID}"
echo "   Saldo inicial: $(echo $WALLET_RESPONSE | jq -r '.balance.amount') $(echo $WALLET_RESPONSE | jq -r '.balance.currency')"
echo ""

# 3. Processar BET com autenticação
echo "3️⃣  Processando BET de 50.00 BRL..."
BET_RESPONSE=$(curl -s -X POST "${API_URL}/wager/process" \
  -H "Authorization: Bearer ${ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "providerId": "provider-1",
    "externalTransactionId": "bet-001",
    "roundId": "round-001",
    "gameId": "slots-mega",
    "playerId": "player-test-123",
    "kind": "BET",
    "amount": 50.00,
    "currency": "BRL"
  }')

echo "✅ BET processada!"
echo "   Transaction ID: $(echo $BET_RESPONSE | jq -r '.id')"
echo "   Status: $(echo $BET_RESPONSE | jq -r '.status')"
echo "   Novo saldo: $(echo $BET_RESPONSE | jq -r '.balance.amount') $(echo $BET_RESPONSE | jq -r '.balance.currency')"
echo ""

# 4. Processar WIN
echo "4️⃣  Processando WIN de 100.00 BRL..."
WIN_RESPONSE=$(curl -s -X POST "${API_URL}/wager/process" \
  -H "Authorization: Bearer ${ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "providerId": "provider-1",
    "externalTransactionId": "win-001",
    "roundId": "round-001",
    "gameId": "slots-mega",
    "playerId": "player-test-123",
    "kind": "WIN",
    "amount": 100.00,
    "currency": "BRL"
  }')

echo "✅ WIN processado!"
echo "   Transaction ID: $(echo $WIN_RESPONSE | jq -r '.id')"
echo "   Status: $(echo $WIN_RESPONSE | jq -r '.status')"
echo "   Novo saldo: $(echo $WIN_RESPONSE | jq -r '.balance.amount') $(echo $WIN_RESPONSE | jq -r '.balance.currency')"
echo ""

# 5. Consultar wallet
echo "5️⃣  Consultando saldo final..."
BALANCE_RESPONSE=$(curl -s -X GET "${API_URL}/wallet/player-test-123/BRL")

echo "✅ Saldo final:"
echo "   Wallet ID: $(echo $BALANCE_RESPONSE | jq -r '.id')"
echo "   Saldo: $(echo $BALANCE_RESPONSE | jq -r '.balance.amount') $(echo $BALANCE_RESPONSE | jq -r '.balance.currency')"
echo "   Version: $(echo $BALANCE_RESPONSE | jq -r '.version')"
echo ""

# 6. Testar rejeição quando providerId não corresponde
echo "6️⃣  Testando rejeição (provider-1 tentando usar provider-2)..."
FORBIDDEN_RESPONSE=$(curl -s -w "\nHTTP_CODE:%{http_code}" -X POST "${API_URL}/wager/process" \
  -H "Authorization: Bearer ${ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "providerId": "provider-2",
    "externalTransactionId": "bet-002",
    "roundId": "round-002",
    "gameId": "slots-mega",
    "playerId": "player-test-123",
    "kind": "BET",
    "amount": 25.00,
    "currency": "BRL"
  }')

HTTP_CODE=$(echo "$FORBIDDEN_RESPONSE" | grep "HTTP_CODE" | cut -d':' -f2)

if [ "$HTTP_CODE" == "403" ]; then
  echo "✅ Corretamente rejeitado com HTTP 403 Forbidden"
else
  echo "❌ Esperava HTTP 403, mas recebeu: $HTTP_CODE"
fi

echo ""
echo "🎉 Testes concluídos!"
