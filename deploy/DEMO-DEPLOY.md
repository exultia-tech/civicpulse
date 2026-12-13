# Deploying an Isolated Public Demo Endpoint for City Council

CivicPulse includes built-in **Isolated Demo Mode (`DEMO_MODE=1`)** designed specifically for public stakeholder and City Council presentations:

- **Zero Risk to Your Golden DB:** Automatically clones `data/civicpulse.sqlite` into an ephemeral `data/demo-runtime.sqlite` copy and cleanly resets every 60 minutes (`DEMO_RESET_MINUTES`), or nightly at a configured UTC hour (`DEMO_RESET_SCHEDULE=nightly`, `DEMO_RESET_HOUR_UTC=8`). Set `DEMO_AUTO_RESET=0` and `DEMO_RESET_MINUTES=0` to run as a static placeholder demo without periodic resets.
- **Clear Unofficial Demo Banner + Council Executive Brief:** Displays a top disclaimer ribbon (clearly stating it is an unofficial open-source proof of concept) with a one-click **"Council Executive Brief & Cost Comparison"** modal.
- **Blocked from Search Engines:** Sends `X-Robots-Tag: noindex, nofollow, noarchive`, `<meta name="robots" content="noindex, nofollow">`, and `robots.txt` (`Disallow: /`) so Google never indexes the demo.
- **Abuse & SSRF Hardening:** Per-IP rate limiting (honoring `CF-Connecting-IP` / `X-Forwarded-For`), outbound scraping disabled, and host disk writes disabled.

---

## Option 1: Instant Public HTTPS Endpoint via Cloudflare Quick Tunnel (Already Installed!)

Zero accounts, zero credit card, live in 5 seconds (stays online while your PC is running):

```bash
# Terminal 1: Start the isolated demo sandbox on port 3090
npm run start:demo

# Terminal 2: Expose ONLY port 3090 over public HTTPS
cloudflared tunnel --url http://127.0.0.1:3090 --no-autoupdate
```

---

## Option 2: Permanent Standalone Cloud Endpoint (Off Your PC — $0/mo Free Tier)

The included [`Dockerfile`](../Dockerfile) builds a lightweight, non-root Node.js 22 container that automatically seeds the sample **City of Civic Falls** dataset on first boot and resets hourly in `DEMO_MODE=1`.

### A. Google Cloud Run (Recommended — Free Tier Covers 2M Requests/Month)
```bash
gcloud run deploy civicpulse-demo \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars DEMO_MODE=1,DEMO_RESET_MINUTES=60
```

### B. Fly.io
```bash
fly launch --copy-config --yes
fly deploy
```

### C. Render.com (Zero CLI — Connect GitHub & Click "New Blueprint")
Connect this repository in Render; [`render.yaml`](../render.yaml) auto-configures the Docker demo service on Render's free tier.
