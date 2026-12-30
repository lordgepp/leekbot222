# Leek's Perp Playground

Only ZEC-USDT-SWAP. Public market data, simulated positions, no keys or exchange orders.

## Private web version

Keep the page open and active. The browser streams OKX trades, ticker, mark and the forming candle. It submits quote samples about once a second and when the trigger fires to the private paper engine. The database preserves the current position, balance and most recent 300 events and 300 closed trades across sessions. Avoid multiple active tabs. Browser sleep and disconnects can interrupt sampling. The price shown can change more frequently than fills.

The 15m exchange candle includes volume before the page opened. Only the 20 prior closed candles and a fresh current candle are needed for the pace calculation. Four-frame trend and price patterns are context. The full trade sample and one-minute reconciliation are optional diagnostics.

Select Decisions or Closed in the paper journal. The historical replay section is separate from the current account. Export journal saves a JSON snapshot including fills, fees, trigger inputs and current position. Pause blocks new entries. Sampled exits remain active while the engine runs.

## Independent local runner

Use Node.js 24. Extract the zip, open a terminal in this folder and run

    node local.mjs

Open http://127.0.0.1:8787 in your browser. Keep the computer awake and the process running. Stop with Ctrl+C. No npm dependencies are needed. This process uses the same simulation rules with public REST ticker samples and published taker history instead of a browser's ongoing trade count. It can run without a browser. It has a separate balance and SQLite journal in paper.sqlite. It does not sync with the private site. Do not expose this local server publicly.

Run node test.mjs for synthetic long/short checks and database tests. Run node test.mjs --network to test public data where available. Public requests may be rate limited or restricted by the service.

## Execution assumptions

2,000 simulated USDT. Bot settings can change the starting capital while flat, preserving P&L. A 50× isolated-style simulation caps notional at 5,000 USDT with planned risk capped at 5 USDT or 1% of balance, whichever is smaller. The stop is 0.4% from entry. Liquidation distance uses an approximate 1% maintenance requirement. Targets use 3R minimum and a 100% first margin return floor. A 25% runner aims for at least 300% on that portion. These are model settings, not results.

The model samples bid/ask with 4 bps slippage and 5 bps fees per side. Funding and order-book depth are omitted. Quotes can jump across stops and exits can be missed even between normal samples. A gap longer than 30 seconds during an open trade flags the record as incomplete. Position P&L includes an estimated exit cost. Closed P&L includes the modeled fees. No live capital or OKX Demo account is connected.

## Manual trading
The manual simulator starts with 2,000 USDT and keeps the latest 300 closes separately from the bot. One position can be open at a time with 1–50× leverage and 0.01 ZEC increments. Market fills simulate spread, slippage and fees. Keep the dashboard active with fresh quotes for sampled stop, target and estimated liquidation checks. Prices can cross a threshold between samples.
The chart supports 5m, 15m, 30m, 1h, 2h, 4h, 12h, daily, weekly and monthly candles. Changing the view leaves bot timing unchanged.

## Current automatic paper mode
Use Node 24. Run node test.mjs and node local.mjs. Open http://127.0.0.1:8787 for the dashboard. The standalone process continues collecting public OKX trades, candles and quotes with the tab closed, while the machine stays online. Its SQLite database is separate from the hosted site. A new stream needs a full bar from the start. Never expose this local server to other users.

Run node share.mjs to generate public/index.html for static hosting. Each browser has a separate paper journal in local storage. Hosted browser editions require an active page. The static edition does not include the private archive. No account credentials or exchange orders.

At the first eligible sample at or above 1.0×, choose the side using observed net taker flow updated within ten seconds, even when coverage is partial. Otherwise use the current candle direction. A tie on both waits. Live volume is divided by the mean of the prior 20 bars scaled to elapsed time, with a one-minute minimum denominator. The engine requires fresh bid, ask and mark, sufficient funds and valid sizing. One entry per 15m candle. The volume trials compare 0.8×, 1.0× and 1.2× after 20 gap-free closes each. Their preference does not override the 1.0× trigger.
