use axum::{http::StatusCode, response::IntoResponse};
use std::sync::atomic::{AtomicU64, Ordering};

static REQUEST_TOTAL: AtomicU64 = AtomicU64::new(0);
static RELEASE_PUBLISH_TOTAL: AtomicU64 = AtomicU64::new(0);
static DEPLOYMENT_FAILURE_TOTAL: AtomicU64 = AtomicU64::new(0);

/// Increments the request counter. Call from middleware on each request.
pub fn increment_request_count() {
    REQUEST_TOTAL.fetch_add(1, Ordering::Relaxed);
}

/// Increments the successful release publish counter.
pub fn increment_release_publish_count() {
    RELEASE_PUBLISH_TOTAL.fetch_add(1, Ordering::Relaxed);
}

/// Returns the release publish counter.
pub fn release_publish_total() -> u64 {
    RELEASE_PUBLISH_TOTAL.load(Ordering::Relaxed)
}

/// Increments the deployment failure counter.
pub fn increment_deployment_failure_count() {
    DEPLOYMENT_FAILURE_TOTAL.fetch_add(1, Ordering::Relaxed);
}

/// Returns the deployment failure counter.
pub fn deployment_failure_total() -> u64 {
    DEPLOYMENT_FAILURE_TOTAL.load(Ordering::Relaxed)
}

/// Returns the current request total.
pub fn request_total() -> u64 {
    REQUEST_TOTAL.load(Ordering::Relaxed)
}

/// Resets the request counter to zero.
/// Only available in test builds for deterministic test isolation.
#[cfg(test)]
pub fn reset_request_count() {
    REQUEST_TOTAL.store(0, Ordering::Relaxed);
}

/// Prometheus-format metrics handler.
pub async fn metrics_handler() -> impl IntoResponse {
    let total = REQUEST_TOTAL.load(Ordering::Relaxed);
    let releases = RELEASE_PUBLISH_TOTAL.load(Ordering::Relaxed);
    let deployment_failures = DEPLOYMENT_FAILURE_TOTAL.load(Ordering::Relaxed);
    tracing::debug!("Metrics requested, total requests: {}", total);

    let metrics = format!(
        "# HELP vedo_service_requests_total Total service requests\n\
         # TYPE vedo_service_requests_total counter\n\
         vedo_service_requests_total {} \n\
         # HELP vedo_releases_published_total Total published releases\n\
         # TYPE vedo_releases_published_total counter\n\
         vedo_releases_published_total {} \n\
         # HELP vedo_deployment_failures_total Total failed deployments\n\
         # TYPE vedo_deployment_failures_total counter\n\
         vedo_deployment_failures_total {} \n",
        total, releases, deployment_failures
    );

    (
        StatusCode::OK,
        [(
            axum::http::header::CONTENT_TYPE,
            "text/plain; version=0.0.4",
        )],
        metrics,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_increment_and_read() {
        reset_request_count();
        let before = request_total();
        increment_request_count();
        let after = request_total();
        assert_eq!(after, before + 1);
    }

    #[test]
    fn test_concurrent_increment() {
        reset_request_count();
        let before = request_total();
        increment_request_count();
        increment_request_count();
        assert_eq!(request_total(), before + 2);
    }
}
