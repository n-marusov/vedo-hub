package diagnostics

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"vedo-core/src/cli/internal/operr"
)

// ComposeService is one container row from `docker compose ps`.
type ComposeService struct {
	Name    string `json:"name"`
	Service string `json:"service,omitempty"`
	State   string `json:"state"`
	Health  string `json:"health,omitempty"`
	Status  string `json:"status,omitempty"`
	Ports   string `json:"ports,omitempty"`
}

// ComposeDiagnosis is the structured result of `diagnose compose`.
type ComposeDiagnosis struct {
	ComposeFile string           `json:"compose_file"`
	Total       int              `json:"total"`
	Healthy     int              `json:"healthy"`
	Unhealthy   []string         `json:"unhealthy"`
	Services    []ComposeService `json:"services"`
	DurationMS  int64            `json:"duration_ms"`
}

type composePSRow struct {
	Name       string `json:"Name"`
	Service    string `json:"Service"`
	State      string `json:"State"`
	Health     string `json:"Health"`
	Status     string `json:"Status"`
	Ports      string `json:"Ports"`
	Publishers []struct {
		URL           string `json:"URL"`
		TargetPort    int    `json:"TargetPort"`
		PublishedPort int    `json:"PublishedPort"`
		Protocol      string `json:"Protocol"`
	} `json:"Publishers"`
}

// DiagnoseCompose inspects Docker Compose service health.
func DiagnoseCompose(ctx context.Context, cfg Config, opts ComposeOptions) (*ComposeDiagnosis, error) {
	start := time.Now()
	composeFile := opts.ComposeFile
	if composeFile == "" {
		composeFile = cfg.ComposeFile
	}
	envFile := opts.EnvFile
	if envFile == "" {
		envFile = cfg.EnvFile
	}
	binary := opts.Binary
	if binary == "" {
		binary = cfg.ComposeBinary
	}
	if binary == "" {
		binary = "docker"
	}

	slog.Info("diagnose.compose.enter", "compose_file", composeFile, "env_file", envFile)
	defer func() {
		slog.Info("diagnose.compose.exit", "compose_file", composeFile, "duration_ms", time.Since(start).Milliseconds())
	}()

	args := []string{"compose"}
	if envFile != "" {
		args = append(args, "--env-file", envFile)
	}
	if composeFile != "" {
		args = append(args, "-f", composeFile)
	}
	args = append(args, "ps", "--format", "json")

	runCtx, cancel := context.WithTimeout(ctx, cfg.timeout())
	defer cancel()
	stdout, stderr, err := cfg.runner().Run(runCtx, binary, args, nil)
	if err != nil {
		detail := firstNonEmptyLine(stderr, stdout, err.Error())
		slog.Error("diagnose.compose.command_failed", "compose_file", composeFile, "detail", detail, "error_code", "CLI_DIAGNOSE_COMPOSE_FAILED")
		return nil, operr.Wrap("CLI_DIAGNOSE_COMPOSE_FAILED", "docker compose ps failed: "+detail, err)
	}

	rows, err := parseComposePS(stdout)
	if err != nil {
		slog.Error("diagnose.compose.parse_failed", "compose_file", composeFile, "error", err.Error(), "error_code", "CLI_DIAGNOSE_COMPOSE_FAILED")
		return nil, operr.Wrap("CLI_DIAGNOSE_COMPOSE_FAILED", "failed to parse docker compose ps output", err)
	}

	diagnosis := &ComposeDiagnosis{
		ComposeFile: composeFile,
		Unhealthy:   []string{},
		Services:    make([]ComposeService, 0, len(rows)),
	}
	for _, row := range rows {
		service := ComposeService{
			Name:    firstNonEmpty(row.Name, row.Service),
			Service: row.Service,
			State:   row.State,
			Health:  row.Health,
			Status:  row.Status,
			Ports:   row.Ports,
		}
		if service.Ports == "" {
			service.Ports = formatPublishers(row)
		}
		if service.Name == "" {
			continue
		}
		diagnosis.Total++
		if composeRowHealthy(row) {
			diagnosis.Healthy++
		} else {
			diagnosis.Unhealthy = append(diagnosis.Unhealthy, service.Name)
		}
		diagnosis.Services = append(diagnosis.Services, service)
	}
	diagnosis.DurationMS = time.Since(start).Milliseconds()

	slog.Info("diagnose.compose.summary",
		"compose_file", composeFile,
		"total", diagnosis.Total,
		"healthy", diagnosis.Healthy,
		"unhealthy", len(diagnosis.Unhealthy),
		"duration_ms", diagnosis.DurationMS,
	)

	if diagnosis.Total == 0 {
		slog.Error("diagnose.compose.no_services", "compose_file", composeFile, "error_code", "CLI_DIAGNOSE_COMPOSE_FAILED")
		return diagnosis, operr.New("CLI_DIAGNOSE_COMPOSE_FAILED", "no compose services reported — is the stack running?")
	}
	if len(diagnosis.Unhealthy) > 0 {
		slog.Error("diagnose.compose.unhealthy", "compose_file", composeFile, "unhealthy", strings.Join(diagnosis.Unhealthy, ","), "error_code", "CLI_DIAGNOSE_COMPOSE_UNHEALTHY")
		return diagnosis, operr.New("CLI_DIAGNOSE_COMPOSE_UNHEALTHY", fmt.Sprintf("%d of %d compose services unhealthy: %s", len(diagnosis.Unhealthy), diagnosis.Total, strings.Join(diagnosis.Unhealthy, ", ")))
	}
	return diagnosis, nil
}

func parseComposePS(raw string) ([]composePSRow, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, nil
	}
	if strings.HasPrefix(trimmed, "[") {
		var rows []composePSRow
		if err := json.Unmarshal([]byte(trimmed), &rows); err != nil {
			return nil, err
		}
		return rows, nil
	}
	var rows []composePSRow
	for _, line := range strings.Split(trimmed, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		var row composePSRow
		if err := json.Unmarshal([]byte(line), &row); err != nil {
			return nil, err
		}
		rows = append(rows, row)
	}
	return rows, nil
}

func composeRowHealthy(row composePSRow) bool {
	state := strings.ToLower(strings.TrimSpace(row.State))
	health := strings.ToLower(strings.TrimSpace(row.Health))
	status := strings.ToLower(strings.TrimSpace(row.Status))

	if state == "" && strings.HasPrefix(status, "up") {
		state = "running"
	}
	if state != "running" && state != "up" {
		return false
	}
	switch health {
	case "unhealthy", "starting":
		return false
	}
	if strings.Contains(status, "(unhealthy)") || strings.Contains(status, "(health: starting)") {
		return false
	}
	return true
}

func formatPublishers(row composePSRow) string {
	if len(row.Publishers) == 0 {
		return ""
	}
	parts := make([]string, 0, len(row.Publishers))
	for _, publisher := range row.Publishers {
		if publisher.PublishedPort > 0 {
			parts = append(parts, fmt.Sprintf("%d->%d/%s", publisher.PublishedPort, publisher.TargetPort, publisher.Protocol))
			continue
		}
		parts = append(parts, fmt.Sprintf("%d/%s", publisher.TargetPort, publisher.Protocol))
	}
	return strings.Join(parts, ", ")
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		trimmed := strings.TrimSpace(value)
		if trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func firstNonEmptyLine(values ...string) string {
	for _, value := range values {
		for _, line := range strings.Split(value, "\n") {
			trimmed := strings.TrimSpace(line)
			if trimmed != "" {
				if len(trimmed) > 240 {
					return trimmed[:240]
				}
				return trimmed
			}
		}
	}
	return "unknown error"
}
