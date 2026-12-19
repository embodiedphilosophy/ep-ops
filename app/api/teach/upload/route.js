import { NextResponse } from 'next/server';
import { handleUpload } from '@vercel/blob/client';
import { currentUser } from '@/lib/ops/auth';
import { isStaff } from '@/lib/ops/nav';

// Headshots, readings and assignment documents upload straight from the browser to the ep-media Blob store (no size limit
// from our server). Vercel: BLOB_READ_WRITE_TOKEN (the ep-media store's token).
export async function POST(req) {
  const body = await req.json();
  try {
    const json = await handleUpload({
      body, request: req,
      onBeforeGenerateToken: async pathname => {
        const user = await currentUser();
        if (!user) throw new Error('Please sign in again');
        const photo = pathname.startsWith('teachers/');
        // assignments/: documents staff give a teacher to read about their teaching assignment (Ops onboarding editor), staff only
        if (pathname.startsWith('assignments/') && !isStaff(user)) throw new Error('Only the EP team can add these');
        if (!photo && !pathname.startsWith('readings/') && !pathname.startsWith('assignments/')) throw new Error('Unexpected upload');
        return {
          allowedContentTypes: photo ? ['image/jpeg', 'image/png', 'image/webp'] : ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png', 'audio/mpeg', 'audio/mp4', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'text/plain'],
          maximumSizeInBytes: (photo ? 15 : 60) * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
    });
    return NextResponse.json(json);
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}
