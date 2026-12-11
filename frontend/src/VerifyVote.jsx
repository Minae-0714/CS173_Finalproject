
import { useState } from "react";
import { JsonRpcProvider, Contract } from "ethers";
import { ethers } from "ethers";

import abi from "./abi/MerkleVoting.abi.json";
import deployment from "./deployment.json";

const provider = new ethers.JsonRpcProvider(
  "https://ethereum-sepolia-rpc.publicnode.com"
);

const contract = new Contract(
  deployment.address,
  abi,
  provider
);

export default function VerifyVote() {
  const [hash, setHash] = useState("");
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function verify() {
    setResult(null);
    setMessage("Verifying...");
    setLoading(true);

    try {
      const txHash = hash.trim();

      if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
        throw new Error("Invalid transaction hash.");
      }

      const receipt =
        await provider.getTransactionReceipt(txHash);

      if (!receipt) {
        throw new Error(
          "Transaction not found or not confirmed."
        );
      }

      if (receipt.status !== 1) {
        throw new Error("Transaction failed.");
      }

      if (
        receipt.to?.toLowerCase() !==
        deployment.address.toLowerCase()
      ) {
        throw new Error(
          "Transaction belongs to another contract."
        );
      }

      const candidates = await contract.getCandidates();

      for (const log of receipt.logs) {
        if (
          log.address.toLowerCase() !==
          deployment.address.toLowerCase()
        ) {
          continue;
        }

        const event = contract.interface.parseLog(log);

        if (event?.name === "VoteCast") {
          setResult({
            voter: event.args.voter,
            candidate:
              candidates[Number(event.args.candidateId)],
            block: receipt.blockNumber,
            hash: receipt.hash
          });

          setMessage("Vote successfully verified.");
          return;
        }
      }

      throw new Error("No voting event found.");

    } catch (error) {
      setMessage(error.shortMessage || error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card mb-4">
      <div className="card-body">

        <h5 className="section-title">
          <i className="bi bi-shield-check text-purple me-2"></i>
          Verify a Transaction
        </h5>

        <p className="text-secondary small">
          Independently verify a recorded vote
          on the blockchain.
        </p>

        <label
          htmlFor="transactionHash"
          className="form-label fw-semibold"
        >
          Transaction Hash
        </label>

        <div className="input-group mb-3">

          <input
            id="transactionHash"
            type="text"
            className="form-control"
            placeholder="Enter transaction hash (0x...)"
            value={hash}
            disabled={loading}
            onChange={(e) => {
              setHash(e.target.value);
              setResult(null);
              setMessage("");
            }}
          />

          <button
            className="btn btn-purple px-4"
            onClick={verify}
            disabled={!hash.trim() || loading}
          >
            {loading ? (
              <>
                <span className="spinner-border spinner-border-sm me-2"></span>
                Verifying...
              </>
            ) : (
              <>
                <i className="bi bi-search me-2"></i>
                Verify
              </>
            )}
          </button>

        </div>

        {message && (
          <div
            className={`alert ${
              result
                ? "alert-success"
                : loading
                ? "alert-info"
                : "alert-warning"
            }`}
            role="status"
          >
            <i
              className={`bi me-2 ${
                result
                  ? "bi-check-circle-fill"
                  : "bi-info-circle"
              }`}
            ></i>

            {message}
          </div>
        )}

        {result && (
          <div className="border rounded-3 p-3 mt-3">

            <h6 className="fw-bold mb-3">
              Verified Transaction Details
            </h6>

            <div className="row g-3">

              <div className="col-md-8">
                <small className="text-secondary">
                  Voter address
                </small>

                <div className="wallet-address mt-1">
                  {result.voter}
                </div>
              </div>

              <div className="col-md-4">
                <small className="text-secondary">
                  Block number
                </small>

                <div className="fw-semibold">
                  #{result.block}
                </div>
              </div>

              <div className="col-md-8">
                <small className="text-secondary">
                  Selected candidate
                </small>

                <div className="fw-semibold mt-1">
                  {result.candidate}
                </div>
              </div>

              <div className="col-md-4">
                <small className="text-secondary">
                  Status
                </small>

                <div>
                  <span className="badge text-bg-success">
                    Confirmed
                  </span>
                </div>
              </div>

              <div className="col-12">
                <small className="text-secondary">
                  Transaction hash
                </small>

                <div className="transaction-hash mt-2">
                  {result.hash}
                </div>
              </div>

            </div>
          </div>
        )}

      </div>
    </div>
  );
}
