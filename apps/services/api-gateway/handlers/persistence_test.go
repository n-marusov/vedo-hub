package handlers

import (
	"database/sql"
	"testing"
	"time"

	_ "github.com/lib/pq"
)

// Validates: REQ-FR-api.contract.query-export-api

// TestDevSeedInbox_WhenAppliedTwice_PreservesItemsAndReadState verifies the dev
// inbox seed is idempotent and does not reset read/done state on re-seed.
func TestDevSeedInbox_WhenAppliedTwice_PreservesItemsAndReadState(t *testing.T) {
	// given: an empty inbox store
	store := NewInboxStore()

	// when: the dev seed runs twice with a read transition between runs
	firstInserted, firstSkipped := SeedDevInbox(store)
	if _, ok := store.MarkRead("user-123", "dev-inbox-review-1"); !ok {
		t.Fatal("expected seeded item to exist before marking read")
	}
	secondInserted, secondSkipped := SeedDevInbox(store)

	// then: the first run inserts all items, the second skips all of them, and
	// the read flag survives the repeated seed
	if firstInserted != 5 || firstSkipped != 0 {
		t.Fatalf("first seed inserted=%d skipped=%d, want 5/0", firstInserted, firstSkipped)
	}
	if secondInserted != 0 || secondSkipped != 5 {
		t.Fatalf("second seed inserted=%d skipped=%d, want 0/5", secondInserted, secondSkipped)
	}
	items := store.List("user-123", "all")
	if len(items) != 5 {
		t.Fatalf("inbox item count = %d, want 5", len(items))
	}
	for _, item := range items {
		if item.ID == "dev-inbox-review-1" && !item.Read {
			t.Error("dev-inbox-review-1 read state was reset by the repeated seed")
		}
	}
}

// TestInboxStore_WhenDBAttachFails_KeepsMemoryFallback verifies a broken
// PostgreSQL pool does not break the in-memory inbox fallback.
func TestInboxStore_WhenDBAttachFails_KeepsMemoryFallback(t *testing.T) {
	// given: an inbox store and a pool whose connection is already closed
	db, err := sql.Open("postgres", "postgres://invalid:invalid@127.0.0.1:1/invalid?sslmode=disable")
	if err != nil {
		t.Fatalf("open test db handle: %v", err)
	}
	_ = db.Close()
	store := NewInboxStore()

	// when: the closed pool is attached
	store.AttachDB(db)

	// then: seeding and reading still work through the in-memory fallback
	inserted, _ := store.Seed("user-fallback", []InboxItem{{ID: "i1", Kind: "mention", Title: "Fallback"}})
	if inserted != 1 {
		t.Fatalf("inserted = %d, want 1", inserted)
	}
	if got := store.List("user-fallback", "all"); len(got) != 1 {
		t.Fatalf("list count = %d, want 1", len(got))
	}
}

// TestUUIDHelpers_WhenProjectIDInvalid_ReturnsZeroUUID verifies the UUID guard
// used for required UUID columns.
func TestUUIDHelpers_WhenProjectIDInvalid_ReturnsZeroUUID(t *testing.T) {
	// given: a valid UUID, an invalid project slug, and a generated UUID
	valid := "123e4567-e89b-42d3-a456-426614174000"
	generated := uuidV4()

	// when: the helpers validate and normalise the values
	validOK := isUUID(valid)
	slugOK := isUUID("proj-1")
	generatedOK := isUUID(generated)
	fallback := uuidOrZero("proj-1")
	kept := uuidOrZero(valid)

	// then: only canonical UUIDs are accepted; invalid ids fall back to zero
	if !validOK || slugOK || !generatedOK {
		t.Fatalf("isUUID valid=%v slug=%v generated=%v, want true/false/true", validOK, slugOK, generatedOK)
	}
	if fallback != zeroUUID || kept != valid {
		t.Fatalf("uuidOrZero fallback=%q kept=%q, want %q/%q", fallback, kept, zeroUUID, valid)
	}
}

// TestTimeHelpers_WhenRoundTripped_ReturnsUTC verifies persisted timestamps keep
// RFC3339 UTC representation across PostgreSQL reads.
func TestTimeHelpers_WhenRoundTripped_ReturnsUTC(t *testing.T) {
	// given: an RFC3339 timestamp with a non-UTC offset
	raw := "2026-12-25T12:00:00+02:00"

	// when: the timestamp is parsed and formatted for storage/responses
	formatted := formatPGTime(parsePGTime(raw))

	// then: it normalises to UTC RFC3339
	if formatted != "2026-12-25T10:00:00Z" {
		t.Fatalf("formatted = %q, want 2026-12-25T10:00:00Z", formatted)
	}
	if _, err := time.Parse(time.RFC3339, formatted); err != nil {
		t.Fatalf("formatted timestamp is not RFC3339: %v", err)
	}
}

// TestNullableJSON_WhenEmpty_ReturnsNil verifies empty payloads map to SQL NULL
// instead of an invalid JSONB cast.
func TestNullableJSON_WhenEmpty_ReturnsNil(t *testing.T) {
	// given: empty and non-empty JSON payloads
	empty := []byte{}
	payload := []byte(`{"ok":true}`)

	// when: converting to nullable JSONB parameters
	emptyValue := nullableJSON(empty)
	payloadValue := nullableJSON(payload)

	// then: empty becomes nil and non-empty becomes the JSON text
	if emptyValue != nil {
		t.Fatalf("nullableJSON(empty) = %v, want nil", emptyValue)
	}
	if payloadValue != string(payload) {
		t.Fatalf("nullableJSON(payload) = %v, want %q", payloadValue, string(payload))
	}
}
