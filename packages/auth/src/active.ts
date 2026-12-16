import { mockAuthService, type AuthService } from './service';
import { supabaseAuthService, supabaseConfigured } from './supabase';

/** The auth service both apps use: Supabase when it is configured, the mock otherwise. */
export const authService: AuthService = supabaseConfigured ? supabaseAuthService : mockAuthService;
export const authMode: 'supabase' | 'mock' = supabaseConfigured ? 'supabase' : 'mock';
