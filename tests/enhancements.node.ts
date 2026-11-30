import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCleanCompanyOverview,
  formatCleanDesignation,
  formatCleanNotes,
  formatCleanProfileBio,
  formatCleanStaffTitle,
} from '../src/lib/format-provenance.ts';
import { TtlCache } from '../src/server/cache.ts';
import { SlidingWindowRateLimiter } from '../src/server/rate-limit.ts';

test('TtlCache stores, expires, and evicts LRU entries cleanly', () => {
  const cache = new TtlCache({ maxEntries: 16 });
  const t0 = 1_000_000;
  for (let i = 1; i <= 16; i += 1) {
    cache.set(`k${i}`, `v${i}`, 5_000, t0);
  }
  // Touch k1 so k2 becomes the least recently used entry
  assert.equal(cache.get('k1', t0 + 10), 'v1');
  // Adding k17 should evict k2
  cache.set('k17', 'v17', 5_000, t0 + 20);
  assert.equal(cache.get('k2', t0 + 25), undefined);
  assert.equal(cache.get('k1', t0 + 25), 'v1');
  assert.equal(cache.get('k17', t0 + 25), 'v17');

  cache.set('exp', 'soon', 100, t0);
  assert.equal(cache.get('exp', t0 + 50), 'soon');
  assert.equal(cache.get('exp', t0 + 150), undefined);
});

test('TtlCache.getOrLoad deduplicates concurrent loads and supports prefix invalidation', async () => {
  const cache = new TtlCache({ maxEntries: 32 });
  let loadCount = 0;
  const loader = async () => {
    loadCount += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { total: 42 };
  };

  const [a, b, c] = await Promise.all([
    cache.getOrLoad('user:1:a', loader, 5_000),
    cache.getOrLoad('user:1:a', loader, 5_000),
    cache.getOrLoad('user:1:a', loader, 5_000),
  ]);
  assert.equal(loadCount, 1);
  assert.deepEqual(a, { total: 42 });
  assert.deepEqual(b, { total: 42 });
  assert.deepEqual(c, { total: 42 });

  cache.set('user:2:b', 'keep', 5_000);
  cache.invalidatePrefix('user:1:');
  assert.equal(cache.get('user:1:a'), undefined);
  assert.equal(cache.get('user:2:b'), 'keep');
});

test('SlidingWindowRateLimiter enforces per-key window limits and recovers after window elapses', () => {
  const limiter = new SlidingWindowRateLimiter({ maxRequests: 2, windowMs: 1_000 });
  const t0 = 2_000_000;
  const r1 = limiter.consume('127.0.0.1', t0);
  const r2 = limiter.consume('127.0.0.1', t0 + 100);
  const r3 = limiter.consume('127.0.0.1', t0 + 200);

  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);
  assert.equal(r3.allowed, false);
  assert.ok(r3.retryAfterSeconds >= 1);

  // Other keys remain independent
  assert.equal(limiter.consume('10.0.0.2', t0 + 200).allowed, true);

  // After window elapses, requests are allowed again
  assert.equal(limiter.consume('127.0.0.1', t0 + 1_200).allowed, true);
});

test('format-provenance cleaners strip internal dataset markers while preserving readable copy', () => {
  assert.equal(
    formatCleanStaffTitle('Training & Placement Officer · source=synthetic', 'Placement Officer'),
    'Training & Placement Officer',
  );
  assert.equal(formatCleanStaffTitle('source=synthetic', 'Placement Cell'), 'Placement Cell');

  assert.equal(
    formatCleanDesignation('Synthetic recruiter account (source=synthetic)', 'Infosys'),
    'Infosys Campus Talent Partner',
  );
  assert.equal(
    formatCleanDesignation('University Recruiting Lead', 'Infosys'),
    'University Recruiting Lead',
  );

  assert.equal(
    formatCleanCompanyOverview(
      'source=public_data; batches=2021,2022,2024,2027; total_seeded_offers=227',
      { name: 'Mercedes-Benz', industry: 'Automotive & Mobility' },
    ),
    'Mercedes-Benz (Automotive & Mobility) has tracked 227 campus offers across 2021–2027 campus cycles.',
  );

  assert.equal(
    formatCleanNotes('source=synthetic; drive_id=D01; Shortlisted for SP Round 2.'),
    'drive_id=D01; Shortlisted for SP Round 2.',
  );

  assert.equal(
    formatCleanProfileBio('source=synthetic; batch=2027; department=CSE'),
    'Undergraduate candidate in CSE · Graduating Batch 2027, KLE Technological University.',
  );
});
