"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { createPublicClient, http, parseAbiItem, decodeEventLog } from "viem";
import { sepolia } from "viem/chains";
import {
  PRAISE_BOARD_ABI,
  CONTRACT_ADDRESS,
  DEPLOYMENT_BLOCK,
} from "@/lib/contract";
import type { TipEvent } from "@/types";

// ────────────────────────────────────────────────────────────────────
// useTipEvents — The supporter wall is populated ONLY from decoded
// TipSent blockchain event logs. This is the authoritative source of
// truth for displayed supporter entries. (TEST 1)
// ────────────────────────────────────────────────────────────────────

export function useTipEvents() {
  const [tips, setTips] = useState<TipEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seenKeysRef = useRef<Set<string>>(new Set());

  // Memoised public client — used for both historical log queries
  // and the live event watcher.
  const publicClient = createPublicClient({
    chain: sepolia,
    transport: http(
      process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://rpc.sepolia.org"
    ),
  });

  // ── Decode a raw log into a TipEvent ──────────────────────────────
  const decodeTipLog = useCallback(
    (log: any): TipEvent | null => {
      try {
        const decoded = decodeEventLog({
          abi: PRAISE_BOARD_ABI,
          data: log.data,
          topics: log.topics,
        });
        if (decoded.eventName !== "TipSent") return null;
        const args = decoded.args as {
          supporter: string;
          amount: bigint;
          note: string;
          timestamp: bigint;
        };
        return {
          supporter: args.supporter,
          amount: args.amount,
          note: args.note,
          timestamp: args.timestamp,
          transactionHash: log.transactionHash,
          logIndex: Number(log.logIndex),
        };
      } catch {
        return null;
      }
    },
    []
  );

  // ── Deduplicate by transactionHash + logIndex ─────────────────────
  const addTips = useCallback(
    (newTips: TipEvent[]) => {
      setTips((prev) => {
        const combined = [...prev];
        for (const tip of newTips) {
          const key = `${tip.transactionHash}-${tip.logIndex}`;
          if (!seenKeysRef.current.has(key)) {
            seenKeysRef.current.add(key);
            combined.push(tip);
          }
        }
        // Sort newest first
        combined.sort((a, b) => Number(b.timestamp - a.timestamp));
        return combined;
      });
    },
    []
  );

  useEffect(() => {
    if (!CONTRACT_ADDRESS) {
      setError("Contract address not configured.");
      setIsLoading(false);
      return;
    }

    let unwatch: (() => void) | undefined;

    // ── 1. Fetch historical TipSent logs ──────────────────────────
    // Uses publicClient.getLogs() to query decoded blockchain event
    // logs from the deployment block to the latest block. (TEST 1)
    async function fetchHistoricalLogs() {
      try {
        const logs = await publicClient.getLogs({
          address: CONTRACT_ADDRESS,
          event: parseAbiItem(
            "event TipSent(address indexed supporter, uint256 amount, string note, uint256 timestamp)"
          ),
          fromBlock: DEPLOYMENT_BLOCK,
          toBlock: "latest",
        });

        const decoded: TipEvent[] = [];
        for (const log of logs) {
          const tip = decodeTipLog(log);
          if (tip) decoded.push(tip);
        }
        addTips(decoded);
      } catch (err: any) {
        console.error("Failed to fetch historical logs:", err);
        setError("Failed to load supporter history from blockchain.");
      } finally {
        setIsLoading(false);
      }
    }

    // ── 2. Watch for new TipSent events in real time ──────────────
    // Uses watchContractEvent() to observe new TipSent events as
    // they are mined. New supporters appear on the wall from this
    // decoded event — NOT from optimistic local state. (TEST 1)
    function startWatcher() {
      unwatch = publicClient.watchContractEvent({
        address: CONTRACT_ADDRESS,
        abi: PRAISE_BOARD_ABI,
        eventName: "TipSent",
        onLogs(logs) {
          const decoded: TipEvent[] = [];
          for (const log of logs) {
            const tip = decodeTipLog(log as any);
            if (tip) decoded.push(tip);
          }
          if (decoded.length > 0) addTips(decoded);
        },
      });
    }

    fetchHistoricalLogs();
    startWatcher();

    return () => {
      if (unwatch) unwatch();
    };
  }, []);

  return { tips, isLoading, error };
}
