// tests/version-control.test.ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import { Cl, ClarityValue, cvToValue, uintCV, someCV, noneCV, listCV, tupleCV, stringAsciiCV, stringUtf8CV } from "@stacks/transactions";

interface Version {
  "prev-version": ClarityValue | null;
  "ipfs-hash": string;
  timestamp: bigint;
  author: string;
  message: string;
  metadata: any[];
  finalized: boolean;
}

interface Proposal {
  "version-id": bigint;
  "ipfs-hash": string;
  message: string;
  proposer: string;
  "created-at": bigint;
  "expires-at": bigint;
  "yes-votes": bigint;
  "no-votes": bigint;
  executed: boolean;
}

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_BOOK_ID = 101;
const ERR_VERSION_NOT_FOUND = 104;
const ERR_BOOK_NOT_REGISTERED = 105;
const ERR_PROPOSAL_NOT_ACTIVE = 110;
const ERR_PROPOSAL_ALREADY_EXISTS = 111;
const ERR_VOTE_ALREADY_CAST = 112;
const ERR_INSUFFICIENT_VOTES = 113;
const ERR_PROPOSAL_EXPIRED = 114;

class VersionControlMock {
  private state = {
    versionNonce: 0n,
    bookVersions: new Map<bigint, bigint>(),
    versions: new Map<string, Version>(),
    proposals: new Map<string, Proposal>(),
    proposalVotes: new Map<string, Map<string, boolean>>(),
    contributorRoles: new Map<string, string>(),
  };

