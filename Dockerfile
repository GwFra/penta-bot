# Production image: the Discord bot and its website in one Node process.
#
#   docker build -t penta-bot .
#   docker run --env-file .env -e LOG_FILE= -e SEQ_URL= -p 3000:3000 penta-bot
#
# Config comes from environment variables (see .env.sample); no .env file
# is copied into the image.

# ---- Build: compile the bot (dist/) and the website (web/dist/) ----
FROM node:26-slim AS build
WORKDIR /app

# Install dependencies first so this layer is cached until the lockfile
# changes. --ignore-scripts skips husky's git hook setup, which needs a .git
# folder; nothing else in the tree needs an install script to build.
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY . .
RUN npm run build

# Drop build-only tooling (TypeScript, Vite, Tailwind...) before copying
# node_modules into the runtime image.
RUN npm prune --omit=dev --ignore-scripts

# ---- Runtime ----
FROM node:26-slim
WORKDIR /app

ENV NODE_ENV=production
# Log to the console only; the host collects stdout. Set LOG_FILE to a path
# to turn the JSON log file back on.
ENV LOG_FILE=""

COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# The server serves these relative to the working directory (/app).
COPY --from=build /app/web/dist ./web/dist
COPY --from=build /app/src/web/assets ./src/web/assets

USER node

# The OAuth/website server. Hosts like Railway set PORT themselves.
EXPOSE 3000
# 200 once connected to Discord and Redis (see GET /healthz). The slim image
# has no curl, so Node makes the request.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://localhost:' + (process.env.PORT || 3000) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/index.js"]
