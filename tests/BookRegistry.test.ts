// book-registry.test.ts

import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_MAX_CONTRIBUTORS = 101;
const ERR_INVALID_ROYALTY_RATE = 102;
const ERR_INVALID_UPDATE_CYCLE = 103;
const ERR_INVALID_PENALTY_RATE = 104;
const ERR_INVALID_VOTING_THRESHOLD = 105;
const ERR_BOOK_ALREADY_EXISTS = 106;
const ERR_BOOK_NOT_FOUND = 107;
const ERR_INVALID_BOOK_TYPE = 115;
const ERR_INVALID_INTEREST_RATE = 116;
const ERR_INVALID_REVIEW_PERIOD = 117;
const ERR_INVALID_PUBLISH_LOCATION = 118;
const ERR_INVALID_CURRENCY = 119;
const ERR_INVALID_MIN_SHARE = 110;
const ERR_INVALID_MAX_PRICE = 111;
const ERR_MAX_BOOKS_EXCEEDED = 114;
const ERR_INVALID_UPDATE_PARAM = 113;
const ERR_AUTHORITY_NOT_VERIFIED = 109;

interface Book {
  title: string;
  maxContributors: number;
  royaltyRate: number;
  updateCycle: number;
  penaltyRate: number;
  votingThreshold: number;
  timestamp: number;
  creator: string;
  bookType: string;
  interestRate: number;
  reviewPeriod: number;
  publishLocation: string;
  currency: string;
  status: boolean;
  minShare: number;
  maxPrice: number;
}

