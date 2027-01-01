FROM docker.io/oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d AS build
WORKDIR /src
COPY package.json bun.lock ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/foerderung/package.json packages/foerderung/
COPY packages/ui/package.json packages/ui/
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build && mkdir /data /licenses \
 && bun scripts/licenses.ts > /licenses/THIRD-PARTY-LICENSES.txt \
 && cp LICENSE NOTICE /licenses/

FROM gcr.io/distroless/cc-debian12:nonroot@sha256:9dac0a79194e45a7da0158a9c6da57b217585af0786db3845d1f0ec1a0dd182f
COPY --from=build /src/apps/server/dist/zuwendung /usr/local/bin/zuwendung
COPY --from=build /src/apps/web/dist /app/web
COPY --from=build /licenses /usr/share/licenses/zuwendung
COPY --from=build --chown=65532:65532 /data /data
ENV ZUWENDUNG_HOST=0.0.0.0 \
    ZUWENDUNG_PORT=8210 \
    ZUWENDUNG_DATA_DIR=/data \
    ZUWENDUNG_WEB_DIR=/app/web
LABEL org.opencontainers.image.title="Zuwendung" \
      org.opencontainers.image.source="https://github.com/MaikMoeller/zuwendung" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
USER nonroot
VOLUME /data
EXPOSE 8210
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["/usr/local/bin/zuwendung", "health"]
ENTRYPOINT ["/usr/local/bin/zuwendung"]
