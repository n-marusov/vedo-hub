package backup

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

func (s *Service) defaultPostChecks() []PostCheck {
	checks := []PostCheck{
		{
			Name: "postgresql",
			Run: func(ctx context.Context) (string, error) {
				database := s.cfg.PG.Databases[0]
				args := []string{
					"-h", s.cfg.PG.Host,
					"-p", s.cfg.PG.Port,
					"-U", s.cfg.PG.User,
					"-d", database,
					"-tAc", "SELECT 1",
				}
				stdout, stderr, err := s.cfg.Runner.Run(ctx, s.cfg.PG.Binaries.PSQL, args, s.pgPasswordEnv())
				if err != nil {
					return "", fmt.Errorf("psql check failed: %s", sanitizeDetail(firstNonEmpty(stderr, stdout, err.Error())))
				}
				if !strings.Contains(stdout, "1") {
					return stdout, fmt.Errorf("psql check returned unexpected output")
				}
				return strings.TrimSpace(stdout), nil
			},
		},
		{
			Name: "neo4j",
			Run: func(ctx context.Context) (string, error) {
				args := []string{"-a", s.cfg.Neo4j.BoltURL, "RETURN 1"}
				stdout, stderr, err := s.cfg.Runner.Run(ctx, s.cfg.PG.Binaries.CypherShell, args, s.neo4jEnv())
				if err != nil {
					return "", fmt.Errorf("cypher-shell check failed: %s", sanitizeDetail(firstNonEmpty(stderr, stdout, err.Error())))
				}
				if !strings.Contains(stdout, "1") {
					return stdout, fmt.Errorf("cypher-shell check returned unexpected output")
				}
				return strings.TrimSpace(stdout), nil
			},
		},
		{
			Name: "minio",
			Run: func(ctx context.Context) (string, error) {
				args := []string{"ls", s.cfg.MinIO.Alias + "/" + s.cfg.MinIO.Bucket}
				stdout, stderr, err := s.cfg.Runner.Run(ctx, s.cfg.PG.Binaries.MC, args, nil)
				if err != nil {
					return "", fmt.Errorf("mc ls check failed: %s", sanitizeDetail(firstNonEmpty(stderr, stdout, err.Error())))
				}
				return strings.TrimSpace(stdout), nil
			},
		},
	}

	if s.cfg.GatewayHealthURL != "" {
		healthURL := s.cfg.GatewayHealthURL
		checks = append(checks, PostCheck{
			Name: "gateway-health",
			Run: func(ctx context.Context) (string, error) {
				requestCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
				defer cancel()
				req, err := http.NewRequestWithContext(requestCtx, http.MethodGet, healthURL, nil)
				if err != nil {
					return "", err
				}
				resp, err := s.cfg.HTTPClient.Do(req)
				if err != nil {
					return "", err
				}
				defer resp.Body.Close()
				_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
				if resp.StatusCode < 200 || resp.StatusCode >= 300 {
					return "", fmt.Errorf("gateway health returned HTTP %d", resp.StatusCode)
				}
				return fmt.Sprintf("HTTP %d", resp.StatusCode), nil
			},
		})
	}
	return checks
}
