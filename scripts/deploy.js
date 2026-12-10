// Deploy script:  npx hardhat run scripts/deploy.js --network <localhost|sepolia>
// The election settings are read from election.config.js + data/merkle.json and fixed in the constructor.
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");
const config = require("../election.config.js");

async function main() {
  const { ethers, network, artifacts } = hre;

  const merklePath = path.join(__dirname, "..", "data", "merkle.json");
  if (!fs.existsSync(merklePath)) throw new Error("data/merkle.json not found. Run build-merkle.js first");
  const merkle = JSON.parse(fs.readFileSync(merklePath, "utf8"));

  if (config.candidates.length !== 3) throw new Error("There must be exactly 3 candidates");

  // Time calculation: based on the chain's latest block timestamp, not the local clock
  // (avoids clock drift problems on local nodes)
  const latest = await ethers.provider.getBlock("latest");
  let start, end;
  if (process.env.START_TIME && process.env.END_TIME) {
    start = Number(process.env.START_TIME);
    end = Number(process.env.END_TIME);
  } else {
    const delay = Number(process.env.START_DELAY_SEC ?? config.startDelaySec);
    const duration = Number(process.env.DURATION_SEC ?? config.durationSec);
    start = latest.timestamp + delay;
    end = start + duration;
  }

  const [deployer] = await ethers.getSigners();
  console.log(`network  : ${network.name}`);
  console.log(`deployer : ${deployer.address}`);
  console.log(`voters   : ${merkle.count}   root: ${merkle.root}`);
  console.log(`period   : ${new Date(start * 1000).toISOString()} ~ ${new Date(end * 1000).toISOString()}`);

  const Factory = await ethers.getContractFactory("MerkleVoting");
  const voting = await Factory.deploy(config.name, config.candidates, merkle.root, start, end);
  await voting.waitForDeployment();
  const receipt = await voting.deploymentTransaction().wait();
  const address = await voting.getAddress();
  console.log(`deployed : ${address}  (block ${receipt.blockNumber})`);

  // Save deployment info + ABI -> used by the frontend and the verification script
  const outDir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(outDir, { recursive: true });
  const info = {
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    address,
    deployBlock: receipt.blockNumber,
    txHash: receipt.hash,
    deployer: deployer.address,
    electionName: config.name,
    candidates: config.candidates,
    merkleRoot: merkle.root,
    startTime: start,
    endTime: end,
  };
  fs.writeFileSync(path.join(outDir, `${network.name}.json`), JSON.stringify(info, null, 2));
  const artifact = await artifacts.readArtifact("MerkleVoting");
  fs.writeFileSync(path.join(outDir, "MerkleVoting.abi.json"), JSON.stringify(artifact.abi, null, 2));
  console.log(`saved    : deployments/${network.name}.json, deployments/MerkleVoting.abi.json`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
