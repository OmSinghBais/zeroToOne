/** A single decoded TipSent event from the blockchain. */
export interface TipEvent {
  supporter: string;
  amount: bigint;
  note: string;
  timestamp: bigint;
  transactionHash: string;
  logIndex: number;
}