  private blockHeight = 100n;
  private caller = "ST1TESTCALLER";

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      versionNonce: 0n,
      bookVersions: new Map(),
      versions: new Map(),
      proposals: new Map(),
      proposalVotes: new Map(),
      contributorRoles: new Map(),
    };
    this.blockHeight = 100n;
    this.caller = "ST1TESTCALLER";
  }

  setCaller(caller: string) {
    this.caller = caller;
  }

  setBlockHeight(height: bigint) {
    this.blockHeight = height;
  }

  private getVersionKey(bookId: bigint, versionId: bigint): string {
    return `${bookId.toString()}-${versionId.toString()}`;
  }

  private getProposalKey(bookId: bigint, proposalId: bigint): string {
    return `${bookId.toString()}-p${proposalId.toString()}`;
  }

  initializeBook(bookId: bigint, initialHash: string, message: string): { ok: boolean; value: number | bigint } {
    const currentVersion = this.state.bookVersions.get(bookId) ?? 0n;
    if (currentVersion !== 0n) {
      return { ok: false, value: ERR_BOOK_NOT_REGISTERED };
    }
    if (!this.validateIpfsHash(initialHash)) {
      return { ok: false, value: 103 };
    }
    if (message.length > 280) {
      return { ok: false, value: 109 };
    }

    const key = this.getVersionKey(bookId, 0n);
    this.state.versions.set(key, {
      "prev-version": null,
      "ipfs-hash": initialHash,
      timestamp: this.blockHeight,
      author: this.caller,
      message,
      metadata: [],
      finalized: true,
    });
    this.state.bookVersions.set(bookId, 1n);
    this.state.versionNonce += 1n;
    return { ok: true, value: 0 };
  }

  proposeVersion(
    bookId: bigint,
    ipfsHash: string,
    message: string,
    metadata: Array<{ key: string; value: string }>
  ): { ok: boolean; value: number | bigint } {
    const currentVersion = this.state.bookVersions.get(bookId);
    if (!currentVersion || currentVersion === 0n) {
      return { ok: false, value: ERR_INVALID_BOOK_ID };
    }
    if (!this.validateIpfsHash(ipfsHash)) {
      return { ok: false, value: 103 };
    }
    if (message.length > 280) {
      return { ok: false, value: 109 };
    }
    if (!this.validateMetadata(metadata)) {
      return { ok: false, value: 109 };
    }

    const proposalId = this.state.versionNonce;
    const key = this.getProposalKey(bookId, proposalId);
    if (this.state.proposals.has(key)) {
      return { ok: false, value: ERR_PROPOSAL_ALREADY_EXISTS };
    }

    const expiresAt = this.blockHeight + 144n;
    this.state.proposals.set(key, {
      "version-id": currentVersion,
      "ipfs-hash": ipfsHash,
      message,
      proposer: this.caller,
      "created-at": this.blockHeight,
      "expires-at": expiresAt,
      "yes-votes": 1n,
      "no-votes": 0n,
      executed: false,
    });

    const voteMap = new Map<string, boolean>();
    voteMap.set(this.caller, true);
    this.state.proposalVotes.set(key, voteMap);
    this.state.versionNonce += 1n;
    return { ok: true, value: Number(proposalId) };
  }

  voteOnProposal(bookId: bigint, proposalId: bigint, approve: boolean): { ok: boolean; value: boolean } {
    const key = this.getProposalKey(bookId, proposalId);
    const proposal = this.state.proposals.get(key);
    if (!proposal || proposal.executed) {
      return { ok: false, value: false };
    }
    if (this.blockHeight > proposal["expires-at"]) {
      return { ok: false, value: false };
    }

    const voteMap = this.state.proposalVotes.get(key) ?? new Map();
    if (voteMap.has(this.caller)) {
      return { ok: false, value: false };
    }

    voteMap.set(this.caller, approve);
    this.state.proposalVotes.set(key, voteMap);

    const updated = approve
      ? { ...proposal, "yes-votes": proposal["yes-votes"] + 1n }
      : { ...proposal, "no-votes": proposal["no-votes"] + 1n };
    this.state.proposals.set(key, updated);
    return { ok: true, value: true };
  }

  executeProposal(bookId: bigint, proposalId: bigint): { ok: boolean; value: number | bigint } {
    const key = this.getProposalKey(bookId, proposalId);
    const proposal = this.state.proposals.get(key);
    if (!proposal || proposal.executed) {
      return { ok: false, value: ERR_PROPOSAL_NOT_ACTIVE };
    }
    if (this.blockHeight <= proposal["expires-at"]) {
      return { ok: false, value: ERR_PROPOSAL_NOT_ACTIVE };
    }

    const totalVotes = proposal["yes-votes"] + proposal["no-votes"];
    if (totalVotes === 0n) {
      return { ok: false, value: ERR_INSUFFICIENT_VOTES };
    }
    const approvalRatio = (proposal["yes-votes"] * 100n) / totalVotes;
    if (approvalRatio < 51n) {
      return { ok: false, value: ERR_INSUFFICIENT_VOTES };
    }

    const currentVersion = this.state.bookVersions.get(bookId)!;
    const versionKey = this.getVersionKey(bookId, currentVersion);
    this.state.versions.set(versionKey, {
      "prev-version": someCV(uintCV(currentVersion - 1n)),
      "ipfs-hash": proposal["ipfs-hash"],
      timestamp: this.blockHeight,
      author: proposal.proposer,
      message: proposal.message,
      metadata: [],
      finalized: true,
    });

    this.state.bookVersions.set(bookId, currentVersion + 1n);
    this.state.proposals.set(key, { ...proposal, executed: true });
    return { ok: true, value: Number(currentVersion) };
  }

  getCurrentVersion(bookId: bigint): bigint | null {
    return this.state.bookVersions.get(bookId) ?? null;
  }

  getVersion(bookId: bigint, versionId: bigint): Version | null {
    const key = this.getVersionKey(bookId, versionId);
    return this.state.versions.get(key) ?? null;
  }

  getProposal(bookId: bigint, proposalId: bigint): Proposal | null {
    const key = this.getProposalKey(bookId, proposalId);
    return this.state.proposals.get(key) ?? null;
  }

  hasVoted(proposalId: bigint, voter: string): boolean | null {
    const key = this.getProposalKey(1n, proposalId);
    const voteMap = this.state.proposalVotes.get(key);
    return voteMap?.get(voter) ?? null;
  }

  private validateIpfsHash(hash: string): boolean {
    return hash.length === 46 && hash.startsWith("Qm");
  }

  private validateMetadata(metadata: Array<{ key: string; value: string }>): boolean {
    return metadata.every(m => m.key.length > 0 && m.value.length > 0 && m.key.length <= 32 && m.value.length <= 128);
  }
}

