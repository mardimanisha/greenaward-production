# The Green Award API as a container image, for AWS (see docs/aws-setup-guide.md).
# Build from the top folder:  docker build -f apps/api/Dockerfile -t gaf-api .
FROM node:22-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV CHECKPOINT_DISABLE=1 TURBO_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS build
COPY . .
RUN npm ci --workspace=@gaf/api --include-workspace-root --no-audit --no-fund \
  && npm run build --workspace @gaf/api

FROM base
ENV NODE_ENV=production PORT=4000
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/api ./apps/api
# The checklists that fill an empty database.
COPY --from=build /app/apps/web/public/data/gaf-checklists.json ./apps/web/public/data/gaf-checklists.json
WORKDIR /app/apps/api
USER node
EXPOSE 4000
# Brings the database up to date, fills it with the checklists when it is empty, then starts the API.
CMD ["sh", "-c", "../../node_modules/.bin/prisma migrate deploy && ../../node_modules/.bin/tsx prisma/seed.ts && exec node dist/main.js"]
