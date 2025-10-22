import { describe, it, expect, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_HASH = 101;
const ERR_INVALID_TITLE = 102;
const ERR_INVALID_DESCRIPTION = 103;
const ERR_INVALID_CATEGORY = 104;
const ERR_ENTRY_ALREADY_EXISTS = 105;
const ERR_ENTRY_NOT_FOUND = 106;
const ERR_INVALID_ACCESS_LEVEL = 108;
const ERR_MAX_ENTRIES_EXCEEDED = 109;
const ERR_INVALID_ARCHIVE_ID = 110;

interface KnowledgeEntry {
  archiveId: number;
  contentHash: Uint8Array;
  title: string;
  description: string;
  category: string;
  creator: string;
  timestamp: number;
  accessLevel: string;
  isActive: boolean;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class KnowledgeEntryMock {
  state: {
    nextEntryId: number;
    maxEntries: number;
    authorityContract: string | null;
    entries: Map<number, KnowledgeEntry>;
    entriesByHash: Map<string, number>;
    entryAccessCount: Map<number, number>;
  } = {
    nextEntryId: 0,
    maxEntries: 10000,
    authorityContract: null,
    entries: new Map(),
    entriesByHash: new Map(),
    entryAccessCount: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextEntryId: 0,
      maxEntries: 10000,
      authorityContract: null,
      entries: new Map(),
      entriesByHash: new Map(),
      entryAccessCount: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  createEntry(
    archiveId: number,
    contentHash: Uint8Array,
    title: string,
    description: string,
    category: string,
    accessLevel: string
  ): Result<number> {
    if (this.state.nextEntryId >= this.state.maxEntries) return { ok: false, value: ERR_MAX_ENTRIES_EXCEEDED };
    if (archiveId <= 0) return { ok: false, value: ERR_INVALID_ARCHIVE_ID };
    if (contentHash.length === 0) return { ok: false, value: ERR_INVALID_HASH };
    if (!title || title.length > 100) return { ok: false, value: ERR_INVALID_TITLE };
    if (description.length > 500) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (!["story", "medicine", "language", "artifact"].includes(category)) return { ok: false, value: ERR_INVALID_CATEGORY };
    if (!["public", "restricted", "private"].includes(accessLevel)) return { ok: false, value: ERR_INVALID_ACCESS_LEVEL };
    if (this.state.entriesByHash.has(Buffer.from(contentHash).toString("hex"))) return { ok: false, value: ERR_ENTRY_ALREADY_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_NOT_AUTHORIZED };

    const id = this.state.nextEntryId;
    const entry: KnowledgeEntry = {
      archiveId,
      contentHash,
      title,
      description,
      category,
      creator: this.caller,
      timestamp: this.blockHeight,
      accessLevel,
      isActive: true
    };
    this.state.entries.set(id, entry);
    this.state.entriesByHash.set(Buffer.from(contentHash).toString("hex"), id);
    this.state.entryAccessCount.set(id, 0);
    this.state.nextEntryId++;
    return { ok: true, value: id };
  }

  getEntry(entryId: number): KnowledgeEntry | null {
    return this.state.entries.get(entryId) || null;
  }

  getEntryIdByHash(contentHash: Uint8Array): Result<number | null> {
    const hashStr = Buffer.from(contentHash).toString("hex");
    return { ok: true, value: this.state.entriesByHash.get(hashStr) || null };
  }

  getAccessCount(entryId: number): Result<number> {
    return { ok: true, value: this.state.entryAccessCount.get(entryId) || 0 };
  }

  updateEntry(entryId: number, title: string, description: string, accessLevel: string): Result<boolean> {
    const entry = this.state.entries.get(entryId);
    if (!entry) return { ok: false, value: ERR_ENTRY_NOT_FOUND };
    if (entry.creator !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!title || title.length > 100) return { ok: false, value: ERR_INVALID_TITLE };
    if (description.length > 500) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (!["public", "restricted", "private"].includes(accessLevel)) return { ok: false, value: ERR_INVALID_ACCESS_LEVEL };

    const updated: KnowledgeEntry = {
      ...entry,
      title,
      description,
      accessLevel,
      timestamp: this.blockHeight
    };
    this.state.entries.set(entryId, updated);
    return { ok: true, value: true };
  }

  deactivateEntry(entryId: number): Result<boolean> {
    const entry = this.state.entries.get(entryId);
    if (!entry) return { ok: false, value: ERR_ENTRY_NOT_FOUND };
    if (entry.creator !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.entries.set(entryId, { ...entry, isActive: false });
    return { ok: true, value: true };
  }

  incrementAccessCount(entryId: number): Result<boolean> {
    const entry = this.state.entries.get(entryId);
    if (!entry) return { ok: false, value: ERR_ENTRY_NOT_FOUND };
    if (!entry.isActive) return { ok: false, value: ERR_ENTRY_NOT_FOUND };
    const count = (this.state.entryAccessCount.get(entryId) || 0) + 1;
    this.state.entryAccessCount.set(entryId, count);
    return { ok: true, value: true };
  }

  getEntryCount(): Result<number> {
    return { ok: true, value: this.state.nextEntryId };
  }
}

describe("KnowledgeEntry", () => {
  let contract: KnowledgeEntryMock;
  const sampleHash = new Uint8Array(32).fill(1);

  beforeEach(() => {
    contract = new KnowledgeEntryMock();
    contract.reset();
  });

  it("creates an entry successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createEntry(1, sampleHash, "Story Title", "A cultural story", "story", "public");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const entry = contract.getEntry(0);
    expect(entry?.archiveId).toBe(1);
    expect(entry?.title).toBe("Story Title");
    expect(entry?.description).toBe("A cultural story");
    expect(entry?.category).toBe("story");
    expect(entry?.accessLevel).toBe("public");
    expect(entry?.creator).toBe("ST1TEST");
    expect(entry?.isActive).toBe(true);
  });

  it("rejects duplicate content hash", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createEntry(1, sampleHash, "Story Title", "A cultural story", "story", "public");
    const result = contract.createEntry(1, sampleHash, "Another Title", "Another story", "story", "public");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ENTRY_ALREADY_EXISTS);
  });

  it("rejects invalid archive ID", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createEntry(0, sampleHash, "Story Title", "A cultural story", "story", "public");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_ARCHIVE_ID);
  });

  it("rejects invalid title", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createEntry(1, sampleHash, "", "A cultural story", "story", "public");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_TITLE);
  });

  it("rejects invalid category", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createEntry(1, sampleHash, "Story Title", "A cultural story", "invalid", "public");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CATEGORY);
  });

  it("rejects invalid access level", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createEntry(1, sampleHash, "Story Title", "A cultural story", "story", "invalid");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_ACCESS_LEVEL);
  });

  it("updates entry successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createEntry(1, sampleHash, "Story Title", "A cultural story", "story", "public");
    const result = contract.updateEntry(0, "Updated Title", "Updated description", "restricted");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const entry = contract.getEntry(0);
    expect(entry?.title).toBe("Updated Title");
    expect(entry?.description).toBe("Updated description");
    expect(entry?.accessLevel).toBe("restricted");
  });

  it("rejects update by non-creator", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createEntry(1, sampleHash, "Story Title", "A cultural story", "story", "public");
    contract.caller = "ST3FAKE";
    const result = contract.updateEntry(0, "Updated Title", "Updated description", "restricted");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("deactivates entry successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createEntry(1, sampleHash, "Story Title", "A cultural story", "story", "public");
    const result = contract.deactivateEntry(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const entry = contract.getEntry(0);
    expect(entry?.isActive).toBe(false);
  });

  it("increments access count successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createEntry(1, sampleHash, "Story Title", "A cultural story", "story", "public");
    const result = contract.incrementAccessCount(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const count = contract.getAccessCount(0);
    expect(count.ok).toBe(true);
    expect(count.value).toBe(1);
  });

  it("rejects access count increment for inactive entry", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createEntry(1, sampleHash, "Story Title", "A cultural story", "story", "public");
    contract.deactivateEntry(0);
    const result = contract.incrementAccessCount(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ENTRY_NOT_FOUND);
  });

  it("returns correct entry count", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createEntry(1, sampleHash, "Story Title", "A cultural story", "story", "public");
    const result = contract.getEntryCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
  });
});