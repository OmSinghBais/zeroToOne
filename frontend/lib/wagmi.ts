"use client";

import { http, createConfig } from "wagmi";
import { sepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";

// ─── Wagmi configuration ──────────────────────────────────────────
// Uses the Sepolia testnet exclusively. The RPC URL is read from an
// environment variable so no credentials appear in tracked code.
export const wagmiConfig = createConfig({
  chains: [sepolia],
  connectors: [injected()],
  transports: {
    [sepolia.id]: http(
      process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://rpc.sepolia.org"
    ),
  },
});
