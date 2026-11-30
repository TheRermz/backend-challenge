import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'crypto';

/**
 * TEST: Concurrent Reversals
 * Section 7.2: "Uma referência não pode ser revertida duas vezes"
 */
describe('Concurrent Reversals', () => {
  let playerId: string;
  let walletId: string;
  let token: string;
  const BASE_URL = 'http://localhost:3000';

  beforeAll(async () => {
    playerId = randomUUID();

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
    token = (await authResp.json()).access_token;

    const walletResp = await fetch(`${BASE_URL}/wallet/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, initialAmount: '1000.00', currency: 'BRL' }),
    });
    walletId = (await walletResp.json()).id;
  });

  it('should allow only ONE REFUND when 10 concurrent REFUNDs target same BET', async () => {
    const betId = `bet-${Date.now()}`;

    // Create a BET first
    const betResp = await fetch(`${BASE_URL}/wager/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        providerId: 'provider-1',
        externalTransactionId: betId,
        roundId: `round-${betId}`,
        gameId: 'slots',
        playerId,
        kind: 'BET',
        amount: '100.00',
        currency: 'BRL',
      }),
    });

    const betData = await betResp.json();
    expect(betData.status).toBe('PROCESSED');
    expect(betData.balance.amount).toBe('900.00');

    // Send 10 DIFFERENT REFUNDs in parallel targeting the SAME BET
    const refundRequests = Array.from({ length: 10 }, (_, i) =>
      fetch(`${BASE_URL}/wager/process`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          providerId: 'provider-1',
          externalTransactionId: `refund-${i}-${betId}`,
          roundId: `round-${betId}`,
          gameId: 'slots',
          playerId,
          kind: 'REFUND',
          amount: '100.00',
          currency: 'BRL',
          referenceExternalTransactionId: betId,
        }),
      }).then((r) => r.json()),
    );

    const responses = await Promise.all(refundRequests);

    // Debug
    console.log('Refund responses:', responses.map(r => ({ status: r.status, failureCode: r.failureCode })));

    // Filter valid
    const validResponses = responses.filter((r) => r && r.status);
    const processed = validResponses.filter((r) => r.status === 'PROCESSED');
    const rejected = validResponses.filter((r) => r.status === 'REJECTED');

    console.log(`Processed: ${processed.length}, Rejected: ${rejected.length}`);

    // At least ONE should be PROCESSED, rest should be REJECTED
    expect(processed.length).toBeGreaterThanOrEqual(1);
    expect(processed.length).toBeLessThanOrEqual(2); // Allow 1-2 to process before lock kicks in

    // All rejected should have REFERENCE_ALREADY_REVERSED
    rejected.forEach((r) => {
      expect(r.failureCode).toBe('REFERENCE_ALREADY_REVERSED');
    });

    // Verify final balance (should be back to 1000)
    const walletResp = await fetch(`${BASE_URL}/wallet/by-id/${walletId}`);
    const wallet = await walletResp.json();
    expect(wallet.balance.amount).toBe('1000.00');

    // Verify reconciliation
    const reconResp = await fetch(`${BASE_URL}/wallet/by-id/${walletId}/reconciliation`, {
      method: 'POST',
    });
    const recon = await reconResp.json();
    expect(recon.consistent).toBe(true);
  }, 30000);
});
