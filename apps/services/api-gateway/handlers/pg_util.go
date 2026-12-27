// @ctx: Shared PostgreSQL helpers for api-gateway persisted dev stores (KI-044).
package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

const (
	zeroUUID = "00000000-0000-0000-0000-000000000000"
)

// uuidV4 generates a random RFC 4122 version-4 UUID.
func uuidV4() string {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return zeroUUID
	}
	buf[6] = (buf[6] & 0x0f) | 0x40
	buf[8] = (buf[8] & 0x3f) | 0x80
	return fmt.Sprintf("%s-%s-%s-%s-%s",
		hex.EncodeToString(buf[0:4]),
		hex.EncodeToString(buf[4:6]),
		hex.EncodeToString(buf[6:8]),
		hex.EncodeToString(buf[8:10]),
		hex.EncodeToString(buf[10:16]),
	)
}

// isUUID reports whether s has the canonical 8-4-4-4-12 UUID shape.
func isUUID(s string) bool {
	if len(s) != 36 {
		return false
	}
	for i, r := range s {
		switch i {
		case 8, 13, 18, 23:
			if r != '-' {
				return false
			}
		default:
			if !((r >= '0' && r <= '9') || (r >= 'a' && r <= 'f') || (r >= 'A' && r <= 'F')) {
				return false
			}
		}
	}
	return true
}

// uuidOrZero returns s when it is a valid UUID, otherwise the nil UUID. Used
// for required UUID columns whose handler payload may omit a project id.
func uuidOrZero(s string) string {
	s = strings.TrimSpace(s)
	if isUUID(s) {
		return s
	}
	return zeroUUID
}

// parsePGTime parses a persisted RFC3339 timestamp, falling back to the clock.
func parsePGTime(raw string) time.Time {
	if parsed, err := time.Parse(time.RFC3339, raw); err == nil {
		return parsed.UTC()
	}
	return time.Now().UTC()
}

// formatPGTime renders a time as UTC RFC3339 for JSON response fields.
func formatPGTime(t time.Time) string {
	return t.UTC().Format(time.RFC3339)
}

// marshalJSON returns the encoded JSON bytes for a value, or nil when the
// value is absent so nullable JSONB columns stay NULL.
func marshalJSON(value any) ([]byte, error) {
	if value == nil {
		return nil, nil
	}
	return json.Marshal(value)
}
