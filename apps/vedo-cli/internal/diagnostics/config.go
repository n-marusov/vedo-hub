// Package diagnostics implements vedo-cli incident diagnostics across the
// observability stack (Tempo, Loki, Prometheus) and Docker Compose.
package diagnostics

import (
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"vedo-core/src/cli/internal/executil"
)

var urlCredentialsPattern = regexp.MustCompile(`([a-zA-Z][a-zA-Z0-9+.-]*://)([^/@\s]+)@`)

const (
	defaultTempoURL      = "http://localhost:3200"
	defaultLokiURL       = "http://localhost:3100"
	defaultPrometheusURL = "http://localhost:9090"
	defaultTimeout       = 15 * time.Second
	defaultWindow        = 15 * time.Minute
)

// Config controls diagnostics backends and execution.
type Config struct {
	TempoURL      string
	LokiURL       string
	PrometheusURL string
	HTTPClient    *http.Client
	Timeout       time.Duration
	Window        time.Duration
	Now           func() time.Time

	ComposeBinary string
	ComposeFile   string
	EnvFile       string
	Runner        executil.Runner
}

// ComposeOptions overrides compose selection for a single diagnose call.
type ComposeOptions struct {
	ComposeFile string
	EnvFile     string
	Binary      string
}

// ConfigFromEnv builds diagnostics configuration from environment variables.
func ConfigFromEnv() Config {
	timeout := durationFromEnvSeconds("DIAGNOSE_TIMEOUT_SECONDS", defaultTimeout)
	window := durationFromEnvMinutes("DIAGNOSE_WINDOW_MINUTES", defaultWindow)

	envName := envOr("VEDO_ENV", envOr("ENV", "dev"))
	composeFile := os.Getenv("VEDO_COMPOSE_FILE")
	if composeFile == "" {
		switch envName {
		case "dev":
			composeFile = "deploy/docker-compose.dev.yml"
		case "test":
			composeFile = "deploy/docker-compose.test.yml"
		default:
			composeFile = "deploy/docker-compose.yml"
		}
	}
	envFile := envOr("VEDO_ENV_FILE", "config/.env."+envName)

	return Config{
		TempoURL:      strings.TrimRight(envOr("TEMPO_URL", defaultTempoURL), "/"),
		LokiURL:       strings.TrimRight(envOr("LOKI_URL", defaultLokiURL), "/"),
		PrometheusURL: strings.TrimRight(envOr("PROMETHEUS_URL", defaultPrometheusURL), "/"),
		Timeout:       timeout,
		Window:        window,
		Now:           time.Now,
		ComposeBinary: envOr("VEDO_COMPOSE_BINARY", "docker"),
		ComposeFile:   composeFile,
		EnvFile:       envFile,
		Runner:        executil.ExecRunner{},
	}
}

func (c Config) now() time.Time {
	if c.Now != nil {
		return c.Now()
	}
	return time.Now()
}

func (c Config) timeout() time.Duration {
	if c.Timeout > 0 {
		return c.Timeout
	}
	return defaultTimeout
}

func (c Config) window() time.Duration {
	if c.Window > 0 {
		return c.Window
	}
	return defaultWindow
}

func (c Config) httpClient() *http.Client {
	if c.HTTPClient != nil {
		return c.HTTPClient
	}
	return &http.Client{Timeout: c.timeout()}
}

func (c Config) runner() executil.Runner {
	if c.Runner != nil {
		return c.Runner
	}
	return executil.ExecRunner{}
}

// sanitizeURL removes embedded credentials before a URL is displayed in output.
func sanitizeURL(raw string) string {
	parsed, err := url.Parse(raw)
	if err != nil {
		return raw
	}
	if parsed.User != nil {
		parsed.User = nil
	}
	return parsed.String()
}

// sanitizeError strips embedded URL credentials from error text before output.
func sanitizeError(raw string) string {
	return urlCredentialsPattern.ReplaceAllString(raw, "${1}[REDACTED]@")
}

func envOr(key, fallback string) string {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}
	return value
}

func durationFromEnvSeconds(key string, fallback time.Duration) time.Duration {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	seconds, err := strconv.Atoi(raw)
	if err != nil || seconds <= 0 {
		return fallback
	}
	return time.Duration(seconds) * time.Second
}

func durationFromEnvMinutes(key string, fallback time.Duration) time.Duration {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	minutes, err := strconv.Atoi(raw)
	if err != nil || minutes <= 0 {
		return fallback
	}
	return time.Duration(minutes) * time.Minute
}
