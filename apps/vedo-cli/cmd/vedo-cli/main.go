// Command vedo-cli is the VEDO Core operator CLI entrypoint.
package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"

	"vedo-core/src/cli"
)

const (
	cliVersion = "vedo-cli 0.1.0"
	exitOK     = 0
	exitError  = 2
)

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

func run(args []string, stdout, stderr io.Writer) int {
	if len(args) == 0 {
		printUsage(stderr)
		return exitError
	}

	switch args[0] {
	case "-h", "--help", "help":
		printUsage(stdout)
		return exitOK
	case "version", "--version":
		fmt.Fprintln(stdout, cliVersion)
		return exitOK
	}

	input, parseErr, showHelp := parseCommand(args)
	if showHelp {
		printUsage(stdout)
		return exitOK
	}
	if parseErr != nil {
		fmt.Fprintf(stderr, "vedo-cli: %v\n", parseErr)
		return exitError
	}

	output := cli.ExecuteCommand(input)
	format := input.OutputFormat
	if format != cli.FormatHuman && format != cli.FormatJSON {
		format = cli.FormatHuman
	}
	fmt.Fprint(stdout, cli.RenderOutput(output, format))
	if output.Status != "ok" {
		return exitError
	}
	return exitOK
}

type commonFlags struct {
	format         string
	environment    string
	requestID      string
	actorType      string
	guardrailLevel string
	reason         string
	ticketID       string
	mfaChallenge   string
	actorRole      string
	mfaFactor      string
	ttlMinutes     int
	tenantID       string
	keyID          string
	incidentID     string
	triggerSignal  string
	approvers      string
}

func addCommonFlags(fs *flag.FlagSet, common *commonFlags) {
	fs.StringVar(&common.format, "format", string(cli.FormatHuman), "output format: human|json")
	fs.StringVar(&common.environment, "env", string(cli.EnvLocal), "target environment: local|ci|airgapped|production")
	fs.StringVar(&common.requestID, "request-id", "", "correlation request id")
	fs.StringVar(&common.actorType, "actor-type", string(cli.ActorUser), "actor type: user|service_account")
	fs.StringVar(&common.guardrailLevel, "guardrail-level", "", "override guardrail level G1-G4")
	fs.StringVar(&common.reason, "reason", "", "operator reason (redacted in logs)")
	fs.StringVar(&common.ticketID, "ticket", "", "incident/ticket id")
	fs.StringVar(&common.mfaChallenge, "mfa-challenge", "", "fresh MFA challenge id for category A/B operations")
	fs.StringVar(&common.actorRole, "role", "", "actor role for PAM evaluation")
	fs.StringVar(&common.mfaFactor, "mfa-factor", "", "MFA factor for PAM: fido2|webauthn")
	fs.IntVar(&common.ttlMinutes, "ttl", 0, "PAM session TTL in minutes (max 60)")
	fs.StringVar(&common.tenantID, "tenant-id", "", "tenant id")
	fs.StringVar(&common.keyID, "key-id", "", "emergency key id")
	fs.StringVar(&common.incidentID, "incident-id", "", "incident id")
	fs.StringVar(&common.triggerSignal, "trigger-signal", "", "emergency trigger signal")
	fs.StringVar(&common.approvers, "approvers", "", "comma-separated approver roles")
}

func (c commonFlags) apply(input *cli.CliInput) {
	input.OutputFormat = cli.OutputFormat(c.format)
	input.TargetEnvironment = cli.TargetEnvironment(c.environment)
	input.RequestID = c.requestID
	if c.actorType == string(cli.ActorServiceAccount) {
		input.ActorType = cli.ActorServiceAccount
	} else {
		input.ActorType = cli.ActorUser
	}
	input.GuardrailLevel = cli.GuardrailLevel(c.guardrailLevel)
	input.Reason = c.reason
	input.TicketID = c.ticketID
	input.MFAChallengeID = c.mfaChallenge
	input.ActorRole = c.actorRole
	input.MFAFactor = c.mfaFactor
	input.TTLMinutes = c.ttlMinutes
	input.TenantID = c.tenantID
	input.KeyID = c.keyID
	input.IncidentID = c.incidentID
	input.TriggerSignal = c.triggerSignal
	if c.approvers != "" {
		parts := strings.Split(c.approvers, ",")
		approvers := make([]string, 0, len(parts))
		for _, part := range parts {
			trimmed := strings.TrimSpace(part)
			if trimmed != "" {
				approvers = append(approvers, trimmed)
			}
		}
		input.Approvers = approvers
	}
}

