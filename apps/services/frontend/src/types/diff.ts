import type { RevisionChange } from "@/api/versioning";

export interface SemanticChange extends RevisionChange {
	details?: string[];
	conflict?: boolean;
	error?: boolean;
	entityIri?: string;
}

export interface DiffGroup {
	key: "classes" | "properties" | "individuals" | "axioms";
	label: string;
	changes: SemanticChange[];
}

export type DiffFilter =
	| "all"
	| "added"
	| "removed"
	| "modified"
	| "conflicts"
	| "errors";

export type DiffMode = "semantic" | "raw";
