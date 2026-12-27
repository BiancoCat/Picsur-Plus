FROM node:22-bookworm AS workspace
WORKDIR /picsur
RUN npm install --global pnpm@9.6.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches patches
COPY shared/package.json shared/
COPY frontend/package.json frontend/
COPY backend/package.json backend/

FROM workspace AS build
RUN pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY shared shared
COPY backend backend
COPY branding branding
COPY frontend frontend
RUN pnpm --filter picsur-shared build \
 && pnpm --filter picsur-backend build \
 && node --test backend/test/gallery.test.mjs \
 && pnpm --filter picsur-frontend build

FROM workspace AS production-deps
RUN pnpm --filter "picsur-backend..." install --prod --frozen-lockfile

FROM node:22-bookworm-slim
WORKDIR /picsur
COPY --from=production-deps /picsur ./
COPY --from=build /picsur/shared/dist ./shared/dist
COPY --from=build /picsur/backend/dist ./backend/dist
COPY --from=build /picsur/frontend/dist ./frontend/dist
COPY --from=build /picsur/branding ./branding
COPY LICENSE ./
ENV NODE_ENV=production PICSUR_PRODUCTION=true PICSUR_TELEMETRY=false
WORKDIR /picsur/backend
USER node
EXPOSE 8080
CMD ["npm", "run", "start:prod"]
