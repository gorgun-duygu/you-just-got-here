# One container: the Node game server, which also serves the built client (Day 3 Blocks 5–6).
# Build:  docker build -t you-just-got-here .     (Fly.io builds it for you on `fly deploy`)

# --- Build stage: install every workspace, build the client to client/dist ---------------------
FROM node:22-slim AS build
WORKDIR /app

# Package files first, so `npm ci` is cached until a dependency changes.
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci

COPY tsconfig.base.json ./
COPY shared/ shared/
COPY server/ server/
COPY client/ client/
RUN npm run build

# --- Run stage: the server, the shared rules and the built client -------------------------------
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production

# The server runs its TypeScript with tsx (a dev dependency), so node_modules is copied whole.
COPY --from=build /app/package.json /app/package-lock.json /app/tsconfig.base.json ./
COPY --from=build /app/node_modules node_modules/
COPY --from=build /app/shared shared/
COPY --from=build /app/server server/
# npm needs every workspace's package.json; of the client, only the build is used.
COPY --from=build /app/client/package.json client/
COPY --from=build /app/client/dist client/dist/

# Don't run as root.
USER node

# The port comes from PORT (fly.toml sets it to 8080).
EXPOSE 8080
CMD ["npm", "start"]
