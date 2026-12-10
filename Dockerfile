# Zigrus API server image.
# In production this process connects to HiveServer2 (docker-compose);
# locally it runs the in-process HQL engine. tsx runs the TypeScript
# server directly without a compile step.

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml ./
RUN corepack enable \
  && corepack prepare pnpm@latest --activate \
  && pnpm install --omit=dev

COPY tsconfig.server.json tsconfig.json ./
COPY shared ./shared
COPY server ./server
COPY data ./data

EXPOSE 8787
CMD ["node", "--import", "tsx", "server/index.ts"]
