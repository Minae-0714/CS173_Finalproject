// Local mock-election simulation:  npx hardhat run scripts/simulate.js --network localhost
// (First start `npx hardhat node` and run deploy.js --network localhost)
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

async function expectRevert(label, promise) {
  try {
    await promise;
    console.log(`  [FAIL] ${label}: should have failed but succeeded`);
    process.exitCode = 1;
  } catch (e) {
    const reason = e.revert?.name ?? e.shortMessage ?? e.message;
    console.log(`  [OK]   ${label} -> rejected (${reason})`);
  }
}

async function main() {
  const { ethers, network } = hre;
  const root = path.join(__dirname, "..");
  const info = JSON.parse(fs.readFileSync(path.join(root, "deployments", `${network.name}.json`), "utf8"));
  const merkle = JSON.parse(fs.readFileSync(path.join(root, "data", "merkle.json"), "utf8"));
  const voting = await ethers.getContractAt("MerkleVoting", info.address);

  const signers = await ethers.getSigners();
  // Local-mode convention: the i-th voter = Hardhat account #(i+1)
  const signerOf = (addr) => signers.find((s) => s.address === addr);
  const outsider = signers[signers.length - 1];

  console.log(`\n== Before the start: try to vote`);
  const first = signerOf(merkle.voters[0]);
  await expectRevert("vote before start", voting.connect(first).vote(0, merkle.proofs[first.address]));

  console.log(`\n== Voting opens (time travel)`);
  await time.increaseTo(info.startTime);

  let casted = 0;
  for (const [i, addr] of merkle.voters.entries()) {
    if (i % 5 === 4) continue; // 1 in 5 voters abstains
    const s = signerOf(addr);
    await (await voting.connect(s).vote(i % 3, merkle.proofs[addr])).wait();
    casted++;
  }
  console.log(`  ${casted} votes cast, running tally: ${(await voting.getTally()).map(String)}`);

  console.log(`\n== Attempts that violate the rules`);
  await expectRevert("duplicate vote", voting.connect(first).vote(1, merkle.proofs[first.address]));
  await expectRevert("address outside the whitelist", voting.connect(outsider).vote(0, merkle.proofs[first.address]));
  await expectRevert("nonexistent candidate", voting.connect(signerOf(merkle.voters[4])).vote(7, merkle.proofs[merkle.voters[4]]));

  console.log(`\n== Voting closes (time travel)`);
  await time.increaseTo(info.endTime);
  await expectRevert("vote after close", voting.connect(signerOf(merkle.voters[4])).vote(0, merkle.proofs[merkle.voters[4]]));

  const names = await voting.getCandidates();
  const tally = await voting.getTally();
  console.log(`\n== Final result (${await voting.totalVotes()} votes total)`);
  names.forEach((n, i) => console.log(`  ${n}: ${tally[i]}`));
  console.log(`\nNext: npx hardhat run scripts/verify.js --network ${network.name}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
