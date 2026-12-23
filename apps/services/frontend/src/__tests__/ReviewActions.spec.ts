// Validates: REQ-FR-ui.experience.review-decisions
// Validates: BR-action.merge-request-workflow
import { mountWithProviders } from "@/__tests__/setup/mock-providers";
import ReviewActions from "@/components/organisms/ReviewActions.vue";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";

function mountActions(overrides: Record<string, unknown> = {}) {
	return mountWithProviders(ReviewActions, {
		props: {
			canReview: true,
			busy: false,
			isMerged: false,
			roleExplanation: null,
			...overrides,
		},
	});
}

describe("ReviewActions", () => {
	it("should show enabled Approve, Request changes, and Comment for Maintainer", () => {
		// given/when: maintainer opens actions
		const wrapper = mountActions();

		// then: all review controls are enabled
		expect(
			wrapper.get('[data-testid="mr-approve-button"]').attributes("disabled"),
		).toBeUndefined();
		expect(
			wrapper
				.get('[data-testid="mr-request-changes-button"]')
				.attributes("disabled"),
		).toBeUndefined();
		expect(
			wrapper.get('[data-testid="mr-comment-button"]').attributes("disabled"),
		).toBeUndefined();
	});

	it("should disable all actions and show explanation for Editor/Viewer", () => {
		// given/when: non-maintainer opens actions
		const wrapper = mountActions({
			canReview: false,
			roleExplanation: "Maintainer role is required to approve or merge.",
		});

		// then: approve/request changes/comment are disabled with explanation
		expect(
			wrapper.get('[data-testid="mr-approve-button"]').attributes("disabled"),
		).toBeDefined();
		expect(
			wrapper
				.get('[data-testid="mr-request-changes-button"]')
				.attributes("disabled"),
		).toBeDefined();
		expect(
			wrapper.get('[data-testid="mr-comment-button"]').attributes("disabled"),
		).toBeDefined();
		expect(wrapper.get('[data-testid="mr-role-explanation"]').text()).toContain(
			"Maintainer",
		);
	});

	it("should require a comment in the request-changes dialog and emit the decision", async () => {
		// given: request-changes dialog is opened
		const wrapper = mountActions();
		await wrapper
			.get('[data-testid="mr-request-changes-button"]')
			.trigger("click");
		expect(wrapper.find('[data-testid="review-dialog"]').exists()).toBe(true);

		// when: submit is clicked with empty input
		await wrapper.get('[data-testid="review-comment-submit"]').trigger("click");
		await nextTick();

		// then: validation error appears and nothing is emitted
		expect(wrapper.text()).toContain("Comment is required");
		expect(wrapper.emitted("requestChanges")).toBeUndefined();

		// when: comment is filled and submitted
		await wrapper
			.get('[data-testid="review-comment-input"]')
			.setValue("Please add a definition");
		await wrapper.get('[data-testid="review-comment-submit"]').trigger("click");

		// then: requestChanges emits the comment
		expect(wrapper.emitted("requestChanges")?.[0]?.[0]).toBe(
			"Please add a definition",
		);
	});

	it("should emit a standalone review comment", async () => {
		// given: comment dialog is opened
		const wrapper = mountActions();
		await wrapper.get('[data-testid="mr-comment-button"]').trigger("click");

		// when: comment is submitted
		await wrapper
			.get('[data-testid="review-comment-input"]')
			.setValue("Looks good overall");
		await wrapper.get('[data-testid="review-comment-submit"]').trigger("click");

		// then: comment event is emitted
		expect(wrapper.emitted("comment")?.[0]?.[0]).toBe("Looks good overall");
	});

	it("should disable actions while busy or merged", () => {
		// given/when: request is merged
		const merged = mountActions({ isMerged: true });

		// then: approve and request changes are disabled
		expect(
			merged.get('[data-testid="mr-approve-button"]').attributes("disabled"),
		).toBeDefined();
		expect(
			merged
				.get('[data-testid="mr-request-changes-button"]')
				.attributes("disabled"),
		).toBeDefined();
	});
});
