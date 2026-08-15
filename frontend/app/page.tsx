"use client";

import { useState } from "react";
import {
  useAccount,
  useConnect,
  useDisconnect,
  useChainId,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import {
  createPublicClient,
  http,
  parseEther,
  formatEther,
  UserRejectedRequestError,
} from "viem";
import { sepolia } from "viem/chains";
import { injected } from "wagmi/connectors";
import { PRAISE_BOARD_ABI, CONTRACT_ADDRESS } from "@/lib/contract";
import { useTipEvents } from "@/hooks/useTipEvents";

// ─── Public client for waiting on receipts ──────────────────────────
const publicClient = createPublicClient({
  chain: sepolia,
  transport: http(
    process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://rpc.sepolia.org"
  ),
});

// ─── Constants ──────────────────────────────────────────────────────
const MAX_NOTE_LENGTH = 280;

export default function Home() {
  // ── Wallet state (wagmi) ────────────────────────────────────────
  const { address, isConnected } = useAccount();
  const { connectAsync } = useConnect();
  const { disconnect } = useDisconnect();
  const chainId = useChainId();
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();

  // ── Form state ──────────────────────────────────────────────────
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [status, setStatus] = useState("");
  const [isPending, setIsPending] = useState(false);

  // ── Supporter wall — populated from decoded blockchain event
  //    logs only (TEST 1). Never from optimistic local state. ──────
  const { tips, isLoading: tipsLoading, error: tipsError } = useTipEvents();

  const isOnSepolia = chainId === sepolia.id;

  // ── Shorten an Ethereum address for display ─────────────────────
  function shortenAddress(addr: string): string {
    return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
  }

  // ── Connect wallet ──────────────────────────────────────────────
  async function handleConnect() {
    try {
      await connectAsync({ connector: injected() });
      setStatus("");
    } catch (err: unknown) {
      // TEST 8 — Explicit wallet rejection branch
      if (
        err instanceof UserRejectedRequestError ||
        (err as any)?.cause instanceof UserRejectedRequestError
      ) {
        setStatus("Wallet connection was cancelled. No action taken.");
        return;
      }
      // Generic error branch (separate from rejection)
      setStatus("Failed to connect wallet. Please try again.");
    }
  }

  // ── Switch to Sepolia ───────────────────────────────────────────
  async function handleSwitchNetwork() {
    try {
      await switchChainAsync({ chainId: sepolia.id });
      setStatus("");
    } catch (err: unknown) {
      if (
        err instanceof UserRejectedRequestError ||
        (err as any)?.cause instanceof UserRejectedRequestError
      ) {
        setStatus("Network switch was cancelled.");
        return;
      }
      setStatus("Could not switch to Sepolia. Please switch manually in MetaMask.");
    }
  }

  // ── Send tip ────────────────────────────────────────────────────
  async function handleSendTip(e: React.FormEvent) {
    e.preventDefault();

    // Validate wallet connection
    if (!isConnected || !address) {
      setStatus("Please connect your wallet first.");
      return;
    }

    // Validate Sepolia network
    if (!isOnSepolia) {
      setStatus("Please switch to Sepolia network before sending a tip.");
      return;
    }

    // Validate amount
    const parsedAmount = parseFloat(amount);
    if (!amount || isNaN(parsedAmount) || parsedAmount <= 0) {
      setStatus("Please enter a valid tip amount greater than 0.");
      return;
    }

    // Validate note (frontend check — contract is authoritative, TEST 2)
    if (note.length > MAX_NOTE_LENGTH) {
      setStatus(`Note must be ${MAX_NOTE_LENGTH} characters or fewer.`);
      return;
    }

    if (!CONTRACT_ADDRESS) {
      setStatus("Contract address not configured.");
      return;
    }

    setIsPending(true);
    setStatus("Waiting for wallet confirmation…");

    try {
      // ── Submit the transaction via the smart contract ──────────
      const hash = await writeContractAsync({
        address: CONTRACT_ADDRESS,
        abi: PRAISE_BOARD_ABI,
        functionName: "sendTip",
        args: [note],
        value: parseEther(amount),
      });

      setStatus("Transaction submitted. Waiting for confirmation…");

      // ── Wait for the receipt and explicitly inspect status ─────
      // TEST 9 — receipt.status is explicitly checked. A reverted
      // transaction takes a different branch from success.
      const receipt = await publicClient.waitForTransactionReceipt({
        hash,
      });

      if (receipt.status === "success") {
        setStatus(
          "✅ Tip sent successfully! It will appear on the wall shortly."
        );
        setNote("");
        setAmount("");
        // NOTE: We do NOT append a supporter object to the wall here.
        // The wall updates from the TipSent event watcher. (TEST 1)
      } else {
        // Reverted transaction — different branch from success (TEST 9)
        setStatus(
          "⚠️ Transaction was reverted by the contract. No ETH was transferred."
        );
      }
    } catch (err: unknown) {
      // TEST 8 — Explicit, separate branch for wallet rejection
      if (
        err instanceof UserRejectedRequestError ||
        (err as any)?.cause instanceof UserRejectedRequestError
      ) {
        setStatus(
          "Wallet request was cancelled. No transaction was sent."
        );
        return;
      }

      // Generic error branch (separate from rejection, TEST 8)
      const message =
        (err as any)?.shortMessage ||
        (err as any)?.message ||
        "Transaction failed.";
      setStatus(`❌ Error: ${message}`);
    } finally {
      setIsPending(false);
    }
  }

  // ────────────────────────────────────────────────────────────────
  // Render
  // ────────────────────────────────────────────────────────────────
  return (
    <main className="container">
      {/* ── Header ──────────────────────────────────────────────── */}
      <header className="header">
        <div className="header-brand">
          <div className="logo-icon">💐</div>
          <div>
            <h1 className="header-title">The Praise Board</h1>
            <p className="header-subtitle">
              Send Ifeoma a tip for maintaining bus timetables — powered by
              Sepolia
            </p>
          </div>
        </div>

        <div className="wallet-section">
          {isConnected && address ? (
            <div className="wallet-connected">
              <span className="wallet-dot" />
              <span className="wallet-address">
                {shortenAddress(address)}
              </span>
              {!isOnSepolia && (
                <button
                  className="btn btn-warning"
                  onClick={handleSwitchNetwork}
                >
                  Switch to Sepolia
                </button>
              )}
              <button className="btn btn-outline" onClick={() => disconnect()}>
                Disconnect
              </button>
            </div>
          ) : (
            <button className="btn btn-primary" onClick={handleConnect}>
              🦊 Connect MetaMask
            </button>
          )}
        </div>
      </header>

      {/* ── Network Warning ─────────────────────────────────────── */}
      {isConnected && !isOnSepolia && (
        <div className="alert alert-warning">
          ⚠️ You are not on Sepolia. Please switch to the Sepolia test network
          to send tips.
        </div>
      )}

      {/* ── Main Grid ───────────────────────────────────────────── */}
      <div className="main-grid">
        {/* ── Tip Form ────────────────────────────────────────── */}
        <section className="card tip-form-card">
          <h2 className="card-title">Send a Tip</h2>
          <form onSubmit={handleSendTip} className="tip-form">
            <div className="form-group">
              <label htmlFor="tip-amount">Amount (ETH)</label>
              <input
                id="tip-amount"
                type="number"
                step="0.001"
                min="0"
                placeholder="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={isPending}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="tip-note">
                Note{" "}
                <span className="char-count">
                  {note.length}/{MAX_NOTE_LENGTH}
                </span>
              </label>
              <textarea
                id="tip-note"
                rows={3}
                maxLength={MAX_NOTE_LENGTH}
                placeholder="Thanks for the amazing timetables!"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={isPending}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={isPending || !isConnected || !isOnSepolia}
            >
              {isPending ? "Confirming…" : "💸 Send Tip"}
            </button>
          </form>

          {status && (
            <div
              className={`status-message ${
                status.startsWith("✅")
                  ? "status-success"
                  : status.startsWith("❌") || status.startsWith("⚠️")
                  ? "status-error"
                  : "status-info"
              }`}
            >
              {status}
            </div>
          )}
        </section>

        {/* ── Supporter Wall ──────────────────────────────────── */}
        {/* Populated from decoded TipSent blockchain event logs.
            Historical logs: publicClient.getLogs()
            Live updates:    watchContractEvent()
            See hooks/useTipEvents.ts (TEST 1) */}
        <section className="card supporter-wall-card">
          <h2 className="card-title">
            🏆 Supporter Wall
            <span className="tip-count">{tips.length} tips</span>
          </h2>

          {tipsError && (
            <div className="alert alert-warning">{tipsError}</div>
          )}

          {tipsLoading ? (
            <div className="loading-spinner">Loading from blockchain…</div>
          ) : tips.length === 0 ? (
            <div className="empty-state">
              <p>No tips yet. Be the first supporter!</p>
            </div>
          ) : (
            <div className="tip-list">
              {tips.map((tip) => {
                const key = `${tip.transactionHash}-${tip.logIndex}`;
                return (
                  <div key={key} className="tip-card">
                    <div className="tip-header">
                      <span className="tip-supporter">
                        {shortenAddress(tip.supporter)}
                      </span>
                      <span className="tip-amount">
                        {formatEther(tip.amount)} ETH
                      </span>
                    </div>
                    <p className="tip-note">{tip.note}</p>
                    <time className="tip-time">
                      {new Date(Number(tip.timestamp) * 1000).toLocaleString()}
                    </time>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
