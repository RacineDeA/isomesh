# Isomesh — image Docker (Node.js, aucune dépendance npm)
# Image finale « distroless » : ni shell, ni gestionnaire de paquets, ni outils système (wget, curl, busybox).
# Seul le binaire Node et l'application sont présents, ce qui limite ce qu'un attaquant peut faire s'il trouve une faille.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json ./
COPY app ./app
COPY server/server.js ./server/server.js
COPY exemples ./exemples
RUN mkdir -p /data

FROM gcr.io/distroless/nodejs22-debian12:nonroot
LABEL org.opencontainers.image.title="Isomesh" \
      org.opencontainers.image.description="Schémas d'infrastructure isométriques, collaboratifs et auto-hébergés" \
      org.opencontainers.image.licenses="MIT"
WORKDIR /app
COPY --from=build /app /app
# UID 1000 : le même que l'utilisateur « node » des anciennes images, les volumes existants restent lisibles sans chown
COPY --from=build --chown=1000:1000 /data /data
USER 1000:1000
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0 ISOMESH_DATA=/data
VOLUME ["/data"]
EXPOSE 8080
# pas de wget dans l'image : la sonde de santé utilise Node lui-même
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["/nodejs/bin/node", "-e", "fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
# l'image distroless lance déjà /nodejs/bin/node : on ne donne que le script
CMD ["server/server.js"]
