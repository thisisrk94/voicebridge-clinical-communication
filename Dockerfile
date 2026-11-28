# Multi-stage production Dockerfile for VoiceBridge – Clinical Communication Assistant
# Installs dependencies deterministically from bun.lock using Bun while preserving
# the Node.js 22 Alpine build and production runtime.

FROM oven/bun:1.4-alpine AS bun-bin

# Stage 1: Install full locked dependencies with Bun and build the frontend with Node.js
FROM node:22-alpine AS builder
WORKDIR /app

COPY --from=bun-bin /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN npm run build

# Stage 2: Install production-only locked dependencies with Bun
FROM node:22-alpine AS prod-deps
WORKDIR /app

COPY --from=bun-bin /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# Stage 3: Minimal Node.js 22 Alpine production runtime image
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/server ./server
COPY --from=builder /app/src/types ./src/types

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3000/api/health || exit 1

CMD ["npm", "start"]
