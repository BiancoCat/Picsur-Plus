#!/bin/sh
# Run once, from an extracted release or a source checkout.
set -eu
cd "$(dirname "$0")/.."
if [ -e .env ] || [ -L .env ]; then
  echo "An .env file already exists. Keeping it unchanged." >&2
  exit 1
fi
umask 077
db=$(openssl rand -hex 24)
admin=$(openssl rand -hex 16)
jwt=$(openssl rand -hex 32)
storage=$(openssl rand -base64 32)
set -C
cat > .env <<EOF
PICSUR_DB_PASSWORD=$db
PICSUR_ADMIN_PASSWORD=$admin
PICSUR_JWT_SECRET=$jwt
PICSUR_STORAGE_KEY=$storage
PICSUR_BIND=127.0.0.1
PICSUR_HTTP_PORT=8080
EOF
echo "Created .env. Back it up privately. See PICSUR_ADMIN_PASSWORD for the first login."
