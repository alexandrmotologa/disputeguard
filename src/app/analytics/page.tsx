"use client";

import { useMemo, useState } from "react";
import { Activity, AlertTriangle, TrendingUp } from "lucide-react";
import {
  calculateRepresentmentEv,
  formatCents,
} from "@/lib/domain/ev-engine";
import { FeeMode } from "@/lib/storage/types";
import { useWorkspace } from "@/lib/storage/store";

export default function AnalyticsPage() {
  const { workspace, evaluatedCases } = useWorkspace();

  const [simAmountDollars, setSimAmountDollars] = useState<number>(120);
  const [simFeeDollars, setSimFeeDollars] = useState<number>(
    workspace.policy.defaultFeeCents / 100
  );
  const [simCogsDollars, setSimCogsDollars] = useState<number>(0);
  const [simFeeMode, setSimFeeMode] = useState<FeeMode>(
    workspace.policy.feeMode
  );

  const curvePoints = useMemo(() => {
    const pts: Array<{ p: number; netEvCents: number }> = [];
    for (let pPct = 0; pPct <= 100; pPct += 5) {
      const ev = calculateRepresentmentEv({
        disputedAmountCents: Math.round(simAmountDollars * 100),
        feeCents: Math.round(simFeeDollars * 100),
        cogRecoveryCents: Math.round(simCogsDollars * 100),
        winProbability: pPct / 100,
        feeMode: simFeeMode,
      });
      pts.push({ p: pPct, netEvCents: ev.netEvCents });
    }
    return pts;
  }, [simAmountDollars, simFeeDollars, simCogsDollars, simFeeMode]);

  const referenceEv = useMemo(() => {
    return calculateRepresentmentEv({
      disputedAmountCents: Math.round(simAmountDollars * 100),
      feeCents: Math.round(simFeeDollars * 100),
      cogRecoveryCents: Math.round(simCogsDollars * 100),
      winProbability: 0.7,
      feeMode: simFeeMode,
    });
  }, [simAmountDollars, simFeeDollars, simCogsDollars, simFeeMode]);

  const batchSimulation = useMemo(() => {
    const feeCents = Math.round(simFeeDollars * 100);
    let totalNetEvCents = 0;
    let contestCount = 0;
    let concedeCount = 0;
    let feeSavingsCents = 0;

    const byReason: Record<
      string,
      { count: number; totalAmountCents: number; netEvCents: number; avgWinPct: number }
    > = {};

    for (const item of evaluatedCases) {
      const ev = calculateRepresentmentEv({
        disputedAmountCents: item.disputeCase.disputedAmountCents,
        feeCents,
        cogRecoveryCents: item.disputeCase.cogRecoveryCents,
        winProbability: item.assessment.verifiedWinProbability,
        feeMode: simFeeMode,
      });

      if (ev.isPositiveEv) {
        contestCount += 1;
        totalNetEvCents += ev.netEvCents;
      } else {
        concedeCount += 1;
        feeSavingsCents += ev.concedeSavingsCents;
      }

      const key = `${item.disputeCase.network} ${item.disputeCase.reasonCode}`;
      if (!byReason[key]) {
        byReason[key] = {
          count: 0,
          totalAmountCents: 0,
          netEvCents: 0,
          avgWinPct: 0,
        };
      }
      byReason[key].count += 1;
      byReason[key].totalAmountCents += item.disputeCase.disputedAmountCents;
      byReason[key].netEvCents += ev.netEvCents;
      byReason[key].avgWinPct += item.assessment.verifiedWinProbability * 100;
    }

    const reasonRows = Object.entries(byReason).map(([code, data]) => ({
      code,
      count: data.count,
      totalAmountCents: data.totalAmountCents,
      netEvCents: data.netEvCents,
      avgWinPct: Math.round(data.avgWinPct / data.count),
    }));

    return {
      totalNetEvCents,
      contestCount,
      concedeCount,
      feeSavingsCents,
      reasonRows,
    };
  }, [evaluatedCases, simFeeDollars, simFeeMode]);

  const repeatWatchlist = useMemo(() => {
    const ipCounts = new Map<string, number>();
    for (const item of evaluatedCases) {
      const ip = item.disputeCase.ipAddress;
      if (ip) ipCounts.set(ip, (ipCounts.get(ip) ?? 0) + 1);
    }

    return evaluatedCases.map((item) => {
      const sameIpDisputes = ipCounts.get(item.disputeCase.ipAddress) ?? 1;
      const priorTotal = item.disputeCase.priorOrders.length;
      const riskNote =
        sameIpDisputes > 1
          ? `Repeated IP (${sameIpDisputes} disputes)`
          : priorTotal >= 2
            ? "Established account (2+ prior orders)"
            : "Low prior history";
      return {
        caseRef: item.disputeCase.caseRef,
        customerName: item.disputeCase.customerName,
        ipAddress: item.disputeCase.ipAddress,
        priorTotal,
        reasonCode: `${item.disputeCase.network} ${item.disputeCase.reasonCode}`,
        riskNote,
      };
    });
  }, [evaluatedCases]);

  // SVG Chart Geometry
  const chartW = 640;
  const chartH = 220;
  const padL = 56;
  const padR = 24;
  const padT = 20;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const minY = Math.min(...curvePoints.map((pt) => pt.netEvCents), -2500);
  const maxY = Math.max(...curvePoints.map((pt) => pt.netEvCents), 2500);
  const spanY = Math.max(100, maxY - minY);

  const toX = (p: number) => padL + (p / 100) * plotW;
  const toY = (cents: number) => padT + ((maxY - cents) / spanY) * plotH;

  const zeroY = toY(0);
  const breakEvenX = toX(referenceEv.breakEvenWinProbability * 100);
  const polylinePoints = curvePoints
    .map((pt) => `${toX(pt.p).toFixed(1)},${toY(pt.netEvCents).toFixed(1)}`)
    .join(" ");

  return (
    <div className="space-y-5">
      <div className="border-b border-[#1F2937] pb-4">
        <h1 className="font-display text-[clamp(1.375rem,2.2vw,1.875rem)] font-bold tracking-tight text-[#F1F5F9]">
          Win-Rate EV &amp; Threshold Simulator
        </h1>
        <p className="mt-1 text-xs text-[#94A3B8]">
          Model processor dispute fee structures ($15 vs $25), unrecovered COGS, and exact break-even thresholds across your dispute batch.
        </p>
      </div>

      {/* Interactive Threshold Controls + EV Curve */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="rounded-lg border border-[#1F2937] bg-[#111827] p-4 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#1F2937] pb-2.5">
            <Activity className="h-4 w-4 text-[#38BDF8]" strokeWidth={1.75} />
            <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
              Simulation Parameters
            </h2>
          </div>

          <div>
            <label
              htmlFor="sim-amount"
              className="flex justify-between text-xs text-[#CBD5E1]"
            >
              <span>Disputed Amount</span>
              <span className="font-mono-tabular text-[#F1F5F9]">
                ${simAmountDollars}
              </span>
            </label>
            <input
              id="sim-amount"
              type="range"
              min={5}
              max={1000}
              step={5}
              value={simAmountDollars}
              onChange={(e) => setSimAmountDollars(Number(e.target.value))}
              className="mt-1.5 w-full accent-[#38BDF8] cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs text-[#CBD5E1]">
              <label htmlFor="sim-fee">Processor Fee</label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSimFeeDollars(15)}
                  className={`rounded border px-2 py-0.5 font-mono-tabular text-[11px] whitespace-nowrap shrink-0 cursor-pointer ${
                    simFeeDollars === 15
                      ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#7DD3FC]"
                      : "border-[#334155] bg-[#0B1120] text-[#94A3B8]"
                  }`}
                >
                  $15
                </button>
                <button
                  type="button"
                  onClick={() => setSimFeeDollars(25)}
                  className={`rounded border px-2 py-0.5 font-mono-tabular text-[11px] whitespace-nowrap shrink-0 cursor-pointer ${
                    simFeeDollars === 25
                      ? "border-[#38BDF8] bg-[#38BDF8]/15 text-[#7DD3FC]"
                      : "border-[#334155] bg-[#0B1120] text-[#94A3B8]"
                  }`}
                >
                  $25
                </button>
              </div>
            </div>
            <input
              id="sim-fee"
              type="range"
              min={0}
              max={75}
              step={1}
              value={simFeeDollars}
              onChange={(e) => setSimFeeDollars(Number(e.target.value))}
              className="mt-1.5 w-full accent-[#38BDF8] cursor-pointer"
            />
            <p className="mt-0.5 font-mono-tabular text-[11px] text-[#94A3B8]">
              Active fee: ${simFeeDollars}.00
            </p>
          </div>

          <div>
            <label
              htmlFor="sim-cogs"
              className="flex justify-between text-xs text-[#CBD5E1]"
            >
              <span>Unrecovered COGS</span>
              <span className="font-mono-tabular text-[#F1F5F9]">
                ${simCogsDollars}
              </span>
            </label>
            <input
              id="sim-cogs"
              type="range"
              min={0}
              max={400}
              step={5}
              value={simCogsDollars}
              onChange={(e) => setSimCogsDollars(Number(e.target.value))}
              className="mt-1.5 w-full accent-[#38BDF8] cursor-pointer"
            />
          </div>

          <div>
            <label
              htmlFor="sim-fee-mode"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Processor Fee Refund Behavior
            </label>
            <select
              id="sim-fee-mode"
              value={simFeeMode}
              onChange={(e) => setSimFeeMode(e.target.value as FeeMode)}
              className="mt-1.5 w-full rounded border border-[#64748B] bg-[#0B1120] px-3 py-2 text-xs text-[#F1F5F9] focus:border-[#38BDF8] focus:outline-none"
            >
              <option value="non_refundable_challenge_fee">
                Non-refundable challenge fee
              </option>
              <option value="refunded_on_win">Refunded on merchant win</option>
            </select>
          </div>

          <div className="rounded border border-[#1F2937] bg-[#0B1120] p-3 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">Break-even Win Rate (p*):</span>
              <span className="font-mono-tabular font-semibold text-[#38BDF8]">
                {(referenceEv.breakEvenWinProbability * 100).toFixed(1)}%
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">Net EV at 70% win rate:</span>
              <span
                className={`font-mono-tabular font-semibold ${
                  referenceEv.isPositiveEv ? "text-[#34D399]" : "text-[#FBBF24]"
                }`}
              >
                {formatCents(referenceEv.netEvCents)}
              </span>
            </div>
          </div>
        </div>

        {/* EV Sensitivity Curve */}
        <div className="rounded-lg border border-[#1F2937] bg-[#111827] p-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937] pb-2.5">
            <div className="flex items-center gap-2">
              <TrendingUp
                className="h-4 w-4 text-[#34D399]"
                strokeWidth={1.75}
              />
              <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
                Net EV Across Win Probability (0% to 100%)
              </h2>
            </div>
            <span className="font-mono-tabular text-xs text-[#38BDF8]">
              p* = {(referenceEv.breakEvenWinProbability * 100).toFixed(1)}%
            </span>
          </div>

          <div className="mt-3 w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              role="img"
              aria-label="Net EV curve by win probability"
              className="w-full h-auto min-w-[320px]"
            >
              {/* Zero EV Baseline */}
              <line
                x1={padL}
                y1={zeroY}
                x2={chartW - padR}
                y2={zeroY}
                stroke="#334155"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={zeroY + 4}
                textAnchor="end"
                fill="#94A3B8"
                fontSize="10"
                fontFamily="monospace"
              >
                $0
              </text>

              {/* Break-even Vertical Marker */}
              <line
                x1={breakEvenX}
                y1={padT}
                x2={breakEvenX}
                y2={chartH - padB}
                stroke="#FBBF24"
                strokeDasharray="3 3"
                strokeWidth="1.2"
              />
              <text
                x={Math.min(chartW - 60, breakEvenX + 4)}
                y={padT + 12}
                fill="#FBBF24"
                fontSize="10"
                fontFamily="monospace"
              >
                p* {(referenceEv.breakEvenWinProbability * 100).toFixed(0)}%
              </text>

              {/* EV Line */}
              <polyline
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2.5"
                points={polylinePoints}
              />

              {/* X-axis Labels */}
              {[0, 25, 50, 75, 100].map((tick) => (
                <text
                  key={tick}
                  x={toX(tick)}
                  y={chartH - 10}
                  textAnchor="middle"
                  fill="#94A3B8"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {tick}%
                </text>
              ))}

              {/* Max/Min Y Labels */}
              <text
                x={padL - 8}
                y={padT + 6}
                textAnchor="end"
                fill="#34D399"
                fontSize="10"
                fontFamily="monospace"
              >
                {formatCents(maxY)}
              </text>
              <text
                x={padL - 8}
                y={chartH - padB}
                textAnchor="end"
                fill="#F87171"
                fontSize="10"
                fontFamily="monospace"
              >
                {formatCents(minY)}
              </text>
            </svg>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded border border-[#1F2937] bg-[#0B1120] p-2.5 text-xs">
              <p className="text-[#94A3B8]">Simulated Batch EV</p>
              <p className="mt-0.5 font-mono-tabular font-bold text-[#34D399]">
                {formatCents(batchSimulation.totalNetEvCents)}
              </p>
            </div>
            <div className="rounded border border-[#1F2937] bg-[#0B1120] p-2.5 text-xs">
              <p className="text-[#94A3B8]">Contest Eligible</p>
              <p className="mt-0.5 font-mono-tabular font-bold text-[#F1F5F9]">
                {batchSimulation.contestCount} cases
              </p>
            </div>
            <div className="rounded border border-[#1F2937] bg-[#0B1120] p-2.5 text-xs">
              <p className="text-[#94A3B8]">Flagged Concede</p>
              <p className="mt-0.5 font-mono-tabular font-bold text-[#FBBF24]">
                {batchSimulation.concedeCount} cases
              </p>
            </div>
            <div className="rounded border border-[#1F2937] bg-[#0B1120] p-2.5 text-xs">
              <p className="text-[#94A3B8]">Avoided Fee Loss</p>
              <p className="mt-0.5 font-mono-tabular font-bold text-[#38BDF8]">
                {formatCents(batchSimulation.feeSavingsCents)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Reason-Code Breakdown + Friendly-Fraud Velocity Watchlist */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-[#1F2937] bg-[#111827] p-4 min-w-0">
          <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
            Reason-Code EV Performance
          </h2>
          <div className="mt-3 overflow-x-auto rounded border border-[#1F2937]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0B1120] text-[#94A3B8]">
                <tr>
                  <th className="px-3 py-2 font-medium">Reason Code</th>
                  <th className="px-3 py-2 font-medium">Cases</th>
                  <th className="px-3 py-2 font-medium">Avg Win Rate</th>
                  <th className="px-3 py-2 font-medium">Simulated Net EV</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2937] bg-[#0F172A]">
                {batchSimulation.reasonRows.map((row) => (
                  <tr key={row.code}>
                    <td className="px-3 py-2 font-mono-tabular text-[#F1F5F9] whitespace-nowrap">
                      {row.code}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-[#CBD5E1]">
                      {row.count}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-[#38BDF8]">
                      {row.avgWinPct}%
                    </td>
                    <td
                      className={`px-3 py-2 font-mono-tabular font-medium whitespace-nowrap ${
                        row.netEvCents >= 0 ? "text-[#34D399]" : "text-[#FBBF24]"
                      }`}
                    >
                      {formatCents(row.netEvCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-lg border border-[#1F2937] bg-[#111827] p-4 min-w-0">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="h-4 w-4 text-[#FBBF24]"
              strokeWidth={1.75}
            />
            <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">
              Account History &amp; Friendly-Fraud Signal Watch
            </h2>
          </div>
          <div className="mt-3 overflow-x-auto rounded border border-[#1F2937]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0B1120] text-[#94A3B8]">
                <tr>
                  <th className="px-3 py-2 font-medium">Case</th>
                  <th className="px-3 py-2 font-medium">IP Address</th>
                  <th className="px-3 py-2 font-medium">Prior Orders</th>
                  <th className="px-3 py-2 font-medium">Signal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2937] bg-[#0F172A]">
                {repeatWatchlist.map((row) => (
                  <tr key={row.caseRef}>
                    <td className="px-3 py-2 font-mono-tabular text-[#F1F5F9] whitespace-nowrap">
                      {row.caseRef}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-[#38BDF8] whitespace-nowrap">
                      {row.ipAddress}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-[#CBD5E1]">
                      {row.priorTotal}
                    </td>
                    <td className="px-3 py-2 text-[#CBD5E1]">{row.riskNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
