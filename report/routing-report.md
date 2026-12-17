# Tattle routing report

Run started 2026-12-17T03:41:11.154Z, finished 2026-12-17T03:41:17.564Z. Node v24.22.3.

The Nym tunnel did not come up. Setup failed after 2218 ms: tunnel error: gateway selection error: experienced an issue with internal client components: gateway client error: There was a network error: Connection closed normally

Attempts: 2. Each attempt reached the nym-api and opened a WebSocket to an entry gateway, and each gateway closed it during registration.

## 1. Outbound flows

| Flow | Host | Route | Calls | Failed | Reason for clearnet |
|---|---|---|---|---|---|
| rpc eth_blockNumber | bsc-testnet-rpc.publicnode.com | mixnet | 1 | 1 |  |
| price CoinGecko BNB/USD | api.coingecko.com | mixnet | 1 | 1 |  |
| pay eth_chainId | bsc-testnet-rpc.publicnode.com | mixnet | 1 | 1 |  |
| echo direct api.ipify.org | api.ipify.org | direct | 6 | 0 | Direct run of an app flow in the baseline phase, because the tunnel was down. Listed so the clearnet use is visible. |
| rpc eth_blockNumber | bsc-testnet-rpc.publicnode.com | direct | 6 | 0 | Direct run of an app flow in the baseline phase, because the tunnel was down. Listed so the clearnet use is visible. |
| rpc eth_getBalance | bsc-testnet-rpc.publicnode.com | direct | 6 | 0 | Direct run of an app flow in the baseline phase, because the tunnel was down. Listed so the clearnet use is visible. |
| price CoinGecko BNB/USD | api.coingecko.com | direct | 6 | 1 | Direct run of an app flow in the baseline phase, because the tunnel was down. Listed so the clearnet use is visible. |
| dns lookup bsc-testnet-rpc.publicnode.com | dns.google | direct | 1 | 0 | Lookups for the light floor, run direct in the baseline phase because the tunnel was down. |
| geo lookup 104.20.24.117 | ipinfo.io | direct | 1 | 0 | Lookups for the light floor, run direct in the baseline phase because the tunnel was down. |
| dns lookup api.coingecko.com | dns.google | direct | 1 | 0 | Lookups for the light floor, run direct in the baseline phase because the tunnel was down. |
| geo lookup 104.20.41.132 | ipinfo.io | direct | 1 | 0 | Lookups for the light floor, run direct in the baseline phase because the tunnel was down. |
| rpc eth_getTransactionCount | bsc-testnet-rpc.publicnode.com | direct | 1 | 0 | Direct run of an app flow in the baseline phase, because the tunnel was down. Listed so the clearnet use is visible. |
| price Binance BNB/USDT | data-api.binance.vision | direct | 1 | 0 | Direct run of an app flow in the baseline phase, because the tunnel was down. Listed so the clearnet use is visible. |
| pay eth_chainId | bsc-testnet-rpc.publicnode.com | direct | 1 | 0 | Direct run of an app flow in the baseline phase, because the tunnel was down. Listed so the clearnet use is visible. |
| pay eth_getTransactionCount | bsc-testnet-rpc.publicnode.com | direct | 1 | 0 | Direct run of an app flow in the baseline phase, because the tunnel was down. Listed so the clearnet use is visible. |
| pay eth_gasPrice | bsc-testnet-rpc.publicnode.com | direct | 1 | 0 | Direct run of an app flow in the baseline phase, because the tunnel was down. Listed so the clearnet use is visible. |
| pay eth_sendRawTransaction | bsc-testnet-rpc.publicnode.com | direct | 1 | 0 | Direct run of an app flow in the baseline phase, because the tunnel was down. Listed so the clearnet use is visible. |
| nym-api topology and entry gateway list | validator.nymtech.net | clearnet | 1 |  | The tunnel itself. The client needs the network topology before it can send a packet into the mixnet. |
| entry gateway connection (WebSocket) | nym-exit.cy.avril14th.org, gateway.pedromadeira.dev | clearnet | 2 |  | The tunnel itself. This connection carries the mixnet packets. The gateway sees the client IP, not the destinations. |
| operating system DNS lookups | local resolver, then the egress proxy | clearnet |  |  | Lookups for the nym-api and gateway names happen before any tunnel exists. Lookups for app destinations run inside the tunnel through DNS over HTTPS. |

## 2. Source IP seen by an echo service

| Echo service | Mixnet | Direct |
|---|---|---|
| https://api.ipify.org | not tried | 104.28.250.x (address A) |

