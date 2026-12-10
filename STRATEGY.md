# STRATEGY

Dual SMA crossover on BTC-quoted closes: a fast SMA of 6 closes against a slow SMA of 24 closes,
with a 0.5% hysteresis band around the slow SMA so noise near parity does not churn 0.3% fees.

- Buy 20% of total holdings when the fast SMA rises above the slow SMA plus the band and the asset
  is not held.
- Sell 100% of the position when the fast SMA falls below the slow SMA minus the band and the
  asset is held.
- Small fixed size (20%) keeps the equity curve shallow: at most three concurrent positions, so a
  single asset's adverse move costs at most ~20% of holdings, keeping the worst drawdown low.
- All arithmetic on exact BigInt integers from the price strings; every run is deterministic, so
  the two required executions match line for line. Order fills are tracked per asset by fill time
  (the order decided on a line fills at the very next step's open, exactly the momentum baseline's
  accounting), so the bot never double-buys or sells nothing.
