// Admin API middleware: session verification + admin log on every request.
const { NextResponse } = require('next/server');
const { verifySessionToken, checkSameOrigin } = require('@/lib/admin/session');
const { getCollections } = require('@/lib/db/mongo');
const { AdminLogRepository } = require('@/lib/repositories/adminRepository');

/**
 * Wrap an admin API handler with authorization.
 * The wrapped handler receives (request, { adminId, collections, url }).
 */
function withAdmin(handler, { mutating = true } = {}) {
  return async function (request) {
    const cookieHeader = request.headers.get('cookie') || '';
    const match = cookieHeader.match(/(?:^|;\s*)jahid_admin_session=([^;]+)/);
    const token = match ? decodeURIComponent(match[1]) : null;
    const adminId = verifySessionToken(token);
    if (!adminId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (mutating && !checkSameOrigin(request)) {
      return NextResponse.json({ error: 'CSRF check failed' }, { status: 403 });
    }

    const collections = await getCollections();
    const url = new URL(request.url);
    await new AdminLogRepository(collections.adminLogs).log({
      adminId,
      action: `api:${url.pathname}`,
    });
    return handler(request, { adminId, collections, url });
  };
}

module.exports = { withAdmin };
