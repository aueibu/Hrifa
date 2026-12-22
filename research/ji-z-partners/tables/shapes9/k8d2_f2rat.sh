#!/bin/bash
# k 8 min-dim 2 with --f2-rat v3 (2026-12-22; human: "Run it in vm"). Validation run: must give exactly the
# 4 known 2-D classes (zgen 91, 94, s1, c3; tables/types/typeflats_k8d2.json). Same settings as the 805 s
# baseline (--fast --canon2 --dedup-min-dim 5, frontier 50,000) plus --f2-rat, so the time is comparable.
# Builds the current source into its own target dir (does not touch target/ or target-mi/).
# Resume after a preemption = run this script again (same state dir). The VM powers off 30 min after the end.
set -u
R=~/zruns/types8d2_f2rat
mkdir -p $R
cd ~/zgen/typeflats-rs || exit 1
echo "build $(date) md5 $(md5sum src/main.rs | cut -c1-32)" >> $R/k8.log
CARGO_TARGET_DIR=target-f2 ~/.cargo/bin/cargo build --release --features mimalloc >> $R/build.log 2>&1 \
  || { echo "BUILD FAILED $(date)" >> $R/k8.log; exit 1; }
B=~/zgen/typeflats-rs/target-f2/release/typeflats-rs
echo "start $(date) on $(curl -s -H Metadata-Flavor:Google http://metadata.google.internal/computeMetadata/v1/instance/machine-type | sed 's|.*/||') threads $(nproc)" >> $R/k8.log
/usr/bin/time -v $B 8 --threads $(nproc) --frontier 50000 --min-dim 2 --fast --canon2 --dedup-min-dim 5 --f2-rat \
  --state $R/state --out $R/types8.json >> $R/k8.log 2>&1
echo "exit $? $(date)" >> $R/k8.log
sudo shutdown -h +30
