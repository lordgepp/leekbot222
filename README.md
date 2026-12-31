# Leek’s Perp Playground · Phase 2

[Shared paper dashboard](https://leeks-perp-playground.vercel.app/) · [Worker status](https://leekbot-engine-production.up.railway.app/health)

The server simulates ZEC-USDT-SWAP only. No exchange account, exchange keys or order endpoint are used. Anyone with the link can inspect simulated performance and the journal. Share the dashboard rather than your credentials. The local demo has a different account stored in that browser and origin.

## Restore and check

Unzip the release. The leekbot folder contains the working files and generated pages. For a full Git checkout, run these commands from the folder containing leekbot.bundle with Node 24 and npm available.

```sh
git clone leekbot.bundle restored
cd restored
git fsck --full
npm ci
npm test
npm run bundle
npm run smoke
```

The test suite uses isolated databases and simulated inputs. The smoke test reads production by default and checks anonymous denial using the non-mutating verify action. Set API_ORIGIN and DASHBOARD_ORIGIN to test a different deployment. The archive contains no live database backup. Export the journal from the dashboard and separately back up the private schema for disaster recovery.

## Audit and architecture

The legacy page used a browser timer, WebSockets, REST, localStorage and a revision check in share.mjs. Visibility, sleep, partial tape and isolated browser storage could all change the result. The old account remains at its original origin under leek.paper.zec.v2. Export that journal there before clearing browser storage. The old site and local demo can still run their own simulations. Neither feeds shared returns. LEGACY.md, npm run dev and npm run build describe the older build.

- engine/market.mjs owns public OKX subscriptions, deduplication, REST recovery and historical collection. Current bars feed decisions. Closed bars are archived by timeframe and UTC timestamp.
- engine/server.mjs serializes evaluation and owner commands, checks tokens with Supabase and serves snapshots. engine/db.mjs and engine/schema.sql restore accounts, positions and closed trades. A 30-second writer lease and revision checks fence concurrent commits. Event writes include the resulting state. Quiet intervals checkpoint roughly every nine seconds.
- engine/core.mjs applies account-specific rules to one packet. worker/index.js contains shared execution math. Fresh taker delta sets direction, with the current 15m candle as fallback. A tie without a candle direction waits. Pace compares forming volume with the previous 20 closed bars adjusted for elapsed time, using a one-minute floor. All closed 3m, 5m, 15m, 30m and 1h trends must agree with the side. No full observation candle, pattern or open-interest gate applies to the primary.
- Automatic re-entry on a fresh quote after closure, one open position per account. The primary starts at 2,000 USDT. Core budgets a fixed 100 USDT of margin per trade. Fast and Max allocate 3.5% and 5% of settled balance. Simulated leverage remains 50×. Core sizes in 0.04 ZEC increments, other modes in 0.01 ZEC increments. Estimated stop costs do not determine size. Losses remain counted without an entry cap. Mode changes never resize open positions or clear the counter. Emergency pause blocks automatic entries while positions continue to be managed.
- Simulated 50× entry crosses the spread plus 4 basis points of slippage each way. Fees are 5 basis points each way. Core initially stops at −100% of margin if liquidation has not occurred. At +75% net return it closes 75%, moves the stop to entry, and targets +300% on the last quarter. Fast and Max also use an initial −100% net stop. Their first target seeks the greater of three times modeled risk and 100% gross margin-equivalent reward adjusted for modeled costs. About 75% exits there, leaving a rounded runner with the stop at entry and a 300% margin objective. Targets apply to the respective quantities. Neither represents promised account profit. Primary paper performance is hypothetical and excludes liquidation. Matched N mirrors primary. O requires a pullback, Q a sweep, R avoids failed zones and S holds to trend reversal. T models isolated tier one up to 21,250 contracts (0.01 ZEC each) using 0.4% maintenance plus a modeled 0.05% exit fee. U uses the legacy 0.95% adverse mark move. Tier snapshot from OKX public position-tiers for ZEC-USDT isolated SWAP on Dec 30, 2026. T assumes entry fees paid separately. Neither model simulates all exchange liquidation charges or matching. Funding uses observed settlements and sampled exposure. Net is realized gross less fees plus signed funding. Slippage, gaps and stops can exceed planned losses.
- engine/study.mjs compares A 0.8×, B 1×, C 1.2×, D 1× plus alignment, E 1× plus price confirmation and F 1× plus at least 20% acceleration over 30–60 seconds. Each starts with an independent 2,000 USDT. The eight-feature pgvector query retrieves up to eight earlier eligible closes. The research preference needs 60 eligible closes per arm followed by 30 fresh holdout closes per arm, positive expectancy and risk-adjusted results, and drawdown checks. Rollback applies to research only. No automatic changes to primary risk, leverage or entry rules.
- engine/web.mjs builds the shared page and local demo. engine/desk.js reads the server and submits authenticated commands. The API exposes read-only /health, /state, /history?after=0 and /candles?bar=15m. Advance history by the last seq, up to 250 rows per request. Repeated identical skips are consolidated. Samples roll off after 48 hours. Events and closed candles do not have a scheduled expiry.

## Reversal tests

Each arm begins with 2,000 paper USDT. G mirrors the baseline from the same start. H waits 180 seconds before flipping. I requires three adjacent 15-second intervals of matching net taker volume. J avoids upper wicks on longs and lower wicks on shorts at or above 40% of candle range. K skips directional moves from the open of at least 1.5 times the prior 14-bar ATR. L uses its previous exit and the last 20 comparable clean primary outcomes within a five-minute re-entry window. After five examples, a negative mean raises the wait to five minutes and a positive mean reduces it to one. M combines all five vetoes. Each group has separate walk-forward evaluation. Full history is retained across changes. Changing risk modes restarts validation windows. The primary never adopts new rules automatically.

## Deploy an independent copy

1. Use an empty Supabase PostgreSQL project with email confirmation enabled. Apply engine/schema.sql once. Keep the leek schema private. Set the auth site URL to your dashboard. Generate a random 32-byte secret locally with openssl rand -hex 32 and store it as WORKER_SECRET in server secrets only. Calculate the hexadecimal SHA-256 digest of the exact secret text without a trailing newline. Insert only the digest into the empty database with the SQL below. Never overwrite a live desk row.
2. Set server variables SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, OWNER_EMAIL, WORKER_SECRET, DASHBOARD_ORIGIN and optionally PORT (default 8787). Origins use HTTPS without a trailing slash. Use npm start on Node 24, the included Dockerfile, or npm run bundle and deploy dist/railway.ts as a Railway Function. Use one replica, disable sleep, configure restart on failure and permit public OKX connections. Do not attach a second test worker to the production database.
3. For the static frontend, supply only API_ORIGIN, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Run npm run web and publish public/ to Vercel. Never supply WORKER_SECRET or a service-role key to the frontend. Use the matching dashboard origin on the server.
4. Check /health for ready=true, feed=current, recent saved and advancing evaluated timestamps. HTTP 200 alone only establishes process liveness. Run npm run smoke. Open Owner sign in, enter the designated address and a new password, select Create owner login, confirm the email and return to sign in. No owner password ships with the release.
5. For a worker rollback, pause new entries, snapshot the database, stop the worker and deploy a compatible previous server release after lease expiry. Verify balance, open position IDs and journal sequence before resuming. Tag phase1-a27e140 restores the legacy browser code only. It cannot replace the shared worker. Keep backups and monitor storage, trial credit and feed freshness.

```sql
insert into leek.desk(id,digest) values (1,'<64 hexadecimal digest characters>');
```

## Connecting lordgepp/leekbot

The main branch is the intended production source. Vercel should connect the existing leeks-perp-playground project at the repository root. vercel.json supplies only the three public browser settings embedded in the deployed page, runs tests and generates public/. For another project, replace those settings. Never commit server credentials.

Railway currently runs a bundled Function. Before switching to the repository, keep the service variables, domain and port 8787. Check that the Docker build replaces the Function image and its encoded start command. Verify the Node command in railway.json. Avoid an in-position cutover when possible. Do not start a second production service. After deployment, check /health for ready and current, run npm run smoke and compare journal IDs and balance. If the replacement fails, restore the earlier Function deployment with the existing database. Git source configuration alone does not enable either provider integration.

### Stop tests

N is the existing primary-rule baseline. V, W and X target initial net losses of 125%, 150% and 200% of initial margin. Y locks twice the simple mean true range of the last 14 completed 15m bars at entry, expressed as a loss budget at 50× and clamped to 100–150%. The displayed preview uses the last price. Actual sizing uses the simulated fill. Funding can shift the price corresponding to that fixed budget. Stop-only simulations exclude forced liquidation. Each account must cover entry fees, margin and the extra planned loss above margin from its own balance. Gaps can exceed the budget. Core partial and runner exits are unchanged.

The stop panel counts trades opened since the common start and shows closed net results. Accounts may re-enter independently when flat. Automatic reviews require 60 eligible training and 30 holdout trades per account. They do not modify the primary strategy.

### Trend tests (2.6)

The shared primary checks the 3m, 5m, 15m, 30m and 1h closed candles. EMA8 above EMA20 with close at least 99.85% of 20-bar VWAP is up. EMA8 below EMA20 with close no more than 100.15% of VWAP is down. Other valid readings are mixed. Three-bar momentum is context. Missing candles block automated entries. All five must match the entry side for primary, and volume pace must reach 1×.

N mirrors the primary. Z uses only aligned EMAs. AA requires all EMAs plus strict VWAP. AB/AC need at least four/three primary matches. AD uses only the hourly trend plus the O pullback filter. AE combines AA with 0.8× pace. AF varies pace from 0.8× to 1.2× using the median divided by the mean of the last 20 completed 15m volumes. AG combines the primary with O and Y. AH preserves the old strict VWAP, three-bar momentum and swing rule. The trend panel only counts trades opened after the common start. Existing account histories stay in the journal.
