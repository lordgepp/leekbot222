CREATE TABLE candle_blocks (
  bar TEXT NOT NULL CHECK(bar IN ('1m','15m','30m','1H','1Dutc')),
  first_ms INTEGER NOT NULL,
  last_ms INTEGER NOT NULL,
  qty INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY(bar,first_ms),
  UNIQUE(bar,last_ms)
);
