# Build context is the REPO ROOT (the server imports the @workiz/shared workspace).
FROM node:22-alpine
WORKDIR /app

# Copy manifests first so the dependency layer is cached until package files change.
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
RUN npm ci --omit=dev -w shared -w server

COPY shared shared
COPY server server

ENV NODE_ENV=production
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:${PORT:-3000}/health || exit 1
CMD ["node", "--import", "tsx", "server/src/index.ts"]
