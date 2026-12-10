// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/**
 * @title MerkleVoting
 * @notice Voting contract for a simulated election (one deployment = one election).
 *  - Exactly 3 fixed candidates, one vote per wallet, votes cannot be changed
 *  - Voter eligibility is checked against a Merkle root fixed at deployment
 *  - The voting period (start/end time) is fixed at deployment
 *  - No admin functions: after deployment nobody can change the configuration
 */
contract MerkleVoting {
    // ------------------------------------------------------------------
    // Constants / immutable configuration
    // ------------------------------------------------------------------
    uint8 public constant CANDIDATE_COUNT = 3;

    bytes32 public immutable merkleRoot;
    uint64 public immutable startTime;
    uint64 public immutable endTime;

    string public electionName;
    string[3] private _candidateNames;

    // ------------------------------------------------------------------
    // State
    // ------------------------------------------------------------------
    uint256[3] private _tally;
    uint256 public totalVotes;

    mapping(address => bool) public hasVoted;
    mapping(address => uint8) private _voteOf; // only meaningful when hasVoted == true

    enum Phase {
        Pending, // before the start time
        Open, // voting in progress
        Closed // after the end time
    }

    // ------------------------------------------------------------------
    // Events / errors
    // ------------------------------------------------------------------
    /// @dev Basis for independent verification: the full tally can be recomputed from these logs alone.
    event VoteCast(address indexed voter, uint8 indexed candidateId);

    error InvalidConfig();
    error ElectionNotOpen(Phase current);
    error InvalidCandidate();
    error AlreadyVoted();
    error NotEligible();
    error NoVoteRecorded();

    // ------------------------------------------------------------------
    // Constructor: the election configuration is fixed here, once
    // ------------------------------------------------------------------
    constructor(
        string memory name_,
        string[3] memory candidateNames_,
        bytes32 merkleRoot_,
        uint64 startTime_,
        uint64 endTime_
    ) {
        if (merkleRoot_ == bytes32(0)) revert InvalidConfig();
        if (startTime_ >= endTime_) revert InvalidConfig();
        if (endTime_ <= block.timestamp) revert InvalidConfig();

        electionName = name_;
        _candidateNames = candidateNames_;
        merkleRoot = merkleRoot_;
        startTime = startTime_;
        endTime = endTime_;
    }

    // ------------------------------------------------------------------
    // Voting
    // ------------------------------------------------------------------
    /**
     * @param candidateId One of 0, 1, 2
     * @param proof       Merkle proof for the msg.sender address
     */
    function vote(uint8 candidateId, bytes32[] calldata proof) external {
        // 1) Time window check (enforced on-chain: UI-only validation can be bypassed)
        Phase p = phase();
        if (p != Phase.Open) revert ElectionNotOpen(p);

        // 2) Candidate id check
        if (candidateId >= CANDIDATE_COUNT) revert InvalidCandidate();

        // 3) Duplicate vote check (this also means a vote cannot be changed)
        if (hasVoted[msg.sender]) revert AlreadyVoted();

        // 4) Eligibility check
        if (!_verify(msg.sender, proof)) revert NotEligible();

        // 5) State changes (checks-effects-interactions: no external calls)
        hasVoted[msg.sender] = true;
        _voteOf[msg.sender] = candidateId;
        _tally[candidateId] += 1;
        totalVotes += 1;

        emit VoteCast(msg.sender, candidateId);
    }

    // ------------------------------------------------------------------
    // Views (for the frontend / verification scripts)
    // ------------------------------------------------------------------
    function phase() public view returns (Phase) {
        if (block.timestamp < startTime) return Phase.Pending;
        if (block.timestamp >= endTime) return Phase.Closed;
        return Phase.Open;
    }

    function getCandidates() external view returns (string[3] memory) {
        return _candidateNames;
    }

    /// @notice Running tally (public even while voting is open)
    function getTally() external view returns (uint256[3] memory) {
        return _tally;
    }

    /// @notice Checks whether an address is in the Merkle whitelist (regardless of whether it has voted)
    function isEligible(address voter, bytes32[] calldata proof) external view returns (bool) {
        return _verify(voter, proof);
    }

    /// @notice Looks up which candidate an address voted for (public ballot)
    function getVote(address voter) external view returns (uint8) {
        if (!hasVoted[voter]) revert NoVoteRecorded();
        return _voteOf[voter];
    }

    // ------------------------------------------------------------------
    // Internal
    // ------------------------------------------------------------------
    /// @dev Same leaf rule as OpenZeppelin StandardMerkleTree(["address"]).
    ///      The double hash prevents second-preimage attacks (passing off an inner node as a leaf).
    function _verify(address voter, bytes32[] calldata proof) internal view returns (bool) {
        bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(voter))));
        return MerkleProof.verifyCalldata(proof, merkleRoot, leaf);
    }
}
