package diagnostics

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"vedo-core/src/cli/internal/operr"
)

const (
	errorRatePromQL = `sum by (service) (rate(vedo_service_requests_total{status=~"5.."}[5m]))`
	latencyPromQL   = `histogram_quantile(0.99, sum by (service, le) (rate(vedo_http_request_duration_seconds_bucket[5m])))`
	cpuPromQL       = `sum by (service) (rate(process_cpu_seconds_total[5m]))`
	memoryPromQL    = `sum by (service) (process_resident_memory_bytes)`
)

// BackendStatus reports one observability backend's outcome.
type BackendStatus struct {
	Name   string `json:"name"`
	Status string `json:"status"` // ok, not_found, error
	URL    string `json:"url,omitempty"`
	Error  string `json:"error,omitempty"`
}

// TraceSpanSummary identifies an error span in the trace.
type TraceSpanSummary struct {
	SpanID    string `json:"span_id"`
	Service   string `json:"service"`
	Operation string `json:"operation"`
	Status    string `json:"status"`
}

// MetricSample is the latest value of a Prometheus series in the trace window.
type MetricSample struct {
	Query   string  `json:"query"`
	Service string  `json:"service"`
	Value   float64 `json:"value"`
}

// TraceDiagnosis is the structured result of `diagnose trace`.
type TraceDiagnosis struct {
	TraceID         string             `json:"trace_id"`
	Found           bool               `json:"found"`
	MatchedSpans    int                `json:"matched_spans"`
	MatchedLogs     int                `json:"matched_logs"`
	MatchedMetrics  int                `json:"matched_metrics"`
	FailingServices []string           `json:"failing_services"`
	ErrorSpans      []TraceSpanSummary `json:"error_spans,omitempty"`
	Metrics         []MetricSample     `json:"metrics,omitempty"`
	Backends        []BackendStatus    `json:"backends"`
	Recommendation  string             `json:"recommendation,omitempty"`
	WindowStart     string             `json:"window_start,omitempty"`
	WindowEnd       string             `json:"window_end,omitempty"`
	DurationMS      int64              `json:"duration_ms"`
}

type otlpAttribute struct {
	Key   string `json:"key"`
	Value struct {
		StringValue string `json:"stringValue"`
		BoolValue   bool   `json:"boolValue"`
	} `json:"value"`
}

type otlpSpan struct {
	SpanID            string `json:"spanId"`
	Name              string `json:"name"`
	StartTimeUnixNano string `json:"startTimeUnixNano"`
	EndTimeUnixNano   string `json:"endTimeUnixNano"`
	Status            struct {
		Code    json.RawMessage `json:"code"`
		Message string          `json:"message"`
	} `json:"status"`
	Attributes []otlpAttribute `json:"attributes"`
}

type otlpScopeSpans struct {
	Spans []otlpSpan `json:"spans"`
}

type tempoTraceResponse struct {
	Batches []struct {
		Resource struct {
			Attributes []otlpAttribute `json:"attributes"`
		} `json:"resource"`
		ScopeSpans                  []otlpScopeSpans `json:"scopeSpans"`
		InstrumentationLibrarySpans []otlpScopeSpans `json:"instrumentationLibrarySpans"`
	} `json:"batches"`
}

type lokiResponse struct {
	Status string `json:"status"`
	Data   struct {
		Result []struct {
			Stream map[string]string `json:"stream"`
			Values [][]string        `json:"values"`
		} `json:"result"`
	} `json:"data"`
}

type prometheusResponse struct {
	Status string `json:"status"`
	Error  string `json:"error"`
	Data   struct {
		Result []struct {
			Metric map[string]string `json:"metric"`
			Value  []any             `json:"value"`
			Values [][]any           `json:"values"`
		} `json:"result"`
	} `json:"data"`
}

