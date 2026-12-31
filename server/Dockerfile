# Vuoro: PocketBase + the app, as one small container.
FROM alpine:3.22

ARG PB_VERSION=0.40.6
# set automatically by docker buildx/compose (amd64 on the server)
ARG TARGETARCH=amd64

RUN apk add --no-cache ca-certificates tzdata unzip wget \
 && cd /tmp \
 && wget -q "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" \
 && wget -q "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/checksums.txt" \
 && grep " pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip$" checksums.txt | sha256sum -c - \
 && mkdir -p /pb/pb_data \
 && unzip -q "pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" pocketbase -d /pb \
 && rm -f /tmp/*.zip /tmp/checksums.txt \
 && apk del unzip wget

COPY pb_migrations /pb/pb_migrations
COPY pb_hooks /pb/pb_hooks
COPY pb_public /pb/pb_public
# Files copied from the Mac can be private to one user; the app runs as another user and must be able to read them.
RUN chmod -R a+rX /pb/pb_migrations /pb/pb_hooks /pb/pb_public

WORKDIR /pb
EXPOSE 8090
# Plain HTTP inside the Docker network only; Caddy in front does HTTPS.
CMD ["/pb/pocketbase", "serve", "--http=0.0.0.0:8090", "--origins=https://your-vuoro-address.example", "--dir=/pb/pb_data", "--hooksDir=/pb/pb_hooks", "--migrationsDir=/pb/pb_migrations", "--publicDir=/pb/pb_public"]
