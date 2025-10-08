import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_CONTRACT_EXISTS = 101;
const ERR_INVALID_ID = 102;
const ERR_INVALID_TITLE = 103;
const ERR_INVALID_BUDGET = 104;
const ERR_INVALID_CONTRACTOR = 105;
const ERR_INVALID_STATUS = 106;
const ERR_NOT_ADMIN = 107;
const ERR_INVALID_AUTHORITY = 109;
const ERR_MAX_CONTRACTS_EXCEEDED = 110;

interface Contract {
  title: string;
  contractor: string;
  budget: number;
  createdAt: number;
  status: string;
  description: string;
  lastUpdated: number;
}

interface ContractUpdate {
  updateTitle: string;
  updateBudget: number;
  updateStatus: string;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class ContractRegistryMock {
  state: {
    contractCounter: number;
    maxContracts: number;
    authorityContract: string | null;
    admin: string;
    contracts: Map<number, Contract>;
    contractUpdates: Map<number, ContractUpdate>;
  } = {
    contractCounter: 0,
    maxContracts: 10000,
    authorityContract: null,
    admin: "ST1ADMIN",
    contracts: new Map(),
    contractUpdates: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1ADMIN";

  reset(): void {
    this.state = {
      contractCounter: 0,
      maxContracts: 10000,
      authorityContract: null,
      admin: "ST1ADMIN",
      contracts: new Map(),
      contractUpdates: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1ADMIN";
  }

  getContract(contractId: number): Contract | null {
    return this.state.contracts.get(contractId) || null;
  }

  getContractUpdate(contractId: number): ContractUpdate | null {
    return this.state.contractUpdates.get(contractId) || null;
  }

  getContractCount(): Result<number> {
    return { ok: true, value: this.state.contractCounter };
  }

  isContractRegistered(contractId: number): Result<boolean> {
    return { ok: true, value: this.state.contracts.has(contractId) };
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_ADMIN };
    if (contractPrincipal === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_INVALID_AUTHORITY };
    if (this.state.authorityContract !== null) return { ok: false, value: ERR_INVALID_AUTHORITY };
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMaxContracts(newMax: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_ADMIN };
    if (newMax <= 0) return { ok: false, value: ERR_INVALID_BUDGET };
    this.state.maxContracts = newMax;
    return { ok: true, value: true };
  }

  registerContract(title: string, contractor: string, budget: number, description: string): Result<number> {
    const contractId = this.state.contractCounter + 1;
    if (contractId >= this.state.maxContracts) return { ok: false, value: ERR_MAX_CONTRACTS_EXCEEDED };
    if (!title || title.length > 100) return { ok: false, value: ERR_INVALID_TITLE };
    if (budget <= 0) return { ok: false, value: ERR_INVALID_BUDGET };
    if (contractor === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_INVALID_CONTRACTOR };
    if (!this.state.authorityContract) return { ok: false, value: ERR_INVALID_AUTHORITY };
    if (this.state.contracts.has(contractId)) return { ok: false, value: ERR_CONTRACT_EXISTS };
    this.state.contracts.set(contractId, {
      title,
      contractor,
      budget,
      createdAt: this.blockHeight,
      status: "active",
      description,
      lastUpdated: this.blockHeight,
    });
    this.state.contractCounter = contractId;
    return { ok: true, value: contractId };
  }

  updateContract(contractId: number, updateTitle: string, updateBudget: number, updateStatus: string): Result<boolean> {
    const contract = this.state.contracts.get(contractId);
    if (!contract) return { ok: false, value: ERR_INVALID_ID };
    if (contract.contractor !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!updateTitle || updateTitle.length > 100) return { ok: false, value: ERR_INVALID_TITLE };
    if (updateBudget <= 0) return { ok: false, value: ERR_INVALID_BUDGET };
    if (!["active", "completed", "disputed", "cancelled"].includes(updateStatus)) return { ok: false, value: ERR_INVALID_STATUS };
    this.state.contracts.set(contractId, {
      title: updateTitle,
      contractor: contract.contractor,
      budget: updateBudget,
      createdAt: contract.createdAt,
      status: updateStatus,
      description: contract.description,
      lastUpdated: this.blockHeight,
    });
    this.state.contractUpdates.set(contractId, {
      updateTitle,
      updateBudget,
      updateStatus,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }
}

describe("ContractRegistry", () => {
  let contract: ContractRegistryMock;

  beforeEach(() => {
    contract = new ContractRegistryMock();
    contract.reset();
  });

  it("registers a contract successfully", () => {
    contract.setAuthorityContract("ST2AUTH");
    const result = contract.registerContract("Road Construction", "ST1CONTRACTOR", 100000, "Build a new highway");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
    const c = contract.getContract(1);
    expect(c?.title).toBe("Road Construction");
    expect(c?.contractor).toBe("ST1CONTRACTOR");
    expect(c?.budget).toBe(100000);
    expect(c?.status).toBe("active");
    expect(c?.description).toBe("Build a new highway");
  });

  it("rejects contract registration without authority", () => {
    const result = contract.registerContract("Road Construction", "ST1CONTRACTOR", 100000, "Build a new highway");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AUTHORITY);
  });

  it("rejects duplicate contract ID", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.registerContract("Road Construction", "ST1CONTRACTOR", 100000, "Build a new highway");
    contract.state.contractCounter = 0; // Force duplicate ID
    const result = contract.registerContract("Bridge Project", "ST2CONTRACTOR", 200000, "Build a bridge");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_CONTRACT_EXISTS);
  });

  it("rejects invalid title", () => {
    contract.setAuthorityContract("ST2AUTH");
    const result = contract.registerContract("", "ST1CONTRACTOR", 100000, "Build a new highway");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_TITLE);
  });

  it("rejects invalid budget", () => {
    contract.setAuthorityContract("ST2AUTH");
    const result = contract.registerContract("Road Construction", "ST1CONTRACTOR", 0, "Build a new highway");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_BUDGET);
  });