// DiagnoseTrace correlates Tempo traces, Loki logs, and Prometheus metrics for traceID.
func DiagnoseTrace(ctx context.Context, cfg Config, traceID string) (*TraceDiagnosis, error) {
	start := time.Now()
	traceID = strings.TrimSpace(traceID)
	slog.Info("diagnose.trace.enter", "trace_id", traceID)
	defer func() {
		slog.Info("diagnose.trace.exit", "trace_id", traceID, "duration_ms", time.Since(start).Milliseconds())
	}()

	if traceID == "" {
		slog.Error("diagnose.trace.invalid", "error_code", "CLI_TRACE_ID_REQUIRED")
		return nil, operr.New("CLI_TRACE_ID_REQUIRED", "trace id is required (--id <trace_id>)")
	}

	diagnosis := &TraceDiagnosis{
		TraceID:         traceID,
		FailingServices: []string{},
		Backends: []BackendStatus{
			{Name: "tempo", Status: "error", URL: sanitizeURL(cfg.TempoURL)},
			{Name: "loki", Status: "error", URL: sanitizeURL(cfg.LokiURL)},
			{Name: "prometheus", Status: "error", URL: sanitizeURL(cfg.PrometheusURL)},
		},
	}

	spanCount, errorSpans, failingServices, windowStart, windowEnd, tempoErr := queryTempo(ctx, cfg, traceID)
	diagnosis.MatchedSpans = spanCount
	diagnosis.ErrorSpans = errorSpans
	diagnosis.FailingServices = failingServices

	if tempoErr != nil {
		if coded, ok := operr.CodeOf(tempoErr); ok && coded == "DIAGNOSE_TRACE_NOT_FOUND" {
			diagnosis.Found = false
			diagnosis.Backends[0].Status = "not_found"
			diagnosis.Backends[1].Status = "skipped"
			diagnosis.Backends[2].Status = "skipped"
			diagnosis.Recommendation = "Trace not found in Tempo: check the trace retention window (7 days by default) and verify trace propagation headers (X-Trace-Id / traceparent)."
			diagnosis.DurationMS = time.Since(start).Milliseconds()
			slog.Warn("diagnose.trace.not_found", "trace_id", traceID)
			return diagnosis, tempoErr
		}
		diagnosis.Backends[0].Status = "error"
		diagnosis.Backends[0].Error = sanitizeError(tempoErr.Error())
		diagnosis.Recommendation = "Tempo is unavailable: verify the observability stack and Tempo readiness (/ready)."
	} else {
		diagnosis.Found = true
		diagnosis.Backends[0].Status = "ok"
	}

	if windowStart.IsZero() || windowEnd.IsZero() {
		windowEnd = cfg.now()
		windowStart = windowEnd.Add(-cfg.window())
	}
	if !windowEnd.After(windowStart) {
		windowEnd = windowStart.Add(cfg.window())
	}
	diagnosis.WindowStart = windowStart.UTC().Format(time.RFC3339)
	diagnosis.WindowEnd = windowEnd.UTC().Format(time.RFC3339)

	var correlationErrors []string

	logCount, lokiErr := queryLoki(ctx, cfg, traceID, windowStart, windowEnd)
	diagnosis.MatchedLogs = logCount
	if lokiErr != nil {
		diagnosis.Backends[1].Status = "error"
		diagnosis.Backends[1].Error = sanitizeError(lokiErr.Error())
		correlationErrors = append(correlationErrors, "loki: "+sanitizeError(lokiErr.Error()))
	} else {
		diagnosis.Backends[1].Status = "ok"
	}

	metrics, promErr := queryPrometheus(ctx, cfg, windowStart, windowEnd)
	diagnosis.Metrics = metrics
	diagnosis.MatchedMetrics = len(metrics)
	if promErr != nil {
		diagnosis.Backends[2].Status = "error"
		diagnosis.Backends[2].Error = sanitizeError(promErr.Error())
		correlationErrors = append(correlationErrors, "prometheus: "+sanitizeError(promErr.Error()))
	} else {
		diagnosis.Backends[2].Status = "ok"
	}

	if diagnosis.Recommendation == "" {
		if len(diagnosis.FailingServices) > 0 {
			diagnosis.Recommendation = fmt.Sprintf("Inspect %s logs around %s and check recent deploys or dependency health.", strings.Join(diagnosis.FailingServices, ", "), diagnosis.WindowStart)
		} else if diagnosis.Found {
			diagnosis.Recommendation = "No error spans found in the trace; inspect correlated logs and metrics for saturation or latency anomalies."
		}
	}

	diagnosis.DurationMS = time.Since(start).Milliseconds()
	slog.Info("diagnose.trace.summary",
		"trace_id", traceID,
		"found", diagnosis.Found,
		"matched_spans", diagnosis.MatchedSpans,
		"matched_logs", diagnosis.MatchedLogs,
		"matched_metrics", diagnosis.MatchedMetrics,
		"failing_services", strings.Join(diagnosis.FailingServices, ","),
		"duration_ms", diagnosis.DurationMS,
	)

	if tempoErr != nil {
		return diagnosis, tempoErr
	}
	if len(correlationErrors) > 0 {
		slog.Error("diagnose.trace.correlation_incomplete", "trace_id", traceID, "errors", strings.Join(correlationErrors, "; "))
		return diagnosis, operr.New("DIAGNOSE_CORRELATION_FAILED", "trace correlation incomplete: "+strings.Join(correlationErrors, "; "))
	}
	return diagnosis, nil
}

