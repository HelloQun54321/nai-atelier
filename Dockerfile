FROM node:24-bookworm AS builder

ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1 \
    ONNXRUNTIME_NODE_INSTALL_CUDA=skip

WORKDIR /app

RUN chown node:node /app

USER node

COPY --chown=node:node . .

RUN --mount=type=cache,target=/home/node/.npm,uid=1000,gid=1000 \
    npm ci --include=dev --no-audit --no-fund

RUN npm run build:local


FROM node:24-bookworm AS runtime

ARG ATELIER_UID=1000
ARG ATELIER_GID=1000

RUN install -d \
    -o "${ATELIER_UID}" \
    -g "${ATELIER_GID}" \
    /app /runtime

WORKDIR /app

COPY --from=builder \
    --chown=${ATELIER_UID}:${ATELIER_GID} \
    /app/ /app/

ENV HOME=/runtime \
    npm_config_cache=/runtime/npm-cache \
    NAI_NO_BROWSER=1 \
    NAI_NO_DESKTOP_SHORTCUT=1 \
    NAI_PLAIN_LOG=1 \
    ELECTRON_SKIP_BINARY_DOWNLOAD=1 \
    ONNXRUNTIME_NODE_INSTALL_CUDA=skip

USER ${ATELIER_UID}:${ATELIER_GID}

EXPOSE 3000

CMD ["sh", "-c", "node scripts/docker-init.mjs && exec node scripts/local-server.mjs"]
