import type { Memo, Payee } from './pay';
export type Kind = 'rent' | 'school' | 'december' | 'laptop' | 'other';
/** The order is stored in the contract, so only ever add to the end. */
export const KIND_ORDER: readonly Kind[] = ['rent', 'school', 'december', 'laptop', 'other'];

/** When money may leave before the date. Fixed when a vault starts, and kept by the contract. */
export type Rule = 'flexible' | 'wait' | 'emergency' | 'strict';
/** There are two contracts, each counting from 0. A vault in the second one is known by its id plus this. */
export const SECOND = 1_000_000_000;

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
  rule: Rule;
  /** The emergency share, out of 100. */
  percent: number;
  shareUsed: boolean;
  /** Whether other people can add money. Only possible in the second contract. */
  accepting: boolean;
  giver: string | null;
  /** Only the sample vaults have these for now. */
  friend?: string;
  log?: { amount: bigint; at: number }[];
  /** The sample's own record of what else happened. */
  asked?: { type: 'early_asked' | 'early_cancelled' | 'opened' | 'taken' | 'contributed'; at: number; amount?: bigint }[];
}

export interface NewVault {
  kind: Kind;
  name: string;
  target: bigint;
  openAt: number;
  first: bigint;
  friend?: string;
  rule: Rule;
  percent: number;
}

export type GiftState = 'waiting' | 'accepted' | 'taken-back';
export interface Gift { id: number; recipient: string; name: string; kind: Kind; amount: bigint; openAt: number; rule: Rule; state: GiftState; createdAt: number }
export interface NewGift { recipient: string; name: string; kind: Kind; amount: bigint; openAt: number; rule: 'wait' | 'strict' }

/** What the wallet still needs before it can save. */
export type WalletState = 'unavailable' | 'ready' | 'needs-account' | 'needs-usdc';

/** A saving that happens by itself. `next` is when the next one may be made. */
export interface AutoSave { amount: bigint; every: number; next: number; left: number }

/** The same screens run on the real contract and on sample data. */
export interface Store {
  readonly sample: boolean;
  readonly address: string | null;
  wallet: bigint | null;
  refreshBalance?(): Promise<void>;
  state: WalletState;
  vaults: Vault[];
  refresh(): Promise<void>;
  create(v: NewVault): Promise<number>;
  /** Answers with Stellar's id for it, or nothing in the sample. */
  deposit(id: number, amount: bigint): Promise<string>;
  askEarly(id: number): Promise<void>;
  cancelEarly(id: number): Promise<void>;
  open(id: number): Promise<bigint>;
  /** Takes some out before the date, where the rule allows it. */
  take(id: number, amount: bigint): Promise<void>;
  setAccepting(id: number, on: boolean): Promise<void>;
  /** Adds to someone else's vault. Answers with Stellar's id for it. */
  contribute(owner: string, id: number, amount: bigint): Promise<string>;
  gifts: Gift[];
  give(g: NewGift): Promise<number>;
  accept(giver: string, gift: number): Promise<number>;
  takeBack(gift: number): Promise<void>;
  /** Whether a wallet is ready to hold USDC. */
  canHold(address: string): Promise<boolean>;
  /** Looks at a wallet before money goes to it, and refuses an address with a mistake in it. */
  payee(address: string): Promise<Payee>;
  /** Sends USDC to any wallet. Answers with Stellar's id for it. */
  pay(to: string, amount: bigint, memo?: Memo): Promise<string>;
  getTestMoney(): Promise<void>;
  /** Automatic saving. Only a real wallet has these. */
  autoSave?(id: number): Promise<AutoSave | null>;
  startAuto?(id: number, amount: bigint, every: number, times: number): Promise<void>;
  stopAuto?(id: number): Promise<void>;
}

/** A problem with a message that is ready to show. */
export class Shown extends Error {}
