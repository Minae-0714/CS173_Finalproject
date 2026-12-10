const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const { StandardMerkleTree } = require("@openzeppelin/merkle-tree");

const Phase = { Pending: 0, Open: 1, Closed: 2 };

describe("MerkleVoting", function () {
  async function deployFixture() {
    const signers = await ethers.getSigners();
    const voters = signers.slice(1, 13); // 12 eligible voters
    const outsider = signers[20]; // not on the whitelist
    const tree = StandardMerkleTree.of(voters.map((v) => [v.address]), ["address"]);
    const proofOf = (s) => tree.getProof([s.address]);

    const now = await time.latest();
    const start = now + 100;
    const end = start + 3600;

    const Factory = await ethers.getContractFactory("MerkleVoting");
    const voting = await Factory.deploy("Test Election", ["A", "B", "C"], tree.root, start, end);
    return { voting, Factory, voters, outsider, tree, proofOf, start, end };
  }

  async function openFixture() {
    const f = await deployFixture();
    await time.increaseTo(f.start);
    return f;
  }

  describe("deployment / configuration", function () {
    it("stores the configuration as given", async function () {
      const { voting, tree, start, end } = await loadFixture(deployFixture);
      expect(await voting.electionName()).to.equal("Test Election");
      expect(await voting.merkleRoot()).to.equal(tree.root);
      expect(await voting.startTime()).to.equal(start);
      expect(await voting.endTime()).to.equal(end);
      expect(await voting.getCandidates()).to.deep.equal(["A", "B", "C"]);
      expect(await voting.phase()).to.equal(Phase.Pending);
    });

    it("cannot be deployed with an invalid configuration", async function () {
      const { Factory, tree, start, end } = await loadFixture(deployFixture);
      const zero = ethers.ZeroHash;
      await expect(Factory.deploy("x", ["A", "B", "C"], zero, start, end)).to.be.revertedWithCustomError(Factory, "InvalidConfig");
      await expect(Factory.deploy("x", ["A", "B", "C"], tree.root, end, start)).to.be.revertedWithCustomError(Factory, "InvalidConfig");
      const past = (await time.latest()) - 10;
      await expect(Factory.deploy("x", ["A", "B", "C"], tree.root, past - 100, past)).to.be.revertedWithCustomError(Factory, "InvalidConfig");
    });
  });

  describe("voting period", function () {
    it("rejects votes before the start time", async function () {
      const { voting, voters, proofOf } = await loadFixture(deployFixture);
      await expect(voting.connect(voters[0]).vote(0, proofOf(voters[0])))
        .to.be.revertedWithCustomError(voting, "ElectionNotOpen")
        .withArgs(Phase.Pending);
    });

    it("reports phase Open after the start time", async function () {
      const { voting } = await loadFixture(openFixture);
      expect(await voting.phase()).to.equal(Phase.Open);
    });

    it("rejects votes after the end time while results stay readable", async function () {
      const { voting, voters, proofOf, end } = await loadFixture(openFixture);
      await voting.connect(voters[0]).vote(1, proofOf(voters[0]));
      await time.increaseTo(end);
      expect(await voting.phase()).to.equal(Phase.Closed);
      await expect(voting.connect(voters[1]).vote(0, proofOf(voters[1])))
        .to.be.revertedWithCustomError(voting, "ElectionNotOpen")
        .withArgs(Phase.Closed);
      expect((await voting.getTally()).map(Number)).to.deep.equal([0, 1, 0]);
    });
  });

  describe("voting", function () {
    it("valid vote: updates tally, records and emits the event", async function () {
      const { voting, voters, proofOf } = await loadFixture(openFixture);
      await expect(voting.connect(voters[0]).vote(2, proofOf(voters[0])))
        .to.emit(voting, "VoteCast")
        .withArgs(voters[0].address, 2);

      expect((await voting.getTally()).map(Number)).to.deep.equal([0, 0, 1]);
      expect(await voting.totalVotes()).to.equal(1);
      expect(await voting.hasVoted(voters[0].address)).to.equal(true);
      expect(await voting.getVote(voters[0].address)).to.equal(2);
    });

    it("a wallet cannot vote twice (same or different candidate)", async function () {
      const { voting, voters, proofOf } = await loadFixture(openFixture);
      await voting.connect(voters[0]).vote(0, proofOf(voters[0]));
      await expect(voting.connect(voters[0]).vote(0, proofOf(voters[0]))).to.be.revertedWithCustomError(voting, "AlreadyVoted");
      await expect(voting.connect(voters[0]).vote(1, proofOf(voters[0]))).to.be.revertedWithCustomError(voting, "AlreadyVoted");
      expect((await voting.getTally()).map(Number)).to.deep.equal([1, 0, 0]);
    });

    it("a wallet outside the whitelist cannot vote (empty proof / someone else's proof)", async function () {
      const { voting, voters, outsider, proofOf } = await loadFixture(openFixture);
      await expect(voting.connect(outsider).vote(0, [])).to.be.revertedWithCustomError(voting, "NotEligible");
      await expect(voting.connect(outsider).vote(0, proofOf(voters[0]))).to.be.revertedWithCustomError(voting, "NotEligible");
    });

    it("a whitelisted wallet cannot vote with someone else's proof", async function () {
      const { voting, voters, proofOf } = await loadFixture(openFixture);
      await expect(voting.connect(voters[1]).vote(0, proofOf(voters[0]))).to.be.revertedWithCustomError(voting, "NotEligible");
    });

    it("rejects a nonexistent candidate id", async function () {
      const { voting, voters, proofOf } = await loadFixture(openFixture);
      await expect(voting.connect(voters[0]).vote(3, proofOf(voters[0]))).to.be.revertedWithCustomError(voting, "InvalidCandidate");
      await expect(voting.connect(voters[0]).vote(255, proofOf(voters[0]))).to.be.revertedWithCustomError(voting, "InvalidCandidate");
      expect(await voting.hasVoted(voters[0].address)).to.equal(false); // a failed vote is not recorded
    });
  });

  describe("view functions", function () {
    it("isEligible: only checks whitelist membership", async function () {
      const { voting, voters, outsider, proofOf } = await loadFixture(deployFixture);
      expect(await voting.isEligible(voters[0].address, proofOf(voters[0]))).to.equal(true);
      expect(await voting.isEligible(outsider.address, proofOf(voters[0]))).to.equal(false);
    });

    it("getVote: reverts for an address that has not voted", async function () {
      const { voting, voters } = await loadFixture(openFixture);
      await expect(voting.getVote(voters[0].address)).to.be.revertedWithCustomError(voting, "NoVoteRecorded");
    });
  });

  describe("full mock election + independent verification", function () {
    it("with 12 voters, the event replay matches the on-chain tally", async function () {
      const { voting, voters, proofOf } = await loadFixture(openFixture);
      for (const [i, v] of voters.entries()) {
        await voting.connect(v).vote(i % 3, proofOf(v));
      }
      expect((await voting.getTally()).map(Number)).to.deep.equal([4, 4, 4]);
      expect(await voting.totalVotes()).to.equal(12);

      // recount from the event log only
      const events = await voting.queryFilter(voting.filters.VoteCast());
      const replay = [0, 0, 0];
      for (const e of events) replay[Number(e.args.candidateId)]++;
      expect(events.length).to.equal(12);
      expect(replay).to.deep.equal([4, 4, 4]);
    });
  });
});
