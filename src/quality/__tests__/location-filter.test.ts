/**
 * Task 2.1: Location Filter Tests
 *
 * Tests for Athens location filtering logic
 * Per spec FR-B: location_status values and filtering rules
 *
 * @see specs/001-data-pipeline/tasks.md
 * @see specs/001-data-pipeline/spec.md (FR-B)
 * @see src/quality/location-filter.ts
 */

import { describe, test, expect } from 'bun:test';
import {
  checkLocation,
  shouldShowOnSite,
  shouldReject,
  filterForSite,
  categorizeEvents,
  getFilterStats,
  type EventLocation,
  type LocationResult,
  type LocationStatus,
} from '../location-filter';

describe('Location Filter', () => {
  // =========================================================================
  // Whitelist Tests (verified_athens)
  // =========================================================================

  describe('Whitelist - Known Athens Venues', () => {
    test('approves event at Six D.O.G.S', () => {
      const event: EventLocation = {
        venue_name: 'Six D.O.G.S',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('verified_athens');
    });

    test('approves event at "Six Dogs" (variation)', () => {
      const event: EventLocation = {
        venue_name: 'Six Dogs',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('verified_athens');
    });

    test('approves event at SNFCC', () => {
      const event: EventLocation = {
        venue_name: 'SNFCC',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('verified_athens');
    });

    test('approves event at Gazarte', () => {
      const event: EventLocation = {
        venue_name: 'Gazarte',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('verified_athens');
      expect(result.matched_venue).toBe('Gazarte');
    });

    test('approves Gazarte variation and returns canonical name', () => {
      const event: EventLocation = {
        venue_name: 'Gazarte - Ground Stage',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('verified_athens');
      expect(result.matched_venue).toBe('Gazarte');
    });

    test('approves event at Megaro Mousikis', () => {
      const event: EventLocation = {
        venue_name: 'Μέγαρο Μουσικής Αθηνών',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('verified_athens');
    });

    test('approves event mentioning "Monastiraki" neighborhood', () => {
      const event: EventLocation = {
        venue_neighborhood: 'Monastiraki',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('verified_athens');
    });
  });

  // =========================================================================
  // Blacklist Tests (rejected_non_athens)
  // =========================================================================

  describe('Blacklist - Non-Athens Locations', () => {
    test('rejects event with "Θεσσαλονίκη" in title', () => {
      const event: EventLocation = {
        title: 'Concert στη Θεσσαλονίκη',
        venue_name: 'Some Venue',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('rejected_non_athens');
      expect(result.rejection_reason).toContain('Θεσσαλονίκη');
    });

    test('rejects event with "Thessaloniki" in venue', () => {
      const event: EventLocation = {
        venue_name: 'Thessaloniki Concert Hall',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('rejected_non_athens');
    });

    test('rejects event with "Πτολεμαΐδα" in venue', () => {
      const event: EventLocation = {
        venue_name: 'Πνευματικό Κέντρο Πτολεμαΐδας',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('rejected_non_athens');
    });

    test('rejects event with "Βέροια" in title', () => {
      const event: EventLocation = {
        title: 'Concert στη Βέροια',
        venue_name: 'CineStar',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('rejected_non_athens');
    });

    test('rejects event with "Cyprus" in venue', () => {
      const event: EventLocation = {
        venue_name: 'Cyprus Monte Caputo',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('rejected_non_athens');
    });

    test('rejects event with "Patras" in venue', () => {
      const event: EventLocation = {
        venue_name: 'Patras Stadium',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('rejected_non_athens');
    });

    test('rejects specific non-Athens venue from config', () => {
      const event: EventLocation = {
        venue_name: 'Principal Mylos Complex',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('rejected_non_athens');
      expect(result.rejection_reason).toContain('Thessaloniki');
    });
  });

  // =========================================================================
  // Problematic Entry Tests
  // =========================================================================

  describe('Problematic Entries', () => {
    test('flags TBA as problematic', () => {
      const event: EventLocation = {
        venue_name: 'TBA',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('problematic');
      expect(result.rejection_reason).toContain('To Be Announced');
    });

    test('flags "Live Music Venue" as problematic', () => {
      const event: EventLocation = {
        venue_name: 'Live Music Venue',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('problematic');
      expect(result.rejection_reason).toContain('Generic placeholder');
    });

    test('flags "Live Music Space" as problematic', () => {
      const event: EventLocation = {
        venue_name: 'Live Music Space',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('problematic');
    });
  });

  // =========================================================================
  // Pass-Through Tests
  // =========================================================================

  describe('Pass-Through Venues', () => {
    test('allows "Πολλαπλοί Χώροι" as pass-through', () => {
      const event: EventLocation = {
        venue_name: 'Πολλαπλοί Χώροι',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('pass_through');
    });

    test('allows "Multiple Venues" as pass-through', () => {
      const event: EventLocation = {
        venue_name: 'Multiple Venues',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('pass_through');
    });
  });

  // =========================================================================
  // Class C: pipe-separated multi-venue recovery (split, don't pass-through)
  // =========================================================================

  describe('Pipe-separated multi-venue (Class C) recovery', () => {
    test('recovers a real venue from "ΚΥΤΤΑΡΟ LIVE|ΠΟΛΛΑΠΛΟΙ ΧΩΡΟΙ" rather than pass-through', () => {
      // Scraper (ticketservices) concatenated a real venue with the generic
      // "Multiple Venues" marker via a pipe. Splitting must prefer the resolvable
      // whitelist venue (Κύτταρο) over the masking pass-through match.
      const event: EventLocation = { venue_name: 'ΚΥΤΤΑΡΟ LIVE|ΠΟΛΛΑΠΛΟΙ ΧΩΡΟΙ' };
      const result = checkLocation(event);
      expect(result.status).toBe('verified_athens');
      expect(result.matched_venue).toBe('Κύτταρο');
    });

    test('pipe venue with no resolvable segment falls through (not falsely verified)', () => {
      // Neither segment is a known Athens venue → no over-recovery; normal logic applies.
      const event: EventLocation = { venue_name: 'Some Unknown Hall|Another Unknown Hall' };
      const result = checkLocation(event);
      expect(result.status).not.toBe('verified_athens');
    });
  });

  // =========================================================================
  // Unknown Venue Tests
  // =========================================================================

  describe('Unknown Venues', () => {
    test('marks unknown venue as unverified', () => {
      const event: EventLocation = {
        venue_name: 'Some Random New Venue XYZ',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('unverified');
    });

    test('does not reject unknown venue (conservative approach)', () => {
      const event: EventLocation = {
        venue_name: 'Unknown Place',
      };
      const result = checkLocation(event);
      expect(result.status).not.toBe('rejected_non_athens');
    });
  });

  // =========================================================================
  // Edge Cases
  // =========================================================================

  describe('Edge Cases', () => {
    test('handles empty venue name', () => {
      const event: EventLocation = {
        venue_name: '',
      };
      const result = checkLocation(event);
      expect(result.status).toBe('unverified');
    });

    test('handles missing venue name', () => {
      const event: EventLocation = {};
      const result = checkLocation(event);
      expect(result.status).toBe('unverified');
    });

    test('blacklist overrides whitelist if city mentioned in title', () => {
      // Even if venue looks like Athens, explicit non-Athens city rejects
      const event: EventLocation = {
        title: 'Event in Thessaloniki',
        venue_name: 'Gazarte', // Athens venue
      };
      const result = checkLocation(event);
      expect(result.status).toBe('rejected_non_athens');
    });
  });
});

// =============================================================================
// Convenience Function Tests
// =============================================================================

describe('Convenience Functions', () => {
  test('shouldShowOnSite returns true for verified_athens', () => {
    const event: EventLocation = { venue_name: 'Gazarte' };
    expect(shouldShowOnSite(event)).toBe(true);
  });

  test('shouldShowOnSite returns true for pass_through', () => {
    const event: EventLocation = { venue_name: 'Multiple Venues' };
    expect(shouldShowOnSite(event)).toBe(true);
  });

  test('shouldShowOnSite returns false for rejected_non_athens', () => {
    const event: EventLocation = { venue_name: 'Thessaloniki Arena' };
    expect(shouldShowOnSite(event)).toBe(false);
  });

  test('shouldShowOnSite returns false for unverified', () => {
    const event: EventLocation = { venue_name: 'Unknown Place XYZ' };
    expect(shouldShowOnSite(event)).toBe(false);
  });

  test('shouldShowOnSite returns false for problematic', () => {
    const event: EventLocation = { venue_name: 'TBA' };
    expect(shouldShowOnSite(event)).toBe(false);
  });

  test('shouldReject returns true only for rejected_non_athens', () => {
    expect(shouldReject({ venue_name: 'Thessaloniki Arena' })).toBe(true);
    expect(shouldReject({ venue_name: 'Gazarte' })).toBe(false);
    expect(shouldReject({ venue_name: 'TBA' })).toBe(false);
  });

  test('filterForSite filters correctly', () => {
    const events: EventLocation[] = [
      { venue_name: 'Gazarte' },            // verified_athens
      { venue_name: 'Multiple Venues' },     // pass_through
      { venue_name: 'Thessaloniki Arena' },  // rejected
      { venue_name: 'TBA' },                 // problematic
      { venue_name: 'Unknown XYZ' },         // unverified
    ];

    const filtered = filterForSite(events);
    expect(filtered.length).toBe(2); // Only verified + pass_through
  });

  test('categorizeEvents separates by status', () => {
    const events: EventLocation[] = [
      { venue_name: 'Gazarte' },
      { venue_name: 'Multiple Venues' },
      { venue_name: 'Thessaloniki Arena' },
      { venue_name: 'TBA' },
      { venue_name: 'Unknown XYZ' },
    ];

    const categorized = categorizeEvents(events);
    expect(categorized.verified.length).toBe(1);
    expect(categorized.passThrough.length).toBe(1);
    expect(categorized.rejected.length).toBe(1);
    expect(categorized.problematic.length).toBe(1);
    expect(categorized.unverified.length).toBe(1);
  });

  test('getFilterStats returns correct counts', () => {
    const events: EventLocation[] = [
      { venue_name: 'Gazarte' },
      { venue_name: 'Six D.O.G.S' },
      { venue_name: 'Multiple Venues' },
      { venue_name: 'Thessaloniki' },
    ];

    const stats = getFilterStats(events);
    expect(stats.total).toBe(4);
    expect(stats.verified).toBe(2);
    expect(stats.passThrough).toBe(1);
    expect(stats.rejected).toBe(1);
    expect(stats.showOnSite).toBe(3);
  });
});

// =============================================================================
// LocationResult Structure Tests
// =============================================================================

describe('LocationResult Structure', () => {
  test('result includes original_venue', () => {
    const event: EventLocation = { venue_name: 'Gazarte - Ground Stage' };
    const result = checkLocation(event);
    expect(result.original_venue).toBe('Gazarte - Ground Stage');
  });

  test('result includes matched_venue for whitelist match', () => {
    const event: EventLocation = { venue_name: 'GAZARTE' };
    const result = checkLocation(event);
    expect(result.matched_venue).toBe('Gazarte');
  });

  test('result includes rejection_reason for rejected', () => {
    const event: EventLocation = { venue_name: 'Thessaloniki Concert Hall' };
    const result = checkLocation(event);
    expect(result.rejection_reason).toBeDefined();
  });
});

// =============================================================================
// S146 — findVenueConfig (extracted from checkLocation whitelist loop)
//
// findVenueConfig is the matcher logic extracted into a standalone export so
// getVenueIdentity (src/utils/venue-identity.ts) can access the full config
// record (with the new `slug` field), not just the canonical_name.
//
// checkLocation's behavior must be UNCHANGED by the extraction — the existing
// tests above cover that. These tests cover the new export's contract.
//
// @see plans/s146-venue-purring-fox.md §0 + §1
// =============================================================================

import { findVenueConfig } from '../location-filter';

describe('findVenueConfig — S146 extracted matcher (full config record access)', () => {
  test('Greek canonical name resolves to full config record (load-bearing for S146)', () => {
    // This is the load-bearing premise the curated-slug table rests on.
    // If matcher returns null here, every Tier-1 Greek slug is dead config
    // (falls through to transliteration, ignores the lock).
    const cfg = findVenueConfig('Μέγαρο Μουσικής Αθηνών');
    expect(cfg).not.toBeNull();
    expect(cfg?.canonical_name).toBe('Μέγαρο Μουσικής Αθηνών');
  });

  test('Latin variation resolves to same config record as canonical', () => {
    const greekCfg = findVenueConfig('Μέγαρο Μουσικής Αθηνών');
    const latinCfg = findVenueConfig('Athens Concert Hall');
    expect(latinCfg?.canonical_name).toBe(greekCfg?.canonical_name);
  });

  test('Returns null for non-matching input (so getVenueIdentity falls through)', () => {
    expect(findVenueConfig('Some Completely Made Up Venue 12345')).toBeNull();
  });

  test('Returns null for empty/undefined input', () => {
    expect(findVenueConfig('')).toBeNull();
    expect(findVenueConfig(undefined as any)).toBeNull();
  });

  test('Config record exposes slug field when present (Tier-1 venues, added in §2)', () => {
    // Post-§2: config entries for Megaron etc. have a `slug` field. The matcher
    // must expose it on the returned record (not just canonical_name + variations).
    const cfg = findVenueConfig('Μέγαρο Μουσικής Αθηνών');
    expect(cfg).not.toBeNull();
    expect(cfg).toHaveProperty('slug');
    // Exact slug value tested in venue-identity.test.ts T1 (one-source-of-truth assertion).
  });
});

// =============================================================================
// S172 — venue registry resolves a street address for active-page venues
//
// The JSON-LD streetAddress cascade (event.venue.address ||
// findVenueConfig(name)?.address || '') bottoms out at '' when the config
// entry has no address — the cause of the 310-page schema-fail cluster
// cleared in S172. These venues had active event pages failing validation;
// their config entries must keep a non-empty address so the cascade never
// re-emits an empty streetAddress for them.
//
// @see specs/streetaddress-backfill-S172.md
// =============================================================================

describe('findVenueConfig — S172 backfilled addresses (streetAddress cascade floor)', () => {
  const representativeVenues = [
    'ΚΠΙΣΝ', // top failing venue pre-S172 (22 pages)
    'Εθνικό Θέατρο', // National Theatre — flagship venue must never regress
    'Θέατρο Ψυρρή',
    // 2026-11-30: first scrape after a five-week outage brought events at
    // these three address-less venues and the schema gate blocked the build.
    // Names are the scraped venue_name values, verbatim.
    'Ωδείο &#171;Φίλιππος Νάκας&#187;',
    'Χώρος Κ4',
    'Big Table',
  ];

  for (const name of representativeVenues) {
    test(`${name} resolves a non-empty address from config`, () => {
      const cfg = findVenueConfig(name);
      expect(cfg).not.toBeNull();
      expect(cfg?.address?.trim()).toBeTruthy();
    });
  }
});

describe('nationwide-source multi-venue guard (S224: the reworks-2026 leak)', () => {
  // "Πολλαπλοί Χώροι → pass_through (show)" predates any nationwide source.
  // cometogether serves all Greece: its multi-venue events (Reworks 2026 —
  // Thessaloniki's festival) were waved onto the site by the pass-through
  // rule. Multi-venue from a nationwide source needs human review instead.
  test('cometogether multi-venue → problematic, never pass_through', () => {
    const r = checkLocation({ title: 'reworks 2026', venue_name: 'Πολλαπλοί χώροι', source: 'cometogether' });
    expect(r.status).toBe('problematic');
  });

  test('Athens-scoped sources keep the standing pass_through behavior', () => {
    const r = checkLocation({ title: 'The Gathering live', venue_name: 'Πολλαπλοί Χώροι', source: 'more.com' });
    expect(r.status).toBe('pass_through');
  });

  test('sourceless events (legacy rows) keep pass_through (no behavior change)', () => {
    const r = checkLocation({ title: 'x', venue_name: 'Πολλαπλοί Χώροι' });
    expect(r.status).toBe('pass_through');
  });
});

describe('address-less whitelist entry for a name shared across cities (2026-11-30)', () => {
  // ticketservices lists national tours. A tour stop at Corfu's "Cine Ορφέας"
  // arrived as venue "Κινηματοθέατρο Ορφέας" and the whitelist entry of that
  // name (no address, "Central Athens") verified it as Athens. Until an Athens
  // venue of this name is confirmed with a street address, the name alone must
  // not verify an event.
  test('Κινηματοθέατρο Ορφέας is not verified by name alone', () => {
    const r = checkLocation({
      title: 'ΕΛΕΝΗ ΔΗΜΟΥ  Ένας δρόμος τραγούδια',
      venue_name: 'Κινηματοθέατρο Ορφέας',
      source: 'ticketservices',
    });
    expect(r.status).not.toBe('verified_athens');
    expect(findVenueConfig('Κινηματοθέατρο Ορφέας')).toBeNull();
  });
});
