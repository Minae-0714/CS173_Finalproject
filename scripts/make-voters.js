// Generate synthetic voter addresses -> data/voters.json
//   node scripts/make-voters.js local 15     (local: uses Hardhat default accounts #1..#N)
//   node scripts/make-voters.js testnet 15   (testnet: creates random wallets, private keys saved to a separate file)
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const mode = process.argv[2] || "local";
const count = Number(process.argv[3] || 15);
const HARDHAT_MNEMONIC = "test test test test test test test test test test test junk";
const dataDir = path.join(__dirname, "..", "data");

if (!["local", "testnet"].includes(mode)) throw new Error("mode must be 'local' or 'testnet'");
if (!Number.isInteger(count) || count < 1) throw new Error("count must be an integer >= 1");
if (mode === "local" && count > 25) {
  throw new Error("local mode supports at most 25 voters (some of the 30 Hardhat accounts are reserved for the deployer/outsider)");
}

fs.mkdirSync(dataDir, { recursive: true });
let addresses;

if (mode === "local") {
  // Account #0 = deployer, #1..#N = voters (same default mnemonic as hardhat.config.js)
  addresses = Array.from({ length: count }, (_, i) =>
    ethers.HDNodeWallet.fromPhrase(HARDHAT_MNEMONIC, undefined, `m/44'/60'/0'/0/${i + 1}`).address
  );
} else {
  const wallets = Array.from({ length: count }, () => ethers.Wallet.createRandom());
  addresses = wallets.map((w) => w.address);
  // Test-only keys. Import them into MetaMask and never commit them (covered by .gitignore)
  fs.writeFileSync(
    path.join(dataDir, "testnet-wallets.private.json"),
    JSON.stringify(wallets.map((w) => ({ address: w.address, privateKey: w.privateKey })), null, 2)
  );
  console.log("Private keys saved to data/testnet-wallets.private.json (send Sepolia ETH to each address so they can pay gas)");
}

fs.writeFileSync(path.join(dataDir, "voters.json"), JSON.stringify(addresses, null, 2));
console.log(`${addresses.length} voters -> data/voters.json (${mode})`);