func parseCommand(args []string) (cli.CliInput, error, bool) {
	command := strings.ToLower(strings.TrimSpace(args[0]))
	switch command {
	case "diagnose":
		return parseDiagnose(args)
	case "backup":
		return parseBackup(args)
	case "restore":
		return parseRestore(args)
	case "status":
		return parseStatus(args)
	case "support":
		return parseSupport(args)
	case "docs":
		return parseSimple(args, "docs", "open", cli.CmdDocsOpen)
	case "auth":
		return parseSimple(args, "auth", "resolve-credentials", cli.CmdAuthResolveCreds)
	default:
		return cli.CliInput{}, fmt.Errorf("unsupported command %q — see --help", args[0]), false
	}
}

func parseDiagnose(args []string) (cli.CliInput, error, bool) {
	if len(args) < 2 {
		return cli.CliInput{}, fmt.Errorf("diagnose requires a subcommand: trace|compose"), false
	}
	sub := strings.ToLower(args[1])
	fs := flag.NewFlagSet("diagnose "+sub, flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	var common commonFlags
	addCommonFlags(fs, &common)

	input := cli.CliInput{}
	switch sub {
	case "trace":
		var traceID string
		fs.StringVar(&traceID, "id", "", "trace id to diagnose")
		if err := fs.Parse(args[2:]); err != nil {
			return handleFlagError(err)
		}
		common.apply(&input)
		input.Command = cli.CmdDiagnoseTrace
		input.TraceID = traceID
		return input, nil, false
	case "compose":
		var composeFile, envFile string
		fs.StringVar(&composeFile, "compose-file", "", "docker compose file")
		fs.StringVar(&envFile, "env-file", "", "env file for docker compose")
		if err := fs.Parse(args[2:]); err != nil {
			return handleFlagError(err)
		}
		common.apply(&input)
		input.Command = cli.CmdDiagnoseCompose
		input.ComposeFile = composeFile
		input.EnvFile = envFile
		return input, nil, false
	default:
		return cli.CliInput{}, fmt.Errorf("unsupported diagnose subcommand %q — use trace|compose", args[1]), false
	}
}

func parseBackup(args []string) (cli.CliInput, error, bool) {
	if len(args) < 2 {
		return cli.CliInput{}, fmt.Errorf("backup requires a subcommand: create|verify|schedule"), false
	}
	sub := strings.ToLower(args[1])
	fs := flag.NewFlagSet("backup "+sub, flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	var common commonFlags
	addCommonFlags(fs, &common)

	input := cli.CliInput{}
	switch sub {
	case "create":
		var name string
		var full bool
		fs.StringVar(&name, "name", "", "backup name label")
		fs.BoolVar(&full, "full", false, "create a full backup")
		if err := fs.Parse(args[2:]); err != nil {
			return handleFlagError(err)
		}
		common.apply(&input)
		input.Command = cli.CmdBackupCreate
		input.BackupName = name
		input.Full = full
		return input, nil, false
	case "verify":
		var backupID string
		fs.StringVar(&backupID, "id", "", "backup id to verify")
		if err := fs.Parse(args[2:]); err != nil {
			return handleFlagError(err)
		}
		common.apply(&input)
		input.Command = cli.CmdBackupVerify
		input.BackupID = backupID
		return input, nil, false
	case "schedule":
		var cron string
		fs.StringVar(&cron, "cron", "", "full backup cron expression (5 fields)")
		if err := fs.Parse(args[2:]); err != nil {
			return handleFlagError(err)
		}
		common.apply(&input)
		input.Command = cli.CmdBackupSchedule
		input.Cron = cron
		return input, nil, false
	default:
		return cli.CliInput{}, fmt.Errorf("unsupported backup subcommand %q — use create|verify|schedule", args[1]), false
	}
}

func parseRestore(args []string) (cli.CliInput, error, bool) {
	fs := flag.NewFlagSet("restore", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	var common commonFlags
	addCommonFlags(fs, &common)
	var backupID string
	fs.StringVar(&backupID, "id", "", "backup id to restore")
	if err := fs.Parse(args[1:]); err != nil {
		return handleFlagError(err)
	}
	input := cli.CliInput{}
	common.apply(&input)
	input.Command = cli.CmdRestore
	input.BackupID = backupID
	return input, nil, false
}

func parseStatus(args []string) (cli.CliInput, error, bool) {
	if len(args) < 2 || strings.ToLower(args[1]) != "local" {
		return cli.CliInput{}, fmt.Errorf("status requires subcommand: local"), false
	}
	fs := flag.NewFlagSet("status local", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	var common commonFlags
	addCommonFlags(fs, &common)
	if err := fs.Parse(args[2:]); err != nil {
		return handleFlagError(err)
	}
	input := cli.CliInput{}
	common.apply(&input)
	input.Command = cli.CmdStatusLocal
	return input, nil, false
}

func parseSupport(args []string) (cli.CliInput, error, bool) {
	if len(args) < 2 {
		return cli.CliInput{}, fmt.Errorf("support requires a subcommand"), false
	}
	sub := strings.ToLower(args[1])
	fs := flag.NewFlagSet("support "+sub, flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	var common commonFlags
	addCommonFlags(fs, &common)

	input := cli.CliInput{}
	switch sub {
	case "tenant-info":
		if err := fs.Parse(args[2:]); err != nil {
			return handleFlagError(err)
		}
		common.apply(&input)
		input.Command = cli.CmdSupportTenantInfo
		return input, nil, false
	case "audit-trail":
		if err := fs.Parse(args[2:]); err != nil {
			return handleFlagError(err)
		}
		common.apply(&input)
		input.Command = cli.CmdSupportAuditTrail
		return input, nil, false
	case "list-backups":
		if err := fs.Parse(args[2:]); err != nil {
			return handleFlagError(err)
		}
		common.apply(&input)
		input.Command = cli.CmdSupportListBackups
		return input, nil, false
	case "emergency-access":
		if len(args) < 3 {
			return cli.CliInput{}, fmt.Errorf("support emergency-access requires request|list|revoke"), false
		}
		action := strings.ToLower(args[2])
		if err := fs.Parse(args[3:]); err != nil {
			return handleFlagError(err)
		}
		common.apply(&input)
		switch action {
		case "request":
			input.Command = cli.CmdSupportEmergencyAccessReq
		case "list":
			input.Command = cli.CmdSupportEmergencyAccessList
		case "revoke":
			input.Command = cli.CmdSupportEmergencyAccessRevoke
		default:
			return cli.CliInput{}, fmt.Errorf("unsupported emergency-access action %q", action), false
		}
		return input, nil, false
	default:
		return cli.CliInput{}, fmt.Errorf("unsupported support subcommand %q", args[1]), false
	}
}

func parseSimple(args []string, group, sub string, command cli.Command) (cli.CliInput, error, bool) {
	if len(args) < 2 || strings.ToLower(args[1]) != sub {
		return cli.CliInput{}, fmt.Errorf("%s requires subcommand: %s", group, sub), false
	}
	fs := flag.NewFlagSet(group+" "+sub, flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	var common commonFlags
	addCommonFlags(fs, &common)
	if err := fs.Parse(args[2:]); err != nil {
		return handleFlagError(err)
	}
	input := cli.CliInput{}
	common.apply(&input)
	input.Command = command
	return input, nil, false
}

func handleFlagError(err error) (cli.CliInput, error, bool) {
	if errors.Is(err, flag.ErrHelp) {
		return cli.CliInput{}, nil, true
	}
	return cli.CliInput{}, err, false
}

func printUsage(w io.Writer) {
	fmt.Fprint(w, `vedo-cli — VEDO Core operator CLI

Usage:
  vedo-cli diagnose trace --id <trace_id> [--format json] [--env local]
  vedo-cli diagnose compose [--compose-file <path>] [--env-file <path>] [--format json]
  vedo-cli backup create --full --name <name> [--format json]
  vedo-cli backup verify --id <backup_id> [--format json]
  vedo-cli backup schedule [--cron "0 2 * * *"] [--format json]
  vedo-cli restore --id <backup_id> --mfa-challenge <id> [--ticket <id> --role <role> --mfa-factor webauthn --ttl 30 --env production]
  vedo-cli status local
  vedo-cli support tenant-info|audit-trail|list-backups --tenant-id <id>
  vedo-cli support emergency-access request|list|revoke --tenant-id <id> --ticket <id> --mfa-challenge <id> [--key-id <id>]
  vedo-cli version

Common flags:
  --format human|json
  --env local|ci|airgapped|production|<name>
  --request-id <id>
  --actor-type user|service_account
  --guardrail-level G1|G2|G3|G4
  --mfa-challenge <id>
  --ticket <id>
  --role <role>
  --mfa-factor fido2|webauthn
  --ttl <minutes>
`)
}
