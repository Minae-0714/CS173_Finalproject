# Merkle-Whitelisted Voting DApp: Blockchain Part

Smart contract + offline scripts for a simulated election (Hardhat 2 / Solidity 0.8.24 / OpenZeppelin 5).

## Quick start (local)

```bash
npm install
npm test                      # 13 contract tests

npm run voters:local          # 1. synthetic voters (15) -> data/voters.json
npm run merkle                # 2. Merkle root/proofs -> data/merkle.json
npm run node                  # 3. (terminal A) start a local chain
npm run deploy:local          # 4. (terminal B) deploy -> deployments/localhost.json + ABI
npm run simulate              # 5. run the mock election automatically (includes time travel)
npm run verify:local          # 6. independent verification (event recount vs on-chain tally)
```

## Deploying to Sepolia

```bash
cp .env.example .env          # fill in SEPOLIA_RPC_URL and DEPLOYER_PRIVATE_KEY (test-only wallet!)
npm run voters:testnet        # creates random wallets (keys: data/testnet-wallets.private.json, never commit)
npm run merkle
# Send a small amount of Sepolia ETH to every voter address so they can pay gas
START_DELAY_SEC=300 DURATION_SEC=86400 npm run deploy:sepolia
npm run verify:sepolia
```
Use the `LOG_CHUNK` environment variable to change the getLogs chunk size used by verify (default 2000 blocks). Lower it if your RPC provider limits the block range.

## What to hand over to the frontend team

| File | Purpose |
|---|---|
| `deployments/<network>.json` | Contract address, chainId, start/end time, candidate names, deploy block |
| `deployments/MerkleVoting.abi.json` | ABI |
| `data/merkle.json` | Look up a Merkle proof with `proofs[checksumAddress]` (serve it as a static file) |

Frontend call flow (ethers v6):
```js
const proof = merkle.proofs[ethers.getAddress(account)];   // missing => show "not on the voter list"
if (!proof) return;
const tx = await voting.vote(candidateId, proof);          // MetaMask signing popup
const receipt = await tx.wait();                           // receipt.hash = the vote receipt
```
View functions: `phase()` (0 = pending, 1 = open, 2 = closed), `getCandidates()`, `getTally()`, `totalVotes()`, `hasVoted(addr)`, `getVote(addr)`, `isEligible(addr, proof)`.
Event: `VoteCast(voter indexed, candidateId indexed)`

## Mapping to the feedback requirements

| Requirement | Implementation |
|---|---|
| One election per deployment, one contest, 3 fixed candidates | Constructor takes `string[3]`, `CANDIDATE_COUNT = 3` |
| One vote per wallet, no changing a vote | `hasVoted` check |
| Fixed Merkle root | `immutable merkleRoot` (no setter after deployment) |
| Fixed opening and closing times | `immutable startTime/endTime`, `phase()` |
| Running tally + final totals after closing | `getTally()` (public even while voting is open) |
| No admin dashboard, configuration via deployment scripts | `election.config.js` + `deploy.js`, no admin in the contract |
| Independent verification | `verify.js` (recomputes root from the list, recounts events, checks rules) |
| Local network + public testnet | `localhost`, `sepolia` |

## Design notes (usable for the "limitations analysis" in the report)

- Time window, eligibility and duplicate checks are all enforced in the contract, because frontend-only validation can be bypassed by calling the contract directly.
- Leaves are `keccak256(keccak256(abi.encode(addr)))` (double hash), identical to OpenZeppelin's `StandardMerkleTree`; this prevents passing off an inner node as a leaf.
- Public ballot: who voted for whom is visible through `getVote()` and the events. A secret ballot would need a separate design (e.g. zero-knowledge proofs), which is out of scope for this project.
- What blockchain recording does not solve: linking wallet addresses to real people (you must trust whoever prepares the voter list), coercion and vote buying, and accessibility problems caused by gas fees.
- The end time is based on `block.timestamp`, so a block producer has a few seconds of wiggle room (negligible for a mock election).