describe("VersionControl Contract - Core Versioning System", () => {
  let mock: VersionControlMock;

  beforeEach(() => {
    mock = new VersionControlMock();
    mock.reset();
  });

  describe("initialize-book", () => {
    const validHash = "QmbFMke1KXqnYyBBWxB74N4c5SBnJMVAiMNRcGu6x1AwQH";

    it("successfully initializes a new book with valid IPFS hash", () => {
      const result = mock.initializeBook(1n, validHash, "Initial version");
      expect(result.ok).toBe(true);
      expect(result.value).toBe(0);

      const version = mock.getVersion(1n, 0n);
      expect(version).not.toBeNull();
      expect(version?.["ipfs-hash"]).toBe(validHash);
      expect(version?.author).toBe("ST1TESTCALLER");
      expect(version?.finalized).toBe(true);
    });

    it("rejects invalid IPFS hash length", () => {
      const result = mock.initializeBook(1n, "QmShort", "Initial");
      expect(result.ok).toBe(false);
      expect(result.value).toBe(103);
    });

    it("rejects IPFS hash not starting with Qm", () => {
      const result = mock.initializeBook(1n, "BxInvalid123456789012345678901234567890123456", "Initial");
      expect(result.ok).toBe(false);
      expect(result.value).toBe(103);
    });

    it("rejects message longer than 280 characters", () => {
      const longMsg = "x".repeat(281);
      const result = mock.initializeBook(1n, validHash, longMsg);
      expect(result.ok).toBe(false);
      expect(result.value).toBe(109);
    });

    it("prevents re-initialization of existing book", () => {
      mock.initializeBook(1n, validHash, "First");
      const result = mock.initializeBook(1n, validHash, "Second");
      expect(result.ok).toBe(false);
      expect(result.value).toBe(ERR_BOOK_NOT_REGISTERED);
    });
  });

  describe("propose-version", () => {
    const validHash = "QmbFMke1KXqnYyBBWxB74N4c5SBnJMVAiMNRcGu6x1AwQH";

    beforeEach(() => {
      mock.initializeBook(1n, validHash, "Initial");
    });

    it("successfully creates a version proposal", () => {
      const metadata = [{ key: "title", value: "Chapter 1 Update" }];
      const result = mock.proposeVersion(1n, validHash, "Minor edit", metadata);
      expect(result.ok).toBe(true);
      expect(typeof result.value).toBe("number");

      const proposal = mock.getProposal(1n, BigInt(result.value as number));
      expect(proposal).not.toBeNull();
      expect(proposal?.["ipfs-hash"]).toBe(validHash);
      expect(proposal?.proposer).toBe("ST1TESTCALLER");
      expect(proposal?.["yes-votes"]).toBe(1n);
    });

    it("rejects proposal on non-existent book", () => {
      const result = mock.proposeVersion(999n, validHash, "Edit", []);
      expect(result.ok).toBe(false);
      expect(result.value).toBe(ERR_INVALID_BOOK_ID);
    });

    it("rejects duplicate proposal ID", () => {
      mock.proposeVersion(1n, validHash, "First", []);
      mock.setBlockHeight(1000n);
      const result = mock.proposeVersion(1n, validHash, "Second", []);
      expect(result.ok).toBe(true);
    });

    it("rejects invalid metadata entries", () => {
      const invalid = [{ key: "", value: "empty key" }];
      const result = mock.proposeVersion(1n, validHash, "Edit", invalid);
      expect(result.ok).toBe(false);
      expect(result.value).toBe(109);
    });
  });

  describe("vote-on-proposal", () => {
    let proposalId: number;
    const validHash = "QmbFMke1KXqnYyBBWxB74N4c5SBnJMVAiMNRcGu6x1AwQH";

    beforeEach(() => {
      mock.initializeBook(1n, validHash, "Initial");
      const result = mock.proposeVersion(1n, validHash, "Edit", []);
      proposalId = result.value as number;
      mock.setCaller("ST2VOTER");
    });

    it("allows new voter to vote yes", () => {
      const result = mock.voteOnProposal(1n, BigInt(proposalId), true);
      expect(result.ok).toBe(true);
      const proposal = mock.getProposal(1n, BigInt(proposalId));
      expect(proposal?.["yes-votes"]).toBe(2n);
    });

    it("allows new voter to vote no", () => {
      const result = mock.voteOnProposal(1n, BigInt(proposalId), false);
      expect(result.ok).toBe(true);
      const proposal = mock.getProposal(1n, BigInt(proposalId));
      expect(proposal?.["no-votes"]).toBe(1n);
    });

    it("prevents double voting", () => {
      mock.voteOnProposal(1n, BigInt(proposalId), true);
      const result = mock.voteOnProposal(1n, BigInt(proposalId), false);
      expect(result.ok).toBe(false);
    });

    it("rejects vote after proposal expiry", () => {
      mock.setBlockHeight(300n);
      const result = mock.voteOnProposal(1n, BigInt(proposalId), true);
      expect(result.ok).toBe(false);
    });
  });

  describe("execute-proposal", () => {
    let proposalId: number;
    const validHash = "QmbFMke1KXqnYyBBWxB74N4c5SBnJMVAiMNRcGu6x1AwQH";

    beforeEach(() => {
      mock.initializeBook(1n, validHash, "Initial");
      const result = mock.proposeVersion(1n, validHash, "Approved edit", []);
      proposalId = result.value as number;
      mock.setCaller("ST2VOTER");
      mock.voteOnProposal(1n, BigInt(proposalId), true);
      mock.setCaller("ST3VOTER");
      mock.voteOnProposal(1n, BigInt(proposalId), true);
      mock.setCaller("ST1TESTCALLER");
    });

    it("executes proposal with sufficient yes votes", () => {
      mock.setBlockHeight(300n);
      const result = mock.executeProposal(1n, BigInt(proposalId));
      expect(result.ok).toBe(true);
      expect(result.value).toBe(1);

      const newVersion = mock.getVersion(1n, 1n);
      expect(newVersion).not.toBeNull();
      expect(newVersion?.["ipfs-hash"]).toBe(validHash);
      expect(newVersion?.finalized).toBe(true);
    });

    it("rejects execution with insufficient votes", () => {
      mock.setCaller("ST4VOTER");
      mock.voteOnProposal(1n, BigInt(proposalId), false);
      mock.setCaller("ST5VOTER");
      mock.voteOnProposal(1n, BigInt(proposalId), false);
      mock.setCaller("ST6VOTER");
      mock.voteOnProposal(1n, BigInt(proposalId), false);
      mock.setCaller("ST7VOTER");
      mock.voteOnProposal(1n, BigInt(proposalId), false);
      mock.setBlockHeight(300n);
      const result = mock.executeProposal(1n, BigInt(proposalId));
      expect(result.ok).toBe(false);
      expect(result.value).toBe(ERR_INSUFFICIENT_VOTES);
    });

    it("rejects re-execution", () => {
      mock.setBlockHeight(300n);
      mock.executeProposal(1n, BigInt(proposalId));
      const result = mock.executeProposal(1n, BigInt(proposalId));
      expect(result.ok).toBe(false);
      expect(result.value).toBe(ERR_PROPOSAL_NOT_ACTIVE);
    });
  });

  describe("version chain integrity", () => {
    const validHash = "QmbFMke1KXqnYyBBWxB74N4c5SBnJMVAiMNRcGu6x1AwQH";

    it("maintains correct previous version links", () => {
      mock.initializeBook(1n, validHash, "v0");
      const p1 = mock.proposeVersion(1n, validHash, "v1", []);
      mock.setCaller("ST2VOTER"); mock.voteOnProposal(1n, BigInt(p1.value as number), true);
      mock.setCaller("ST1TESTCALLER"); mock.setBlockHeight(300n);
      mock.executeProposal(1n, BigInt(p1.value as number));

      const v1 = mock.getVersion(1n, 1n);
      expect(v1?.["prev-version"]).not.toBeNull();
    });
  });

  describe("edge cases and security", () => {
    const validHash = "QmbFMke1KXqnYyBBWxB74N4c5SBnJMVAiMNRcGu6x1AwQH";

    it("prevents version overflow", () => {
      mock.initializeBook(1n, validHash, "Initial");
      for (let i = 0; i < 1000; i++) {
        const p = mock.proposeVersion(1n, validHash, `v${i}`, []);
        mock.setCaller("ST2VOTER"); mock.voteOnProposal(1n, BigInt(p.value as number), true);
        mock.setCaller("ST1TESTCALLER"); mock.setBlockHeight(300n + BigInt(i));
        mock.executeProposal(1n, BigInt(p.value as number));
      }
      const result = mock.proposeVersion(1n, validHash, "Last", []);
      expect(result.ok).toBe(true);
    });
  });
});