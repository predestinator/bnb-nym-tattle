# X post draft (not posted)

Account: @hoiltepahu. Needs Sahil's OK before posting. The repo link stays out until the repo is public.

---

Tattle is a small BNB Chain testnet agent: it watches an address, reads the BNB price, and sends a testnet payment.

The part I care about is its network shadow. Requests are meant to go through the Nym mixnet, and a tripwire blocks any socket that tries to leave without it. It then writes a routing report: every outbound flow, the IP an echo service saw, and latency next to the speed-of-light floor from Goa.

Built for the Nym track of the BNB Privacy Hackathon.

---

Note for Sahil: the build machine could not reach the Nym gateways (port 9001 is blocked by its egress proxy), so the draft does not claim measured mixnet results. Add them once a run on an open network fills in the mixnet columns.
