# Étape build : dépendances complètes, optimisation des images, bundle front.
FROM oven/bun:1-alpine@sha256:da816670775f4c2b4e990b6b1847cf5540dcdc721a42033dd331ce7a88ba6a3b AS build

WORKDIR /app

RUN apk add --no-cache libwebp-tools

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .

# Images WebP redimensionnées (bundle ~21 Mo -> ~2 Mo), puis build
RUN sh scripts/optimize-images.sh && bun run build

# Étape runtime : dépendances de production seules, dist et code serveur.
# vite n'est importé qu'en développement (import dynamique dans server.ts),
# il n'a donc pas sa place dans l'image finale.
FROM oven/bun:1-alpine@sha256:da816670775f4c2b4e990b6b1847cf5540dcdc721a42033dd331ce7a88ba6a3b

WORKDIR /app

# curl pour le healthcheck, tzdata pour les fuseaux horaires
RUN apk add --no-cache curl tzdata

ENV NODE_ENV=production
ENV PORT=5640
ENV DATA_DIR=/app/data

COPY package.json bun.lock ./
RUN bun install --production --frozen-lockfile

COPY --from=build /app/dist ./dist
COPY server.ts ./
COPY src/server ./src/server
COPY src/lib ./src/lib
COPY src/types.ts ./src/types.ts

RUN mkdir -p /app/data

EXPOSE 5640

VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:5640/api/health || exit 1

CMD ["bun", "server.ts"]
