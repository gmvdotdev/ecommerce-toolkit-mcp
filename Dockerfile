FROM node:22-alpine

LABEL org.opencontainers.image.title="gmv-ecommerce-toolkit-mcp" \
      org.opencontainers.image.description="Offline, zero-network MIT MCP server with 6 deterministic e-commerce tools" \
      org.opencontainers.image.url="https://gmv.dev/free-tools" \
      org.opencontainers.image.source="https://github.com/gmvdotdev/ecommerce-toolkit-mcp" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="1.0.0" \
      io.modelcontextprotocol.server.name="dev.gmv/ecommerce-toolkit-mcp"

ENV NODE_ENV=production

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY src ./src
COPY bin ./bin

USER node

ENTRYPOINT ["node", "/app/bin/ecommerce-toolkit-mcp.mjs"]
