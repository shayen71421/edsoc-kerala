import sharp from 'sharp';

export const dynamic = 'force-dynamic';

// The launcher sets this once per process, so an old Passenger worker cannot
// report a new commit merely because application files have been replaced.
export async function GET() {
  if (!process.versions.node.startsWith('22.') || process.platform !== 'linux' || process.arch !== 'x64') {
    return new Response('Unsupported deployment runtime', { status: 503 });
  }
  // Exercise the packaged native dependency on the host before accepting a release.
  await sharp({ create: { width: 1, height: 1, channels: 3, background: 'white' } }).webp().toBuffer();
  return Response.json({ commit: process.env.EDSOC_DEPLOY_COMMIT || 'development' }, {
    headers: { 'Cache-Control': 'no-store' }
  });
}
