import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type LiquidityTicker =
  | "WM2NS"
  | "WTREGEN"
  | "RRPONTSYD"
  | "TOTRESNS"
  | "DTWEXBGS";

type FredObservation = {
  date: string;
  value: string;
};

type DailyLiquidityValue = {
  ticker: LiquidityTicker;
  recorded_at: string;
  value: number;
  is_forward_filled: boolean;
  source_recorded_at: string | null;
};

const FRED_TICKERS: LiquidityTicker[] = [
  "WM2NS",
  "WTREGEN",
  "RRPONTSYD",
  "TOTRESNS",
  "DTWEXBGS",
];

const FRED_VALUE_SCALE: Record<LiquidityTicker, number> = {
  WM2NS: 1,
  WTREGEN: 0.001,
  RRPONTSYD: 1,
  TOTRESNS: 1,
  DTWEXBGS: 1,
};

const FRED_BASE_URL = "https://api.stlouisfed.org/fred/series/observations";
const DEFAULT_START_DATE = "2010-01-01";
const UPSERT_CHUNK_SIZE = 1_000;
const FRED_MAX_RETRIES = 4;
const FRED_RETRY_BASE_MS = 2_000;

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

function toDateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function parseDateOnly(date: string) {
  return new Date(`${date}T00:00:00.000Z`);
}

function isValidFredValue(value: string) {
  return value !== "." && value.trim() !== "" && Number.isFinite(Number(value));
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchFredSeries(params: {
  apiKey: string;
  ticker: LiquidityTicker;
  observationStart: string;
  observationEnd: string;
}) {
  const url = new URL(FRED_BASE_URL);
  url.searchParams.set("series_id", params.ticker);
  url.searchParams.set("api_key", params.apiKey);
  url.searchParams.set("file_type", "json");
  url.searchParams.set("observation_start", params.observationStart);
  url.searchParams.set("observation_end", params.observationEnd);
  url.searchParams.set("sort_order", "asc");

  let response: Response | null = null;

  for (let attempt = 0; attempt <= FRED_MAX_RETRIES; attempt += 1) {
    response = await fetch(url, {
      headers: { accept: "application/json" },
      next: { revalidate: 0 },
    });

    if (response.ok) {
      break;
    }

    const shouldRetry = response.status === 429 || response.status >= 500;
    if (!shouldRetry || attempt === FRED_MAX_RETRIES) {
      const text = await response.text();
      throw new Error(
        `FRED ${params.ticker} request failed: ${response.status} ${text}`,
      );
    }

    const retryAfter = response.headers.get("retry-after");
    const retryAfterMs = retryAfter ? Number(retryAfter) * 1_000 : null;
    await sleep(
      retryAfterMs && Number.isFinite(retryAfterMs)
        ? retryAfterMs
        : FRED_RETRY_BASE_MS * 2 ** attempt,
    );
  }

  if (!response?.ok) {
    throw new Error(`FRED ${params.ticker} request failed`);
  }

  const payload = (await response.json()) as { observations?: FredObservation[] };
  return (payload.observations ?? [])
    .filter((item) => isValidFredValue(item.value))
    .map((item) => ({
      date: item.date,
      value: Number(item.value) * FRED_VALUE_SCALE[params.ticker],
    }));
}

function forwardFillDaily(params: {
  ticker: LiquidityTicker;
  observations: Array<{ date: string; value: number }>;
  startDate: string;
  endDate: string;
}) {
  const byDate = new Map(params.observations.map((item) => [item.date, item]));
  const rows: DailyLiquidityValue[] = [];
  let latest: { date: string; value: number } | null = null;

  for (
    let cursor = parseDateOnly(params.startDate);
    cursor <= parseDateOnly(params.endDate);
    cursor = addDays(cursor, 1)
  ) {
    const recordedAt = toDateOnly(cursor);
    const observed = byDate.get(recordedAt);

    if (observed) {
      latest = observed;
      rows.push({
        ticker: params.ticker,
        recorded_at: recordedAt,
        value: observed.value,
        is_forward_filled: false,
        source_recorded_at: null,
      });
      continue;
    }

    if (!latest) {
      continue;
    }

    rows.push({
      ticker: params.ticker,
      recorded_at: recordedAt,
      value: latest.value,
      is_forward_filled: true,
      source_recorded_at: latest.date,
    });
  }

  return rows;
}

async function upsertInChunks(rows: DailyLiquidityValue[]) {
  const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
  const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  let total = 0;
  for (let index = 0; index < rows.length; index += UPSERT_CHUNK_SIZE) {
    const chunk = rows.slice(index, index + UPSERT_CHUNK_SIZE);
    const { error } = await supabase
      .from("liquidity_values")
      .upsert(chunk, { onConflict: "ticker,recorded_at" });

    if (error) {
      throw new Error(`Supabase upsert failed: ${error.message}`);
    }

    total += chunk.length;
  }

  return total;
}

export async function GET(request: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    const requestSecret = request.headers.get("x-cron-secret");

    if (cronSecret && requestSecret !== cronSecret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const fredApiKey = requiredEnv("FRED_API_KEY");
    const url = new URL(request.url);
    const startDate = url.searchParams.get("start") ?? DEFAULT_START_DATE;
    const endDate = url.searchParams.get("end") ?? toDateOnly(new Date());

    const results = [];
    for (const ticker of FRED_TICKERS) {
      const observations = await fetchFredSeries({
        apiKey: fredApiKey,
        ticker,
        observationStart: startDate,
        observationEnd: endDate,
      });

      const rows = forwardFillDaily({
        ticker,
        observations,
        startDate,
        endDate,
      });

      results.push({
        ticker,
        observationCount: observations.length,
        rows,
      });

      await sleep(750);
    }

    const rows = results.flatMap((item) => item.rows);
    const upserted = await upsertInChunks(rows);

    return NextResponse.json({
      ok: true,
      startDate,
      endDate,
      upserted,
      series: results.map((item) => ({
        ticker: item.ticker,
        observations: item.observationCount,
        dailyRows: item.rows.length,
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return GET(request);
}
