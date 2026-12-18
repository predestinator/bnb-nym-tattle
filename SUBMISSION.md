# HackQuest submission: Tattle

Status: draft. Nothing has been submitted on HackQuest yet. Sahil approved making the repo and report page public on 18 Dec 2026. The repo is public, and the routing report is hosted on GitHub Pages.

| Field | Value |
|---|---|
| Hackathon | BNB Privacy Hackathon (https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) |
| Track | Nym: Network Privacy for Wallets, Apps and Agents ($10,000) |
| Project name | Tattle |
| One-liner | A BNB Chain testnet agent that routes its requests through the Nym mixnet and reports every outbound flow, with a tripwire that blocks anything going around the mixnet. |
| Project logo | `demo/logo.png` |
| Sector | Infrastructure, privacy, agents |
| Contact email | sahil.netwin@gmail.com |
| Team | Sahil Bhalerao (solo) |
| GitHub | https://github.com/predestinator |
| Project codebase | https://github.com/predestinator/bnb-nym-tattle (public) |
| App website | https://predestinator.github.io/bnb-nym-tattle/report/ (routing report; also [report.json](https://predestinator.github.io/bnb-nym-tattle/report/report.json) and [routing-report.md](https://predestinator.github.io/bnb-nym-tattle/report/routing-report.md)) |
| X post introducing the product | Draft in `X_POST_DRAFT.md`. Not posted; Sahil OKs and posts. |
| Video pitch | `demo/tattle-demo.mp4` (2:46), also at https://predestinator.github.io/bnb-nym-tattle/demo/tattle-demo.mp4 |
| Network | BNB Smart Chain testnet (chain id 97), RPC https://bsc-testnet-rpc.publicnode.com |
| Demo wallet | 0xf53aB702e6ebcd64543BBB2530C14CD5c5c61eC0 (unfunded) |
| Deadline | Jan 15 2027 23:59 UTC (Jan 16 2027 05:29 IST) |

## Description

Tattle watches a BNB Smart Chain testnet address, reads its balance and the BNB price, and sends a testnet payment when asked. Every request goes through `mixFetch` from Nym's `@nymproject/mix-fetch`, with no clearnet fallback. A tripwire wraps the process: once the tunnel setup is over, any TCP connection to a host other than the Nym tunnel hosts is refused and logged, and the `net.client.socket` diagnostics channel logs connection attempts separately. The routing report lists each outbound flow as mixnet or clearnet with the reason for each clearnet flow, compares the source IP an echo service sees on both paths, shows the bypass check, and puts the latency of three flows next to the speed-of-light floor from Goa.

## Inspiration

RPC providers see which IP checked which address and which IP broadcast which transaction. A mixnet hides that link, but only if every request really goes through it. Tattle is built to show that, and to refuse to run when it cannot.

## How it is built

Node.js, `@nymproject/mix-fetch` 3.1.2 (smolmix), viem for local transaction signing, and the Node diagnostics channel. The report is written as markdown, JSON and a static HTML page.

## Judging criteria, and where each is answered

| Criterion | Weight | Where |
|---|---|---|
| Network-flow coverage | 30% | Report part 1 lists the RPC calls, the price call, the echo checks, the DNS and geo lookups for the light floor, and the tunnel's own nym-api and gateway connections. |
| Routing report | 25% | `report/routing-report.md` and `report/index.html`, in Nym's four-part format. |
| End-to-end on BNB Chain | 25% | Watch, price and payment code on BSC testnet. In this build the chain calls ran on the direct route because the tunnel could not come up (see below). |
| BNB stack use | 20% | BSC testnet JSON-RPC (chain 97), signed legacy transactions, public BSC testnet RPC. |

## Known gaps before submitting

- The mixnet tunnel did not come up from the build machine. Its egress proxy drops TLS on ports other than 443, and Nym entry gateways use wss on port 9001. No request went through the mixnet, so the mixnet source IP and mixnet latency are missing. Run `node src/cli.mjs report` on a network that allows port 9001 to fill them in.
- The demo wallet has no tBNB. The BNB testnet faucet needs an hCaptcha, so the signed payment was rejected with "insufficient funds". Fund 0xf53aB702e6ebcd64543BBB2530C14CD5c5c61eC0 to get a confirmed transaction.
- The Cloudflare Pages deploy could not run: the only Cloudflare API token on the build machine belongs to a different account (Vitti), not Sahil's account 9cce852150affe46d8af0f5af18b7a30. The report is served from GitHub Pages instead.
- The X post is still a draft and has not been posted.