func queryTempo(ctx context.Context, cfg Config, traceID string) (int, []TraceSpanSummary, []string, time.Time, time.Time, error) {
	endpoint := cfg.TempoURL + "/api/traces/" + url.PathEscape(traceID)
	body, status, err := httpGet(ctx, cfg, endpoint)
	if err != nil {
		return 0, nil, []string{}, time.Time{}, time.Time{}, operr.Wrap("DIAGNOSE_TRACE_FAILED", "tempo query failed", err)
	}
	if status == http.StatusNotFound {
		return 0, nil, []string{}, time.Time{}, time.Time{}, operr.New("DIAGNOSE_TRACE_NOT_FOUND", "trace not found in Tempo")
	}
	if status < 200 || status >= 300 {
		return 0, nil, []string{}, time.Time{}, time.Time{}, operr.New("DIAGNOSE_TRACE_FAILED", fmt.Sprintf("tempo returned HTTP %d", status))
	}

	var payload tempoTraceResponse
	if err := json.Unmarshal(body, &payload); err != nil {
		return 0, nil, []string{}, time.Time{}, time.Time{}, operr.Wrap("DIAGNOSE_TRACE_FAILED", "tempo response is not valid JSON", err)
	}

	spanCount := 0
	errorSpans := []TraceSpanSummary{}
	failingSet := map[string]struct{}{}
	var minStart, maxEnd int64

	for _, batch := range payload.Batches {
		resourceService := serviceFromAttributes(batch.Resource.Attributes)
		scopes := append([]otlpScopeSpans{}, batch.ScopeSpans...)
		scopes = append(scopes, batch.InstrumentationLibrarySpans...)
		for _, scope := range scopes {
			for _, span := range scope.Spans {
				spanCount++
				service := serviceFromAttributes(span.Attributes)
				if service == "" {
					service = resourceService
				}
				if service == "" {
					service = "unknown"
				}
				if startNanos := parseNanos(span.StartTimeUnixNano); startNanos > 0 {
					if minStart == 0 || startNanos < minStart {
						minStart = startNanos
					}
				}
				if endNanos := parseNanos(span.EndTimeUnixNano); endNanos > 0 {
					if endNanos > maxEnd {
						maxEnd = endNanos
					}
				}
				if spanIsError(span) {
					status := spanStatusLabel(span.Status.Code)
					errorSpans = append(errorSpans, TraceSpanSummary{
						SpanID:    span.SpanID,
						Service:   service,
						Operation: span.Name,
						Status:    status,
					})
					failingSet[service] = struct{}{}
				}
			}
		}
	}

	if spanCount == 0 {
		return 0, nil, []string{}, time.Time{}, time.Time{}, operr.New("DIAGNOSE_TRACE_NOT_FOUND", "trace not found in Tempo")
	}

	failing := make([]string, 0, len(failingSet))
	for service := range failingSet {
		failing = append(failing, service)
	}
	sort.Strings(failing)

	var windowStart, windowEnd time.Time
	if minStart > 0 {
		windowStart = time.Unix(0, minStart).UTC()
	}
	if maxEnd > 0 {
		windowEnd = time.Unix(0, maxEnd).UTC()
	}
	slog.Info("diagnose.trace.tempo", "trace_id", traceID, "matched_spans", spanCount, "error_spans", len(errorSpans), "failing_services", len(failing))
	return spanCount, errorSpans, failing, windowStart, windowEnd, nil
}

func queryLoki(ctx context.Context, cfg Config, traceID string, start, end time.Time) (int, error) {
	query := fmt.Sprintf(`{trace_id=%q}`, traceID)
	params := url.Values{}
	params.Set("query", query)
	params.Set("start", strconv.FormatInt(start.UnixNano(), 10))
	params.Set("end", strconv.FormatInt(end.UnixNano(), 10))
	params.Set("limit", "1000")
	params.Set("direction", "backward")
	endpoint := cfg.LokiURL + "/loki/api/v1/query_range?" + params.Encode()

	body, status, err := httpGet(ctx, cfg, endpoint)
	if err != nil {
		return 0, err
	}
	if status < 200 || status >= 300 {
		return 0, fmt.Errorf("loki returned HTTP %d", status)
	}
	var payload lokiResponse
	if err := json.Unmarshal(body, &payload); err != nil {
		return 0, fmt.Errorf("loki response is not valid JSON: %w", err)
	}
	if payload.Status != "" && payload.Status != "success" {
		return 0, fmt.Errorf("loki query status %q", payload.Status)
	}
	count := 0
	for _, result := range payload.Data.Result {
		count += len(result.Values)
	}
	slog.Info("diagnose.trace.loki", "trace_id", traceID, "matched_logs", count)
	return count, nil
}

