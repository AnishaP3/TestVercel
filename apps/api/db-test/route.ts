import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic'; // Prevent Vercel build-time caching

export async function GET() {
	
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // 1. Check if variables exist
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({
      success: false,
      error: 'Missing environment variables. Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.',
    }, { status: 500 });
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey);

    // 2. Run a lightweight query to check the live connection
    // This executes a simple SQL ping that doesn't require an existing table
    const { data, error } = await supabase.from('matches').select('*').limit(1);

    // Alternative if RPC is restricted: query any known table, e.g., 'profiles'
    // const { data, error } = await supabase.from('profiles').select('id').limit(1);

    if (error) throw error;

    return NextResponse.json({
      success: true,
      message: 'Successfully connected to Supabase!',
      data,
    });
  } catch (err: any) {
    return NextResponse.json({
      success: false,
      error: err.message || 'Failed to communicate with Supabase backend.',
    }, { status: 500 });
  }
}
