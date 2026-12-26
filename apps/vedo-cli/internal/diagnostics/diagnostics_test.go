package diagnostics

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"vedo-core/src/cli/internal/executil"
	"vedo-core/src/cli/internal/operr"
)

type fakeRunner struct {
	stdout string
	stderr string
	err    error
	calls  [][]string
}

func (f *fakeRunner) Run(ctx context.Context, name string, args []string, env []string) (string, string, error) {
	f.calls = append(f.calls, append([]string{name}, args...))
	return f.stdout, f.stderr, f.err
}

func TestDiagnoseTrace_TraceFound_ReturnsCorrelatedDiagnosis(t *testing.T) {
	// given: Tempo has a trace with an error span, Loki has logs, Prometheus has metrics
	tempo := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/traces/abc123" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"batches": [
				{
					"resource": {"attributes": [{"key": "service.name", "value": {"stringValue": "api-gateway"}}]},
					"scopeSpans": [{"spans": [{"spanId": "s1", "name": "GET /api/v1/projects", "startTimeUnixNano": "1766000000000000000", "endTimeUnixNano": "1766000001000000000", "status": {"code": "STATUS_CODE_OK"}}]}]
				},
				{
					"resource": {"attributes": [{"key": "service.name", "value": {"stringValue": "ontology-service"}}]},
					"scopeSpans": [{"spans": [{"spanId": "s2", "name": "Query", "startTimeUnixNano": "1766000000500000000", "endTimeUnixNano": "1766000001500000000", "status": {"code": "STATUS_CODE_ERROR", "message": "neo4j timeout"}}]}]
				}
			]
		}`))
	}))
	defer tempo.Close()

	loki := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.Contains(r.URL.Query().Get("query"), `trace_id="abc123"`) {
			t.Errorf("unexpected Loki query: %s", r.URL.Query().Get("query"))
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"success","data":{"result":[
			{"stream":{"trace_id":"abc123"},"values":[["1766000000000000000","line one"],["1766000000100000000","line two"]]},
			{"stream":{"trace_id":"abc123"},"values":[["1766000000200000000","line three"]]}
		]}}`))
	}))
	defer loki.Close()

	prometheus := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"success","data":{"resultType":"matrix","result":[
			{"metric":{"service":"ontology-service"},"values":[[1766000000,"0.25"]]}
		]}}`))
	}))
	defer prometheus.Close()

	cfg := Config{
		TempoURL:      tempo.URL,
		LokiURL:       loki.URL,
		PrometheusURL: prometheus.URL,
		Timeout:       2 * time.Second,
		Window:        15 * time.Minute,
		Now:           func() time.Time { return time.Unix(1766000010, 0).UTC() },
	}

	// when: the trace is diagnosed
	diagnosis, err := DiagnoseTrace(context.Background(), cfg, "abc123")

	// then: spans, logs, metrics and failing services are correlated
	if err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
	if !diagnosis.Found {
		t.Fatal("expected trace to be found")
	}
	if diagnosis.MatchedSpans != 2 {
		t.Fatalf("expected 2 spans, got %d", diagnosis.MatchedSpans)
	}
	if diagnosis.MatchedLogs != 3 {
		t.Fatalf("expected 3 logs, got %d", diagnosis.MatchedLogs)
	}
	if diagnosis.MatchedMetrics != 4 {
		t.Fatalf("expected 4 metric samples, got %d", diagnosis.MatchedMetrics)
	}
	if len(diagnosis.FailingServices) != 1 || diagnosis.FailingServices[0] != "ontology-service" {
		t.Fatalf("expected ontology-service failing, got %v", diagnosis.FailingServices)
	}
	if len(diagnosis.ErrorSpans) != 1 || diagnosis.ErrorSpans[0].SpanID != "s2" {
		t.Fatalf("expected error span s2, got %+v", diagnosis.ErrorSpans)
	}
	for _, backend := range diagnosis.Backends {
		if backend.Status != "ok" {
			t.Fatalf("expected backend %s ok, got %s (%s)", backend.Name, backend.Status, backend.Error)
		}
	}
	if diagnosis.WindowStart == "" || diagnosis.WindowEnd == "" {
		t.Fatal("expected trace window to be populated")
	}
}

func TestDiagnoseTrace_TempoNotFound_ReturnsNotFoundWithGuidance(t *testing.T) {
	// given: Tempo returns 404 for the trace id
	tempo := httptest.NewServer(http.NotFoundHandler())
	defer tempo.Close()
	cfg := Config{
		TempoURL:      tempo.URL,
		LokiURL:       "http://127.0.0.1:1",
		PrometheusURL: "http://127.0.0.1:1",
		Timeout:       time.Second,
	}

	// when: the trace is diagnosed
	diagnosis, err := DiagnoseTrace(context.Background(), cfg, "missing-trace")

	// then: a not-found error and retention/propagation guidance are returned
	code, ok := operr.CodeOf(err)
	if !ok || code != "DIAGNOSE_TRACE_NOT_FOUND" {
		t.Fatalf("expected DIAGNOSE_TRACE_NOT_FOUND, got %v", err)
	}
	if diagnosis == nil || diagnosis.Found {
		t.Fatalf("expected unfound diagnosis, got %+v", diagnosis)
	}
	if !strings.Contains(diagnosis.Recommendation, "retention") || !strings.Contains(diagnosis.Recommendation, "propagation") {
		t.Fatalf("expected retention/propagation guidance, got %q", diagnosis.Recommendation)
	}
	if diagnosis.Backends[1].Status != "skipped" || diagnosis.Backends[2].Status != "skipped" {
		t.Fatalf("expected loki/prometheus skipped, got %+v", diagnosis.Backends)
	}
}

func TestDiagnoseTrace_LokiFailure_ReturnsCorrelationIncomplete(t *testing.T) {
	// given: Tempo has a trace but Loki is unavailable
	tempo := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"batches":[{"resource":{"attributes":[{"key":"service.name","value":{"stringValue":"api-gateway"}}]},"scopeSpans":[{"spans":[{"spanId":"s1","name":"GET /health","startTimeUnixNano":"1766000000000000000","endTimeUnixNano":"1766000001000000000","status":{"code":"STATUS_CODE_OK"}}]}]}]}`))
	}))
	defer tempo.Close()
	loki := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "loki down", http.StatusInternalServerError)
	}))
	defer loki.Close()
	prometheus := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"status":"success","data":{"result":[]}}`))
	}))
	defer prometheus.Close()

	cfg := Config{
		TempoURL:      tempo.URL,
		LokiURL:       loki.URL,
		PrometheusURL: prometheus.URL,
		Timeout:       time.Second,
	}

	// when: the trace is diagnosed
	diagnosis, err := DiagnoseTrace(context.Background(), cfg, "abc123")

	// then: the trace is still reported and correlation failure is explicit
	code, ok := operr.CodeOf(err)
	if !ok || code != "DIAGNOSE_CORRELATION_FAILED" {
		t.Fatalf("expected DIAGNOSE_CORRELATION_FAILED, got %v", err)
	}
	if diagnosis == nil || !diagnosis.Found || diagnosis.MatchedSpans != 1 {
		t.Fatalf("expected partial trace diagnosis, got %+v", diagnosis)
	}
	if diagnosis.Backends[1].Status != "error" {
		t.Fatalf("expected loki error status, got %+v", diagnosis.Backends[1])
	}
}

func TestDiagnoseTrace_EmptyTraceID_ReturnsRequiredError(t *testing.T) {
	// given: an empty trace id
	cfg := Config{TempoURL: "http://127.0.0.1:1", LokiURL: "http://127.0.0.1:1", PrometheusURL: "http://127.0.0.1:1"}

	// when: the trace is diagnosed
	_, err := DiagnoseTrace(context.Background(), cfg, "  ")

	// then: a required-field error is returned
	code, ok := operr.CodeOf(err)
	if !ok || code != "CLI_TRACE_ID_REQUIRED" {
		t.Fatalf("expected CLI_TRACE_ID_REQUIRED, got %v", err)
	}
}

func TestDiagnoseCompose_AllHealthy_ReturnsHealthyCount(t *testing.T) {
	// given: docker compose ps reports two healthy services
	runner := &fakeRunner{stdout: strings.Join([]string{
		`{"Name":"vedo-api-gateway-1","Service":"api-gateway","State":"running","Health":"healthy","Status":"Up 2 minutes (healthy)"}`,
		`{"Name":"vedo-frontend-1","Service":"frontend","State":"running","Health":"","Status":"Up 2 minutes"}`,
	}, "\n")}
	cfg := Config{
		ComposeBinary: "docker",
		ComposeFile:   "deploy/docker-compose.dev.yml",
		EnvFile:       "config/.env.dev",
		Runner:        runner,
		Timeout:       time.Second,
	}

	// when: compose is diagnosed
	diagnosis, err := DiagnoseCompose(context.Background(), cfg, ComposeOptions{})

	// then: both services are counted as healthy
	if err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
	if diagnosis.Total != 2 || diagnosis.Healthy != 2 || len(diagnosis.Unhealthy) != 0 {
		t.Fatalf("unexpected compose diagnosis: %+v", diagnosis)
	}
	if len(runner.calls) != 1 || !containsAll(runner.calls[0], []string{"compose", "--env-file", "config/.env.dev", "-f", "deploy/docker-compose.dev.yml", "ps", "--format", "json"}) {
		t.Fatalf("unexpected docker compose invocation: %v", runner.calls)
	}
}

func TestDiagnoseCompose_UnhealthyService_ReturnsUnhealthyError(t *testing.T) {
	// given: one compose service is unhealthy
	runner := &fakeRunner{stdout: `{"Name":"vedo-neo4j-1","Service":"neo4j","State":"running","Health":"unhealthy","Status":"Up 1 minute (unhealthy)"}`}
	cfg := Config{ComposeBinary: "docker", Runner: runner, Timeout: time.Second}

	// when: compose is diagnosed
	diagnosis, err := DiagnoseCompose(context.Background(), cfg, ComposeOptions{})

	// then: an unhealthy error is returned with the failing service
	code, ok := operr.CodeOf(err)
	if !ok || code != "CLI_DIAGNOSE_COMPOSE_UNHEALTHY" {
		t.Fatalf("expected CLI_DIAGNOSE_COMPOSE_UNHEALTHY, got %v", err)
	}
	if diagnosis == nil || diagnosis.Total != 1 || diagnosis.Healthy != 0 {
		t.Fatalf("unexpected diagnosis: %+v", diagnosis)
	}
	if len(diagnosis.Unhealthy) != 1 || diagnosis.Unhealthy[0] != "vedo-neo4j-1" {
		t.Fatalf("expected unhealthy service, got %v", diagnosis.Unhealthy)
	}
}

func TestDiagnoseCompose_RunnerFailure_ReturnsCommandError(t *testing.T) {
	// given: docker compose fails to execute
	runner := &fakeRunner{stderr: "Cannot connect to the Docker daemon", err: errors.New("exit status 1")}
	cfg := Config{ComposeBinary: "docker", Runner: runner, Timeout: time.Second}

	// when: compose is diagnosed
	_, err := DiagnoseCompose(context.Background(), cfg, ComposeOptions{})

	// then: a command failure error is returned
	code, ok := operr.CodeOf(err)
	if !ok || code != "CLI_DIAGNOSE_COMPOSE_FAILED" {
		t.Fatalf("expected CLI_DIAGNOSE_COMPOSE_FAILED, got %v", err)
	}
	if !strings.Contains(err.Error(), "Cannot connect to the Docker daemon") {
		t.Fatalf("expected runner stderr in error, got %v", err)
	}
}

func TestDiagnoseCompose_EmptyServices_ReturnsFailure(t *testing.T) {
	// given: docker compose reports no services
	cfg := Config{ComposeBinary: "docker", Runner: &fakeRunner{stdout: ""}, Timeout: time.Second}

	// when: compose is diagnosed
	_, err := DiagnoseCompose(context.Background(), cfg, ComposeOptions{})

	// then: an explicit failure is returned
	code, ok := operr.CodeOf(err)
	if !ok || code != "CLI_DIAGNOSE_COMPOSE_FAILED" {
		t.Fatalf("expected CLI_DIAGNOSE_COMPOSE_FAILED, got %v", err)
	}
}

var _ executil.Runner = (*fakeRunner)(nil)

func containsAll(values []string, expected []string) bool {
	for _, want := range expected {
		found := false
		for _, value := range values {
			if value == want {
				found = true
				break
			}
		}
		if !found {
			return false
		}
	}
	return true
}

func TestDiagnoseTrace_BackendURLCredentials_AreRedactedFromOutput(t *testing.T) {
	// given: backend URLs contain embedded credentials and the backend is unreachable
	cfg := Config{
		TempoURL:      "http://operator:tempo-secret@127.0.0.1:1",
		LokiURL:       "http://operator:loki-secret@127.0.0.1:1",
		PrometheusURL: "http://operator:prom-secret@127.0.0.1:1",
		Timeout:       200 * time.Millisecond,
	}

	// when: the trace is diagnosed
	diagnosis, err := DiagnoseTrace(context.Background(), cfg, "abc123")

	// then: credentials are redacted from backend URLs and error text
	if err == nil {
		t.Fatal("expected backend error")
	}
	for _, secret := range []string{"tempo-secret", "loki-secret", "prom-secret"} {
		if strings.Contains(err.Error(), secret) {
			t.Fatalf("error leaked credential %q: %v", secret, err)
		}
		if diagnosis != nil {
			for _, backend := range diagnosis.Backends {
				if strings.Contains(backend.URL, secret) || strings.Contains(backend.Error, secret) {
					t.Fatalf("backend %s leaked credential %q", backend.Name, secret)
				}
			}
		}
	}
}
