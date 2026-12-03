# Isomesh — image Docker (Node.js, aucune dépendance npm)
FROM node:22-alpine
LABEL org.opencontainers.image.title="Isomesh" \
      org.opencontainers.image.description="Schémas d'infrastructure isométriques, collaboratifs et auto-hébergés" \
      org.opencontainers.image.licenses="MIT"
WORKDIR /app
COPY package.json ./
COPY app ./app
COPY server/server.js ./server/server.js
COPY exemples ./exemples
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0 ISOMESH_DATA=/data
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "server/server.js"]
