// REST API client for published ontology releases (GitLab-aligned).

import {
	apiRequest,
	asString,
	extractList,
	newIdempotencyKey,
	withQuery,
} from "@/api/http";

export interface ReleaseInfo {
	id: string;
	tagName: string;
	name: string;
	description: string | null;
	authorName: string;
	createdAt: string;
	commitId: string | null;
	publicUrl: string | null;
	changelog: string[];
	previousTag?: string | null;
}

export interface PublishReleasePayload {
	tagName: string;
	visibility: "public" | "private";
	description?: string;
	commitId?: string;
}

interface RawRecord {
	[key: string]: unknown;
}

function normalizeRelease(raw: RawRecord): ReleaseInfo {
	return {
		id: asString(raw.id ?? raw.tagName ?? raw.tag_name),
		tagName: asString(raw.tagName ?? raw.tag_name ?? raw.tag),
		name: asString(raw.name ?? raw.tagName ?? raw.tag_name ?? raw.tag),
		description: (raw.description as string | null) ?? null,
		authorName: asString(raw.authorName ?? raw.author_name ?? raw.author),
		createdAt: asString(raw.createdAt ?? raw.created_at ?? raw.released_at),
		commitId: (raw.commitId ?? raw.commit_id ?? raw.commit) as string | null,
		publicUrl: (raw.publicUrl ?? raw.public_url ?? raw.url ?? null) as
			| string
			| null,
		changelog: Array.isArray(raw.changelog)
			? raw.changelog.map((entry) => String(entry))
			: [],
		previousTag: (raw.previousTag ?? raw.previous_tag) as
			| string
			| null
			| undefined,
	};
}

function releasePath(projectId: string, suffix = ""): string {
	return `/projects/${encodeURIComponent(projectId)}/releases${suffix}`;
}

export async function listReleases(projectId: string): Promise<ReleaseInfo[]> {
	const data = await apiRequest<unknown>(
		"releases",
		"list",
		{ method: "GET", url: releasePath(projectId) },
		{ projectId },
	);
	return extractList(data, normalizeRelease);
}

export async function getRelease(
	projectId: string,
	releaseId: string,
): Promise<ReleaseInfo> {
	const data = await apiRequest<RawRecord>(
		"releases",
		"get",
		{
			method: "GET",
			url: releasePath(projectId, `/${encodeURIComponent(releaseId)}`),
		},
		{ projectId, releaseId },
	);
	return normalizeRelease(data.release ? (data.release as RawRecord) : data);
}

export async function publishRelease(
	projectId: string,
	payload: PublishReleasePayload,
): Promise<ReleaseInfo> {
	const data = await apiRequest<RawRecord>(
		"releases",
		"publish",
		{
			method: "POST",
			url: releasePath(projectId),
			headers: { "Idempotency-Key": newIdempotencyKey() },
			data: {
				tag_name: payload.tagName,
				visibility: payload.visibility,
				description: payload.description,
				commit_id: payload.commitId,
			},
		},
		{ projectId, tagName: payload.tagName },
	);
	return normalizeRelease(data.release ? (data.release as RawRecord) : data);
}

export async function getReleaseDiff(
	projectId: string,
	releaseId: string,
	previousTag?: string,
): Promise<unknown> {
	return apiRequest<unknown>(
		"releases",
		"diff",
		{
			method: "GET",
			url: withQuery(
				releasePath(projectId, `/${encodeURIComponent(releaseId)}/diff`),
				{
					from: previousTag,
				},
			),
		},
		{ projectId, releaseId, previousTag },
	);
}
