// data/voters.json -> build Merkle tree -> data/merkle.json (root + per-address proofs)
//   node scripts/build-merkle.js
const fs = require("fs");
const path = require("path");
const { getAddress } = require("ethers");
const { StandardMerkleTree } = require("@openzeppelin/merkle-tree");

const dataDir = path.join(__dirname, "..", "data");
const votersPath = path.join(dataDir, "voters.json");
if (!fs.existsSync(votersPath)) throw new Error("data/voters.json not found. Run make-voters.js first");

// Normalize to checksum addresses (avoids proof lookups failing because of letter-case differences)
const voters = JSON.parse(fs.readFileSync(votersPath, "utf8")).map(getAddress);
if (new Set(voters).size !== voters.length) throw new Error("voters.json contains duplicate addresses");
if (voters.length < 2) throw new Error("at least 2 voters are required");

// leaf = keccak256(keccak256(abi.encode(address)))  <- same rule as _verify() in the contract
const tree = StandardMerkleTree.of(voters.map((a) => [a]), ["address"]);

const proofs = {};
for (const [i, [addr]] of tree.entries()) proofs[addr] = tree.getProof(i);

fs.writeFileSync(
  path.join(dataDir, "merkle.json"),
  JSON.stringify({ root: tree.root, count: voters.length, voters, proofs }, null, 2)
);
fs.writeFileSync(path.join(dataDir, "tree.json"), JSON.stringify(tree.dump(), null, 2));

console.log(`voters : ${voters.length}`);
console.log(`root   : ${tree.root}`);
console.log("saved  : data/merkle.json (used by the frontend for proof lookup), data/tree.json");
