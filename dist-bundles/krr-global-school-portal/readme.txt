=== KRR Global School Portal & Virtual Classroom ===
Requires at least: 5.8
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPL-2.0-or-later

Embeds the KRR Global School Management Portal, Virtual Classroom, and QR Report Card Verification into any WordPress website using simple shortcodes.

== Installation ==
1. Upload `krr-global-wordpress-plugin.zip` in WordPress Admin -> Plugins -> Add New -> Upload Plugin.
2. Activate the plugin.
3. Go to Settings -> KRR Global Portal and enter your live Vercel, Netlify, or Node.js HTTPS URL.
4. Add a shortcode to any page:
   - [krr_school_portal view="login" height="780px"]
   - [krr_virtual_classroom height="780px"]
   - [krr_verify_report_card height="640px"]
   - [krr_portal_button label="Open School Portal" path="/login"]

== Note on Live Video / Camera / Recording ==
For best mobile Safari compatibility and reliable camera/microphone/screen-sharing permissions, include the [krr_portal_button] link alongside any embed so parents and teachers can launch the full-screen PWA directly.
