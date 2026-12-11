
import { useState } from "react";
import VerifyVote from "./VerifyVote";
import { ethers } from "ethers";
import {
  JsonRpcProvider,
  BrowserProvider,
  Contract,
  getAddress
} from "ethers";

import abi from "./abi/MerkleVoting.abi.json";
import deployment from "./deployment.json";

function App() {
  const [candidates, setCandidates] = useState([]);
  const [tally, setTally] = useState([]);
  const [account, setAccount] = useState("");
  const [eligible, setEligible] = useState(null);
  const [hasVoted, setHasVoted] = useState(false);
  const [selected, setSelected] = useState(null);
  const [phase, setPhase] = useState("");
  const [message, setMessage] = useState("");
  const [txHash, setTxHash] = useState("");
  const [loading, setLoading] = useState(false);

  const provider = new ethers.BrowserProvider(window.ethereum);

  const contract = new Contract(
    deployment.address,
    abi,
    provider
  );

  async function getProof(address) {
    const response = await fetch("/merkle.json");

    if (!response.ok) {
      throw new Error("Cannot load Merkle proofs.");
    }

    const merkle = await response.json();

    return merkle.proofs[getAddress(address)];
  }

  async function loadElection() {
    try {
      const names = await contract.getCandidates();
      const counts = await contract.getTally();
      const currentPhase = await contract.phase();

      setCandidates(Array.from(names));
      setTally(Array.from(counts, Number));

      setPhase(
        ["Pending", "Open", "Closed"][Number(currentPhase)]
      );

      setMessage("Election data loaded.");
    } catch (error) {
      setMessage(error.shortMessage || error.message);
    }
  }

  async function connectWallet() {
    setAccount("");
    setEligible(null);
    setHasVoted(false);
    setTxHash("");

    try {
      if (!window.ethereum) {
        throw new Error("Install MetaMask first.");
      }

      const walletProvider = new BrowserProvider(
        window.ethereum
      );

      await walletProvider.send("eth_requestAccounts", []);

      const network = await walletProvider.getNetwork();

      if (network.chainId !== 11155111n) {
        throw new Error("Switch to Sepolia.");
      }

      const signer = await walletProvider.getSigner();
      const address = await signer.getAddress();
      const proof = await getProof(address);

      setAccount(address);

      const valid = proof
        ? await contract.isEligible(address, proof)
        : false;

      setEligible(valid);
      const alreadyVoted = await contract.hasVoted(address);

setHasVoted(alreadyVoted);

if (alreadyVoted) {
  const events = await contract.queryFilter(
    contract.filters.VoteCast(),
    0,
    "latest"
  );

  const voterEvent = events.find(
    (event) =>
      event.args?.voter?.toLowerCase() ===
      address.toLowerCase()
  );

  if (voterEvent) {
    setTxHash(voterEvent.transactionHash);
  }
}

      await loadElection();

      setMessage("Wallet connected.");
    } catch (error) {
      setMessage(error.shortMessage || error.message);
    }
  }

  async function castVote() {
    if (selected === null) {
      setMessage("Select a candidate first.");
      return;
    }

    setLoading(true);

    try {
      const walletProvider = new BrowserProvider(
        window.ethereum
      );

      const network = await walletProvider.getNetwork();

      if (network.chainId !== 11155111n) {
        throw new Error("Switch to Sepolia.");
      }

      const signer = await walletProvider.getSigner();
      const address = await signer.getAddress();

      if (address !== account) {
        throw new Error("Wallet changed. Reconnect first.");
      }

      const proof = await getProof(address);

      if (!proof) {
        throw new Error("Wallet is not eligible.");
      }

      const voting = new Contract(
        deployment.address,
        abi,
        signer
      );

      if (await voting.phase() !== 1n) {
        throw new Error("Election is not open.");
      }

      if (await voting.hasVoted(address)) {
        throw new Error("You have already voted.");
      }

      setMessage("Confirm the transaction in MetaMask.");

      const tx = await voting.vote(selected, proof);

      setMessage("Waiting for confirmation...");

      const receipt = await tx.wait();

      setTxHash(receipt.hash);
      setHasVoted(true);

      await loadElection();

      setMessage("Vote successfully recorded!");

    } catch (error) {
      setMessage(error.shortMessage || error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
  <>
    {/* Navigation */}
    <nav className="navbar-custom py-3">
      <div className="container d-flex flex-wrap
                      justify-content-between
                      align-items-center gap-3">

        <div className="d-flex align-items-center gap-3">
          <div className="brand-icon">
            <i className="bi bi-check2-square"></i>
          </div>

          <div>
            <h5 className="mb-0 fw-bold">BlockVote</h5>

            <small className="text-white-50">
              CS 173 | Blockchain Election System
            </small>
          </div>
        </div>

        <button
          className="btn btn-outline-light btn-sm px-3"
          onClick={connectWallet}
          disabled={loading}
        >
          <i className="bi bi-wallet2 me-2"></i>

          {account
            ? `${account.slice(0, 6)}...${account.slice(-4)}`
            : "Connect MetaMask"}
        </button>

      </div>
    </nav>

    <main className="container py-4">

      {/* Page heading */}
      <div className="d-flex flex-wrap
                      justify-content-between
                      align-items-center gap-3 mb-4">

        <div>
          <h2 className="fw-bold mb-1">
            Student Election
          </h2>

          <p className="text-secondary mb-0">
            Blockchain-based voting portal
          </p>
        </div>

        <div className="d-flex align-items-center gap-2">
          <span
            className={`badge rounded-pill px-3 py-2 ${
              phase === "Open"
                ? "text-bg-success"
                : phase === "Closed"
                ? "text-bg-danger"
                : "text-bg-secondary"
            }`}
          >
            {phase || "Unknown"}
          </span>

          <button
            className="btn btn-outline-secondary btn-sm"
            onClick={loadElection}
            disabled={loading}
          >
            <i className="bi bi-arrow-clockwise me-1"></i>
            Refresh
          </button>
        </div>

      </div>

      {/* Statistics */}
      <div className="row g-3 mb-4">

        <div className="col-md-4">
          <div className="card stat-card">
            <div className="card-body
                            d-flex align-items-center gap-3">

              <div className="stat-icon">
                <i className="bi bi-check2-square"></i>
              </div>

              <div>
                <small className="text-secondary">
                  Total votes
                </small>

                <h3 className="fw-bold mb-0">
                  {tally.reduce((a, b) => a + b, 0)}
                </h3>
              </div>

            </div>
          </div>
        </div>

        <div className="col-md-4">
          <div className="card stat-card">
            <div className="card-body
                            d-flex align-items-center gap-3">

              <div className="stat-icon">
                <i className="bi bi-people"></i>
              </div>

              <div>
                <small className="text-secondary">
                  Candidates
                </small>

                <h3 className="fw-bold mb-0">
                  {candidates.length}
                </h3>
              </div>

            </div>
          </div>
        </div>

        <div className="col-md-4">
          <div className="card stat-card">
            <div className="card-body
                            d-flex align-items-center gap-3">

              <div className="stat-icon">
                <i className="bi bi-diagram-3"></i>
              </div>

              <div>
                <small className="text-secondary">
                  Blockchain network
                </small>

                <h5 className="fw-bold mb-0">
                  Sepolia
                </h5>
              </div>

            </div>
          </div>
        </div>

      </div>

      {/* Wallet information */}
      <div className="card mb-4">
        <div className="card-body">

          <div className="d-flex flex-wrap
                          justify-content-between
                          align-items-center gap-2 mb-3">

            <h5 className="section-title mb-0">
              <i className="bi bi-wallet2
                            text-purple me-2"></i>
              Voter Information
            </h5>

            {account && eligible !== null && (
              <span
                className={`badge rounded-pill ${
                  eligible
                    ? "text-bg-success"
                    : "text-bg-danger"
                }`}
              >
                {eligible
                  ? "Eligible voter"
                  : "Not eligible"}
              </span>
            )}

          </div>

          {account ? (
            <>
              <small className="text-secondary">
                Connected wallet
              </small>

              <p className="wallet-address mt-1 mb-3">
                {account}
              </p>

              <div
                className={`alert mb-0 ${
                  hasVoted
                    ? "alert-success"
                    : eligible
                    ? "alert-info"
                    : eligible === null
                    ? "alert-secondary"
                    : "alert-warning"
                }`}
              >
                <i
                  className={`bi me-2 ${
                    hasVoted
                      ? "bi-check-circle-fill"
                      : "bi-info-circle"
                  }`}
                ></i>

                {hasVoted
                  ? "Your ballot has been submitted."
                  : eligible
                  ? "You are eligible to cast your vote."
                  : eligible === null
                  ? "Eligibility has not been checked."
                  : "This wallet is not registered."}
              </div>
            </>
          ) : (
            <div className="text-center py-3">
              <i className="bi bi-wallet2
                            fs-1 text-secondary"></i>

              <p className="text-secondary mt-2">
                Connect your wallet to participate
                in the election.
              </p>

              <button
                className="btn btn-purple px-4"
                onClick={connectWallet}
                disabled={loading}
              >
                Connect MetaMask
              </button>
            </div>
          )}

        </div>
      </div>

      <div className="row g-4 mb-4">

        {/* Ballot */}
        <div className="col-lg-7">
          <div className="card h-100">
            <div className="card-body">

              <h5 className="section-title">
                <i className="bi bi-check2-square
                              text-purple me-2"></i>
                Cast Your Ballot
              </h5>

              <p className="text-secondary small">
                Select one candidate. Your vote cannot
                be changed after submission.
              </p>

              <div className="d-flex flex-column gap-3 mb-4">

                {candidates.length === 0 && (
                  <p className="text-secondary">
                    Click Refresh to load the candidates.
                  </p>
                )}

                {candidates.map((name, index) => (
                  <label
                    key={index}
                    className={`candidate-option ${
                      selected === index ? "selected" : ""
                    } ${
                      hasVoted || loading ? "disabled" : ""
                    }`}
                  >

                    <div className="candidate-avatar">
                      <i className="bi bi-person-fill"></i>
                    </div>

                    <div className="flex-grow-1">
                      <div className="fw-semibold">
                        {name}
                      </div>

                      <small className="text-secondary">
                        Candidate {index + 1}
                      </small>
                    </div>

                    <input
                      type="radio"
                      className="form-check-input"
                      name="candidate"
                      checked={selected === index}
                      onChange={() => setSelected(index)}
                      disabled={
                        hasVoted ||
                        loading ||
                        !eligible ||
                        phase !== "Open"
                      }
                    />

                  </label>
                ))}

              </div>

              <button
                className="btn btn-purple w-100 py-2"
                onClick={castVote}
                disabled={
                  !eligible ||
                  hasVoted ||
                  loading ||
                  selected === null ||
                  phase !== "Open"
                }
              >
                {loading ? (
                  <>
                    <span
                      className="spinner-border
                                 spinner-border-sm me-2"
                    ></span>
                    Processing transaction...
                  </>
                ) : (
                  <>
                    <i className="bi bi-check2-circle me-2"></i>

                    {hasVoted
                      ? "Ballot Already Submitted"
                      : "Submit Vote"}
                  </>
                )}
              </button>

            </div>
          </div>
        </div>

        {/* Results */}
        <div className="col-lg-5">
          <div className="card h-100">
            <div className="card-body">

              <h5 className="section-title">
                <i className="bi bi-bar-chart-fill
                              text-purple me-2"></i>
                Election Results
              </h5>

              <p className="text-secondary small mb-4">
                Vote counts retrieved from the blockchain.
              </p>

              {candidates.map((name, index) => {
                const total = tally.reduce(
                  (a, b) => a + b, 0
                );

                const count = tally[index] ?? 0;

                const percentage =
                  total === 0
                    ? 0
                    : (count / total) * 100;

                return (
                  <div className="mb-4" key={index}>

                    <div className="d-flex
                                    justify-content-between
                                    mb-2">

                      <span className="fw-semibold">
                        {name}
                      </span>

                      <span className="fw-semibold text-purple">
                        {percentage.toFixed(1)}%
                      </span>

                    </div>

                    <div
                      className="progress"
                      role="progressbar"
                      aria-label={`${name} vote percentage`}
                      aria-valuenow={percentage}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className="progress-bar"
                        style={{ width: `${percentage}%` }}
                      ></div>
                    </div>

                    <small className="text-secondary">
                      {count} {count === 1 ? "vote" : "votes"}
                    </small>

                  </div>
                );
              })}

              <hr />

              <div className="d-flex justify-content-between">
                <span className="text-secondary">
                  Total votes recorded
                </span>

                <span className="fw-bold">
                  {tally.reduce((a, b) => a + b, 0)}
                </span>
              </div>

            </div>
          </div>
        </div>

      </div>

      {/* Status message */}
      {message && (
        <div
          className="alert alert-light border mb-4"
          role="status"
        >
          <i className="bi bi-info-circle
                        text-purple me-2"></i>
          {message}
        </div>
      )}

      {/* Transaction receipt */}
      {txHash && (
        <div className="card mb-4">
          <div className="card-body">

            <h5 className="section-title">
              <i className="bi bi-receipt
                            text-purple me-2"></i>
              Transaction Receipt
            </h5>

            <span className="badge text-bg-success mb-3">
              Confirmed
            </span>

            <div className="transaction-hash mb-3">
              {txHash}
            </div>

            <button
              className="btn btn-outline-secondary btn-sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(txHash);
                  setMessage("Transaction hash copied.");
                } catch {
                  setMessage("Unable to copy transaction hash.");
                }
              }}
            >
              <i className="bi bi-copy me-2"></i>
              Copy Transaction Hash
            </button>

          </div>
        </div>
      )}

      {/* Verification */}
      <VerifyVote />

      <p className="small text-secondary text-center mt-4">
        This prototype uses public ballots. Wallet addresses
        and candidate selections are visible on the blockchain.
      </p>

      {/* Footer */}
      <footer className="text-center pt-3 pb-2 footer-text">
        <hr />

        <p className="mb-1">
          BlockVote | CS 173 Final Project
        </p>

        <p>
          Ethereum · Solidity · React · Merkle Trees
        </p>
      </footer>

    </main>
  </>
);
}

export default App;
