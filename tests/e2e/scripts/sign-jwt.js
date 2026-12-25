const jwt = require('jsonwebtoken');
const fs = require('fs');

const privateKeyPem = fs.readFileSync('test-jwt-key.pem', 'utf8');

function signJWT(payload) {
  return jwt.sign(payload, privateKeyPem, {
    algorithm: 'RS256',
    expiresIn: '24h',
  });
}

// Owner token with admin roles — for CRUD operations
const ownerToken = signJWT({
  sub: 'user-123',
  user_id: 'user-123',
  tenant_id: '',
  organization_id: 'org-001',
  roles: ['Owner'],
});

// Viewer token — for 403 tests (viewer trying to write)
const viewerToken = signJWT({
  sub: 'viewer-user',
  user_id: 'viewer-user',
  tenant_id: '',
  organization_id: 'org-001',
  roles: ['Viewer'],
});

// Editor token — for role-based access tests
const editorToken = signJWT({
  sub: 'editor-user',
  user_id: 'editor-user',
  tenant_id: '',
  organization_id: 'org-001',
  roles: ['Editor'],
});

// Machine principal with create-only proposal capabilities (ADR-DES.SECURITY.agent-autonomy-boundary)
const agentToken = signJWT({
  sub: 'e2e-agent',
  user_id: 'e2e-agent',
  vedo_client_id: 'e2e-agent',
  tenant_id: 'org-001',
  vedo_capabilities: ['read', 'propose:abox', 'propose:tbox', 'mr:create'],
});

// Machine principal with read-only capability — must be denied proposal tools
const agentReadonlyToken = signJWT({
  sub: 'e2e-readonly-agent',
  user_id: 'e2e-readonly-agent',
  vedo_client_id: 'e2e-readonly-agent',
  tenant_id: 'org-001',
  vedo_capabilities: ['read'],
});

console.log(`OWNER_JWT=${ownerToken}`);
console.log(`VIEWER_JWT=${viewerToken}`);
console.log(`EDITOR_JWT=${editorToken}`);
console.log(`AGENT_JWT=${agentToken}`);
console.log(`AGENT_READONLY_JWT=${agentReadonlyToken}`);
