use tonic::{Request, Response, Status};
use tracing::info;
use vedo_shared::protos::publisher::v1 as publisher;
use vedo_shared::protos::publisher::v1::publisher_service_server::PublisherService;

/// Stub gRPC server for publisher-service.
/// Full implementation will be added in a later phase.
pub struct PublisherGrpcServer;

#[tonic::async_trait]
impl PublisherService for PublisherGrpcServer {
    async fn publish_snapshot(
        &self,
        _req: Request<publisher::PublishSnapshotRequest>,
    ) -> Result<Response<publisher::PublishSnapshotResponse>, Status> {
        info!("gRPC PublishSnapshot called (stub)");
        Err(Status::unimplemented(
            "publisher-service not yet fully implemented",
        ))
    }
    async fn get_published(
        &self,
        _req: Request<publisher::GetPublishedRequest>,
    ) -> Result<Response<publisher::GetPublishedResponse>, Status> {
        info!("gRPC GetPublished called (stub)");
        Err(Status::unimplemented(
            "publisher-service not yet fully implemented",
        ))
    }
    async fn list_published(
        &self,
        _req: Request<publisher::ListPublishedRequest>,
    ) -> Result<Response<publisher::ListPublishedResponse>, Status> {
        info!("gRPC ListPublished called (stub)");
        Err(Status::unimplemented(
            "publisher-service not yet fully implemented",
        ))
    }
    async fn unpublish_snapshot(
        &self,
        _req: Request<publisher::UnpublishSnapshotRequest>,
    ) -> Result<Response<publisher::UnpublishSnapshotResponse>, Status> {
        info!("gRPC UnpublishSnapshot called (stub)");
        Err(Status::unimplemented(
            "publisher-service not yet fully implemented",
        ))
    }
    async fn list_project_releases(
        &self,
        _req: Request<publisher::ListProjectReleasesRequest>,
    ) -> Result<Response<publisher::ListProjectReleasesResponse>, Status> {
        info!("gRPC ListProjectReleases called (stub)");
        Err(Status::unimplemented(
            "publisher-service project releases not yet fully implemented",
        ))
    }
    async fn create_project_release(
        &self,
        _req: Request<publisher::CreateProjectReleaseRequest>,
    ) -> Result<Response<publisher::CreateProjectReleaseResponse>, Status> {
        info!("gRPC CreateProjectRelease called (stub)");
        Err(Status::unimplemented(
            "publisher-service project releases not yet fully implemented",
        ))
    }
    async fn get_project_release(
        &self,
        _req: Request<publisher::GetProjectReleaseRequest>,
    ) -> Result<Response<publisher::GetProjectReleaseResponse>, Status> {
        info!("gRPC GetProjectRelease called (stub)");
        Err(Status::unimplemented(
            "publisher-service project releases not yet fully implemented",
        ))
    }
    async fn get_project_release_diff(
        &self,
        _req: Request<publisher::GetProjectReleaseDiffRequest>,
    ) -> Result<Response<publisher::GetProjectReleaseDiffResponse>, Status> {
        info!("gRPC GetProjectReleaseDiff called (stub)");
        Err(Status::unimplemented(
            "publisher-service project releases not yet fully implemented",
        ))
    }
    async fn register_release_doi(
        &self,
        _req: Request<publisher::RegisterReleaseDoiRequest>,
    ) -> Result<Response<publisher::RegisterReleaseDoiResponse>, Status> {
        info!("gRPC RegisterReleaseDoi called (stub)");
        Err(Status::unimplemented(
            "publisher-service DOI registration not yet fully implemented",
        ))
    }
}
