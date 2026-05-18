FROM node:22-alpine
RUN npm install -g pnpm@10.15.0
WORKDIR /app
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY lib/ ./lib/
COPY artifacts/api-server/ ./artifacts/api-server/
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @workspace/api-server build
ENV NODE_ENV=production
ENV PORT=3002
EXPOSE 3002
CMD ["node", "--enable-source-maps", "./artifacts/api-server/dist/index.mjs"]
