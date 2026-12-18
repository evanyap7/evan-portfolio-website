// The summary page's one script (brief.html). "Email me" gets the address
// from js/config.js, as on every other page, so it is not written into the
// page for scrapers. Without this script the link goes to the home page's
// Contact. The page loads nothing else: no look switch, no snow, no 3D.
import { CONTACT_EMAIL } from './config.js';

document.querySelectorAll('[data-contact-link]').forEach((link) => {
  link.href = `mailto:${CONTACT_EMAIL}`;
});
