import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'crypto';

/**
 * TEST: 50x Same Bet in Parallel (Idempotency)
 * Section 13: "a mesma aposta enviada 50 vezes em paralelo → um único débito"
 */
describe('Idempotency: 50x Same Bet', () => {
  let playerId: string;
  let walletId: string;
  let token: string;
  const BASE_URL = 'http://localhost:3000';

  beforeAll(async () => {
    playerId = randomUUID();

    // Get token
    const authResp = await fetch('http://localhost:9080/realms/wagering/protocol/openid-connect/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'password',
        client_id: 'wagering-api',
        client_secret: 'wagering-secret',
        username: 'provider-1',
        password: 'provider1',
      }),
    });
    const authData = await authResp.json();
    token = authData.access_token;

    // Create wallet
    const walletResp = await fetch(`${BASE_URL}/wallet/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, initialAmount: '1000.00', currency: 'BRL' }),
    });
    walletId = (await walletResp.json()).id;
  });

  it('should process only ONE debit when same bet sent 50x in parallel', async () => {
    const externalTxId = `bet-${Date.now()}`;

    const requests = Array.from({ length: 50 }, () =>
      fetch(`${BASE_URL}/wager/process`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          providerId: 'provider-1',
          externalTransactionId: externalTxId,
          roundId: `round-${externalTxId}`,
          gameId: 'slots',
          playerId,
          kind: 'BET',
          amount: '50.00',
          currency: 'BRL',
        }),
      }).then((r) => r.json()),
    );

    const responses = await Promise.all(requests);

    // Filter out undefined responses (timeouts/errors)
    const validResponses = responses.filter((r) => r && r.id);

    // All valid responses should have same transaction ID
    const txIds = [...new Set(validResponses.map((r) => r.id))];
    expect(txIds).toHaveLength(1);

    // Exactly 1 original, rest are replays
    const original = validResponses.filter((r) => r.idempotentReplay === false);
    const replays = validResponses.filter((r) => r.idempotentReplay === true);

    expect(original).toHaveLength(1);
    expect(replays.length).toBeGreaterThanOrEqual(1);

    // Verify final balance
    const walletResp = await fetch(`${BASE_URL}/wallet/by-id/${walletId}`);
    const wallet = await walletResp.json();
    expect(wallet.balance.amount).toBe('950.00');

    // Verify reconciliation
    const reconResp = await fetch(`${BASE_URL}/wallet/by-id/${walletId}/reconciliation`, {
      method: 'POST',
    });
    const recon = await reconResp.json();
    expect(recon.consistent).toBe(true);
  }, 30000);
});
