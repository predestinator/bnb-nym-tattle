import { readFileSync } from 'node:fs';
import { formatEther, parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { rpc, request } from './net.mjs';
import { PRICE_URL } from './config.mjs';

export async function watch(address) {
  const [blockHex, balHex, nonceHex] = [
    await rpc('rpc eth_blockNumber', 'eth_blockNumber'),
    await rpc('rpc eth_getBalance', 'eth_getBalance', [address, 'latest']),
    await rpc('rpc eth_getTransactionCount', 'eth_getTransactionCount', [address, 'latest']),
  ];
  return {
    address,
    block: Number(BigInt(blockHex)),
    balanceBnb: formatEther(BigInt(balHex)),
    nonce: Number(BigInt(nonceHex)),
  };
}

export async function price() {
  const { body } = await request('price CoinGecko BNB/USD', PRICE_URL);
  const usd = JSON.parse(body).binancecoin?.usd;
  if (usd) return usd;
  // CoinGecko answers 200 with a rate-limit body when it throttles.
  const alt = await request('price Binance BNB/USDT', 'https://data-api.binance.vision/api/v3/ticker/price?symbol=BNBUSDT');
  return Number(JSON.parse(alt.body).price);
}

export function loadKey(path = '.secrets/demo-wallet.json') {
  if (process.env.TATTLE_PRIVATE_KEY) return process.env.TATTLE_PRIVATE_KEY;
  const data = JSON.parse(readFileSync(path, 'utf8')).data[0];
  return data.private_key;
}

// Signs locally, then sends the raw transaction through the same routed RPC.
// Each RPC call is its own flow entry, so the payment can be followed step by step.
export async function pay({ key, to, amountBnb }) {
  const account = privateKeyToAccount(key);
  const steps = [];
  const step = (name, value) => steps.push({ name, value });

  const chainId = Number(BigInt(await rpc('pay eth_chainId', 'eth_chainId')));
  step('chain id', chainId);
  const nonce = Number(BigInt(await rpc('pay eth_getTransactionCount', 'eth_getTransactionCount', [account.address, 'pending'])));
  step('nonce', nonce);
  const gasPrice = BigInt(await rpc('pay eth_gasPrice', 'eth_gasPrice'));
  step('gas price (wei)', gasPrice.toString());

  // Signed locally. A wallet client would pick the chain's default RPC for
  // itself, which is a clearnet request the agent never asked for.
  const t0 = performance.now();
  const raw = await account.signTransaction({
    to,
    value: parseEther(amountBnb),
    nonce,
    gas: 21000n,
    gasPrice,
    chainId,
  });
  step('signed locally (ms)', Math.round(performance.now() - t0));

  let hash = null;
  let sendError = null;
  try {
    hash = await rpc('pay eth_sendRawTransaction', 'eth_sendRawTransaction', [raw]);
    step('tx hash', hash);
  } catch (e) {
    sendError = e.message;
    step('broadcast rejected', sendError);
  }

  let receipt = null;
  if (hash) {
    for (let i = 0; i < 20 && !receipt; i++) {
      receipt = await rpc('pay eth_getTransactionReceipt', 'eth_getTransactionReceipt', [hash]);
      if (!receipt) await new Promise((r) => setTimeout(r, 3000));
    }
    if (receipt) step('receipt status', receipt.status);
  }
  return { from: account.address, to, amountBnb, hash, sendError, receipt, steps };
}
