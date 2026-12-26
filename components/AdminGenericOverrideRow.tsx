"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export interface GenericOverrideRow {
  entityId: string;
  endpoint: string;
  label: string;
  whiteName: string;
  blackName: string;
  currentStatus: string;
  currentResult: "white" | "black" | "draw" | null;
  isArmageddon?: boolean;
}

export function AdminGenericOverrideRow({ row }: { row: GenericOverrideRow }) {
  const router = useRouter();
  const [result, setResult] = useState<"white" | "black" | "draw">(
    row.currentResult ?? "white"
  );
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setSaving(true);

    try {
      const res = await fetch(row.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ result, reason }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        setMessage({
          kind: "err",
          text: payload.error ?? "Impossible d'enregistrer la correction.",
        });
        return;
      }
      setMessage({ kind: "ok", text: "Correction enregistrée et journalisée." });
      setReason("");
      router.refresh();
    } catch {
      setMessage({ kind: "err", text: "Erreur réseau." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="flex flex-col gap-3 px-4 py-4 text-sm border-b border-line last:border-b-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold text-ink">{row.label}</span>
          <span className="ml-2 text-ink-secondary">
            {row.whiteName} (B) vs {row.blackName} (N)
          </span>
        </div>
        <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs text-ink-secondary">
          {row.currentResult
            ? `Actuel : ${
                row.currentResult === "white"
                  ? "Blancs"
                  : row.currentResult === "black"
                    ? "Noirs"
                    : "Nulle"
              }`
            : `Statut : ${row.currentStatus}`}
        </span>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <select
          value={result}
          onChange={(e) =>
            setResult(e.target.value as "white" | "black" | "draw")
          }
          className="tdr-input sm:w-auto"
        >
          <option value="white">Victoire Blancs ({row.whiteName})</option>
          <option value="black">Victoire Noirs ({row.blackName})</option>
          <option value="draw">
            {row.isArmageddon
              ? "Nulle (Noirs vainqueurs Armageddon)"
              : "Partie nulle"}
          </option>
        </select>

        <input
          type="text"
          required
          minLength={5}
          maxLength={300}
          placeholder="Motif obligatoire (ex. forfait, arbitrage...)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="tdr-input flex-1"
        />

        <button type="submit" disabled={saving} className="tdr-btn-primary shrink-0">
          {saving ? "Enregistrement..." : "Corriger"}
        </button>
      </div>

      {message ? (
        <p
          className={
            message.kind === "ok"
              ? "text-xs font-medium text-win"
              : "text-xs font-medium text-loss"
          }
        >
          {message.text}
        </p>
      ) : null}
    </form>
  );
}
