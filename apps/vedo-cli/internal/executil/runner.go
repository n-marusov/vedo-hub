// Package executil provides a small command execution abstraction shared by
// diagnostics and backup/restore services.
package executil

import (
	"bytes"
	"context"
	"os"
	"os/exec"
)

// Runner executes an external command and returns stdout, stderr and the error.
type Runner interface {
	Run(ctx context.Context, name string, args []string, env []string) (stdout string, stderr string, err error)
}

// ExecRunner runs commands on the host OS.
type ExecRunner struct{}

// Run executes name with args and returns captured streams.
func (ExecRunner) Run(ctx context.Context, name string, args []string, env []string) (string, string, error) {
	cmd := exec.CommandContext(ctx, name, args...)
	if len(env) > 0 {
		cmd.Env = append(os.Environ(), env...)
	}
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	return stdout.String(), stderr.String(), err
}