Result: NOT MEASURED. The mixnet path could not be measured because the tunnel did not come up, so there is no mixnet address to compare.

Direct echo repeated 5 times against https://api.ipify.org: 2 different addresses (104.28.218.x (address B), 104.28.250.x (address A)).

Direct addresses are masked to the first three octets or groups, and each distinct address gets a letter.

## 3. Bypass check

Mechanism: Tattle tripwire. It wraps `net.Socket.prototype.connect` to refuse clearnet connections once armed, and subscribes to the `net.client.socket` diagnostics channel, the check Nym documents for Node.js, to log attempts on its own.

| Host | Port | Phase | Seen by | Result |
|---|---|---|---|---|
| validator.nymtech.net | 443 | setup | diagnostics | tunnel setup, 1 |
| nym-exit.cy.avril14th.org | 9001 | setup | diagnostics | tunnel setup, 1 |
| gateway.pedromadeira.dev | 9001 | setup | diagnostics | tunnel setup, 1 |
| api.ipify.org | 443 | baseline | diagnostics | declared baseline, 2 |
| bsc-testnet-rpc.publicnode.com | 443 | baseline | diagnostics | declared baseline, 2 |
| api.coingecko.com | 443 | baseline | diagnostics | declared baseline, 1 |
| dns.google | 443 | baseline | diagnostics | declared baseline, 1 |
| ipinfo.io | 443 | baseline | diagnostics | declared baseline, 1 |
| data-api.binance.vision | 443 | baseline | diagnostics | declared baseline, 1 |
| bsc-testnet-rpc.publicnode.com | 443 | app | connect wrapper | blocked |
| api.coingecko.com | 443 | app | connect wrapper | blocked |

Result: PASS, no app-phase TCP connection went to a host other than the tunnel hosts.

Deliberate bypass attempts blocked by the tripwire: 2.

Limits: the diagnostics channel sees new TCP connections only, so a request on a reused socket, UDP and other threads do not show. Tunnel hosts stay allowed after setup. The connect wrapper stops a bypass from this process, but a child process would need the tripwire loaded too. DNS lookups by the operating system are not sockets of this process.

## 4. Latency

Tunnel setup: failed after 2218 ms.

| Flow | Host | Mixnet median ms | Direct median ms | Runs (mixnet/direct) | Light floor ms | Direct / floor |
|---|---|---|---|---|---|---|
| rpc eth_blockNumber | bsc-testnet-rpc.publicnode.com | not run | 23 | 0/5 | 135.6 | 0.2 |
| rpc eth_getBalance | bsc-testnet-rpc.publicnode.com | not run | 22 | 0/5 | 135.6 | 0.2 |
| price CoinGecko BNB/USD | api.coingecko.com | not run | 53 | 0/5 | 135.6 | 0.4 |

The light floor is the round trip on the great circle from Goa at the speed of light in fibre (about 204,000 km/s). Destinations are located from the address a DNS over HTTPS lookup returns, and ipinfo places both Cloudflare addresses in San Francisco.

The direct medians come in under that floor (rpc eth_blockNumber 23 ms, rpc eth_getBalance 22 ms, price CoinGecko BNB/USD 53 ms). Light cannot do that, so the requests are not travelling to San Francisco. This box sends all outbound traffic through an egress proxy, and the proxy most likely answers from a cache or keeps warm connections to the CDN, or the anycast address is served from somewhere much closer to Goa. Treat the floor as a reference line for the mixnet comparison, and treat these direct numbers as the time to the proxy's answer.

| Host | Address | Location | Network | Distance km | Floor ms |
|---|---|---|---|---|---|
| bsc-testnet-rpc.publicnode.com | 104.20.24.117 | San Francisco, US | AS13335 Cloudflare, Inc. | 13845 | 135.6 |
| api.coingecko.com | 104.20.41.132 | San Francisco, US | AS13335 Cloudflare, Inc. | 13845 | 135.6 |

## 5. One payment, step by step

Watched 0xf53aB702e6ebcd64543BBB2530C14CD5c5c61eC0 at block 148932290: balance 0 tBNB, nonce 0. BNB price: 433.82 USD.

Payment of 0.0001 tBNB from 0xf53aB702e6ebcd64543BBB2530C14CD5c5c61eC0 to 0x000000000000000000000000000000000000dEaD, route direct (tunnel down, baseline phase).

| Step | Value |
|---|---|
| chain id | 97 |
| nonce | 0 |
| gas price (wei) | 100000000 |
| signed locally (ms) | 3 |
| broadcast rejected | rpc eth_sendRawTransaction failed (200): insufficient funds for gas * price + value: have 0 want 102100000000000 |
