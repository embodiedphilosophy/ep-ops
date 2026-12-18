import { NextResponse } from 'next/server';
import { handleUpload } from '@vercel/blob/client';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { IMAGE_TYPES, VIDEO_TYPES, MAX_MB, BLOB_PREFIX } from '@/lib/ops/adsuploads';

// Ad creative: pictures and videos go straight from the browser to the ep-media Blob store (a video can be far bigger than our server
// would take). Only directors and the Ads role get a token, only for ads-creative/, only for picture and video types.
export async function POST(req) {
  const body = await req.json();
  try {
    const json = await handleUpload({
      body, request: req,
      onBeforeGenerateToken: async pathname => {
        const user = await currentUser();
        if (!user) throw new Error('Please sign in again');
        if (!canAds(user)) throw new Error('Only directors and the Ads role can upload ad creative');
        if (!pathname.startsWith(BLOB_PREFIX)) throw new Error('Unexpected upload');
        return { allowedContentTypes: [...IMAGE_TYPES, ...VIDEO_TYPES], maximumSizeInBytes: MAX_MB.video * 1024 * 1024, addRandomSuffix: true };
      },
    });
    return NextResponse.json(json);
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}
