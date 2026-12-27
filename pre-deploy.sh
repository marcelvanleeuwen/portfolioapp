#!/bin/bash
# Flux Orbit runs this before the app starts. A failure stops the deploy and keeps the old version running.
# Prisma takes a database lock, so it is safe if several nodes run this at the same time.
set -euo pipefail
npx prisma generate
npx prisma migrate deploy
