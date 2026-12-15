# Security Policy

## Reporting a vulnerability

Please do not open a public issue for security problems. Use GitHub's private
vulnerability reporting ("Security" tab, "Report a vulnerability") on this repository.

Include the affected version or commit, steps to reproduce, and the impact you observed.
You can expect an initial response within 7 days.

## Deployment notes

- Set a strong `JWT_SECRET` (32+ random characters) and keep it out of version control.
- Set `ALLOWED_ORIGINS` to your real frontend origins only.
- Do not run the demo seed scripts against a production database.
- Rotate any credential that was ever committed or shared.
