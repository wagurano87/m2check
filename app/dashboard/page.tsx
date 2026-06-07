"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  Badge,
  Card,
  LineChart,
  Select,
  SelectItem,
} from "@tremor/react";

type RangeKey = "3M" | "1Y" | "3Y" | "5Y" | "ALL";
type ChartMode = "normalized" | "raw";

type LiquidityValueRow = {
  recorded_at: string;
  m2: number | null;
  tga: number | null;
  on_rrp: number | null;
  reserves: number | null;
  fed_net_liquidity: number | null;
};

type DollarIndexRow = {
  recorded_at: string;
  value: number;
};

type ChartRow = {
  date: string;
  M2: number | null;
  TGA: number | null;
  "ON RRP": number | null;
  Reserves: number | null;
  "M2 Index": number | null;
  "TGA Index": number | null;
  "ON RRP Index": number | null;
  "Reserves Index": number | null;
  "Fed Net Liquidity": number | null;
};

type DollarChartRow = {
  date: string;
  "Dollar Index": number | null;
  "Dollar Index Normalized": number | null;
};

const RANGE_OPTIONS: Array<{ key: RangeKey; label: string; days: number | null }> = [
  { key: "3M", label: "3개월", days: 92 },
  { key: "1Y", label: "1년", days: 365 },
  { key: "3Y", label: "3년", days: 365 * 3 },
  { key: "5Y", label: "5년", days: 365 * 5 },
  { key: "ALL", label: "전체", days: null },
];

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabasePublishableKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  "";

const supabase =
  supabaseUrl && supabasePublishableKey
    ? createClient(supabaseUrl, supabasePublishableKey)
    : null;