  it("rejects invalid contractor", () => {
    contract.setAuthorityContract("ST2AUTH");
    const result = contract.registerContract("Road Construction", "SP000000000000000000002Q6VF78", 100000, "Build a new highway");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CONTRACTOR);
  });

  it("updates a contract successfully", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.caller = "ST1CONTRACTOR";
    contract.registerContract("Road Construction", "ST1CONTRACTOR", 100000, "Build a new highway");
    const result = contract.updateContract(1, "Updated Road Project", 150000, "completed");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const c = contract.getContract(1);
    expect(c?.title).toBe("Updated Road Project");
    expect(c?.budget).toBe(150000);
    expect(c?.status).toBe("completed");
    const u = contract.getContractUpdate(1);
    expect(u?.updateTitle).toBe("Updated Road Project");
    expect(u?.updateBudget).toBe(150000);
    expect(u?.updateStatus).toBe("completed");
  });

  it("rejects update by non-contractor", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.caller = "ST1CONTRACTOR";
    contract.registerContract("Road Construction", "ST1CONTRACTOR", 100000, "Build a new highway");
    contract.caller = "ST2FAKE";
    const result = contract.updateContract(1, "Updated Road Project", 150000, "completed");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects update for non-existent contract", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.caller = "ST1CONTRACTOR";
    const result = contract.updateContract(99, "Updated Road Project", 150000, "completed");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_ID);
  });

  it("rejects update with invalid status", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.caller = "ST1CONTRACTOR";
    contract.registerContract("Road Construction", "ST1CONTRACTOR", 100000, "Build a new highway");
    const result = contract.updateContract(1, "Updated Road Project", 150000, "invalid");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_STATUS);
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2AUTH");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2AUTH");
  });

  it("rejects authority contract set by non-admin", () => {
    contract.caller = "ST2FAKE";
    const result = contract.setAuthorityContract("ST2AUTH");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_ADMIN);
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AUTHORITY);
  });

  it("sets max contracts successfully", () => {
    const result = contract.setMaxContracts(5000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.maxContracts).toBe(5000);
  });

  it("rejects max contracts set by non-admin", () => {
    contract.caller = "ST2FAKE";
    const result = contract.setMaxContracts(5000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_ADMIN);
  });

  it("returns correct contract count", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.registerContract("Road Construction", "ST1CONTRACTOR", 100000, "Build a new highway");
    contract.registerContract("Bridge Project", "ST2CONTRACTOR", 200000, "Build a bridge");
    const result = contract.getContractCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("checks contract existence correctly", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.registerContract("Road Construction", "ST1CONTRACTOR", 100000, "Build a new highway");
    const result = contract.isContractRegistered(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.isContractRegistered(99);
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("parses contract parameters with Clarity types", () => {
    const title = stringUtf8CV("Road Construction");
    const budget = uintCV(100000);
    expect(title.value).toBe("Road Construction");
    expect(budget.value).toEqual(BigInt(100000));
  });
});