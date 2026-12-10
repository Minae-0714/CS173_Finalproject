// Independent verification:  npx hardhat run scripts/verify.js --network <localhost|sepolia>
// Does not trust the tally reported by the contract: it recomputes everything from the event log + voter list.
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");
const { StandardMerkleTree } = require("@openzeppelin/merkle-tree");
const { getAddress } = require("ethers");

async function main() {
  const { ethers, network } = hre;
  const root = path.join(__dirname, "..");
  const info = JSON.parse(fs.readFileSync(path.join(root, "deployments", `${network.name}.json`), "utf8"));
  const voterList = JSON.parse(fs.readFileSync(path.join(root, "data", "voters.json"), "utf8")).map(getAddress);
  const voting = await ethers.getContractAt("MerkleVoting", info.address);

  const checks = [];
  const check = (name, ok, detail = "") => {
    checks.push(ok);
    console.log(`  [${ok ? "PASS" : "FAIL"}] ${name}${detail ? "  " + detail : ""}`);
  };

  // 1) Recompute the Merkle root from the public voter list -> does it match the root fixed in the contract?
  const recomputedRoot = StandardMerkleTree.of(voterList.map((a) => [a]), ["address"]).root;
  check("voter list -> recomputed Merkle root == on-chain root", recomputedRoot === (await voting.merkleRoot()));

  // 2) Collect all VoteCast events (queried in chunks because RPC providers limit the getLogs range)
  const chunk = Number(process.env.LOG_CHUNK || 2000);
  const latestBlock = await ethers.provider.getBlockNumber();
  const events = [];
  for (let from = info.deployBlock; from <= latestBlock; from += chunk) {
    const to = Math.min(from + chunk - 1, latestBlock);
    events.push(...(await voting.queryFilter(voting.filters.VoteCast(), from, to)));
  }
  console.log(`\n  Collected ${events.length} VoteCast events (blocks ${info.deployBlock} ~ ${latestBlock})`);

  // 3) Recount from events + rule checks
  const tally = [0, 0, 0];
  const seen = new Set();
  let allEligible = true;
  let noDup = true;
  let stateMatches = true;
  for (const ev of events) {
    const voter = getAddress(ev.args.voter);
    const cid = Number(ev.args.candidateId);
    if (!voterList.includes(voter)) allEligible = false;
    if (seen.has(voter)) noDup = false;
    seen.add(voter);
    tally[cid]++;
    if (Number(await voting.getVote(voter)) !== cid) stateMatches = false;
  }
  check("every voter is on the voter list", allEligible);
  check("no duplicate voters", noDup);
  check("events match the stored contract state (getVote)", stateMatches);

  // 4) Compare with the contract's tally
  const onchain = (await voting.getTally()).map(Number);
  check("recounted tally == getTally()", tally.every((n, i) => n === onchain[i]), `recount=[${tally}] on-chain=[${onchain}]`);
  check("totalVotes == number of events", Number(await voting.totalVotes()) === events.length);

  // 5) Turnout
  console.log(`\n  Turnout: ${events.length} / ${voterList.length}`);
  const names = await voting.getCandidates();
  names.forEach((n, i) => console.log(`  ${n}: ${tally[i]}`));

  const ok = checks.every(Boolean);
  console.log(`\nResult: ${ok ? "verification passed" : "mismatch found"}`);
  if (!ok) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
