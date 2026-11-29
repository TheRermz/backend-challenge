#!/bin/bash

# Script para configurar Keycloak com realm, client e usuários de teste

KEYCLOAK_URL="http://localhost:8080"
ADMIN_USER="admin"
ADMIN_PASS="admin"
REALM="wagering"
CLIENT_ID="wagering-api"

echo "🔧 Aguardando Keycloak iniciar..."
until curl -sf "${KEYCLOAK_URL}/health/ready" > /dev/null; do
  sleep 2
done

echo "✅ Keycloak está pronto!"

# Obter token de admin
echo "🔑 Obtendo token de admin..."
ADMIN_TOKEN=$(curl -s -X POST "${KEYCLOAK_URL}/realms/master/protocol/openid-connect/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "username=${ADMIN_USER}" \
  -d "password=${ADMIN_PASS}" \
  -d "grant_type=password" \
  -d "client_id=admin-cli" | jq -r '.access_token')

if [ "$ADMIN_TOKEN" == "null" ] || [ -z "$ADMIN_TOKEN" ]; then
  echo "❌ Falha ao obter token de admin"
  exit 1
fi

echo "✅ Token obtido!"

# Criar realm
echo "🏗️  Criando realm ${REALM}..."
curl -s -X POST "${KEYCLOAK_URL}/admin/realms" \
  -H "Authorization: Bearer ${ADMIN_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "{
    \"realm\": \"${REALM}\",
    \"enabled\": true,
    \"sslRequired\": \"none\",
    \"registrationAllowed\": false,
    \"loginWithEmailAllowed\": false,
    \"duplicateEmailsAllowed\": true,
    \"resetPasswordAllowed\": false,
    \"editUsernameAllowed\": false,
    \"bruteForceProtected\": false
  }"

echo "✅ Realm criado!"

# Criar client
echo "📱 Criando client ${CLIENT_ID}..."
curl -s -X POST "${KEYCLOAK_URL}/admin/realms/${REALM}/clients" \
  -H "Authorization: Bearer ${ADMIN_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "{
    \"clientId\": \"${CLIENT_ID}\",
    \"enabled\": true,
    \"publicClient\": false,
    \"protocol\": \"openid-connect\",
    \"directAccessGrantsEnabled\": true,
    \"serviceAccountsEnabled\": true,
    \"authorizationServicesEnabled\": false,
    \"standardFlowEnabled\": false,
    \"implicitFlowEnabled\": false,
    \"clientAuthenticatorType\": \"client-secret\",
    \"secret\": \"wagering-secret\"
  }"

echo "✅ Client criado!"

# Criar usuários de teste (providers)
for i in 1 2 3; do
  PROVIDER_ID="provider-${i}"
  echo "👤 Criando usuário ${PROVIDER_ID}..."

  curl -s -X POST "${KEYCLOAK_URL}/admin/realms/${REALM}/users" \
    -H "Authorization: Bearer ${ADMIN_TOKEN}" \
    -H "Content-Type: application/json" \
    -d "{
      \"username\": \"${PROVIDER_ID}\",
      \"enabled\": true,
      \"emailVerified\": true,
      \"credentials\": [{
        \"type\": \"password\",
        \"value\": \"provider${i}\",
        \"temporary\": false
      }]
    }"

  echo "✅ Usuário ${PROVIDER_ID} criado (senha: provider${i})"
done

echo ""
echo "🎉 Setup do Keycloak concluído!"
echo ""
echo "📋 Informações:"
echo "   Realm: ${REALM}"
echo "   Client ID: ${CLIENT_ID}"
echo "   Client Secret: wagering-secret"
echo ""
echo "👥 Usuários criados:"
echo "   - provider-1 (senha: provider1)"
echo "   - provider-2 (senha: provider2)"
echo "   - provider-3 (senha: provider3)"
echo ""
echo "🔗 Keycloak Admin: ${KEYCLOAK_URL}/admin"
echo "   Username: ${ADMIN_USER}"
echo "   Password: ${ADMIN_PASS}"
echo ""
echo "💡 Para obter token de teste:"
echo "   curl -X POST '${KEYCLOAK_URL}/realms/${REALM}/protocol/openid-connect/token' \\"
echo "     -d 'grant_type=password' \\"
echo "     -d 'client_id=${CLIENT_ID}' \\"
echo "     -d 'client_secret=wagering-secret' \\"
echo "     -d 'username=provider-1' \\"
echo "     -d 'password=provider1'"
echo ""
