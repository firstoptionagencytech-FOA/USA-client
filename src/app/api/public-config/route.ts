import { NextResponse } from 'next/server';
import { getSettings } from '@/lib/storage';

export async function GET() {
  try {
    const settings = await getSettings();
    return NextResponse.json(
      {
        success: true,
        config: {
          survey_mode: settings.survey_mode || '5_questions',
          meta_pixel_id: settings.meta_pixel_id || '',
          pricing_package_visible: settings.pricing_package_visible ?? true,
        },
      },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