func queryPrometheus(ctx context.Context, cfg Config, start, end time.Time) ([]MetricSample, error) {
	queries := []struct {
		name  string
		query string
	}{
		{name: "error_rate", query: errorRatePromQL},
		{name: "latency_p99", query: latencyPromQL},
		{name: "cpu_usage", query: cpuPromQL},
		{name: "memory_usage", query: memoryPromQL},
	}

	step := int64(60)
	if end.Sub(start) < time.Minute {
		step = 15
	}
	samples := []MetricSample{}
	var failures []string
	for _, item := range queries {
		params := url.Values{}
		params.Set("query", item.query)
		params.Set("start", strconv.FormatInt(start.Unix(), 10))
		params.Set("end", strconv.FormatInt(end.Unix(), 10))
		params.Set("step", strconv.FormatInt(step, 10))
		endpoint := cfg.PrometheusURL + "/api/v1/query_range?" + params.Encode()

		body, status, err := httpGet(ctx, cfg, endpoint)
		if err != nil {
			failures = append(failures, item.name+": "+err.Error())
			continue
		}
		if status < 200 || status >= 300 {
			failures = append(failures, fmt.Sprintf("%s: prometheus returned HTTP %d", item.name, status))
			continue
		}
		var payload prometheusResponse
		if err := json.Unmarshal(body, &payload); err != nil {
			failures = append(failures, item.name+": invalid JSON response")
			continue
		}
		if payload.Status != "success" {
			message := payload.Error
			if message == "" {
				message = payload.Status
			}
			failures = append(failures, fmt.Sprintf("%s: prometheus query failed: %s", item.name, message))
			continue
		}
		for _, series := range payload.Data.Result {
			value, ok := lastPrometheusValue(series.Value, series.Values)
			if !ok {
				continue
			}
			service := series.Metric["service"]
			if service == "" {
				service = "all"
			}
			samples = append(samples, MetricSample{Query: item.name, Service: service, Value: value})
		}
	}
	slog.Info("diagnose.trace.prometheus", "matched_metrics", len(samples), "failed_queries", len(failures))
	if len(failures) > 0 {
		return samples, fmt.Errorf("%s", strings.Join(failures, "; "))
	}
	return samples, nil
}

func lastPrometheusValue(value []any, values [][]any) (float64, bool) {
	raw := value
	if len(values) > 0 {
		raw = values[len(values)-1]
	}
	if len(raw) < 2 {
		return 0, false
	}
	parsed, ok := raw[1].(string)
	if !ok {
		return 0, false
	}
	number, err := strconv.ParseFloat(parsed, 64)
	if err != nil {
		return 0, false
	}
	return number, true
}

func httpGet(ctx context.Context, cfg Config, endpoint string) ([]byte, int, error) {
	requestCtx, cancel := context.WithTimeout(ctx, cfg.timeout())
	defer cancel()

	req, err := http.NewRequestWithContext(requestCtx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Accept", "application/json")
	resp, err := cfg.httpClient().Do(req)
	if err != nil {
		return nil, 0, fmt.Errorf("%s", sanitizeError(err.Error()))
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, resp.StatusCode, err
	}
	return body, resp.StatusCode, nil
}

func serviceFromAttributes(attributes []otlpAttribute) string {
	for _, attr := range attributes {
		if attr.Key == "service.name" || attr.Key == "service" {
			if attr.Value.StringValue != "" {
				return attr.Value.StringValue
			}
		}
	}
	return ""
}

func spanIsError(span otlpSpan) bool {
	if statusIsError(span.Status.Code) {
		return true
	}
	for _, attr := range span.Attributes {
		if attr.Key == "error" && attr.Value.BoolValue {
			return true
		}
	}
	return false
}

func statusIsError(raw json.RawMessage) bool {
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		return false
	}
	if trimmed == "2" || strings.Contains(strings.ToUpper(trimmed), "ERROR") {
		return true
	}
	return false
}

func spanStatusLabel(raw json.RawMessage) string {
	trimmed := strings.Trim(strings.TrimSpace(string(raw)), `"`)
	if trimmed == "" || trimmed == "null" {
		return "error"
	}
	return strings.ToLower(trimmed)
}

func parseNanos(raw string) int64 {
	if raw == "" {
		return 0
	}
	value, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		return 0
	}
	return value
}