interface BookUpdate {
  updateTitle: string;
  updateMaxContributors: number;
  updateRoyaltyRate: number;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class BookRegistryMock {
  state: {
    nextBookId: number;
    maxBooks: number;
    creationFee: number;
    authorityContract: string | null;
    books: Map<number, Book>;
    bookUpdates: Map<number, BookUpdate>;
    booksByTitle: Map<string, number>;
  } = {
    nextBookId: 0,
    maxBooks: 1000,
    creationFee: 1000,
    authorityContract: null,
    books: new Map(),
    bookUpdates: new Map(),
    booksByTitle: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  authorities: Set<string> = new Set(["ST1TEST"]);
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextBookId: 0,
      maxBooks: 1000,
      creationFee: 1000,
      authorityContract: null,
      books: new Map(),
      bookUpdates: new Map(),
      booksByTitle: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.authorities = new Set(["ST1TEST"]);
    this.stxTransfers = [];
  }

  isVerifiedAuthority(principal: string): Result<boolean> {
    return { ok: true, value: this.authorities.has(principal) };
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setCreationFee(newFee: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.creationFee = newFee;
    return { ok: true, value: true };
  }

  createBook(
    title: string,
    maxContributors: number,
    royaltyRate: number,
    updateCycle: number,
    penaltyRate: number,
    votingThreshold: number,
    bookType: string,
    interestRate: number,
    reviewPeriod: number,
    publishLocation: string,
    currency: string,
    minShare: number,
    maxPrice: number
  ): Result<number> {
    if (this.state.nextBookId >= this.state.maxBooks) return { ok: false, value: ERR_MAX_BOOKS_EXCEEDED };
    if (!title || title.length > 100) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    if (maxContributors <= 0 || maxContributors > 50) return { ok: false, value: ERR_INVALID_MAX_CONTRIBUTORS };
    if (royaltyRate <= 0) return { ok: false, value: ERR_INVALID_ROYALTY_RATE };
    if (updateCycle <= 0) return { ok: false, value: ERR_INVALID_UPDATE_CYCLE };
    if (penaltyRate > 100) return { ok: false, value: ERR_INVALID_PENALTY_RATE };
    if (votingThreshold <= 0 || votingThreshold > 100) return { ok: false, value: ERR_INVALID_VOTING_THRESHOLD };
    if (!["fiction", "non-fiction", "technical"].includes(bookType)) return { ok: false, value: ERR_INVALID_BOOK_TYPE };
    if (interestRate > 20) return { ok: false, value: ERR_INVALID_INTEREST_RATE };
    if (reviewPeriod > 30) return { ok: false, value: ERR_INVALID_REVIEW_PERIOD };
    if (!publishLocation || publishLocation.length > 100) return { ok: false, value: ERR_INVALID_PUBLISH_LOCATION };
    if (!["STX", "USD", "BTC"].includes(currency)) return { ok: false, value: ERR_INVALID_CURRENCY };
    if (minShare <= 0) return { ok: false, value: ERR_INVALID_MIN_SHARE };
    if (maxPrice <= 0) return { ok: false, value: ERR_INVALID_MAX_PRICE };
    if (!this.isVerifiedAuthority(this.caller).value) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.state.booksByTitle.has(title)) return { ok: false, value: ERR_BOOK_ALREADY_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.creationFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextBookId;
    const book: Book = {
      title,
      maxContributors,
      royaltyRate,
      updateCycle,
      penaltyRate,
      votingThreshold,
      timestamp: this.blockHeight,
      creator: this.caller,
      bookType,
      interestRate,
      reviewPeriod,
      publishLocation,
      currency,
      status: true,
      minShare,
      maxPrice,
    };
    this.state.books.set(id, book);
    this.state.booksByTitle.set(title, id);
    this.state.nextBookId++;
    return { ok: true, value: id };
  }

  getBook(id: number): Book | null {
    return this.state.books.get(id) || null;
  }

  updateBook(id: number, updateTitle: string, updateMaxContributors: number, updateRoyaltyRate: number): Result<boolean> {
    const book = this.state.books.get(id);
    if (!book) return { ok: false, value: false };
    if (book.creator !== this.caller) return { ok: false, value: false };
    if (!updateTitle || updateTitle.length > 100) return { ok: false, value: false };
    if (updateMaxContributors <= 0 || updateMaxContributors > 50) return { ok: false, value: false };
    if (updateRoyaltyRate <= 0) return { ok: false, value: false };
    if (this.state.booksByTitle.has(updateTitle) && this.state.booksByTitle.get(updateTitle) !== id) {
      return { ok: false, value: false };
    }

    const updated: Book = {
      ...book,
      title: updateTitle,
      maxContributors: updateMaxContributors,
      royaltyRate: updateRoyaltyRate,
      timestamp: this.blockHeight,
    };
    this.state.books.set(id, updated);
    this.state.booksByTitle.delete(book.title);
    this.state.booksByTitle.set(updateTitle, id);
    this.state.bookUpdates.set(id, {
      updateTitle,
      updateMaxContributors,
      updateRoyaltyRate,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  getBookCount(): Result<number> {
    return { ok: true, value: this.state.nextBookId };
  }

  checkBookExistence(title: string): Result<boolean> {
    return { ok: true, value: this.state.booksByTitle.has(title) };
  }
}

describe("BookRegistry", () => {
  let contract: BookRegistryMock;

  beforeEach(() => {
    contract = new BookRegistryMock();
    contract.reset();
  });

  it("creates a book successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createBook(
      "Alpha",
      10,
      100,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const book = contract.getBook(0);
    expect(book?.title).toBe("Alpha");
    expect(book?.maxContributors).toBe(10);
    expect(book?.royaltyRate).toBe(100);
    expect(book?.updateCycle).toBe(30);
    expect(book?.penaltyRate).toBe(5);
    expect(book?.votingThreshold).toBe(50);
    expect(book?.bookType).toBe("fiction");
    expect(book?.interestRate).toBe(10);
    expect(book?.reviewPeriod).toBe(7);
    expect(book?.publishLocation).toBe("VillageX");
    expect(book?.currency).toBe("STX");
    expect(book?.minShare).toBe(50);
    expect(book?.maxPrice).toBe(1000);
    expect(contract.stxTransfers).toEqual([{ amount: 1000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects duplicate book titles", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createBook(
      "Alpha",
      10,
      100,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    const result = contract.createBook(
      "Alpha",
      20,
      200,
      60,
      10,
      60,
      "non-fiction",
      15,
      14,
      "CityY",
      "USD",
      100,
      2000
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_BOOK_ALREADY_EXISTS);
  });

  it("rejects non-authorized caller", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2FAKE";
    contract.authorities = new Set();
    const result = contract.createBook(
      "Beta",
      10,
      100,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("parses book title with Clarity", () => {
    const cv = stringUtf8CV("Gamma");
    expect(cv.value).toBe("Gamma");
  });

  it("rejects book creation without authority contract", () => {
    const result = contract.createBook(
      "NoAuth",
      10,
      100,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid max contributors", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createBook(
      "InvalidContributors",
      51,
      100,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_MAX_CONTRIBUTORS);
  });

  it("rejects invalid royalty rate", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createBook(
      "InvalidRoyalty",
      10,
      0,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_ROYALTY_RATE);
  });

  it("rejects invalid book type", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createBook(
      "InvalidType",
      10,
      100,
      30,
      5,
      50,
      "invalid",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_BOOK_TYPE);
  });

  it("updates a book successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createBook(
      "OldBook",
      10,
      100,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    const result = contract.updateBook(0, "NewBook", 15, 200);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const book = contract.getBook(0);
    expect(book?.title).toBe("NewBook");
    expect(book?.maxContributors).toBe(15);
    expect(book?.royaltyRate).toBe(200);
    const update = contract.state.bookUpdates.get(0);
    expect(update?.updateTitle).toBe("NewBook");
    expect(update?.updateMaxContributors).toBe(15);
    expect(update?.updateRoyaltyRate).toBe(200);
    expect(update?.updater).toBe("ST1TEST");
  });

  it("rejects update for non-existent book", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.updateBook(99, "NewBook", 15, 200);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("rejects update by non-creator", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createBook(
      "TestBook",
      10,
      100,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    contract.caller = "ST3FAKE";
    const result = contract.updateBook(0, "NewBook", 15, 200);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets creation fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setCreationFee(2000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.creationFee).toBe(2000);
    contract.createBook(
      "TestBook",
      10,
      100,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    expect(contract.stxTransfers).toEqual([{ amount: 2000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects creation fee change without authority contract", () => {
    const result = contract.setCreationFee(2000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("returns correct book count", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createBook(
      "Book1",
      10,
      100,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    contract.createBook(
      "Book2",
      15,
      200,
      60,
      10,
      60,
      "non-fiction",
      15,
      14,
      "CityY",
      "USD",
      100,
      2000
    );
    const result = contract.getBookCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("checks book existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.createBook(
      "TestBook",
      10,
      100,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    const result = contract.checkBookExistence("TestBook");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.checkBookExistence("NonExistent");
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("parses book parameters with Clarity types", () => {
    const title = stringUtf8CV("TestBook");
    const maxContributors = uintCV(10);
    const royaltyRate = uintCV(100);
    expect(title.value).toBe("TestBook");
    expect(maxContributors.value).toEqual(BigInt(10));
    expect(royaltyRate.value).toEqual(BigInt(100));
  });

  it("rejects book creation with empty title", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.createBook(
      "",
      10,
      100,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_UPDATE_PARAM);
  });

  it("rejects book creation with max books exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxBooks = 1;
    contract.createBook(
      "Book1",
      10,
      100,
      30,
      5,
      50,
      "fiction",
      10,
      7,
      "VillageX",
      "STX",
      50,
      1000
    );
    const result = contract.createBook(
      "Book2",
      15,
      200,
      60,
      10,
      60,
      "non-fiction",
      15,
      14,
      "CityY",
      "USD",
      100,
      2000
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_BOOKS_EXCEEDED);
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });
});