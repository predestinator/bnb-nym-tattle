# Tattle: BNB Privacy Hackathon, Nym track

Event: https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon (Nym track, $10,000; submit on HackQuest by Jan 15 2027 23:59 UTC = Jan 16 05:29 IST).
Judging: network-flow coverage 30%, routing report 25%, end-to-end on BNB Chain 25%, BNB stack use 20%.
Required: list each outbound flow as mixnet/clearnet with reasons for exceptions; echo-service source IP with vs without mixnet; a check that detects/prevents routing bypass; latency for 3+ real flows with vs without mixnet.
Submission needs: repo, app website, X post introducing it (draft only, Sahil OKs and posts), video pitch.
Out of scope for the track: grid trading, MEV swaps, bulk uploads, B402, onchain address privacy.

## What we build
A small BNB Chain agent (BSC testnet) that does one plain job: watch an address, read balances and a price, and send a testnet BNB payment when asked. The product is its network shadow. Every outbound flow goes through Nym (mix-fetch / smolmix). A tripwire wraps the process so any socket that is not going through Nym gets blocked and written to the report. The report page shows each flow, the IP an echo service saw with and without the mixnet, and latency per flow next to the speed-of-light floor from Goa to the RPC's region (profile idea 19, cable-aware traceroute; idea 39, follow one payment from keypress to packet).

## Rules
- Grounded in /workspace/profile/sahil_profile.md; no MAYA; no generic chatbot framing.
- Private repo under github.com/predestinator; never make public without Sahil's OK.
- Run humanizer and deai-code passes on README and code. Free tools only.
- Show Sahil the project and do one short KT pass before anything goes out.
- Deliver: code + tests, README, routing report (markdown + page), demo video (<=3 min), SUBMISSION.md with all HackQuest fields filled, X post draft.
