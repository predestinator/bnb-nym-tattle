# Tattle

Tattle is a small agent for BNB Smart Chain testnet. It watches an address, reads the balance and the BNB price, and sends a testnet BNB payment when asked. What it adds is a record of its own network traffic: every outbound request is meant to go through the Nym mixnet, a tripwire stops any socket that tries to go around it, and a routing report shows what happened.

It was built for the Nym track of the BNB Privacy Hackathon (network privacy for wallets, apps and agents).

## Why

An RPC provider sees the IP address behind every balance check and every transaction broadcast, even when the chain data itself is public. Routing those calls through a mixnet hides the IP from the provider. A library can quietly open its own connection, so an app needs a way to know whether the routing actually happened. Tattle makes that check the product.

Two ideas from my notes shaped the report. The cable-aware traceroute idea puts a speed-of-light floor next to each measured latency. The "three PCs" idea follows one payment from the keypress to the packet, so the payment section lists each RPC call the payment made.

## How it works

- `src/net.mjs` is the only place the agent makes requests, and it sends them through `mixFetch` from `@nymproject/mix-fetch` (smolmix). There is no fallback to the native `fetch`.
- `src/tripwire.mjs` wraps `net.Socket.prototype.connect`. Once armed, any connection to a host other than the Nym tunnel hosts (the nym-api and the entry gateway) and loopback is refused before it leaves, and written to the log. It also subscribes to the `net.client.socket` diagnostics channel, the bypass check Nym documents for Node.js, so attempts are logged by a second, independent mechanism.
- `src/agent.mjs` does the chain work: `eth_blockNumber`, `eth_getBalance`, `eth_getTransactionCount`, the price from CoinGecko (Binance market data as a fallback), and a payment signed locally with viem and broadcast with `eth_sendRawTransaction`.
- `src/cli.mjs report` runs the whole sequence and writes the routing report as JSON, markdown and an HTML page.

The report has the four parts Nym asks for: outbound flows marked mixnet or clearnet with a reason for each clearnet flow, the source IP an echo service saw with and without the mixnet, the bypass check, and latency for three flows with and without the mixnet. It adds the light floor from Goa to each destination.

## Run it

Needs Node.js 22.17+ or 24.2+ (for the diagnostics channel) and npm.

```
npm install
npm test
node src/cli.mjs watch --address 0x...
node src/cli.mjs pay --to 0x... --amount 0.0001
node src/cli.mjs bypass
node src/cli.mjs report --runs 5
```

`pay` reads the key from `TATTLE_PRIVATE_KEY`, or from `.secrets/demo-wallet.json`, which is gitignored. The report goes to `report/`.

To open the page locally: `python3 -m http.server -d report 8000`.

## What ran and what did not

The build machine sends all traffic through an egress proxy. HTTPS on port 443 works, and WebSockets on port 443 work. The Nym entry gateways accept `wss` on port 9001, and TLS to any port other than 443 is dropped by the proxy (github.com:8443 fails the same way). Plain `ws` on port 9000 gets no reply either.

So in every run the tunnel reached `validator.nymtech.net`, opened a WebSocket to an entry gateway, and the gateway closed it during registration with "Connection closed normally". No request went through the mixnet from this machine. The agent failed closed: the watch, price and payment calls on the mixnet route stopped with "tunnel not connected" instead of falling back to clearnet.

What did run here:

- The tripwire blocked two deliberate bypasses, a native `fetch` to the RPC and a raw socket to the price API.
- The diagnostics channel saw only the tunnel setup connections in the app phase.
- Direct latency for three flows, five runs each.
- The direct echo IP, which changed between requests because of the proxy.
- The chain side on the direct route, after the mixnet attempt failed: watch, price, and a signed payment that the node rejected for insufficient funds, because the demo wallet holds no tBNB.

The mixnet source IP, the mixnet latency and a payment over the mixnet need a network that allows TLS on port 9001. On such a network the same `report` command fills those in.

## Files

- `src/`: agent, tripwire, report and page code
- `test/`: tests for the tripwire, the floor maths, the report and the payment path
- `report/`: routing report (`routing-report.md`, `index.html`, `report.json`)
- `demo/`: demo video, screenshots and terminal logs
- `SUBMISSION.md`: HackQuest fields
- `X_POST_DRAFT.md`: draft post, not posted
