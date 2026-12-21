[← Notable bugs](../README.md) · Ours

# The corpus ingest wrote 3.5 KB Parquet files — one DuckDB default against our 1024 buckets

*Found & fixed on the `corpus-ingest-perf` branch (2026-07-15), while the first full release was ingesting.*

- **Symptom.** The ingest was "really slow" — 2.8 min/shard, ~18h projected for 390
  citations shards, having managed 18. Merely *listing* the output directory timed
  out after five minutes. Nothing looked broken; it was just never going to finish.
- **Root cause.** **`partitioned_write_max_open_files` defaults to 100**, and we
  partition into `NBUCKETS = 1024`. A `PARTITION_BY` spanning more partitions than
  DuckDB can hold open must close and reopen them as it cycles — and a closed
  Parquet file can't be appended to, so **every reopen starts a new file**. One
  shard produced ~21k files averaging **3.5 KB**, nearly all Parquet footer rather
  than data, on course for ~8M files. Sequential throughput was never the
  bottleneck; **file creation** was. Two aggravators: the corpus sat on the box's
  only spinning disk (an SMR 5400-RPM drive, beside two idle NVMe SSDs), where
  every file create is a seek; and `_connect()` pinned `threads=8` /
  `memory_limit='8GB'` while DuckDB would have sized itself to the machine (16 /
  25 GiB) — *below* its defaults, contradicting the function's own docstring ("the
  ingest is the one place we want DuckDB to use the whole box"), and the tighter
  memory made the premature flushing worse.
- **Fix.** Raise the limit past `NBUCKETS` and stop under-provisioning
  (`corpus/ingest.py::_connect`). One shard, measured: **1024 files across 1024
  buckets — exactly 1.0 each, at 61 KB** (was ~21 per bucket at 3.5 KB); 98.2s on
  the HDD (was ~168s) and **20.6s on NVMe**. Since `raw/` is read once
  sequentially — which a spinning disk does fine — while the Parquet absorbs all
  the partitioned writes, a new optional `config.storage.s2_corpus_parquet_dir`
  lets the two halves live on different drives; `paths.release_paths()` wires both
  roots so a hand-built `ReleasePaths` can't silently ignore the split.
- **Lesson / guard.** **A partition count is a contract with your writer, not just
  a read-side choice** — 1024 buckets were picked to make a seed lookup touch
  ~1/1024 of the edge list, and nothing connected that to a write-side default four
  orders of magnitude away. The corpus README now states the coupling: *changing
  `NBUCKETS` must move `partitioned_write_max_open_files` with it*. Second lesson,
  learned when the 2.2h estimate became 5.7h: **benchmark a bulk job against a
  populated tree, not an empty one** — per-shard cost isn't constant when the job's
  own output becomes part of its input state (see the O(n²) backlog ticket).
