-- Keep explicit media-consent requests available long enough for Android's
-- best-effort periodic worker to surface a notification when the app is backgrounded.
-- This does not grant permission or start camera/microphone; the user must open the app and accept.
alter table public.device_media_sessions_v2
  alter column expires_at set default (now() + interval '30 minutes');
