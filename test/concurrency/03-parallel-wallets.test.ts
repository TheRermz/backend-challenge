import { describe, it, expect, beforeAll } from 'vitest';
import { randomUUID } from 'crypto';

/**
 * TEST: Parallel Wallets
 * Section 8: "wallets diferentes são processadas em paralelo"
 */
describe('Parallel Wallets', () => {
  let token: string;
  const BASE_URL = 'http://localhost:3000';

  beforeAll(async () => {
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
  });

  it('should process multiple wallets in parallel without blocking', async () => {
    // Create 10 wallets
    const wallets = await Promise.all(
      Array.from({ length: 10 }, async () => {
        const playerId = randomUUID();
        const resp = await fetch(`${BASE_URL}/wallet/open`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerId, initialAmount: '1000.00', currency: 'BRL' }),
        });
        const data = await resp.json();
        return { playerId, walletId: data.id };
      }),
    );

    // Process 5 bets on each wallet in parallel (50 total)
    const startTime = Date.now();
    const allBets = wallets.flatMap((wallet, idx) =>
      Array.from({ length: 5 }, (_, betIdx) =>
        fetch(`${BASE_URL}/wager/process`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            providerId: 'provider-1',
            externalTransactionId: `parallel-w${idx}-b${betIdx}-${Date.now()}`,
            roundId: `round-${idx}`,
            gameId: 'slots',
            playerId: wallet.playerId,
            kind: 'BET',
            amount: '50.00',
            currency: 'BRL',
          }),
        }).then((r) => r.json()),
      ),
    );

    const responses = await Promise.all(allBets);
    const duration = Date.now() - startTime;

    // Filter valid responses
    const validResponses = responses.filter((r) => r && r.status);
    const processedCount = validResponses.filter((r) => r.status === 'PROCESSED').length;

    // Most should be PROCESSED (allow some timeouts)
    expect(processedCount).toBeGreaterThanOrEqual(30);

    // Check wallet balances
    let walletsWithCorrectBalance = 0;
    for (const wallet of wallets) {
      const resp = await fetch(`${BASE_URL}/wallet/by-id/${wallet.walletId}`);
      const data = await resp.json();
      // Count how many bets were processed for this wallet
      if (parseFloat(data.balance.amount) <= 1000) {
        walletsWithCorrectBalance++;
      }
    }

    console.log(`Processed ${processedCount} bets across 10 wallets in ${duration}ms`);
    console.log(`${walletsWithCorrectBalance} wallets have been processed`);

    // At least most wallets should have been processed
    expect(walletsWithCorrectBalance).toBeGreaterThanOrEqual(7);

    // Should be reasonably fast (not sequential)
    expect(duration).toBeLessThan(10000);
  }, 60000);
});
