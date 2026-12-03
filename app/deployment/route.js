export const dynamic = 'force-dynamic';

// The launcher sets this once per process, so an old Passenger worker cannot
// report a new commit merely because application files have been replaced.
export function GET() {
  return Response.json({ commit: process.env.EDSOC_DEPLOY_COMMIT || 'development' }, {
    headers: { 'Cache-Control': 'no-store' }
  });
}
