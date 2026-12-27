package backup

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"vedo-core/src/cli/internal/operr"
)

const manifestFileName = "manifest.json"

func manifestPathFor(dir string) string {
	return filepath.Join(dir, manifestFileName)
}

func saveManifest(dir string, manifest Manifest) error {
	if manifest.Version == "" {
		manifest.Version = manifestVersion
	}
	if manifest.Artifacts == nil {
		manifest.Artifacts = []Artifact{}
	}
	if manifest.Steps == nil {
		manifest.Steps = []StepResult{}
	}
	data, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')
	return os.WriteFile(manifestPathFor(dir), data, 0o640)
}

func loadManifest(dir string) (Manifest, error) {
	data, err := os.ReadFile(manifestPathFor(dir))
	if err != nil {
		if os.IsNotExist(err) {
			return Manifest{}, operr.New("CLI_BACKUP_NOT_FOUND", "backup not found")
		}
		return Manifest{}, operr.Wrap("CLI_BACKUP_MANIFEST_INVALID", "failed to read backup manifest", err)
	}
	var manifest Manifest
	if err := json.Unmarshal(data, &manifest); err != nil {
		return Manifest{}, operr.Wrap("CLI_BACKUP_MANIFEST_INVALID", "backup manifest is not valid JSON", err)
	}
	return manifest, nil
}

func hashPath(path string) (string, int64, error) {
	info, err := os.Stat(path)
	if err != nil {
		return "", 0, err
	}
	if !info.IsDir() {
		return hashFile(path)
	}
	return hashDirectory(path)
}

func hashFile(path string) (string, int64, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", 0, err
	}
	defer file.Close()

	hasher := sha256.New()
	size, err := io.Copy(hasher, file)
	if err != nil {
		return "", 0, err
	}
	return hex.EncodeToString(hasher.Sum(nil)), size, nil
}

func hashDirectory(root string) (string, int64, error) {
	entries := make([]string, 0)
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() {
			return nil
		}
		if !entry.Type().IsRegular() {
			return nil
		}
		relative, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		entries = append(entries, filepath.ToSlash(relative))
		return nil
	})
	if err != nil {
		return "", 0, err
	}
	sort.Strings(entries)

	hasher := sha256.New()
	var total int64
	for _, relative := range entries {
		fileHash, size, err := hashFile(filepath.Join(root, filepath.FromSlash(relative)))
		if err != nil {
			return "", 0, err
		}
		total += size
		fmt.Fprintf(hasher, "%s\x00%s\n", relative, fileHash)
	}
	return hex.EncodeToString(hasher.Sum(nil)), total, nil
}

func createArtifact(baseDir, absPath, name, component, database string) (Artifact, error) {
	relative, err := filepath.Rel(baseDir, absPath)
	if err != nil {
		return Artifact{}, err
	}
	info, err := os.Stat(absPath)
	if err != nil {
		return Artifact{}, err
	}
	kind := "file"
	if info.IsDir() {
		kind = "directory"
	}
	digest, size, err := hashPath(absPath)
	if err != nil {
		return Artifact{}, err
	}
	return Artifact{
		Name:      name,
		Component: component,
		Database:  database,
		Path:      filepath.ToSlash(relative),
		Kind:      kind,
		SHA256:    digest,
		Size:      size,
	}, nil
}

func resolveInside(baseDir, relative string) (string, error) {
	if relative == "" {
		return "", fmt.Errorf("empty artifact path")
	}
	cleaned := filepath.Clean(filepath.FromSlash(relative))
	if filepath.IsAbs(cleaned) || cleaned == ".." || strings.HasPrefix(cleaned, ".."+string(os.PathSeparator)) {
		return "", fmt.Errorf("artifact path escapes backup directory")
	}
	baseAbs, err := filepath.Abs(baseDir)
	if err != nil {
		return "", err
	}
	full := filepath.Join(baseAbs, cleaned)
	fullAbs, err := filepath.Abs(full)
	if err != nil {
		return "", err
	}
	if fullAbs != baseAbs && !strings.HasPrefix(fullAbs, baseAbs+string(os.PathSeparator)) {
		return "", fmt.Errorf("artifact path escapes backup directory")
	}
	return fullAbs, nil
}

func safeBackupID(id string) bool {
	if id == "" || id == "." || id == ".." {
		return false
	}
	if strings.Contains(id, "..") || strings.ContainsAny(id, `/\`) {
		return false
	}
	for _, r := range id {
		switch {
		case r >= 'a' && r <= 'z':
		case r >= 'A' && r <= 'Z':
		case r >= '0' && r <= '9':
		case r == '-', r == '_', r == '.':
		default:
			return false
		}
	}
	return true
}

func slugifyBackupName(name string) (string, error) {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" {
		return "", operr.New("CLI_BACKUP_NAME_REQUIRED", "backup name is required (--name <name>)")
	}
	if strings.ContainsAny(trimmed, `/\`) || strings.Contains(trimmed, "..") {
		return "", operr.New("CLI_BACKUP_INVALID_NAME", "backup name must not contain path separators or '..'")
	}
	var builder strings.Builder
	lastDash := false
	for _, r := range strings.ToLower(trimmed) {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '_', r == '.':
			builder.WriteRune(r)
			lastDash = false
		case r == '-' || r == ' ' || r == '\t':
			if !lastDash && builder.Len() > 0 {
				builder.WriteByte('-')
				lastDash = true
			}
		default:
			return "", operr.New("CLI_BACKUP_INVALID_NAME", "backup name contains unsupported characters")
		}
	}
	slug := strings.Trim(builder.String(), "-._")
	if len(slug) > 48 {
		slug = strings.Trim(slug[:48], "-._")
	}
	if slug == "" {
		return "", operr.New("CLI_BACKUP_INVALID_NAME", "backup name has no usable characters")
	}
	return slug, nil
}
