#!/usr/bin/env bash
set -euo pipefail

origin=${HABUILT_STAGING_URL%/}
: "${HABUILT_STAGING_ACCESS_TOKEN:?Set a short-lived access token for the staging test account}"
if [[ "$origin" != https://* && "$origin" != http://127.0.0.1:* ]]; then
    echo "Set HABUILT_STAGING_URL to the HTTPS staging origin or a loopback test origin." >&2
    exit 1
fi
if [[ ! "$HABUILT_STAGING_ACCESS_TOKEN" =~ ^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$ ]]; then
    echo "The staging access token must be a JWT." >&2
    exit 1
fi

ready=$(curl --silent --show-error --max-time 8 --output /dev/null --write-out '%{http_code}' "$origin/api/ready")
if [[ "$ready" != 200 ]]; then
    echo "Staging readiness returned HTTP $ready." >&2
    exit 1
fi

settings=$(printf 'Authorization: Bearer %s\n' "$HABUILT_STAGING_ACCESS_TOKEN" |
    curl --silent --show-error --max-time 8 --header @- --output /dev/null --write-out '%{http_code}' "$origin/api/user-settings")
if [[ "$settings" != 200 ]]; then
    echo "Authenticated staging settings returned HTTP $settings." >&2
    exit 1
fi
echo "Staging database readiness and authenticated settings passed."
