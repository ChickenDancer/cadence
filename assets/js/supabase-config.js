/* =========================================================
   Cadence — Supabase connection settings

   Paste your project's URL and anon (public) key below.

   Both values are SAFE to keep in client-side code and to commit:
   the anon key is designed to be published, and on its own it grants
   nothing. Row Level Security policies on the database decide what a
   signed-in user may read or write. That is added in Stage 3.

   NEVER put the `service_role` key in this file. It bypasses every
   security policy and must only ever live on a server.

   Find both at: Supabase dashboard -> Project Settings -> API
       url     -> "Project URL"
       anonKey -> "Project API keys" -> `anon` `public`

   Until these are filled in, Cadence runs exactly as it always has:
   everything stays in this browser's localStorage and no sign-in
   appears anywhere in the app.
   ========================================================= */

window.SUPABASE_CONFIG = {
  url: "https://rvysykacqxdcwuztquhj.supabase.co",
  // role: "anon" — verified. Publishable by design.
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ2eXN5a2FjcXhkY3d1enRxdWhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMDE3MTAsImV4cCI6MjEwMTg3NzcxMH0.W9ITrVsf2XBjoMz0PA_M9c_gCx-82gkzPM6ZcZai8RQ"
};