function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-md bg-neutral-800/80 ${className ?? ""}`}
      aria-hidden="true"
    />
  );
}

function formatBillions(value: number) {
  return `$${Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(value)}B`;
}

function formatIndex(value: number) {
  return `${Intl.NumberFormat("en-US", {
    maximumFractionDigits: 1,
  }).format(value)}`;
}

function formatDollarIndex(value: number) {
  return Intl.NumberFormat("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(`${value}T00:00:00`));
}

function toStartDate(range: RangeKey) {
  const option = RANGE_OPTIONS.find((item) => item.key === range);
  if (!option?.days) {
    return null;
  }

  const start = new Date();
  start.setDate(start.getDate() - option.days);
  return start.toISOString().slice(0, 10);
}

function buildChartRows(rows: LiquidityValueRow[]) {
  const sorted = rows
    .map((row) => ({
      date: row.recorded_at,
      M2: row.m2 == null ? null : Number(row.m2),
      TGA: row.tga == null ? null : Number(row.tga),
      "ON RRP": row.on_rrp == null ? null : Number(row.on_rrp),
      Reserves: row.reserves == null ? null : Number(row.reserves),
      "M2 Index": null,
      "TGA Index": null,
      "ON RRP Index": null,
      "Reserves Index": null,
      "Fed Net Liquidity": row.fed_net_liquidity == null ? null : Number(row.fed_net_liquidity),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const bases = {
    M2: sorted.find((row) => row.M2 != null)?.M2 ?? null,
    TGA: sorted.find((row) => row.TGA != null)?.TGA ?? null,
    "ON RRP": sorted.find((row) => row["ON RRP"] != null)?.["ON RRP"] ?? null,
    Reserves: sorted.find((row) => row.Reserves != null)?.Reserves ?? null,
  };

  return sorted.map((row) => ({
    ...row,
    date: formatDate(row.date),
    "M2 Index": row.M2 != null && bases.M2 ? (row.M2 / bases.M2) * 100 : null,
    "TGA Index": row.TGA != null && bases.TGA ? (row.TGA / bases.TGA) * 100 : null,
    "ON RRP Index":
      row["ON RRP"] != null && bases["ON RRP"]
        ? (row["ON RRP"] / bases["ON RRP"]) * 100
        : null,
    "Reserves Index":
      row.Reserves != null && bases.Reserves
        ? (row.Reserves / bases.Reserves) * 100
        : null,
  }));
}

function buildDollarChartRows(rows: DollarIndexRow[]) {
  const sorted = rows
    .map((row) => ({
      date: row.recorded_at,
      "Dollar Index": row.value == null ? null : Number(row.value),
      "Dollar Index Normalized": null,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const base = sorted.find((row) => row["Dollar Index"] != null)?.["Dollar Index"] ?? null;

  return sorted.map((row) => ({
    ...row,
    date: formatDate(row.date),
    "Dollar Index Normalized":
      row["Dollar Index"] != null && base
        ? (row["Dollar Index"] / base) * 100
        : null,
  }));
}

function metricDelta(rows: ChartRow[], key: "Fed Net Liquidity" | "M2" | "TGA" | "ON RRP" | "Reserves") {
  const valid = rows.filter((row) => row[key] != null);
  const first = valid.at(0)?.[key] ?? null;
  const last = valid.at(-1)?.[key] ?? null;

  if (first == null || last == null) {
    return null;
  }

  return Number(last) - Number(first);
}

function dollarDelta(rows: DollarChartRow[]) {
  const valid = rows.filter((row) => row["Dollar Index"] != null);
  const first = valid.at(0)?.["Dollar Index"] ?? null;
  const last = valid.at(-1)?.["Dollar Index"] ?? null;

  if (first == null || last == null) {
    return null;
  }

  return Number(last) - Number(first);
}

export default function LiquidityDashboardPage() {
  const [range, setRange] = useState<RangeKey>("1Y");
  const [mode, setMode] = useState<ChartMode>("normalized");
  const [rows, setRows] = useState<LiquidityValueRow[]>([]);
  const [dollarRows, setDollarRows] = useState<DollarIndexRow[]>([]);
  const [forwardFilledCount, setForwardFilledCount] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadLiquidity() {
      if (!supabase) {
        setError("NEXT_PUBLIC_SUPABASE_URL 또는 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY가 설정되지 않았습니다.");
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError(null);

      const startDate = toStartDate(range);
      let query = supabase
        .from("liquidity_daily_pivot")
        .select("recorded_at, m2, tga, on_rrp, reserves, fed_net_liquidity")
        .order("recorded_at", { ascending: true })
        .range(0, 10_000);

      let countQuery = supabase
        .from("liquidity_values")
        .select("id", { count: "exact", head: true })
        .eq("is_forward_filled", true);

      let dollarQuery = supabase
        .from("liquidity_values")
        .select("recorded_at, value")
        .eq("ticker", "DTWEXBGS")
        .order("recorded_at", { ascending: true })
        .range(0, 10_000);

      if (startDate) {
        query = query.gte("recorded_at", startDate);
        countQuery = countQuery.gte("recorded_at", startDate);
        dollarQuery = dollarQuery.gte("recorded_at", startDate);
      }

      const [
        { data, error: queryError },
        { count, error: countError },
        { data: dollarData, error: dollarError },
      ] = await Promise.all([query, countQuery, dollarQuery]);

      if (!isMounted) {
        return;
      }

      if (queryError || countError || dollarError) {
        setError(
          queryError?.message ??
            countError?.message ??
            dollarError?.message ??
            "Unknown query error",
        );
        setRows([]);
        setDollarRows([]);
        setForwardFilledCount(null);
      } else {
        setRows((data ?? []) as LiquidityValueRow[]);
        setDollarRows((dollarData ?? []) as DollarIndexRow[]);
        setForwardFilledCount(count ?? 0);
      }

      setIsLoading(false);
    }

    loadLiquidity();

    return () => {
      isMounted = false;
    };
  }, [range]);

  const chartRows = useMemo(() => buildChartRows(rows), [rows]);
  const dollarChartRows = useMemo(
    () => buildDollarChartRows(dollarRows),
    [dollarRows],
  );
  const m2Categories = mode === "normalized" ? ["M2 Index"] : ["M2"];
  const liquidityComponentCategories =
    mode === "normalized"
      ? ["TGA Index", "ON RRP Index", "Reserves Index"]
      : ["TGA", "ON RRP", "Reserves"];
  const dollarCategories =
    mode === "normalized" ? ["Dollar Index Normalized"] : ["Dollar Index"];
  const latest = chartRows.at(-1);
  const latestDollar = dollarChartRows.at(-1)?.["Dollar Index"] ?? null;
  const latestNetLiquidity = latest?.["Fed Net Liquidity"] ?? null;
  const netLiquidityDelta = metricDelta(chartRows, "Fed Net Liquidity");
  const dollarIndexDelta = dollarDelta(dollarChartRows);

  return (
    <main className="min-h-screen bg-neutral-950 px-6 py-6 text-neutral-100">
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <header className="flex flex-col justify-between gap-4 border-b border-neutral-800 pb-5 md:flex-row md:items-end">
          <div>
            <p className="text-sm font-medium uppercase tracking-wide text-cyan-300">
              Federal Reserve Liquidity Monitor
            </p>
            <h1 className="mt-2 text-3xl font-semibold text-white">
              미국 핵심 유동성 대시보드
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-neutral-400">
              M2, TGA, ON RRP, 지급준비금과 달러인덱스를 일간 forward fill 기준으로 정렬해
              유동성과 달러 강도를 함께 추적합니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {RANGE_OPTIONS.map((item) => (
              <button
                key={item.key}
                onClick={() => setRange(item.key)}
                className={`h-9 rounded-md border px-3 text-sm font-medium transition ${
                  range === item.key
                    ? "border-cyan-400 bg-cyan-400 text-neutral-950"
                    : "border-neutral-700 bg-neutral-900 text-neutral-300 hover:border-neutral-500"
                }`}
                type="button"
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        {error ? (
          <Card className="border border-red-900 bg-red-950/40 text-red-100">
            <p className="font-medium">데이터를 불러오지 못했습니다.</p>
            <p className="mt-1 text-sm text-red-200">{error}</p>
          </Card>
        ) : null}

        <section className="grid gap-4 md:grid-cols-5">
          {isLoading ? (
            Array.from({ length: 5 }).map((_, index) => (
              <Card key={index} className="border border-neutral-800 bg-neutral-900">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="mt-4 h-8 w-32" />
                <Skeleton className="mt-3 h-4 w-20" />
              </Card>
            ))
          ) : (
            <>
              <Card className="border border-neutral-800 bg-neutral-900">
                <p className="text-sm text-neutral-400">Fed Net Liquidity</p>
                <p className="mt-3 text-2xl font-semibold text-white">
                  {latestNetLiquidity == null ? "N/A" : formatBillions(latestNetLiquidity)}
                </p>
                <Badge
                  className="mt-3"
                  color={netLiquidityDelta != null && netLiquidityDelta >= 0 ? "emerald" : "red"}
                >
                  {netLiquidityDelta == null
                    ? "변화 없음"
                    : `${netLiquidityDelta >= 0 ? "+" : ""}${formatBillions(netLiquidityDelta)}`}
                </Badge>
              </Card>
              <Card className="border border-neutral-800 bg-neutral-900">
                <p className="text-sm text-neutral-400">M2 Money Stock</p>
                <p className="mt-3 text-2xl font-semibold text-white">
                  {latest?.M2 == null ? "N/A" : formatBillions(latest.M2)}
                </p>
                <p className="mt-3 text-sm text-neutral-500">Ticker WM2NS</p>
              </Card>
              <Card className="border border-neutral-800 bg-neutral-900">
                <p className="text-sm text-neutral-400">Treasury General Account</p>
                <p className="mt-3 text-2xl font-semibold text-white">
                  {latest?.TGA == null ? "N/A" : formatBillions(latest.TGA)}
                </p>
                <p className="mt-3 text-sm text-neutral-500">Ticker WTREGEN</p>
              </Card>
              <Card className="border border-neutral-800 bg-neutral-900">
                <p className="text-sm text-neutral-400">Dollar Index</p>
                <p className="mt-3 text-2xl font-semibold text-white">
                  {latestDollar == null ? "N/A" : formatDollarIndex(latestDollar)}
                </p>
                <Badge
                  className="mt-3"
                  color={dollarIndexDelta != null && dollarIndexDelta >= 0 ? "red" : "emerald"}
                >
                  {dollarIndexDelta == null
                    ? "변화 없음"
                    : `${dollarIndexDelta >= 0 ? "+" : ""}${formatDollarIndex(dollarIndexDelta)}`}
                </Badge>
              </Card>
              <Card className="border border-neutral-800 bg-neutral-900">
                <p className="text-sm text-neutral-400">Forward Filled Rows</p>
                <p className="mt-3 text-2xl font-semibold text-white">
                  {forwardFilledCount == null
                    ? "N/A"
                    : Intl.NumberFormat("en-US").format(forwardFilledCount)}
                </p>
                <p className="mt-3 text-sm text-neutral-500">일간 비교용 보간값</p>
              </Card>
            </>
          )}
        </section>

        <section className="flex flex-col gap-6">
          <div className="flex flex-col justify-between gap-3 rounded-md border border-neutral-800 bg-neutral-900 px-5 py-4 md:flex-row md:items-center">
            <div>
              <h2 className="text-lg font-semibold text-white">지표 그룹별 트렌드</h2>
              <p className="mt-1 text-sm text-neutral-400">
                M2는 통화량 흐름으로, TGA/ON RRP/Reserves는 Fed 유동성 구성요소로 분리했습니다.
              </p>
            </div>
            <Select
              className="w-44"
              value={mode}
              onValueChange={(value) => setMode(value as ChartMode)}
            >
              <SelectItem value="normalized">정규화 지수</SelectItem>
              <SelectItem value="raw">원자료</SelectItem>
            </Select>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card className="border border-neutral-800 bg-neutral-900">
              <h2 className="text-lg font-semibold text-white">M2 통화량</h2>
              <p className="mt-1 text-sm text-neutral-400">
                광의통화 공급 추세입니다. 다른 유동성 구성요소보다 완만하게 움직이는 경향이 있습니다.
              </p>

              {isLoading ? (
                <Skeleton className="mt-6 h-80 w-full" />
              ) : (
                <LineChart
                  className="mt-6 h-80"
                  data={chartRows}
                  index="date"
                  categories={m2Categories}
                  colors={["cyan"]}
                  valueFormatter={mode === "normalized" ? formatIndex : formatBillions}
                  yAxisWidth={72}
                  showLegend={false}
                  showAnimation
                  connectNulls
                />
              )}
            </Card>

            <Card className="border border-neutral-800 bg-neutral-900">
              <h2 className="text-lg font-semibold text-white">Fed 유동성 구성요소</h2>
              <p className="mt-1 text-sm text-neutral-400">
                TGA, ON RRP, 지급준비금은 순유동성 계산에 직접 들어가는 항목입니다.
              </p>

              {isLoading ? (
                <Skeleton className="mt-6 h-80 w-full" />
              ) : (
                <LineChart
                  className="mt-6 h-80"
                  data={chartRows}
                  index="date"
                  categories={liquidityComponentCategories}
                  colors={["amber", "violet", "emerald"]}
                  valueFormatter={mode === "normalized" ? formatIndex : formatBillions}
                  yAxisWidth={72}
                  showLegend
                  showAnimation
                  connectNulls
                />
              )}
            </Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card className="border border-neutral-800 bg-neutral-900">
              <h2 className="text-lg font-semibold text-white">Fed Net Liquidity</h2>
              <p className="mt-1 text-sm text-neutral-400">
                지급준비금 + ON RRP - TGA
              </p>

              {isLoading ? (
                <Skeleton className="mt-6 h-80 w-full" />
              ) : (
                <LineChart
                  className="mt-6 h-80"
                  data={chartRows}
                  index="date"
                  categories={["Fed Net Liquidity"]}
                  colors={["cyan"]}
                  valueFormatter={formatBillions}
                  yAxisWidth={76}
                  showLegend={false}
                  showAnimation
                  connectNulls
                />
              )}
            </Card>

            <Card className="border border-neutral-800 bg-neutral-900">
              <h2 className="text-lg font-semibold text-white">달러인덱스</h2>
              <p className="mt-1 text-sm text-neutral-400">
                FRED DTWEXBGS 기준 명목 광의 달러 인덱스입니다. 상승은 달러 강세를 의미합니다.
              </p>

              {isLoading ? (
                <Skeleton className="mt-6 h-80 w-full" />
              ) : (
                <LineChart
                  className="mt-6 h-80"
                  data={dollarChartRows}
                  index="date"
                  categories={dollarCategories}
                  colors={["red"]}
                  valueFormatter={mode === "normalized" ? formatIndex : formatDollarIndex}
                  yAxisWidth={64}
                  showLegend={false}
                  showAnimation
                  connectNulls
                />
              )}
            </Card>
          </div>
        </section>
      </div>
    </main>
  );
}
