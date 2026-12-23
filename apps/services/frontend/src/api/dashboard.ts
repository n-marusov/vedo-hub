// REST API client for dashboard aggregate data.
// The backend aggregator endpoint is not implemented yet; callers receive a
// typed ApiError (usually unavailable/404/501) and must render an honest state.

import { apiRequest } from "@/api/http";

export interface DashboardWidget {
	title: string;
	count: number;
	icon: string;
	subtitle: string;
	time: string;
}

export interface DemoProject {
	name: string;
	desc: string;
	classes: string;
	properties: string;
	domain: string;
}

export interface RecentOntology {
	id: string;
	name: string;
	description: string | null;
	visibility: string;
	updatedAt: string;
}

export interface ActivityItem {
	id: string;
	text: string;
	author: string;
	timestamp: string;
	type: string;
}

export interface AttentionItem {
	id: string;
	text: string;
	severity: string;
	count: number;
}

export interface DashboardData {
	widgets: DashboardWidget[];
	demoProjects: DemoProject[];
	recentOntologies: RecentOntology[];
	activityFeed: ActivityItem[];
	attentionItems: AttentionItem[];
}

interface RawRecord {
	[key: string]: unknown;
}

export async function getDashboard(): Promise<DashboardData> {
	const data = await apiRequest<RawRecord>("dashboard", "get", {
		method: "GET",
		url: "/dashboard",
	});
	const record =
		data.data && typeof data.data === "object"
			? (data.data as RawRecord)
			: data;
	return {
		widgets: Array.isArray(record.widgets)
			? (record.widgets as DashboardWidget[])
			: [],
		demoProjects: Array.isArray(record.demoProjects)
			? (record.demoProjects as DemoProject[])
			: [],
		recentOntologies: Array.isArray(record.recentOntologies)
			? (record.recentOntologies as RecentOntology[])
			: [],
		activityFeed: Array.isArray(record.activityFeed)
			? (record.activityFeed as ActivityItem[])
			: [],
		attentionItems: Array.isArray(record.attentionItems)
			? (record.attentionItems as AttentionItem[])
			: [],
	};
}
