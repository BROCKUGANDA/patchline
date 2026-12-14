# EXPLAIN Report (T-037)

Generated 2026-12-14T17:43:55.040Z against mode=`pglite` (empty tables; plans show index usage, not under-load timings).

## Incidents by tenant + status (list)

```text
Limit  (cost=0.14..8.16 rows=1 width=88)
  ->  Index Scan Backward using incidents_tenant_created_idx on incidents  (cost=0.14..8.16 rows=1 width=88)
        Index Cond: (tenant_id = '00000000-0000-0000-0000-000000000000'::uuid)
        Filter: (status = 'NEW'::incident_status)
```

Uses index: yes

## Incidents by tenant + created window (analytics)

```text
GroupAggregate  (cost=8.18..8.20 rows=1 width=40)
  Group Key: (to_char(date_trunc('day'::text, created_at), 'YYYY-MM-DD'::text))
  ->  Sort  (cost=8.18..8.18 rows=1 width=32)
        Sort Key: (to_char(date_trunc('day'::text, created_at), 'YYYY-MM-DD'::text))
        ->  Index Only Scan using incidents_tenant_created_idx on incidents  (cost=0.14..8.17 rows=1 width=32)
              Index Cond: (tenant_id = '00000000-0000-0000-0000-000000000000'::uuid)
```

Uses index: yes

## Reports by incident (detail)

```text
Index Scan using reports_incident_idx on incident_reports  (cost=0.14..8.16 rows=1 width=313)
  Index Cond: (incident_id = '00000000-0000-0000-0000-000000000000'::uuid)
```

Uses index: yes

## Conversation events by call + seq (transcript)

```text
Sort  (cost=9.51..9.52 rows=2 width=68)
  Sort Key: seq
  ->  Bitmap Heap Scan on conversation_events  (cost=4.16..9.50 rows=2 width=68)
        Recheck Cond: (call_id = '00000000-0000-0000-0000-000000000000'::uuid)
        ->  Bitmap Index Scan on conv_events_call_seq_uq  (cost=0.00..4.16 rows=2 width=0)
              Index Cond: (call_id = '00000000-0000-0000-0000-000000000000'::uuid)
```

Uses index: yes

## Notifications by tenant + status (retry sweep)

```text
Index Scan using notifications_tenant_status_idx on notifications  (cost=0.14..8.17 rows=1 width=324)
  Index Cond: ((tenant_id = '00000000-0000-0000-0000-000000000000'::uuid) AND (status = 'FAILED'::text))
  Filter: (attempts < 3)
```

Uses index: yes

## Audit by tenant + created (review)

```text
Limit  (cost=0.14..8.16 rows=1 width=312)
  ->  Index Scan Backward using audit_tenant_created_idx on audit_events  (cost=0.14..8.16 rows=1 width=312)
        Index Cond: (tenant_id = '00000000-0000-0000-0000-000000000000'::uuid)
```

Uses index: yes

## Assets by tenant + category

```text
Index Scan using assets_tenant_name_idx on infrastructure_assets  (cost=0.15..8.17 rows=1 width=80)
  Index Cond: (tenant_id = '00000000-0000-0000-0000-000000000000'::uuid)
  Filter: (category = 'WATER'::infra_category)
```

Uses index: yes

## Jobs due (worker claim)

```text
Limit  (cost=0.15..8.17 rows=1 width=232)
  ->  Index Scan using jobs_status_run_idx on jobs  (cost=0.15..8.17 rows=1 width=232)
        Index Cond: ((status = 'QUEUED'::text) AND (run_at <= now()))
```

Uses index: yes
