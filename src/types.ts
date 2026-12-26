export type Kind = 'rent' | 'school' | 'december' | 'laptop' | 'other';
/** The order is stored in the contract, so only ever add to the end. */
export const KIND_ORDER: readonly Kind[] = ['rent', 'school', 'december', 'laptop', 'other'];

export interface Vault {
  id: number;
  kind: Kind;
  name: string;
  target: bigint;
  /** What it holds, or held when it was opened. */
  saved: bigint;
  createdAt: number;
  openAt: number;
  earlyAt: number | null;
  closed: boolean;
  /** Only the sample vaults have these for now. */
  friend?: string;
  log?: { amount: bigint; at: number }[];
  /** The sample's own record of what else happened. */
  asked?: { type: 'early_asked' | 'early_cancelled' | 'opened'; at: number }[];
}

export interface NewVault {
  kind: Kind;
  name: string;
  target: bigint;
  openAt: number;
  first: bigint;
  friend?: string;
}

/** What the wallet still needs before it can save. */
export type WalletState = 'ready' | 'needs-account' | 'needs-usdc';

/** The same screens run on the real contract and on sample data. */
export interface Store {
  readonly sample: boolean;
  readonly address: string | null;
  wallet: bigint;
  state: WalletState;
  vaults: Vault[];
  refresh(): Promise<void>;
  create(v: NewVault): Promise<number>;
  /** Answers with Stellar's id for it, or nothing in the sample. */
  deposit(id: number, amount: bigint): Promise<string>;
  askEarly(id: number): Promise<void>;
  cancelEarly(id: number): Promise<void>;
  open(id: number): Promise<bigint>;
  getTestMoney(): Promise<void>;
}

/** A problem with a message that is ready to show. */
export class Shown extends Error {}
